import { useEffect, useState } from "react";
import { CheckCircle2, Link2, ShieldAlert, ShieldCheck, X } from "lucide-react";
import { api } from "../lib/api";
import { useText } from "../lib/i18n";
import type { ContentPlural, Language, RevisionBlock } from "../lib/types";

interface Props {
  open: boolean;
  onClose: () => void;
  plural: ContentPlural;
  slug: string;
  lang: Language;
}

export function RevisionDrawer({ open, onClose, plural, slug, lang }: Props) {
  const t = useText(lang);
  const [blocks, setBlocks] = useState<RevisionBlock[]>([]);
  const [valid, setValid] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getRevisions(plural, slug);
      setBlocks(res.revisions);
      setValid(res.valid);
      if (res.revisions.length > 0) setExpanded(res.revisions[0].revision_number);
    } catch {
      setValid(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) load();
  }, [open, plural, slug]);

  if (!open) return null;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="revision-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <h3>SHA-256 Hash Chain</h3>
            <span className="muted-text">
              /{plural}/{slug}
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className={`integrity-banner ${valid === false ? "is-broken" : "is-valid"}`}>
          {valid === false ? <ShieldAlert size={20} /> : <ShieldCheck size={20} />}
          <span>
            {loading
              ? "..."
              : valid
              ? t.chainValid
              : t.chainBroken}
          </span>
          <button type="button" className="btn-xs" onClick={load}>
            {t.verifyChain}
          </button>
        </div>

        <div className="chain-list">
          {blocks.map((block, idx) => (
            <div key={block.chain_hash} className="chain-node">
              {idx > 0 && (
                <div className="chain-connector">
                  <Link2 size={14} />
                </div>
              )}
              <button
                type="button"
                className={`chain-card ${expanded === block.revision_number ? "is-open" : ""}`}
                onClick={() =>
                  setExpanded((cur) =>
                    cur === block.revision_number ? null : block.revision_number
                  )
                }
              >
                <div className="chain-card-head">
                  <span className="rev-badge">#{block.revision_number}</span>
                  <strong>{block.title}</strong>
                  <CheckCircle2
                    size={16}
                    className={block.verified ? "ok-icon" : "bad-icon"}
                  />
                </div>
                <div className="chain-meta">
                  <span>{block.actor_username}</span>
                  <span>{new Date(block.timestamp).toLocaleString(lang === "tr" ? "tr-TR" : "en-US")}</span>
                </div>
                <div className="hash-row">
                  <span>hash</span>
                  <code>{block.chain_hash.slice(0, 18)}…{block.chain_hash.slice(-6)}</code>
                </div>
                <div className="hash-row">
                  <span>prev</span>
                  <code>{block.previous_hash.slice(0, 18)}…</code>
                </div>
                {expanded === block.revision_number && (
                  block.redacted ? (
                    <div className="chain-snapshot chain-redacted">
                      {lang === "tr"
                        ? "🔒 İçerik geçmişi gizliliği için snapshot yalnızca içerik sahibine gösterilir. Kriptografik hash doğrulaması herkese açıktır."
                        : "🔒 Snapshot body is only visible to the owner. Cryptographic hash verification remains public."}
                    </div>
                  ) : (
                    <pre className="chain-snapshot">{block.markdown}</pre>
                  )
                )}
              </button>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
