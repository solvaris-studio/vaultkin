#!/usr/bin/env node
/**
 * Builds the static Vaultkin website from site/ into .artifacts/site/
 * (or the folder given as the first argument).
 *
 * - index pages come from site/pages/<lang>/index.html;
 * - privacy.html and changelog.html are generated from docs/PRIVACY.md and
 *   CHANGELOG.md, so the site never drifts from them;
 * - pictures are copied from store-assets/ at build time (no copies in site/).
 *
 * No scripts, external fonts, CDNs, analytics or cookies: every page is plain
 * HTML + one local stylesheet, under a strict CSP.
 */
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = join(ROOT, "site");
export const LANGS = ["en", "he"];

export const CSP =
  "default-src 'none'; img-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'";

const STRINGS = {
  en: {
    dir: "ltr",
    home: "Home",
    privacy: "Privacy",
    changelog: "Changelog",
    other: "עברית",
    skip: "Skip to content",
    soon: "Coming soon",
    storesIntro: "The extension is not in the browser stores yet:",
    footer: "Vaultkin is free software under the GPL-3.0 license.",
    titles: {
      index: "Vaultkin: a local password manager",
      privacy: "Privacy policy",
      changelog: "Changelog",
    },
    englishOnly: "",
  },
  he: {
    dir: "rtl",
    home: "בית",
    privacy: "פרטיות",
    changelog: "יומן שינויים",
    other: "English",
    skip: "דילוג לתוכן",
    soon: "בקרוב",
    storesIntro: "התוסף עדיין לא נמצא בחנויות של הדפדפנים:",
    footer: "Vaultkin הוא תוכנה חופשית ברישיון GPL-3.0.",
    titles: {
      index: "Vaultkin: מנהל סיסמאות מקומי",
      privacy: "מדיניות פרטיות",
      changelog: "יומן שינויים",
    },
    englishOnly: "המסמך הזה קיים כרגע באנגלית בלבד. הנוסח המחייב הוא הנוסח האנגלי.",
  },
};

const esc = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Inline markdown: code, bold, links. Input is raw text; output is HTML. */
function inline(text, repo) {
  const codes = [];
  const src = text.replace(/`([^`]+)`/g, (_, c) => `\uE000${codes.push(c) - 1}\uE000`);
  return [src]
    .map((p) => {
      let h = esc(p);
      h = h.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
      h = h.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?![*\w])/g, "$1<em>$2</em>");
      h = h.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
        let url = href.replace(/&amp;/g, "&");
        if (/(^|\/)CHANGELOG\.md$/.test(url)) url = "changelog.html";
        else if (/(^|\/)PRIVACY\.md$/.test(url)) url = "privacy.html";
        else if (!/^https?:\/\//.test(url))
          url = `${repo}/blob/master/${url.replace(/^(\.\.\/)+/, "")}`;
        return `<a href="${esc(url)}">${label}</a>`;
      });
      return h.replace(/\uE000(\d+)\uE000/g, (_, n) => `<code>${esc(codes[Number(n)])}</code>`);
    })
    .join("");
}

/** Small markdown subset used by PRIVACY.md and CHANGELOG.md. */
export function markdown(md, repo) {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      out.push("<hr />");
      i++;
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      const level = Math.min(h[1].length + 1, 6); // page <h1> is the title
      out.push(`<h${level}>${inline(h[2], repo)}</h${level}>`);
      i++;
      continue;
    }
    if (/^\s*\|/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = (r) =>
        r
          .trim()
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((c) => c.trim());
      const head = cells(rows[0]);
      const body = rows.slice(2).map(cells);
      out.push(
        `<table><thead><tr>${head.map((c) => `<th scope="col">${inline(c, repo)}</th>`).join("")}</tr></thead><tbody>` +
          body
            .map((r) => `<tr>${r.map((c) => `<td>${inline(c, repo)}</td>`).join("")}</tr>`)
            .join("") +
          "</tbody></table>",
      );
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (
        i < lines.length &&
        (/^\s*[-*]\s+/.test(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length))
      ) {
        if (/^\s*[-*]\s+/.test(lines[i])) items.push(lines[i].replace(/^\s*[-*]\s+/, ""));
        else items[items.length - 1] += " " + lines[i].trim();
        i++;
      }
      out.push(`<ul>${items.map((t) => `<li>${inline(t, repo)}</li>`).join("")}</ul>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*\||\s*[-*]\s+)/.test(lines[i]))
      para.push(lines[i++].trim());
    out.push(`<p>${inline(para.join(" "), repo)}</p>`);
  }
  return out.join("\n");
}

function layout({ lang, page, title, body, cfg }) {
  const s = STRINGS[lang];
  const root = lang === "en" ? "" : "../";
  const self = lang === "en" ? "" : "he/";
  const otherHref = lang === "en" ? `he/${page}.html` : `../${page}.html`;
  const otherLang = lang === "en" ? "he" : "en";
  return `<!doctype html>
<html lang="${lang}" dir="${s.dir}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="${CSP}" />
<meta name="referrer" content="no-referrer" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(STRINGS[lang].titles.index)}" />
<link rel="stylesheet" href="${root}style.css" />
<link rel="icon" href="${root}assets/logo.svg" type="image/svg+xml" />
<link rel="alternate" hreflang="${otherLang}" href="${otherHref}" />
</head>
<body>
<a class="skip" href="#main">${s.skip}</a>
<header class="top">
  <a class="brand" href="${root}${self}index.html">Vaultkin</a>
  <nav aria-label="${s.home}">
    <a href="${root}${self}index.html">${s.home}</a>
    <a href="${root}${self}privacy.html">${s.privacy}</a>
    <a href="${root}${self}changelog.html">${s.changelog}</a>
    <a href="${otherHref}" hreflang="${otherLang}" lang="${otherLang}">${s.other}</a>
  </nav>
</header>
<main id="main">
${body}
</main>
<footer class="bottom">
  <p>${s.footer} <a href="${cfg.repo}">GitHub</a></p>
</footer>
</body>
</html>
`;
}

function renderIndex(lang, cfg) {
  const s = STRINGS[lang];
  const root = lang === "en" ? "" : "../";
  const live = cfg.stores.filter((x) => x.url);
  const soon = cfg.stores.filter((x) => !x.url);
  let stores = "";
  if (live.length)
    stores += `<ul class="stores">${live.map((x) => `<li><a class="btn btn-primary" href="${esc(x.url)}">${esc(x.name)}</a></li>`).join("")}</ul>`;
  if (soon.length)
    stores += `<p class="soon">${s.storesIntro} ${soon.map((x) => esc(x.name)).join(", ")}. ${s.soon}.</p>`;
  const shots = cfg.screenshots
    .map(
      (x) =>
        `<figure><img src="${root}assets/screenshots/${lang}/${x.file}" alt="${esc(x[lang])}" width="1280" height="800" loading="lazy" /><figcaption>${esc(x[lang])}</figcaption></figure>`,
    )
    .join("");
  const donate = `<ul class="donate">${cfg.donate.map((d) => `<li><a class="btn" href="${esc(d.url)}">${esc(d.name)}</a></li>`).join("")}</ul>`;
  return readFileSync(join(SITE, "pages", lang, "index.html"), "utf8")
    .replaceAll("{{root}}", root)
    .replaceAll("{{releases}}", esc(cfg.releases))
    .replaceAll("{{repo}}", esc(cfg.repo))
    .replaceAll("{{solvaris}}", esc(cfg.solvaris))
    .replaceAll("{{stores}}", stores)
    .replaceAll("{{screenshots}}", shots)
    .replaceAll("{{donate}}", donate);
}

function renderDoc(lang, cfg, source) {
  const s = STRINGS[lang];
  let md = readFileSync(join(ROOT, source), "utf8");
  md = md
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/^#\s+.*\n/, ""); // the page supplies its own <h1>
  const note = s.englishOnly ? `<p class="lang-note">${s.englishOnly}</p>\n` : "";
  const docAttrs = lang === "en" ? "" : ' lang="en" dir="ltr"';
  return { note, html: `<div class="doc"${docAttrs}>\n${markdown(md, cfg.repo)}\n</div>` };
}

export function buildSite(outDir = join(ROOT, ".artifacts", "site")) {
  const cfg = JSON.parse(readFileSync(join(SITE, "site.json"), "utf8"));
  if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
  mkdirSync(join(outDir, "assets"), { recursive: true });
  copyFileSync(join(SITE, "style.css"), join(outDir, "style.css"));
  copyFileSync(join(ROOT, "store-assets", "logo", "logo.svg"), join(outDir, "assets", "logo.svg"));
  // GitHub Pages: serve files as they are (no Jekyll processing).
  writeFileSync(join(outDir, ".nojekyll"), "");

  for (const lang of LANGS) {
    const dir = lang === "en" ? outDir : join(outDir, lang);
    mkdirSync(dir, { recursive: true });
    const shotDir = join(outDir, "assets", "screenshots", lang);
    mkdirSync(shotDir, { recursive: true });
    for (const x of cfg.screenshots)
      copyFileSync(join(ROOT, "store-assets", "screenshots", lang, x.file), join(shotDir, x.file));

    const t = STRINGS[lang].titles;
    writeFileSync(
      join(dir, "index.html"),
      layout({ lang, page: "index", title: t.index, body: renderIndex(lang, cfg), cfg }),
    );
    for (const [page, source] of [
      ["privacy", "docs/PRIVACY.md"],
      ["changelog", "CHANGELOG.md"],
    ]) {
      const { note, html } = renderDoc(lang, cfg, source);
      const body = `<h1>${esc(t[page])}</h1>\n${note}${html}`;
      writeFileSync(
        join(dir, `${page}.html`),
        layout({ lang, page, title: `${t[page]} | Vaultkin`, body, cfg }),
      );
    }
  }
  return outDir;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = buildSite(process.argv[2] ? resolve(process.argv[2]) : undefined);
  console.log(`Site built in ${out}`);
}
