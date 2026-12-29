import { useEffect, useState } from "react";
import { Lock, PenSquare, Search, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";
import { useText } from "../lib/i18n";
import type { ContentPlural, ContentSummary, Language, UserProfile } from "../lib/types";

interface Props {
  plural: ContentPlural;
  lang: Language;
  user: UserProfile | null;
  onNavigate: (path: string) => void;
  onOpenWrite: (plural: ContentPlural) => void;
  onRequireAuth: () => void;
}

export function ListPage({ plural, lang, user, onNavigate, onOpenWrite, onRequireAuth }: Props) {
  const t = useText(lang);
  const [query, setQuery] = useState("");
  const [mine, setMine] = useState(false);
  const [items, setItems] = useState<ContentSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const heading = plural === "posts" ? t.posts : plural === "notes" ? t.notes : t.projects;
  const subtitle =
    plural === "posts" ? t.descPosts : plural === "notes" ? t.descNotes : t.descProjects;

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.listContent(plural, query, mine && Boolean(user));
        if (active) setItems(res.items);
      } catch {
        if (active) setItems([]);
      } finally {
        if (active) setLoading(false);
      }
    }, 140);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [plural, query, mine, user]);

  return (
    <section className="list-page">
      <div className="list-header-row">
        <div>
          <div className="page-heading">
            <span className="heading-bar" />
            <h1>{heading}</h1>
          </div>
          <p className="category-subtitle">{subtitle}</p>
        </div>
        <button
          type="button"
          className="btn-primary"
          onClick={() => (user ? onOpenWrite(plural) : onRequireAuth())}
        >
          <PenSquare size={16} /> {t.write}
        </button>
      </div>

      <div className="list-toolbar">
        <div className="search-box">
          <Search size={18} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.search}
          />
        </div>
        {user && (
          <div className="segmented-sm">
            <button
              type="button"
              className={!mine ? "is-active" : ""}
              onClick={() => setMine(false)}
            >
              {t.allTab}
            </button>
            <button
              type="button"
              className={mine ? "is-active" : ""}
              onClick={() => setMine(true)}
            >
              <Lock size={13} /> {t.mineTab}
            </button>
          </div>
        )}
      </div>

      <div className="list-board">
        {loading ? (
          <div className="list-loading">
            <div className="skeleton-card" />
            <div className="skeleton-card" />
            <div className="skeleton-card" />
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state-box">
            <p>{t.noResults}</p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => (user ? onOpenWrite(plural) : onRequireAuth())}
            >
              {t.firstOne}
            </button>
          </div>
        ) : (
          <div className="cards-stack">
            {items.map((item) => (
              <article
                key={item.id}
                className="entry-list-card"
                onClick={() => onNavigate(`/${plural}/${item.slug}`)}
              >
                <div className="entry-list-body">
                  <div className="entry-badges">
                    <span
                      className={`pill ${
                        item.visibility === "private" ? "pill-dark" : "pill-green"
                      }`}
                    >
                      {item.visibility === "private" ? t.privateLabel : t.publicLabel}
                    </span>
                    <span className="pill pill-outline">
                      <ShieldCheck size={12} /> v{item.revision_count}
                    </span>
                    <span className="entry-slug">/{item.slug}</span>
                    {(item.tags || []).map((tg) => (
                      <span key={tg} className="tag-pill">#{tg}</span>
                    ))}
                  </div>
                  <h3>{item.title}</h3>
                  <p>{item.preview}</p>
                  <div className="entry-meta-line">
                    <time dateTime={item.updated_at}>
                      {new Date(item.updated_at).toLocaleDateString(
                        lang === "tr" ? "tr-TR" : "en-US",
                        { day: "numeric", month: "short", year: "numeric" }
                      )}
                    </time>
                    <span>·</span>
                    <span>
                      {item.reading_minutes} {t.minRead}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="entry-author-col"
                  onClick={(e) => {
                    e.stopPropagation();
                    onNavigate(`/users/${item.owner_username}`);
                  }}
                >
                  <img src={item.owner_avatar_url} alt={item.owner_username} />
                  <span>{item.owner_username}</span>
                </button>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
