import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLeadForm } from "../lib/useLeadForm.js";
import FormConsent from "./FormConsent.jsx";
import ContactActions from "./ContactActions.jsx";
import "./ContactModal.css";

/* Модалка «Обсудить проект» — фреймы modal-1440/768/375.
   Открывается по window-событию `open-contact-modal`. */
export default function ContactModal() {
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState({ placeholder: "", note: "" });
  const form = useLeadForm("modal");
  const lastFocusRef = useRef(null);
  const closeBtnRef = useRef(null);

  const handleOpen = useEffectEvent((event) => {
    const detail = event.detail || {};
    const { service_slug: service } = form.openModal(detail);
    const title = {
      "product-audit": "Обсудить аудит",
      support: "Обсудить поддержку",
      pharmacy: detail.demo ? "Запросить демонстрацию" : "Обсудить внедрение",
    }[service];
    setHint({ title, placeholder: detail.placeholder, note: detail.note });
    const trigger = document.activeElement;
    lastFocusRef.current = trigger?.closest(".mmenu") ? document.querySelector(".burger") : trigger;
    setOpen(true);
  });

  useEffect(() => {
    if (open) return;
    const onOpen = (event) => handleOpen(event);
    window.addEventListener("open-contact-modal", onOpen, { once: true });
    return () => window.removeEventListener("open-contact-modal", onOpen);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
      if (event.key !== "Tab") return;
      const first = closeBtnRef.current;
      const last = first?.form?.querySelector(".contact-feedback__link");
      if (!first || !last) return;
      if (event.shiftKey ? event.target === first : event.target === last) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    // Диалог рендерится в body, вне основного дерева приложения.
    const root = document.getElementById("root");
    const wasInert = root.inert;
    root.inert = true;
    document.body.style.overflow = "hidden";
    closeBtnRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      root.inert = wasInert;
      /* Вернуть фокус туда, откуда модалку открыли */
      if (lastFocusRef.current instanceof HTMLElement) {
        lastFocusRef.current.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  const close = () => setOpen(false);

  return createPortal(
    <div
      className="cmodal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="cmodal__frame">
        <form className="cmodal__card" method="post" action="/api/lead" onChange={form.onChange} onSubmit={form.onSubmit}>
          <button
            type="button"
            ref={closeBtnRef}
            className="cmodal__close"
            aria-label="Закрыть"
            onClick={close}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
              <path d="M2 2l12 12M14 2 2 14" />
            </svg>
          </button>

          <h3 id="contact-modal-title" className="cmodal__title">{hint.title || "Обсудить проект"}</h3>
          <p className="cmodal__sub">
            {hint.note || "Ответим в течение рабочего дня. Для первого разговора достаточно коротко описать задачу — без длинных брифов и технического задания."}
          </p>

          <div className="cmodal__row">
            <input
              type="text"
              name="name"
              autoComplete="name"
              placeholder="Имя"
              aria-label="Имя"
              value={form.name}
              onChange={(event) => form.setName(event.target.value)}
            />
            <input
              type="text"
              name="organization"
              autoComplete="organization"
              placeholder="Компания"
              aria-label="Компания"
              value={form.company}
              onChange={(event) => form.setCompany(event.target.value)}
            />
          </div>
          <input
            type="text"
            className="cmodal__input"
            name="contact"
            autoComplete="on"
            placeholder="Телефон, почта или Telegram"
            aria-label="Телефон, почта или Telegram"
            value={form.contact}
            onChange={(event) => form.setContact(event.target.value)}
          />

          <div className="cmodal__label">Что нужно?</div>
          <div className="cmodal__options" role="radiogroup" aria-label="Что нужно?">
            <label className={`cmodal-option${form.need === "new" ? " is-active" : ""}`}>
              <input
                type="radio"
                name="cmodal-need"
                value="new"
                checked={form.need === "new"}
                onChange={() => form.setNeed("new")}
              />
              <i className="cmodal-option__dot" aria-hidden="true" />
              <span>Новый продукт с нуля</span>
            </label>
            <label className={`cmodal-option${form.need === "dev" ? " is-active" : ""}`}>
              <input
                type="radio"
                name="cmodal-need"
                value="dev"
                checked={form.need === "dev"}
                onChange={() => form.setNeed("dev")}
              />
              <i className="cmodal-option__dot" aria-hidden="true" />
              <span>Развитие или аудит существующего</span>
            </label>
          </div>

          <textarea
            rows="4"
            name="message"
            placeholder={hint.placeholder || "Коротко о задаче: продукт, сроки, что уже есть"}
            aria-label="Расскажите о задаче"
            value={form.message}
            onChange={(event) => form.setMessage(event.target.value)}
          />

          <FormConsent checked={form.consent} onChange={form.setConsent} />

          <ContactActions status={form.status} error={form.error} draft={form.draft} modal />
        </form>
      </div>
    </div>,
    document.body
  );
}
