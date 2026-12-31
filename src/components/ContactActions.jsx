import { useEffect, useRef, useState } from "react";
import { SALES_EMAIL, TELEGRAM_URL } from "../lib/contacts.js";
import "./ContactActions.css";

function CopyDraft({ text }) {
  const [result, setResult] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult("Заявка скопирована");
    } catch {
      setResult("Браузер запретил копирование. Выделите и скопируйте текст вручную.");
    }
  }
  return (
    <div className="contact-feedback__copy">
      <button type="button" className="btn btn-ghost" onClick={copy}>Скопировать заявку</button>
      <p role="status">{result}</p>
    </div>
  );
}

export default function ContactActions({ status, error, draft, modal = false }) {
  const feedback = useRef(null);
  const prefix = modal ? "cmodal" : "contact-form";

  useEffect(() => {
    if (status === "error" || status === "success") {
      feedback.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }, [status, error]);

  return (
    <>
      <button
        type="submit"
        className={`btn btn-primary ${prefix}__submit`}
        disabled={status === "sending"}
      >
        {status === "sending" ? "Отправляем…" : "Отправить заявку"}
      </button>
      <div ref={feedback} className="contact-feedback">
        {status === "success" && (
          <p className={`${prefix}__status ${prefix}__status--ok`} role="status">
            Заявка отправлена. Марк свяжется с вами по указанному контакту, чтобы обсудить задачу и следующий шаг.
          </p>
        )}
        {status === "error" && (
          <p className={`${prefix}__status ${prefix}__status--err`} role="alert">
            {error}
          </p>
        )}
        {status === "error" && draft && <CopyDraft text={draft} />}
        <a
          className="contact-feedback__email"
          href={`mailto:${SALES_EMAIL}`}
          data-place={modal ? "modal" : "inline"}
        >
          По почте
        </a>
        <a
          className="contact-feedback__link"
          href={TELEGRAM_URL}
          target="_blank"
          rel="noopener noreferrer"
          data-place={modal ? "modal" : "inline"}
        >
          Написать Марку в Telegram
        </a>
      </div>
    </>
  );
}
