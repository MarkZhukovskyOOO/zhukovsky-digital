import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { REDIRECTS, ROUTES, SITE, publicPath } from "../seo-routes.js";
import { NOT_FOUND, PAGES, pageUrl } from "../src/seo.js";

// Снимок готового HTML в браузере с отключённым JS приложения.
// Разметку разбирает Chrome, независимо от порядка атрибутов и экранирования.
function inspectDocument() {
  const all = (selector) => Array.from(document.querySelectorAll(selector));
  const text = (el) => el?.innerText.trim().replace(/\s+/g, " ") || "";
  const headings = all("h1,h2,h3,h4,h5,h6");
  const images = all("img");
  return {
    main: text(document.querySelector("main")),
    h1: all("h1").length,
    headings: headings.map((el) => ({ level: Number(el.tagName[1]), name: text(el) })),
    titles: all("head title").map((el) => el.textContent.trim()),
    canonicals: all('head link[rel="canonical"]').map((el) => el.getAttribute("href")),
    metas: all("head meta").map((el) => [el.name || el.getAttribute("property"), el.content]),
    json: all('script[type="application/ld+json"]').map((el) => el.textContent),
    ids: all("[id]").map((el) => el.id),
    links: all("a").map((el) => el.getAttribute("href")),
    assets: [
      ...all("script[src],img").map((el) => el.getAttribute("src")),
      ...all("img[srcset]").flatMap((el) => el.srcset.split(",").map((part) => part.trim().split(/\s+/)[0])),
      ...all('link[rel~="stylesheet"],link[rel~="icon"],link[rel~="preload"],link[rel~="modulepreload"]')
        .map((el) => el.getAttribute("href")),
    ],
    // Пустой alt допустим для декоративных изображений и копий слайдов.
    missingAlt: images.filter((img) => !img.hasAttribute("alt")).map((img) => img.src),
    broken: images.filter((img) => img.complete && !img.naturalWidth).map((img) => img.src),
    visibleH1: Boolean(document.querySelector("main h1")?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })),
    reveal: document.documentElement.classList.contains("reveal-ready"),
  };
}

function checkHead(doc, route, page) {
  const url = pageUrl(route);
  assert.deepEqual(doc.titles, [page.title], "Неверный или повторяющийся title");
  assert.deepEqual(doc.canonicals, page === NOT_FOUND ? [] : [url], "Неверный canonical");
  const expected = {
    description: page.description,
    robots: page === NOT_FOUND ? "noindex, nofollow" : page.robots,
    "og:title": page.title,
    "og:description": page.description,
    "og:type": page.kind || "website",
    "og:url": page === NOT_FOUND ? undefined : url,
  };
  if (page.image) {
    assert.ok(page.image.image.startsWith(`${SITE}/og/`) && page.image.alt.trim(), "Неверное превью");
    Object.assign(expected, {
      "og:image": page.image.image,
      "og:image:alt": page.image.alt,
      "og:image:width": page.image.width,
      "og:image:height": page.image.height,
      "twitter:card": "summary_large_image",
      "twitter:title": page.title,
      "twitter:description": page.description,
      "twitter:image": page.image.image,
    });
  }
  for (const [name, value] of Object.entries(expected)) {
    const fields = doc.metas.filter(([key]) => key?.toLowerCase() === name).map(([, content]) => content);
    assert.deepEqual(fields, value == null ? [] : [value], `Неверный или повторяющийся meta ${name}`);
  }
}

function checkJsonLd(doc, route, page) {
  const nodes = doc.json.flatMap((source) => {
    const block = JSON.parse(source);
    assert.equal(block["@context"], "https://schema.org", "Неверный @context JSON-LD");
    return block["@graph"] || [block];
  });
  const find = (type) => nodes.find((item) => item["@type"] === type);
  assert.ok(find("Organization")?.name, "Не указана организация");
  if (page === NOT_FOUND) return;
  const url = pageUrl(route);
  const current = nodes.find((item) => item["@id"] === `${url}#webpage`);
  assert.ok(find("WebSite") && current?.["@type"] && current.url === url && current.name === page.title,
    "Нет описания сайта или страницы в JSON-LD");
  if (route !== "/") {
    const crumbs = find("BreadcrumbList")?.itemListElement;
    assert.ok(crumbs?.at(-1)?.item === url && crumbs.every((crumb, i) =>
      crumb.position === i + 1 && crumb.name && ROUTES.some((r) => pageUrl(r) === crumb.item)),
      "Проверьте хлебные крошки JSON-LD");
  }
  const faq = find("FAQPage");
  if (faq || page.faq) {
    assert.ok(faq?.mainEntity?.length && faq.mainEntity.every((q) =>
      q["@type"] === "Question" && q.name && q.acceptedAnswer?.["@type"] === "Answer" && q.acceptedAnswer.text),
      "Некорректная разметка FAQPage");
  }
}

function checkContent(doc, marker) {
  assert.ok(doc.main.includes(marker) && !doc.reveal, "Основной текст недоступен без JavaScript");
  assert.ok(doc.h1 === 1 && doc.visibleH1, "Нужен один видимый H1 в main");
  let previous = 0;
  for (const { level, name } of doc.headings) {
    assert.ok(name && level <= previous + 1, `Пустой заголовок или пропуск уровня H${level}: ${name}`);
    previous = level;
  }
  assert.deepEqual(doc.missingAlt, [], "У изображения отсутствует alt");
  assert.deepEqual(doc.broken, [], "Изображение не загружается");
}

function checkLinks(docs, dist) {
  const graph = new Map();
  const external = new Set();
  const assets = new Set();
  for (const [path, doc] of docs) {
    const targets = new Set();
    graph.set(path, targets);
    for (const href of doc.links) {
      assert.ok(href?.trim() && href !== "#", `${path}: пустая ссылка`);
      const url = new URL(href, SITE + path);
      if (url.protocol === "mailto:" || url.protocol === "tel:") {
        assert.ok(url.pathname, `${path}: пустой контакт ${href}`);
        continue;
      }
      assert.ok(["http:", "https:"].includes(url.protocol), `${path}: неверный адрес ${href}`);
      if (url.origin !== SITE) {
        assert.notEqual(url.hostname, new URL(SITE).hostname, `${path}: внутренняя ссылка без HTTPS ${href}`);
        external.add(url.href);
        continue;
      }
      const target = docs.get(url.pathname);
      if (!target && /\.[a-z0-9]+$/i.test(url.pathname) && !url.pathname.endsWith(".html")) {
        assets.add(url.pathname);
        continue;
      }
      assert.ok(target && url.pathname !== "/404.html", `${path}: битая или неканоническая ссылка ${href}`);
      if (url.hash) {
        assert.ok(target.ids.includes(decodeURIComponent(url.hash.slice(1))), `${path}: не найден якорь ${href}`);
      }
      targets.add(url.pathname);
    }
    assert.ok(targets.size, `${path}: нет внутренних ссылок`);
    for (const file of doc.assets) {
      assert.ok(file?.trim(), `${path}: нет адреса ресурса`);
      const url = new URL(file, SITE + path);
      if (url.origin === SITE) assets.add(url.pathname);
    }
  }
  for (const path of assets) {
    const file = statSync(join(dist, decodeURIComponent(path)), { throwIfNoEntry: false });
    assert.ok(file?.isFile() && file.size, `Не найден ресурс ${path}`);
  }
  // При добавлении новых адресов Set продолжает обход до исчерпания графа.
  const reachable = new Set(["/"]);
  for (const path of reachable) {
    for (const link of graph.get(path)) reachable.add(link);
  }
  for (const route of ROUTES) assert.ok(reachable.has(publicPath(route)), `С главной нет пути к ${route}`);
  console.log(`SEO: ${reachable.size} страниц доступны без JS, ${assets.size} ресурсов. Внешние ссылки для отдельной проверки:`, [...external]);
}

async function checkHostingFiles(dist) {
  const robots = await readFile(join(dist, "robots.txt"), "utf8");
  assert.match(robots, /^User-agent:\s*\*\s*$/im);
  assert.ok(robots.includes(`Sitemap: ${SITE}/sitemap.xml`), "Не указан sitemap в robots.txt");
  const general = robots.split(/(?=^User-agent:)/im).find((group) => /^User-agent:\s*\*\s*$/im.test(group));
  const blocked = [...general.matchAll(/^Disallow:[ \t]*([^#\s]+)/gim)].map((match) => match[1]);
  for (const route of ROUTES) {
    assert.ok(!blocked.some((prefix) => publicPath(route).startsWith(prefix)), `robots.txt запрещает обход ${route}`);
  }
  const rules = (await readFile(join(dist, "_redirects"), "utf8")).split(/\r?\n/).map((s) => s.trim().split(/\s+/));
  for (const [from, to] of Object.entries(REDIRECTS)) {
    assert.ok(ROUTES.some((route) => publicPath(route) === to), `Неизвестная цель редиректа: ${to}`);
    const fallback = await readFile(join(dist, from, "index.html"), "utf8");
    assert.ok(fallback.includes(`<meta http-equiv="refresh" content="0; url=${to}">`), `Нет HTML-редиректа для ${from}`);
    assert.ok(fallback.includes(`<link rel="canonical" href="${SITE}${to}">`), `Неверная цель canonical для ${from}`);
    for (const alias of [from, publicPath(from)]) {
      assert.deepEqual(rules.find(([path]) => path === alias), [alias, to, "301"], `Нет 301 для ${alias}`);
    }
  }
}

export async function checkStaticSeo({ browser, dist, port, markers }) {
  await checkHostingFiles(dist);
  const tab = await browser.newPage();
  await tab.setJavaScriptEnabled(false);
  await tab.setCacheEnabled(false);
  const docs = new Map();
  const seen = new Map();
  for (const route of [...ROUTES, "/404.html"]) {
    const path = publicPath(route);
    const page = route === "/404.html" ? NOT_FOUND : PAGES[route];
    try {
      const response = await tab.goto(`http://127.0.0.1:${port}${path}`);
      assert.equal(response?.status(), 200, "Не удалось загрузить HTML");
      const doc = await tab.evaluate(inspectDocument);
      checkHead(doc, route, page);
      checkContent(doc, page === NOT_FOUND ? "Такой страницы нет" : markers[route]);
      checkJsonLd(doc, route, page);
      for (const [key, value] of Object.entries({ title: page.title, description: page.description, main: doc.main })) {
        const id = key + ":" + value.trim().toLowerCase();
        assert.ok(value && !seen.has(id), `Пустой ${key} или дубль ${seen.get(id)}`);
        seen.set(id, path);
      }
      if (page.image) doc.assets.push(page.image.image);
      docs.set(path, doc);
    } catch (error) {
      throw new Error(`SEO ${path}: ${error.message}`, { cause: error });
    }
  }
  await tab.close();
  checkLinks(docs, dist);
}
