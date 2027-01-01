import { useRef, useState } from "react";
import { CONSENT_VERSION } from "../content/legal.js";
import { normalizePath, ROUTES } from "../seo.js";
import { serviceSlugFromPath, track } from "./track.js";

// Боевой сайт на Timeweb статический. Локальные и тестовые сборки не отправляют
// заявки в рабочий Telegram. Из браузера вызывается только публичная функция.
const USE_CLOUD = import.meta.env.PROD && window.location.origin === "https://zhukovsky-digital.com"
  && import.meta.env.VITE_USE_YANDEX_LEADS !== "false";
const LEAD_ENDPOINT = USE_CLOUD
  ? "https://functions.yandexcloud.net/d4e0lfb2km7o98o183er"
  : "/api/lead";

function leadContext(formType, detail = {}) {
  const path = normalizePath(detail.page || window.location.pathname);
  const page = ROUTES.includes(path) ? path : "/404";
  return {
    form_type: formType,
    page_path: page,
    service_slug: detail.service || serviceSlugFromPath(page),
    place: detail.place || formType,
    ...(detail.plan ? { plan: detail.plan } : {}),
  };
}

function defaultNeed(service) {
  return service === "product-audit" || service === "support" ? "dev" : "new";
}

export function useLeadForm(formType = "inline") {
  const [context, setContext] = useState(() => leadContext(formType));
  const [need, setNeed] = useState(() => defaultNeed(context.service_slug));
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [contact, setContact] = useState("");
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const started = useRef(false);
  const submitting = useRef(false);
  const revision = useRef(0);

  function openModal(detail) {
    const next = leadContext(formType, detail);
    if (
      context.page_path !== next.page_path ||
      context.service_slug !== next.service_slug ||
      context.plan !== next.plan
    ) {
      revision.current += 1;
      started.current = false;
      setConsent(false);
      setNeed(defaultNeed(next.service_slug));
    }
    setDraft("");
    if (!submitting.current) setStatus("idle");
    setContext(next);
    if (next.service_slug || next.plan) track("service_cta_click", next);
    track("lead_open", next);
    return next;
  }

  // Первое изменение полей, включая переключатели. Открытие и фокус не считаем.
  function onChange() {
    revision.current += 1;
    if (status === "success" || status === "error") {
      setStatus("idle");
      setDraft("");
    }
    if (started.current) return;
    started.current = true;
    track("lead_start", context);
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (submitting.current) return;

    const payload = {
      name: name.trim(),
      company: company.trim(),
      contact: contact.trim(),
      need,
      message: message.trim(),
      service: context.service_slug,
      ...(context.plan ? { plan: context.plan } : {}),
      page: context.page_path,
      consent,
      consentVersion: CONSENT_VERSION,
    };
    // Облачная функция выводит в Telegram только известные ей поля.
    // Включаем название тарифа в текст, сохраняя отдельные поля для аналитики.
    const delivery = payload.plan && USE_CLOUD
      ? { ...payload, message: `Тариф: ${payload.plan}\n\n${payload.message}` }
      : payload;
    const problem = validateLead(payload, delivery);
    if (problem) {
      setStatus("error");
      setError(problem);
      track("lead_error", { ...context, error_category: "validation" });
      return;
    }

    const submittedRevision = revision.current;
    submitting.current = true;
    setStatus("sending");
    setDraft("");
    setError("");
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 35_000);
    let failure;
    try {
      const response = await fetch(LEAD_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(delivery),
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
        signal: controller.signal,
      });
      const type = response.headers.get("content-type") || "";
      if (!response.ok) {
        failure = String(response.status);
      } else if (!type.toLowerCase().includes("application/json") || (await response.json())?.ok !== true) {
        failure = "invalid_response";
      }
    } catch (err) {
      failure = controller.signal.aborted ? "timeout" : err instanceof SyntaxError ? "invalid_response" : "network";
    } finally {
      window.clearTimeout(timer);
      submitting.current = false;
    }

    // Ответ относится к отправленному варианту, а не к новому черновику.
    if (failure) track("lead_error", { ...context, error_category: failure });
    else track("lead_success", context);
    if (revision.current !== submittedRevision) {
      setStatus("idle");
      return;
    }
    if (failure) {
      setStatus("error");
      // Передаём текст в буфер только по отдельному нажатию, без данных в URL.
      setDraft([
        [payload.name, payload.company].filter(Boolean).join(", "),
        payload.contact,
        payload.need === "dev" ? "Развитие или аудит проекта" : "Новый продукт",
        payload.plan,
        payload.message,
        new URL(payload.page, window.location.origin).href,
      ].filter(Boolean).join("\n"));
      setError(failure === "429"
        ? "Слишком много заявок. Попробуйте позже или напишите в Telegram."
        : "Не удалось подтвердить отправку. Скопируйте заявку и отправьте её в Telegram или по почте.");
      return;
    }
    started.current = false;
    setStatus("success");
    setName("");
    setCompany("");
    setContact("");
    setMessage("");
    setNeed(defaultNeed(context.service_slug));
    setConsent(false);
  }

  return {
    need,
    setNeed,
    name,
    setName,
    company,
    setCompany,
    contact,
    setContact,
    message,
    setMessage,
    consent,
    setConsent,
    status,
    error,
    draft,
    onChange,
    openModal,
    onSubmit,
  };
}

function validateLead(payload, delivery) {
  if (!payload.name) return "Укажите имя.";
  if (!payload.contact) return "Укажите телефон, почту или Telegram.";
  if (payload.need !== "new" && payload.need !== "dev") return "Выберите, что нужно.";
  if (!payload.message) return "Коротко опишите задачу.";
  if (payload.name.length > 80) return "Сократите имя до 80 символов.";
  if (payload.company.length > 120) return "Сократите название компании до 120 символов.";
  if (payload.contact.length > 120) return "Оставьте один контакт длиной до 120 символов.";
  const limit = 2000 - (delivery.message.length - payload.message.length);
  if (payload.message.length > limit) return `Сократите описание задачи до ${limit} символов.`;
  if (new TextEncoder().encode(JSON.stringify(delivery)).length > 8000) {
    return "Заявка слишком большая. Сократите описание или отправьте его по почте.";
  }
  if (payload.consent !== true || payload.consentVersion !== CONSENT_VERSION) {
    return "Подтвердите согласие на обработку данных, чтобы отправить заявку.";
  }
  return "";
}
