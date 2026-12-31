import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, NavLink } from "react-router-dom";
import { CONTACTS } from "../lib/contacts.js";
import ThemeToggle from "./ThemeToggle.jsx";
import { PHARMACY_PATH } from "../lib/pharmacyLead.js";
import { publicPath } from "../seo.js";
import "./MobileMenu.css";

/* Полноэкранное мобильное меню (≤1024) — по фреймам menu-mobile-*.
   Рендерится порталом в body: у хедера backdrop-filter, который
   делает его containing block для position: fixed. */
export default function MobileMenu({ trigger, services, onClose, onContact }) {
  const [servicesOpen, setServicesOpen] = useState(false);
  const dialogRef = useRef(null);
  const closeRef = useRef(null);

  /* Нативный dialog оставляет клавиатурный фокус в меню. Освобождаем
     прокрутку до открытия следующего окна (например, формы). */
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const opener = trigger.current;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    closeRef.current.focus({ preventScroll: true });
    return () => {
      dialog.close();
      document.body.style.overflow = prev;
      opener?.focus({ preventScroll: true });
    };
  }, [trigger]);

  /* При переходе на большой экран меню не должно блокировать сайт. */
  useEffect(() => {
    const desktop = window.matchMedia("(width > 1024px)");
    desktop.addEventListener("change", onClose);
    return () => desktop.removeEventListener("change", onClose);
  }, [onClose]);

  return createPortal(
    <dialog
      ref={dialogRef}
      className="mmenu"
      aria-label="Меню"
      onCancel={onClose}
    >
      <div className="mmenu__top">
        <Link to="/" className="mmenu__logo" onClick={onClose}>
          Zhukovsky <span className="logo__accent">Digital</span>
        </Link>
        <ThemeToggle />
        <button
          ref={closeRef}
          type="button"
          className="mmenu__close"
          aria-label="Закрыть меню"
          onClick={onClose}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
            <path d="M2 2l12 12M14 2 2 14" />
          </svg>
        </button>
      </div>

      <nav className="mmenu__nav" aria-label="Мобильная навигация">
        <NavLink
          to={publicPath(PHARMACY_PATH)}
          end
          className={({ isActive }) => `mmenu__link${isActive ? " is-current" : ""}`}
          onClick={onClose}
        >
          Аптечным сетям
        </NavLink>
        <NavLink
          to="/cases/"
          className={({ isActive }) => `mmenu__link${isActive ? " is-current" : ""}`}
          onClick={onClose}
        >
          Кейсы
        </NavLink>

        <button
          type="button"
          className={`mmenu__link mmenu__acc${servicesOpen ? " is-open" : ""}`}
          aria-expanded={servicesOpen}
          onClick={() => setServicesOpen((v) => !v)}
        >
          Услуги
          <svg className="mmenu__chevron" width="12" height="7" viewBox="0 0 12 7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m1 1 5 5 5-5" />
          </svg>
        </button>
        {servicesOpen && (
          <ul className="mmenu__sub">
            {services.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className="mmenu__sub-link" onClick={onClose}>
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        )}

        <NavLink
          to="/company/"
          className={({ isActive }) => `mmenu__link${isActive ? " is-current" : ""}`}
          onClick={onClose}
        >
          О студии
        </NavLink>
      </nav>

      <div className="mmenu__bottom">
        <div className="mmenu__contacts">
          {CONTACTS.map(({ label, href, value }) => (
            <div key={href} className="mmenu__contact">
              <span className="mmenu__contact-label">{label}</span>
              <a
                href={href}
                target={href.startsWith("https:") ? "_blank" : undefined}
                rel={href.startsWith("https:") ? "noreferrer" : undefined}
                data-place="menu"
              >
                {value}
              </a>
            </div>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-primary btn-block mmenu__cta"
          onClick={onContact}
        >
          Обсудить проект
        </button>
      </div>
    </dialog>,
    document.body
  );
}
