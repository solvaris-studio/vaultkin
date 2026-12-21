// @vitest-environment node
/**
 * The static website (site/ → scripts/build-site.mjs): every page exists in
 * English and Hebrew, internal links resolve, privacy and changelog match their
 * sources, and nothing is loaded from another origin.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
// @ts-expect-error -- plain .mjs build script, no type declarations
import { buildSite, CSP } from "../../scripts/build-site.mjs";

const ROOT = resolve(__dirname, "..", "..");
let out = "";

function htmlFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return htmlFiles(p);
    return p.endsWith(".html") ? [p] : [];
  });
}

/** Visible text of an HTML fragment, whitespace-collapsed. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

/** Letters and digits only, so markup characters do not count. */
const words = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, "");

/** Words of a markdown source, without markup, to compare with the page. */
const mdWords = (md: string) =>
  text(
    md
      .replace(/^\uFEFF/, "")
      .replace(/\r\n/g, "\n")
      .replace(/^#.*\n/, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[`*#|]/g, " ")
      .replace(/^\s*-{3,}.*$/gm, " ")
      .replace(/^\s*[-*]\s+/gm, " ")
      .replace(/-{3,}/g, " ")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;"),
  );

beforeAll(() => {
  out = mkdtempSync(join(tmpdir(), "vaultkin-site-"));
  buildSite(out);
});
afterAll(() => rmSync(out, { recursive: true, force: true }));

describe("website", () => {
  const pages = ["index.html", "privacy.html", "changelog.html"];

  it("has every page in English and Hebrew", () => {
    for (const p of pages) {
      expect(existsSync(join(out, p)), p).toBe(true);
      expect(existsSync(join(out, "he", p)), `he/${p}`).toBe(true);
      expect(readFileSync(join(out, p), "utf8")).toContain('<html lang="en" dir="ltr">');
      expect(readFileSync(join(out, "he", p), "utf8")).toContain('<html lang="he" dir="rtl">');
    }
  });

  it("resolves every internal link and image", () => {
    for (const file of htmlFiles(out)) {
      const html = readFileSync(file, "utf8");
      for (const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
        const url = m[1].replace(/&amp;/g, "&");
        if (/^(https?:|mailto:)/.test(url) || url.startsWith("#")) continue;
        const target = resolve(dirname(file), url.split("#")[0]);
        expect(existsSync(target), `${file} -> ${url}`).toBe(true);
      }
    }
  });

  it("loads nothing from another origin and runs no scripts", () => {
    for (const file of htmlFiles(out)) {
      const html = readFileSync(file, "utf8");
      expect(html).not.toMatch(/<script|<iframe|<object|<embed|<form/i);
      expect(html).not.toMatch(/\son[a-z]+=/i);
      expect(html).not.toMatch(/\bsrc="(https?:)?\/\//);
      expect(html).not.toMatch(/<link[^>]+href="(https?:)?\/\//);
      expect(html).toContain(CSP);
    }
    const css = readFileSync(join(out, "style.css"), "utf8");
    expect(css).not.toMatch(/@import|url\(/);
  });

  it("builds privacy and changelog from their sources", () => {
    for (const [page, src] of [
      ["privacy.html", "docs/PRIVACY.md"],
      ["changelog.html", "CHANGELOG.md"],
    ]) {
      const want = mdWords(readFileSync(join(ROOT, src), "utf8"));
      for (const dir of [out, join(out, "he")]) {
        const html = readFileSync(join(dir, page), "utf8");
        const doc = /<div class="doc"[^>]*>([\s\S]*?)<\/div>\s*<\/main>/.exec(html);
        expect(doc, `${dir}/${page}`).not.toBeNull();
        expect(words(text(doc![1]))).toBe(words(want));
      }
    }
  });

  it("uses the store pictures without committing copies", () => {
    expect(existsSync(join(ROOT, "site", "assets"))).toBe(false);
    for (const lang of ["en", "he"])
      expect(readdirSync(join(out, "assets", "screenshots", lang)).length).toBeGreaterThan(0);
  });
});
