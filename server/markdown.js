import { marked } from "marked";
import sanitizeHtml from "sanitize-html";

marked.setOptions({
  gfm: true,
  breaks: true,
});

const TURKISH_MAP = {
  ğ: "g",
  Ğ: "g",
  ü: "u",
  Ü: "u",
  ş: "s",
  Ş: "s",
  ı: "i",
  İ: "i",
  ö: "o",
  Ö: "o",
  ç: "c",
  Ç: "c",
};

export function slugifyTitle(title) {
  const transliterated = title
    .split("")
    .map((ch) => TURKISH_MAP[ch] ?? ch)
    .join("");
  const base = transliterated
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  return base || "entry";
}

export function parseTags(raw) {
  if (!raw) return [];
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
    ? raw.split(",")
    : [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const cleaned = String(item || "")
      .trim()
      .replace(/^#+/, "")
      .toLowerCase()
      .replace(/[^a-z0-9ğüşıöç_-]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 28);
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
    if (out.length >= 8) break;
  }
  return out;
}

export function normalizeMarkdown(raw) {
  if (typeof raw !== "string") {
    throw new Error("Markdown content must be text.");
  }
  return raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
}

export function extractTitle(markdown) {
  const lines = markdown.split("\n");
  const firstNonEmpty = lines.find((line) => line.trim().length > 0);
  if (!firstNonEmpty) {
    throw new Error("Markdown content cannot be empty.");
  }
  const match = firstNonEmpty.match(/^#\s+(.+?)(?:\s+#+)?$/);
  if (!match) {
    throw new Error(
      "The first non-empty line must be a Markdown H1 such as '# Title'."
    );
  }
  const title = match[1].trim();
  if (!title) {
    throw new Error("The H1 heading cannot be empty.");
  }
  return title.slice(0, 300);
}

export function stripLeadingH1(markdown) {
  const lines = markdown.split("\n");
  const idx = lines.findIndex((line) => line.trim().length > 0);
  if (idx === -1) return "";
  if (/^#\s+/.test(lines[idx])) {
    return lines.slice(idx + 1).join("\n").trim();
  }
  return markdown;
}

export function buildPreview(markdown, maxLen = 190) {
  const body = stripLeadingH1(markdown);
  const plain = body
    .replace(/```[\s\S]*?```/g, " [code] ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^[>*+-]\s+/gm, "")
    .replace(/[*_~|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= maxLen) return plain;
  return `${plain.slice(0, maxLen).trimEnd()}…`;
}

export function computeReadingMeta(markdown) {
  const words = markdown.trim() ? markdown.trim().split(/\s+/).length : 0;
  const readingMinutes = Math.max(1, Math.ceil(words / 210));
  return { words, readingMinutes };
}

export function renderSafeHtml(markdown) {
  const bodyWithoutTitle = stripLeadingH1(markdown);
  const rawHtml = marked.parse(bodyWithoutTitle || markdown, { async: false });
  return sanitizeHtml(String(rawHtml), {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat([
      "img",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "del",
      "s",
      "input",
      "pre",
      "code",
      "table",
      "thead",
      "tbody",
      "tr",
      "th",
      "td",
      "details",
      "summary",
      "kbd",
      "mark",
    ]),
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      img: ["src", "alt", "title", "width", "height", "loading"],
      a: ["href", "name", "target", "rel"],
      code: ["class"],
      pre: ["class"],
      input: ["type", "checked", "disabled"],
      th: ["align"],
      td: ["align"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", {
        rel: "noopener noreferrer",
        target: "_blank",
      }),
    },
  });
}
