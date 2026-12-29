import { useMemo, useState } from "react";
import { marked } from "marked";
import {
  FileUp,
  Keyboard,
  Lock,
  Maximize2,
  Minimize2,
  Globe,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { useText } from "../lib/i18n";
import { soundEngine } from "../lib/soundEngine";
import type { ContentDetail, ContentPlural, Language } from "../lib/types";

interface Props {
  open: boolean;
  onClose: () => void;
  lang: Language;
  initialPlural: ContentPlural;
  editing?: ContentDetail | null;
  onSaved: (plural: ContentPlural, slug: string) => void;
}

function clientSlugify(title: string) {
  const map: Record<string, string> = { ğ: "g", Ğ: "g", ü: "u", Ü: "u", ş: "s", Ş: "s", ı: "i", İ: "i", ö: "o", Ö: "o", ç: "c", Ç: "c" };
  return (
    title
      .split("")
      .map((c) => map[c] ?? c)
      .join("")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "entry"
  );
}

export function EditorModal({ open, onClose, lang, initialPlural, editing, onSaved }: Props) {
  const t = useText(lang);
  const [plural, setPlural] = useState<ContentPlural>(
    editing ? (`${editing.type}s` as ContentPlural) : initialPlural
  );
  const [tab, setTab] = useState<"write" | "upload">("write");
  const [markdown, setMarkdown] = useState(
    editing?.markdown ||
      (lang === "tr"
        ? "# Yeni Fikir\n\nBuraya düşüncelerini yazabilirsin. Bu içerik **AES-256-GCM** ile şifrelenip saklanır.\n\n## Alt Başlık\n\n- İlk madde\n- İkinci madde"
        : "# New Idea\n\nWrite your thoughts here. Everything is encrypted at rest with **AES-256-GCM**.\n\n## Highlights\n\n- First point\n- Second point")
  );
  const [file, setFile] = useState<File | null>(null);
  const [visibility, setVisibility] = useState<"public" | "private">(
    editing?.visibility || "public"
  );
  const [tagsInput, setTagsInput] = useState(
    (editing?.tags || []).join(", ")
  );
  const [zen, setZen] = useState(false);
  const [typeAudio, setTypeAudio] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewHtml = useMemo(() => {
    try {
      return String(marked.parse(markdown || "", { gfm: true, breaks: true, async: false }));
    } catch {
      return "";
    }
  }, [markdown]);

  const liveHeading = useMemo(() => {
    const first = markdown.split("\n").find((l) => l.trim().length > 0) || "";
    const m = first.match(/^#\s+(.+)$/);
    return m ? m[1].trim() : null;
  }, [markdown]);

  const previewSlug = useMemo(() => {
    if (!liveHeading) return null;
    if (editing && liveHeading.trim() === editing.title.trim()) {
      return editing.slug;
    }
    return clientSlugify(liveHeading);
  }, [liveHeading, editing]);

  const words = useMemo(() => {
    const trimmed = markdown.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [markdown]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const payload =
        tab === "upload" && file
          ? { file, visibility, tags: tagsInput }
          : { markdown, visibility, tags: tagsInput };
      const res = editing
        ? await api.updateContent(plural, editing.slug, payload)
        : await api.createContent(plural, payload);
      soundEngine.playChime();
      onSaved(plural, res.slug);
      onClose();
    } catch (err: any) {
      setError(err.message || "Could not save content.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`modal-backdrop ${zen ? "is-zen" : ""}`} onClick={zen ? undefined : onClose}>
      <form
        className={`editor-modal ${zen ? "is-zen" : ""}`}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="editor-topbar">
          <div className="editor-topbar-left">
            <strong>
              {editing ? t.edit : t.newEntryBtn}
            </strong>
            {!editing && (
              <div className="segmented-sm">
                {(["posts", "notes", "projects"] as ContentPlural[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={plural === p ? "is-active" : ""}
                    onClick={() => setPlural(p)}
                  >
                    {p === "posts" ? t.posts : p === "notes" ? t.notes : t.projects}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="editor-topbar-right">
            <button
              type="button"
              className={`chip-toggle ${typeAudio ? "is-active" : ""}`}
              onClick={() => setTypeAudio((v) => !v)}
              title={t.typeAudio}
            >
              <Keyboard size={15} />
              <span className="hide-mobile">{t.typeAudio}</span>
            </button>
            <button
              type="button"
              className={`chip-toggle ${zen ? "is-active" : ""}`}
              onClick={() => setZen((v) => !v)}
              title={zen ? t.exitZen : t.zenMode}
            >
              {zen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              <span className="hide-mobile">{zen ? t.exitZen : t.zenMode}</span>
            </button>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="editor-subbar">
          <div className="segmented-sm">
            <button
              type="button"
              className={tab === "write" ? "is-active" : ""}
              onClick={() => setTab("write")}
            >
              {t.manualWrite}
            </button>
            <button
              type="button"
              className={tab === "upload" ? "is-active" : ""}
              onClick={() => setTab("upload")}
            >
              <FileUp size={14} /> {t.uploadMd}
            </button>
          </div>

          <div className="editor-meta-pills">
            {previewSlug ? (
              <span className="slug-pill">/{plural}/{previewSlug}</span>
            ) : (
              <span className="slug-pill is-warn">{t.editorHint}</span>
            )}
            <span className="meta-chip">
              {words} {t.words} · {Math.max(1, Math.ceil(words / 210))} {t.minRead}
            </span>
          </div>
        </div>

        {tab === "write" ? (
          <div className="editor-split">
            <textarea
              className="editor-textarea"
              value={markdown}
              onChange={(e) => setMarkdown(e.target.value)}
              onKeyDown={() => {
                if (typeAudio) soundEngine.playKeyClick();
              }}
              spellCheck={false}
              placeholder="# Title"
            />
            <div className="editor-preview">
              <div className="preview-label">{t.preview}</div>
              <div
                className="markdown-body"
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            </div>
          </div>
        ) : (
          <label className="upload-dropzone">
            <FileUp size={36} />
            <strong>{file ? file.name : t.uploadMd}</strong>
            <span>UTF-8 .md · max 2 MB</span>
            <input
              type="file"
              accept=".md,.markdown,text/markdown"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              hidden
            />
          </label>
        )}

        {error && <div className="inline-error">{error}</div>}

        <div className="editor-footer">
          <div className="editor-footer-left">
            <div className="visibility-toggle">
              <button
                type="button"
                className={visibility === "public" ? "is-active" : ""}
                onClick={() => setVisibility("public")}
              >
                <Globe size={15} /> {t.publicLabel}
              </button>
              <button
                type="button"
                className={visibility === "private" ? "is-active" : ""}
                onClick={() => setVisibility("private")}
              >
                <Lock size={15} /> {t.privateLabel}
              </button>
            </div>
            <input
              type="text"
              className="editor-tags-input"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder={
                lang === "tr"
                  ? "Etiketler (virgülle): ai, ros2, not"
                  : "Tags (comma): ai, ros2, notes"
              }
              aria-label="Tags"
            />
          </div>
          <div className="editor-submit-row">
            <button type="button" className="btn-ghost" onClick={onClose}>
              {t.cancel}
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "..." : editing ? t.update : t.save}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
