import { Link } from "react-router-dom";
import { CONTACTS } from "../lib/contacts.js";
import footerMotion from "../assets/figma/footer-motion.webp";
import "./Footer.css";

const NAV = [
  { label: "Аптечным сетям", to: "/industries/pharmacy/" },
  { label: "Кейсы", to: "/cases/" },
  { label: "Услуги", to: "/#services" },
  { label: "О студии", to: "/company/" },
];

export default function Footer({ slim = false }) {
  return (
    <footer className="footer" id="contact-footer">
      {/* Фон: кадр Wrangle Motion + мягкие синие блобы */}
      <div className="footer__bg" aria-hidden="true">
        <img className="footer__texture" src={footerMotion} alt="" />
        <i className="footer__blob footer__blob--1" />
        <i className="footer__blob footer__blob--2" />
        <i className="footer__blob footer__blob--3" />
      </div>

      <div className="container footer__inner">
        {!slim && (
          <div className="footer__main">
            <span className="footer__eyebrow">
              Отвечаем в течение рабочего дня
            </span>
            <h2 className="footer__title">Давайте обсудим ваш продукт</h2>

            <div className="footer__contacts">
              {CONTACTS.map((c) => (
                <div className="footer__contact" key={c.label}>
                  <span className="footer__contact-label">{c.label}</span>
                  <a
                    href={c.href}
                    className="footer__contact-value"
                    data-place="footer"
                  >
                    {c.value}
                  </a>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className={`footer__bottom${slim ? " footer__bottom--slim" : ""}`}>
          <Link to="/" className="footer__brand">
            Zhukovsky <span className="logo__accent">Digital</span>
          </Link>
          <nav className="footer__nav" aria-label="Разделы сайта">
            {NAV.map((item) => (
              <Link key={item.to} to={item.to}>
                {item.label}
              </Link>
            ))}
          </nav>
          <span className="footer__copy">© 2026</span>
          <nav className="footer__legal" aria-label="Документы и настройки">
            <Link to="/policy/">Политика обработки персональных данных</Link>
            <Link to="/consent/">Согласие на обработку персональных данных</Link>
            <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("open-analytics-settings"))}>
              Настройки аналитики
            </button>
          </nav>
        </div>
      </div>
    </footer>
  );
}
