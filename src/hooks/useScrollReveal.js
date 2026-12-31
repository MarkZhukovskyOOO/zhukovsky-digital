import { useEffect } from "react";

/**
 * Плавное появление секций при прокрутке.
 * Навешивает класс `reveal` на прямые <section> внутри <main> и на футер,
 * затем через IntersectionObserver добавляет `is-visible`.
 * Полностью отключается при prefers-reduced-motion.
 */
export default function useScrollReveal(dep) {
  useEffect(() => {
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (reduce) return;

    const els = Array.from(
      document.querySelectorAll("main > section, .footer")
      // hero — первый экран: показываем сразу, без выезда/проявления,
      // иначе градиент «дёргается» при инициализации страницы
    ).filter((el) => !el.classList.contains("hero"));
    if (!els.length) return;

    // Сначала измеряем все секции. Не скрываем уже нарисованный первый экран.
    const belowFold = els.filter((el) => el.getBoundingClientRect().top >= window.innerHeight);
    if (!belowFold.length) return;
    document.documentElement.classList.add("reveal-ready");
    belowFold.forEach((el) => el.classList.add("reveal"));

    const io = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0, rootMargin: "0px 0px 20px 0px" }
    );

    belowFold.forEach((el) => io.observe(el));
    return () => {
      io.disconnect();
      belowFold.forEach((el) => el.classList.remove("reveal", "is-visible"));
      document.documentElement.classList.remove("reveal-ready");
    };
  }, [dep]);
}
