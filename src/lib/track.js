import { NOT_FOUND, PAGES, normalizePath, publicPath } from "../seo.js";

export const YM_COUNTER_ID = 113805957;
const ANALYTICS_KEY = "zd-analytics";
const SOURCE_KEY = "zd-attribution";
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];
const SLUGS = {
  "/services": "mobile",
  "/services/web-development": "web-development",
  "/services/personal-accounts": "personal-accounts",
  "/services/product-audit": "product-audit",
  "/services/support": "support",
  "/services/ux-ui": "ux-ui",
  "/industries/pharmacy": "pharmacy",
};

export function serviceSlugFromPath(path) {
  return SLUGS[normalizePath(path)] || "";
}

function pagePath(path) {
  const key = normalizePath(path);
  return Object.hasOwn(PAGES, key) ? key : "/404";
}

let choice;
let source;
let currentPage;
let viewedPricing = false;
let loaderInstalled = false;

export function analyticsChoice() {
  if (choice !== undefined) return choice;
  try {
    const value = localStorage.getItem(ANALYTICS_KEY);
    return value === "granted" || value === "denied" ? value : "";
  } catch {
    return "";
  }
}

function saveChoice(value) {
  choice = value;
  try {
    localStorage.setItem(ANALYTICS_KEY, value);
  } catch { /* Выбор действует в памяти страницы. */ }
}

// Разрешённые метки первой страницы с согласием. Произвольные параметры,
// фрагменты URL, контактные данные и содержимое формы в цели не передаются.
function campaign(values) {
  const result = {};
  for (const key of UTM_KEYS) {
    const value = values[key];
    if (typeof value === "string" && /^[\p{L}\p{N} ._+~-]{1,100}$/u.test(value) &&
        !/(?:\d[ .-]*){10,}/.test(value)) result[key] = value;
  }
  return result;
}

function attribution() {
  if (source) return source;
  try {
    const saved = JSON.parse(sessionStorage.getItem(SOURCE_KEY));
    if (saved && saved.landing_page === pagePath(saved.landing_page)) {
      source = { landing_page: saved.landing_page, ...campaign(saved) };
    }
  } catch { /* Хранилище заблокировано или повреждено. */ }
  if (!source) {
    source = {
      landing_page: pagePath(location.pathname),
      ...campaign(Object.fromEntries(new URLSearchParams(location.search))),
    };
    try { sessionStorage.setItem(SOURCE_KEY, JSON.stringify(source)); } catch { /* только в памяти */ }
  }
  return source;
}

function startCounter() {
  if (location.hostname !== "zhukovsky-digital.com" || navigator.webdriver === true || window.__YM_ID) return;
  if (!loaderInstalled) {
    loaderInstalled = true;
    window.ym ||= function () { (window.ym.a ||= []).push(arguments); };
    window.ym.l = Date.now();
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://mc.yandex.ru/metrika/tag.js?id=${YM_COUNTER_ID}`;
    document.head.appendChild(script);
  }
  window.__YM_ID = YM_COUNTER_ID;
  window.ym(YM_COUNTER_ID, "init", { defer: true, trackLinks: false, webvisor: false, clickmap: false });
}

function stopCounter() {
  currentPage = null;
  source = null;
  try { sessionStorage.removeItem(SOURCE_KEY); } catch { /* только в памяти */ }
  if (window.__YM_ID) {
    window.__YM_ID = "";
    window.ym?.(YM_COUNTER_ID, "destruct");
  }
}

export function allowAnalytics(pathname) {
  saveChoice("granted");
  trackNavigation(pathname);
}

export function denyAnalytics() {
  saveChoice("denied");
  stopCounter();
}

export function track(name, params = {}, { goal = true } = {}) {
  if (analyticsChoice() !== "granted") return;
  const path = pagePath(location.pathname);
  const details = { ...attribution(), page_path: path, service_slug: serviceSlugFromPath(path), ...params };
  window.dataLayer ||= [];
  window.dataLayer.push({ event: name, ...details });
  if (goal && window.__YM_ID) window.ym?.(YM_COUNTER_ID, "reachGoal", name, details);
}

function pricingVisible() {
  if (viewedPricing || analyticsChoice() !== "granted") return;
  viewedPricing = true;
  track("pricing_view");
}

function trackNavigation(pathname) {
  if (analyticsChoice() !== "granted") return;
  const path = pagePath(pathname);
  if (currentPage === path) return;
  currentPage = path;
  viewedPricing = false;
  startCounter();
  const url = new URL(publicPath(path), location.origin);
  const tags = campaign(Object.fromEntries(new URLSearchParams(location.search)));
  for (const [key, value] of Object.entries(tags)) url.searchParams.set(key, value);
  if (window.__YM_ID) {
    window.ym(YM_COUNTER_ID, "hit", url.href, { title: (PAGES[path] || NOT_FOUND).title });
  }
  track("page_view", {}, { goal: false });
  if (path.startsWith("/case/")) track("case_view", { case_slug: path.slice(6) });
  if (serviceSlugFromPath(path)) track("service_view");
  const rect = document.querySelector("#pricing, .svc-pricing")?.getBoundingClientRect();
  if (rect && rect.top < innerHeight && rect.bottom > 0) pricingVisible();
}

function contactClick(event) {
  const link = event.target.closest?.("a[href]");
  if (!link) return;
  const goal = link.protocol === "tel:" ? "phone_click"
    : link.protocol === "mailto:" ? "email_click"
    : link.hostname === "t.me" ? "telegram_click" : "";
  if (!goal) return;
  const place = link.dataset.place || (link.closest(".mmenu") ? "menu" : "content");
  track(goal, { place });
}

// Один обработчик охватывает также порталы меню и формы.
export function observeAnalytics(pathname) {
  const sync = (e) => {
    if (e.key !== ANALYTICS_KEY && e.key !== null) return;
    choice = undefined;
    if (analyticsChoice() === "granted") trackNavigation(pathname);
    else stopCounter();
  };
  trackNavigation(pathname);
  window.addEventListener("storage", sync);
  document.addEventListener("click", contactClick, true);
  const section = document.querySelector("#pricing, .svc-pricing");
  let observer;
  if (section) {
    observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && pagePath(pathname) === currentPage) pricingVisible();
    });
    observer.observe(section);
  }
  return () => {
    observer?.disconnect();
    window.removeEventListener("storage", sync);
    document.removeEventListener("click", contactClick, true);
  };
}
