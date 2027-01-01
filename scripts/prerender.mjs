import { createReadStream, existsSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { REDIRECTS, ROUTES, SITE, SITEMAP_ROUTES, publicPath, sitemapXml } from "../seo-routes.js";
import { PAGES } from "../src/seo.js";
import { checkStaticSeo } from "./check-static-seo.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
const chromeCache = join(root, ".cache", "chrome");

const MARKERS = {
  "/": "Мы решаем digital-задачи медицинских сетей",
  "/services": "Мобильные приложения для медицинского бизнеса",
  "/services/web-development": "Разработка сайтов и интернет-магазинов для бизнеса",
  "/services/personal-accounts": "Разработка личных кабинетов и клиентских сервисов",
  "/services/product-audit": "Аудит сайтов и мобильных приложений",
  "/services/support": "Поддержка и развитие сайтов и приложений",
  "/services/ux-ui": "UX/UI-дизайн сайтов, приложений и цифровых сервисов",
  "/company": "студия заказной разработки",
  "/industries/pharmacy": "Собственный сайт и приложение для вашей аптечной сети",
  "/cases": "Продукты, которые создают ценность для бизнеса",
  "/case/adonis": "Адонис — запуск онлайн-направления аптечной сети",
  "/case/olymp-clinic": "Olymp Clinic — новая версия сайта на 1С-Битрикс",
  "/case/narodnaya": "Аптека Народная — сайт аптечной сети",
  "/policy": "Оператор персональных данных",
  "/consent": "Я предоставляю ИП Жуковскому Марку Дмитриевичу",
};

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

function systemChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  return candidates.find((path) => existsSync(path)) || null;
}

async function resolveChrome() {
  const existing = systemChrome();
  if (existing) return existing;

  const {
    install,
    Browser,
    resolveBuildId,
    detectBrowserPlatform,
    computeExecutablePath,
  } = await import("@puppeteer/browsers");
  const platform = detectBrowserPlatform();
  if (!platform) throw new Error("Не удалось определить платформу для установки Chrome.");
  const buildId = await resolveBuildId(Browser.CHROME, platform, "stable");
  const executablePath = computeExecutablePath({
    browser: Browser.CHROME,
    buildId,
    cacheDir: chromeCache,
  });
  if (!existsSync(executablePath)) {
    console.log("Chrome не найден в системе, скачиваю его для сборки…");
    await install({ browser: Browser.CHROME, buildId, cacheDir: chromeCache });
  }
  if (!existsSync(executablePath)) {
    throw new Error("Chrome не установился. Задайте путь в CHROME_PATH.");
  }
  return executablePath;
}

function startServer() {
  const server = createServer((req, res) => {
    let pathname = "/";
    try {
      pathname = decodeURIComponent((req.url || "/").split("?")[0]);
    } catch {
      res.writeHead(400);
      res.end();
      return;
    }
    let file = join(dist, pathname);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (!existsSync(file) || !statSync(file).isFile()) file = join(dist, "index.html");
    res.writeHead(200, {
      "Content-Type": types[extname(file)] || "application/octet-stream",
    });
    createReadStream(file).pipe(res);
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, port: server.address().port });
    });
  });
}

function assertSitemap(xml) {
  if (xml.includes("<lastmod>")) throw new Error("В sitemap не должно быть lastmod");
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  const expected = SITEMAP_ROUTES.map((route) => `${SITE}${publicPath(route)}`);
  if (locs.length !== expected.length || expected.some((loc, index) => locs[index] !== loc)) {
    throw new Error(`Sitemap не совпал с реестром: ${locs.length} адресов`);
  }
  const closed = new Set([
    `${SITE}/policy`,
    `${SITE}/policy/`,
    `${SITE}/consent`,
    `${SITE}/consent/`,
    `${SITE}/case/olymp`,
    `${SITE}/case/olymp/`,
  ]);
  if (locs.some((loc) => closed.has(loc) || loc.includes("?"))) {
    throw new Error("В sitemap попала закрытая или неканоническая страница");
  }
}

function routeFile(route) {
  return route === "/" ? join(dist, "index.html") : join(dist, route, "index.html");
}

// Статический хостинг может игнорировать _redirects для адресов со слешем.
// Сохраняем метки перехода в браузере, без JS достаточно мгновенного refresh.
async function writeRedirect(from, to) {
  if (ROUTES.includes(from) || !ROUTES.some((route) => publicPath(route) === to)) {
    throw new Error(`Некорректный редирект ${from} → ${to}`);
  }
  const file = routeFile(from);
  await mkdir(join(file, ".."), { recursive: true });
  await writeFile(file, `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Страница переехала — Zhukovsky Digital</title>
  <link rel="canonical" href="${SITE}${to}">
  <script>location.replace(${JSON.stringify(to)} + location.search + location.hash)</script>
  <meta http-equiv="refresh" content="0; url=${to}">
</head>
<body><a href="${to}">Открыть страницу по новому адресу</a></body>
</html>
`);
}

async function capture(page, port, route) {
  const response = await page.goto(`http://127.0.0.1:${port}${publicPath(route)}`, {
    waitUntil: "networkidle0",
    timeout: 30000,
  });
  if (!response) throw new Error(`Нет ответа для ${route}`);
  await page.waitForSelector("h1");
  const marker = MARKERS[route];
  if (marker) {
    await page.waitForFunction(
      (text) => document.body.innerText.includes(text),
      { timeout: 10000 },
      marker,
    );
  }
  await page.evaluate(() => {
    document.documentElement.classList.remove("reveal-ready");
    document.querySelectorAll(".reveal, .is-visible, .is-ready, .is-live").forEach((el) => {
      el.classList.remove("reveal", "is-visible", "is-ready", "is-live");
    });
    /* Стили анимации из эффектов не должны попадать в HTML: при гидратации
       первый рендер их ещё не ставит. Длительность из JSX сохраняем. */
    const effectProps = ["width", "margin-left", "transform", "z-index", "--shift", "--slot", "--sc", "--sy"];
    document.querySelectorAll(".mockup [style], .carousel [style]").forEach((el) => {
      effectProps.forEach((prop) => el.style.removeProperty(prop));
      if (!el.getAttribute("style")?.trim()) el.removeAttribute("style");
    });
    /* Портал меню появляется после монтирования. В снимке его быть не должно,
       иначе первый рендер (null) не совпадёт с HTML. */
    document.querySelectorAll("body > .mmenu").forEach((el) => el.remove());
  });
  return page.content();
}

async function main() {
  if (!existsSync(join(dist, "index.html"))) {
    throw new Error("Сначала нужен dist/index.html — запустите vite build.");
  }
  for (const route of ROUTES) {
    if (!PAGES[route] || !MARKERS[route]) throw new Error(`Маршрут ${route} не описан в реестре метаданных`);
  }

  const chrome = await resolveChrome();
  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath: chrome,
      headless: true,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
  } catch (error) {
    throw new Error(`Chrome не запустился (${chrome}): ${error.message}`);
  }

  const { server, port } = await startServer();
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await page.emulateMediaFeatures([
      { name: "prefers-reduced-motion", value: "reduce" },
    ]);

    const htmlByRoute = new Map();
    for (const route of ROUTES) {
      htmlByRoute.set(route, await capture(page, port, route));
      console.log(`prerender ${route}`);
    }

    await page.goto(`http://127.0.0.1:${port}/__missing_page__`, {
      waitUntil: "networkidle0",
      timeout: 30000,
    });
    await page.waitForFunction(
      () => document.body.innerText.includes("Такой страницы нет"),
      { timeout: 10000 },
    );
    const notFound = await page.content();

    for (const [route, html] of htmlByRoute) {
      const file = routeFile(route);
      await mkdir(join(file, ".."), { recursive: true });
      await writeFile(file, html);
    }
    await writeFile(join(dist, "404.html"), notFound);

    for (const route of ROUTES) {
      const file = routeFile(route);
      if (!existsSync(file)) throw new Error(`Не создан HTML для ${route}`);
    }
    if (!existsSync(join(dist, "404.html"))) throw new Error("Не создан 404.html");

    const xml = sitemapXml();
    assertSitemap(xml);
    await writeFile(join(dist, "sitemap.xml"), xml);
    await writeFile(join(root, "public", "sitemap.xml"), xml);
    console.log(`sitemap ${SITEMAP_ROUTES.length}`);

    for (const [from, to] of Object.entries(REDIRECTS)) {
      await writeRedirect(from, to);
      console.log(`redirect ${from} -> ${to} (301 в _redirects и server.js, HTML для статического хостинга)`);
    }
    await checkStaticSeo({ browser, dist, port, markers: MARKERS });
  } finally {
    await browser.close();
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
