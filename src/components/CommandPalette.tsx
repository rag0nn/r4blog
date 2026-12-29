import { useEffect, useState } from "react";
import {
  FileText,
  FolderGit2,
  Globe,
  Orbit,
  Palette,
  PenSquare,
  Search,
  StickyNote,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { useText } from "../lib/i18n";
import type { ContentPlural, ContentSummary, Language, Theme } from "../lib/types";

interface Props {
  open: boolean;
  onClose: () => void;
  lang: Language;
  onToggleLang: () => void;
  onSelectTheme: (t: Theme) => void;
  onNavigate: (path: string) => void;
  onOpenWrite: (plural: ContentPlural) => void;
}

export function CommandPalette({
  open,
  onClose,
  lang,
  onToggleLang,
  onSelectTheme,
  onNavigate,
  onOpenWrite,
}: Props) {
  const t = useText(lang);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Array<ContentSummary & { plural: ContentPlural }>>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setResults([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const [posts, notes, projects] = await Promise.all([
          api.listContent("posts", query),
          api.listContent("notes", query),
          api.listContent("projects", query),
        ]);
        if (!active) return;
        const combined = [
          ...posts.items.map((i) => ({ ...i, plural: "posts" as ContentPlural })),
          ...notes.items.map((i) => ({ ...i, plural: "notes" as ContentPlural })),
          ...projects.items.map((i) => ({ ...i, plural: "projects" as ContentPlural })),
        ].slice(0, 8);
        setResults(combined);
      } catch {
        if (active) setResults([]);
      } finally {
        if (active) setLoading(false);
      }
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query]);

  if (!open) return null;

  const iconFor = (plural: ContentPlural) => {
    if (plural === "posts") return <FileText size={16} />;
    if (plural === "notes") return <StickyNote size={16} />;
    return <FolderGit2 size={16} />;
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="command-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="command-input-row">
          <Search size={18} />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.commandPlaceholder}
            aria-label={t.commandPlaceholder}
          />
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="command-section">
          <div className="command-heading">{lang === "tr" ? "Hızlı Eylemler" : "Quick Actions"}</div>
          <div className="command-actions">
            <button type="button" onClick={() => { onOpenWrite("posts"); onClose(); }}>
              <PenSquare size={15} /> {t.write} · {t.posts}
            </button>
            <button type="button" onClick={() => { onOpenWrite("notes"); onClose(); }}>
              <StickyNote size={15} /> {t.write} · {t.notes}
            </button>
            <button type="button" onClick={() => { onNavigate("/constellation"); onClose(); }}>
              <Orbit size={15} /> {t.constellation}
            </button>
            <button type="button" onClick={() => { onToggleLang(); onClose(); }}>
              <Globe size={15} /> {lang === "tr" ? "Switch to English" : "Türkçe'ye Geç"}
            </button>
          </div>
        </div>

        <div className="command-section">
          <div className="command-heading">
            <Palette size={13} /> {lang === "tr" ? "Temalar" : "Themes"}
          </div>
          <div className="command-actions">
            {(["white", "reading", "colorful", "midnight"] as Theme[]).map((th) => (
              <button
                key={th}
                type="button"
                onClick={() => {
                  onSelectTheme(th);
                  onClose();
                }}
              >
                <span className={`theme-dot theme-dot-${th}`} />
                {t.themes[th]}
              </button>
            ))}
          </div>
        </div>

        <div className="command-section">
          <div className="command-heading">
            {loading
              ? lang === "tr"
                ? "Şifreli içerik taranıyor..."
                : "Searching encrypted entries..."
              : lang === "tr"
              ? "İçerikler"
              : "Entries"}
          </div>
          <div className="command-results">
            {results.map((item) => (
              <button
                key={`${item.plural}:${item.slug}`}
                type="button"
                className="command-result-item"
                onClick={() => {
                  onNavigate(`/${item.plural}/${item.slug}`);
                  onClose();
                }}
              >
                {iconFor(item.plural)}
                <div className="command-result-text">
                  <strong>{item.title}</strong>
                  <span>
                    {item.owner_username} · /{item.plural}/{item.slug}
                  </span>
                </div>
                <span className={`pill pill-sm ${item.visibility === "private" ? "pill-dark" : "pill-green"}`}>
                  {item.visibility === "private" ? t.privateLabel : t.publicLabel}
                </span>
              </button>
            ))}
            {!loading && results.length === 0 && (
              <div className="command-empty">{t.noResults}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
