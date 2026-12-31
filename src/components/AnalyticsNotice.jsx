import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import useHydrated from "../hooks/useHydrated.js";
import { allowAnalytics, analyticsChoice, denyAnalytics } from "../lib/track.js";
import "./AnalyticsNotice.css";

export default function AnalyticsNotice() {
  const { pathname } = useLocation();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(null);
  const notice = useRef(null);
  const trigger = useRef(null);

  useLayoutEffect(() => {
    if (hydrated) delete document.documentElement.dataset.analyticsSaved;
  }, [hydrated]);

  useEffect(() => {
    const openSettings = () => {
      trigger.current = document.activeElement;
      setOpen(true);
      requestAnimationFrame(() => {
        notice.current?.focus({ preventScroll: true });
        notice.current?.scrollIntoView({ behavior: "instant", block: "center" });
      });
    };
    window.addEventListener("open-analytics-settings", openSettings);
    return () => window.removeEventListener("open-analytics-settings", openSettings);
  }, []);

  if (!(open ?? (!hydrated || analyticsChoice() === ""))) return null;

  function choose(granted) {
    if (granted) allowAnalytics(pathname);
    else denyAnalytics();
    setOpen(false);
    trigger.current?.focus();
    trigger.current = null;
  }

  return (
    <aside ref={notice} tabIndex={-1} className="analytics-notice" role="dialog" aria-label="Настройки аналитики">
      <p className="analytics-notice__text">
        <span>Сохраняем настройки сайта в вашем браузере. С вашего разрешения используем Яндекс.Метрику для анализа посещаемости. </span>
        <Link to="/policy/">Политика обработки персональных данных</Link>
      </p>
      <div className="analytics-notice__actions">
        <button type="button" className="btn btn-primary" onClick={() => choose(true)}>Разрешить аналитику</button>
        <button type="button" className="btn btn-ghost" onClick={() => choose(false)}>Продолжить без аналитики</button>
      </div>
    </aside>
  );
}
