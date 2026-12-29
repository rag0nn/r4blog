import { ArrowRight, Orbit, PenSquare } from "lucide-react";
import { useText } from "../lib/i18n";
import type { ContentPlural, ContentSummary, Language, OverviewData } from "../lib/types";

interface Props {
  lang: Language;
  overview: OverviewData | null;
  onNavigate: (path: string) => void;
  onOpenWrite: (plural: ContentPlural) => void;
  onReact: (plural: ContentPlural, slug: string, emoji: string) => void;
}

export function HomePage({ lang, overview, onNavigate, onOpenWrite, onReact }: Props) {
  const t = useText(lang);

  const cards: Array<{
    plural: ContentPlural;
    kicker: string;
    desc: string;
    item: ContentSummary | null;
  }> = [
    { plural: "posts", kicker: t.latestPost, desc: t.descPosts, item: overview?.latest.post ?? null },
    { plural: "notes", kicker: t.latestNote, desc: t.descNotes, item: overview?.latest.note ?? null },
    { plural: "projects", kicker: t.latestProject, desc: t.descProjects, item: overview?.latest.project ?? null },
  ];

  return (
    <div className="home-page">
      <section className="hero-modern">
        <div className="hero-copy">
          <h1>
            <em>{t.heroTitleEm}</em> {t.heroTitleRest}
          </h1>
          <p className="hero-lead">{t.heroSubtitle}</p>
          <div className="hero-cta-row">
            <button
              type="button"
              className="btn-primary btn-lg"
              onClick={() => onOpenWrite("posts")}
            >
              <PenSquare size={18} /> {t.newEntryBtn}
            </button>
            <button
              type="button"
              className="btn-secondary btn-lg"
              onClick={() => onNavigate("/constellation")}
            >
              <Orbit size={18} /> {t.exploreBtn}
            </button>
          </div>
        </div>

        <div className="hero-stats-stack">
          <div className="stat-card stat-tilt-1">
            <span className="stat-num">{overview?.stats.users ?? "—"}</span>
            <span className="stat-label">{t.statUsers}</span>
          </div>
          <div className="stat-card stat-tilt-2 stat-dark">
            <span className="stat-num">{overview?.stats.total_encrypted ?? "—"}</span>
            <span className="stat-label">{t.statVault}</span>
          </div>
          <div className="eyebrow-v1 hero-stats-eyebrow">{t.eyebrow}</div>
        </div>
      </section>

      <section className="home-cards-grid" aria-label="Latest public content">
        {cards.map(({ plural, kicker, desc, item }, idx) => (
          <div key={plural} className="home-card-column">
            <article
              className={`signature-card float-card float-delay-${idx} ${!item ? "is-empty" : ""}`}
              onClick={() => item && onNavigate(`/${plural}/${item.slug}`)}
            >
              <div className="card-top-row">
                <span className="card-kicker">{kicker}</span>
                {item && (
                  <span className="card-read-meta">
                    {item.reading_minutes} {t.minRead}
                  </span>
                )}
              </div>

              {item ? (
                <>
                  <h2>{item.title}</h2>
                  <div className="card-author-line">
                    <img src={item.owner_avatar_url} alt={item.owner_username} />
                    <div>
                      <strong>{item.owner_username}</strong>
                      <time dateTime={item.updated_at}>
                        {new Date(item.updated_at).toLocaleDateString(
                          lang === "tr" ? "tr-TR" : "en-US",
                          { day: "numeric", month: "short", year: "numeric" }
                        )}
                      </time>
                    </div>
                  </div>
                  <p className="card-preview">{item.preview}</p>

                  <div className="card-bottom-row" onClick={(e) => e.stopPropagation()}>
                    <div className="reaction-strip">
                      {(item.reactions || []).slice(0, 2).map((r) => (
                        <button
                          key={r.emoji}
                          type="button"
                          className={`react-chip ${r.reacted ? "is-active" : ""}`}
                          onClick={() => onReact(plural, item.slug, r.emoji)}
                        >
                          {r.emoji} {r.count > 0 && <span>{r.count}</span>}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="read-pill"
                      onClick={() => onNavigate(`/${plural}/${item.slug}`)}
                    >
                      {t.readMore} <ArrowRight size={14} />
                    </button>
                  </div>
                </>
              ) : (
                <div className="empty-inner">
                  <h2>{t.emptyHere}</h2>
                  <button
                    type="button"
                    className="read-pill"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenWrite(plural);
                    }}
                  >
                    {t.firstOne}
                  </button>
                </div>
              )}
            </article>
            <p className="home-card-caption">{desc}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
