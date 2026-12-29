import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Download,
  Edit3,
  History,
  Lock,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { RevisionDrawer } from "../components/RevisionDrawer";
import { api } from "../lib/api";
import { useText } from "../lib/i18n";
import type { ContentDetail, ContentPlural, Language } from "../lib/types";

interface Props {
  plural: ContentPlural;
  slug: string;
  lang: Language;
  onNavigate: (path: string) => void;
  onEdit: (detail: ContentDetail) => void;
  onDeleted: () => void;
  onBurst: () => void;
}

export function DetailPage({
  plural,
  slug,
  lang,
  onNavigate,
  onEdit,
  onDeleted,
  onBurst,
}: Props) {
  const t = useText(lang);
  const [item, setItem] = useState<ContentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getDetail(plural, slug)
      .then((res) => {
        if (active) setItem(res);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [plural, slug]);

  const handleReact = async (emoji: string) => {
    if (!item) return;
    try {
      const res = await api.react(plural, item.slug, emoji);
      setItem({ ...item, reactions: res.reactions });
      const hit = res.reactions.find((r) => r.emoji === emoji);
      if (hit?.reacted) onBurst();
    } catch {
      // ignore
    }
  };

  const handleDelete = async () => {
    if (!item) return;
    if (!window.confirm(t.confirmDelete)) return;
    await api.deleteContent(plural, item.slug);
    onDeleted();
    onNavigate(`/${plural}`);
  };

  if (loading) return <div className="skeleton-article" />;
  if (error || !item) {
    return (
      <div className="empty-state-box">
        <h2>404</h2>
        <p>{error || "Not found"}</p>
        <button type="button" className="btn-primary" onClick={() => onNavigate(`/${plural}`)}>
          <ArrowLeft size={16} /> Back
        </button>
      </div>
    );
  }

  return (
    <article className="detail-page">
      <button
        type="button"
        className="back-link"
        onClick={() => onNavigate(`/${plural}`)}
      >
        <ArrowLeft size={16} />{" "}
        {plural === "posts" ? t.posts : plural === "notes" ? t.notes : t.projects}
      </button>

      <header className="detail-hero">
        <div className="detail-badges">
          <span
            className={`pill ${
              item.visibility === "private" ? "pill-dark" : "pill-green"
            }`}
          >
            {item.visibility === "private" ? (
              <>
                <Lock size={12} /> {t.privateLabel}
              </>
            ) : (
              t.publicLabel
            )}
          </span>
          <span className="pill pill-outline">
            <ShieldCheck size={12} /> SHA-256 · {item.revision_count} {t.revisions}
          </span>
          <span className="entry-slug">
            {item.words} {t.words} · {item.reading_minutes} {t.minRead}
          </span>
          {(item.tags || []).map((tg) => (
            <span key={tg} className="tag-pill">#{tg}</span>
          ))}
        </div>

        <h1>{item.title}</h1>

        <div className="detail-toolbar">
          <button
            type="button"
            className="author-pill"
            onClick={() => onNavigate(`/users/${item.owner_username}`)}
          >
            <img src={item.owner_avatar_url} alt={item.owner_username} />
            <div>
              <strong>{item.owner_username}</strong>
              <time dateTime={item.updated_at}>
                {new Date(item.updated_at).toLocaleString(
                  lang === "tr" ? "tr-TR" : "en-US",
                  { dateStyle: "medium", timeStyle: "short" }
                )}
              </time>
            </div>
          </button>

          <div className="detail-action-row">
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setDrawerOpen(true)}
            >
              <History size={15} /> {t.verifyChain}
            </button>
            <a
              className="btn-secondary btn-sm"
              href={`/api/${plural}/${encodeURIComponent(item.slug)}/download`}
              download={`${item.slug}.md`}
            >
              <Download size={15} /> {t.downloadMd}
            </a>
            {item.is_owner && (
              <>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => onEdit(item)}
                >
                  <Edit3 size={15} /> {t.edit}
                </button>
                <button
                  type="button"
                  className="btn-danger btn-sm"
                  onClick={handleDelete}
                >
                  <Trash2 size={15} /> {t.delete}
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <div
        className="markdown-body detail-content"
        dangerouslySetInnerHTML={{ __html: item.html }}
      />

      <footer className="detail-footer">
        <div className="reaction-strip reaction-strip-lg">
          {item.reactions.map((r) => (
            <button
              key={r.emoji}
              type="button"
              className={`react-chip ${r.reacted ? "is-active" : ""}`}
              onClick={() => handleReact(r.emoji)}
            >
              <span>{r.emoji}</span>
              <strong>{r.count}</strong>
            </button>
          ))}
        </div>

        <button
          type="button"
          className="hash-chip"
          onClick={() => setDrawerOpen(true)}
          title={t.verifyChain}
        >
          <ShieldCheck size={14} />
          <code>{item.head_chain_hash.slice(0, 14)}…</code>
        </button>
      </footer>

      <RevisionDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        plural={plural}
        slug={item.slug}
        lang={lang}
      />
    </article>
  );
}
