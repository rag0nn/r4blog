import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Hash } from "lucide-react";
import { api } from "../lib/api";
import { useText } from "../lib/i18n";
import type {
  ConstellationLink,
  ConstellationNode,
  ContentPlural,
  GravityMode,
  Language,
  Theme,
  UserProfile,
} from "../lib/types";

interface SimNode extends ConstellationNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

interface Props {
  username?: string;
  lang: Language;
  theme: Theme;
  gravity: GravityMode;
  onNavigate: (path: string) => void;
}

export function ConstellationView({ username, lang, theme, gravity, onNavigate }: Props) {
  const t = useText(lang);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hovered, setHovered] = useState<SimNode | null>(null);
  const [owner, setOwner] = useState<UserProfile | null>(null);
  const [filter, setFilter] = useState<"all" | ContentPlural>("all");
  const [showTags, setShowTags] = useState(true);
  const gravityRef = useRef(gravity);
  const themeRef = useRef(theme);
  const filterRef = useRef(filter);
  const showTagsRef = useRef(showTags);

  gravityRef.current = gravity;
  themeRef.current = theme;
  filterRef.current = filter;
  showTagsRef.current = showTags;

  useEffect(() => {
    let cancelled = false;
    let rafId = 0;

    async function boot() {
      const data = await api.getConstellation(username);
      if (cancelled) return;
      setOwner(data.user);

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const resize = () => {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return rect;
      };

      let rect = resize();
      const onResize = () => {
        rect = resize();
      };
      window.addEventListener("resize", onResize);

      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const nodes: SimNode[] = data.nodes.map((n, i) => {
        if (n.kind === "user") {
          return {
            ...n,
            x: cx,
            y: cy,
            vx: 0,
            vy: 0,
            radius: 28,
          };
        }
        const entryCount = Math.max(1, data.nodes.length - 1);
        const angle = (Math.PI * 2 * (i - 1)) / entryCount;
        const dist = Math.min(rect.width, rect.height) * 0.28 + ((i % 2) * 34);
        return {
          ...n,
          x: cx + Math.cos(angle) * dist,
          y: cy + Math.sin(angle) * dist,
          vx: (Math.random() - 0.5) * 0.3,
          vy: (Math.random() - 0.5) * 0.3,
          radius: 15 + Math.min(9, (n.revisions || 1) * 3),
        };
      });

      const links: ConstellationLink[] = data.links;
      const topicLinks: ConstellationLink[] = data.topicLinks || [];
      const nodeById = new Map(nodes.map((n) => [n.id, n]));
      let dragged: SimNode | null = null;
      let dragMoved = false;
      let currentHover: SimNode | null = null;

      const isVisibleNode = (n: SimNode) =>
        n.kind === "user" || filterRef.current === "all" || n.kind === filterRef.current;

      const getPos = (e: PointerEvent) => {
        const b = canvas.getBoundingClientRect();
        return { x: e.clientX - b.left, y: e.clientY - b.top };
      };

      const findNode = (x: number, y: number) =>
        nodes.find((n) => isVisibleNode(n) && Math.hypot(n.x - x, n.y - y) <= n.radius + 8) || null;

      const onDown = (e: PointerEvent) => {
        const { x, y } = getPos(e);
        const hit = findNode(x, y);
        if (hit) {
          dragged = hit;
          dragMoved = false;
          canvas.setPointerCapture(e.pointerId);
        }
      };

      const onMove = (e: PointerEvent) => {
        const { x, y } = getPos(e);
        if (dragged) {
          dragged.x = x;
          dragged.y = y;
          dragged.vx = 0;
          dragged.vy = 0;
          dragMoved = true;
          return;
        }
        const hit = findNode(x, y);
        currentHover = hit;
        setHovered(hit);
        canvas.style.cursor = hit ? "pointer" : "grab";
      };

      const onUp = (e: PointerEvent) => {
        if (dragged && !dragMoved) {
          if (dragged.kind === "user") {
            onNavigate(`/users/${encodeURIComponent(dragged.label)}`);
          } else if (dragged.slug) {
            onNavigate(`/${dragged.kind}/${dragged.slug}`);
          }
        }
        dragged = null;
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      };

      canvas.addEventListener("pointerdown", onDown);
      canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerup", onUp);

      const colorForKind = (kind: SimNode["kind"]) => {
        if (kind === "user") return "#2b2d42";
        if (kind === "posts") return "#e63946";
        if (kind === "notes") return "#00bfa5";
        return "#457b9d";
      };

      const tick = () => {
        const w = rect.width;
        const h = rect.height;
        const gMode = gravityRef.current;
        const isDark = themeRef.current === "midnight" || themeRef.current === "colorful";

        ctx.clearRect(0, 0, w, h);

        for (let i = 0; i < nodes.length; i++) {
          const a = nodes[i];
          if (a === dragged || !isVisibleNode(a)) continue;

          // Center hub stays gently anchored near center
          const pull = a.kind === "user" ? 0.008 : 0.0005;
          a.vx += (w / 2 - a.x) * pull;
          a.vy += (h / 2 - a.y) * pull;

          if (a.kind !== "user") {
            if (gMode === "anti") a.vy -= 0.04;
            if (gMode === "zero") {
              a.vx *= 0.88;
              a.vy *= 0.88;
            }
          }

          for (let j = i + 1; j < nodes.length; j++) {
            const b = nodes[j];
            if (!isVisibleNode(b)) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy) || 1;
            const minD = a.radius + b.radius + 58;
            if (dist < minD) {
              const force = ((minD - dist) / minD) * 0.14;
              const fx = (dx / dist) * force;
              const fy = (dy / dist) * force;
              a.vx -= fx;
              a.vy -= fy;
              if (b !== dragged) {
                b.vx += fx;
                b.vy += fy;
              }
            }
          }
        }

        for (const l of links) {
          const s = nodeById.get(l.source);
          const d = nodeById.get(l.target);
          if (!s || !d || !isVisibleNode(s) || !isVisibleNode(d)) continue;
          const dx = d.x - s.x;
          const dy = d.y - s.y;
          const dist = Math.hypot(dx, dy) || 1;
          const spring = (dist - 135) * 0.0014;
          if (s !== dragged && s.kind !== "user") {
            s.vx += (dx / dist) * spring;
            s.vy += (dy / dist) * spring;
          }
          if (d !== dragged) {
            d.vx -= (dx / dist) * spring;
            d.vy -= (dy / dist) * spring;
          }
        }

        for (const n of nodes) {
          if (n === dragged || !isVisibleNode(n)) continue;
          n.vx *= 0.93;
          n.vy *= 0.93;
          n.x += n.vx;
          n.y += n.vy;
          const pad = n.radius + 18;
          if (n.x < pad) { n.x = pad; n.vx *= -0.6; }
          if (n.x > w - pad) { n.x = w - pad; n.vx *= -0.6; }
          if (n.y < pad) { n.y = pad; n.vy *= -0.6; }
          if (n.y > h - pad) { n.y = h - pad; n.vy *= -0.6; }
        }

        // Draw primary user→entry edges
        ctx.lineWidth = 1.6;
        ctx.setLineDash([]);
        for (const l of links) {
          const s = nodeById.get(l.source);
          const d = nodeById.get(l.target);
          if (!s || !d || !isVisibleNode(s) || !isVisibleNode(d)) continue;
          const highlight = currentHover && (currentHover.id === s.id || currentHover.id === d.id);
          ctx.strokeStyle = highlight
            ? "#e63946"
            : isDark
            ? "rgba(255,255,255,0.22)"
            : "rgba(43,45,66,0.22)";
          ctx.beginPath();
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(d.x, d.y);
          ctx.stroke();
        }

        // Draw optional dashed topic/tag links between related entries
        if (showTagsRef.current) {
          ctx.lineWidth = 1.3;
          ctx.setLineDash([5, 5]);
          for (const l of topicLinks) {
            const s = nodeById.get(l.source);
            const d = nodeById.get(l.target);
            if (!s || !d || !isVisibleNode(s) || !isVisibleNode(d)) continue;
            const highlight = currentHover && (currentHover.id === s.id || currentHover.id === d.id);
            ctx.strokeStyle = highlight
              ? "#00bfa5"
              : isDark
              ? "rgba(0,191,165,0.38)"
              : "rgba(0,150,136,0.38)";
            ctx.beginPath();
            ctx.moveTo(s.x, s.y);
            ctx.lineTo(d.x, d.y);
            ctx.stroke();

            if (l.tag && (highlight || topicLinks.length <= 6)) {
              const mx = (s.x + d.x) / 2;
              const my = (s.y + d.y) / 2;
              ctx.fillStyle = isDark ? "#7dd3fc" : "#0f766e";
              ctx.font = "600 10px JetBrains Mono, monospace";
              ctx.textAlign = "center";
              ctx.fillText(`#${l.tag}`, mx, my - 4);
            }
          }
          ctx.setLineDash([]);
        }

        // Draw visible nodes
        for (const n of nodes) {
          if (!isVisibleNode(n)) continue;
          const isHov = currentHover?.id === n.id;
          ctx.save();
          if (isHov) {
            ctx.shadowColor = colorForKind(n.kind);
            ctx.shadowBlur = 22;
          }
          ctx.fillStyle = colorForKind(n.kind);
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.radius + (isHov ? 4 : 0), 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = isHov ? 3 : 2;
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = isDark ? "#f8fafc" : "#1a1a1b";
          ctx.font = n.kind === "user" ? "700 12px Rubik, sans-serif" : "600 11px Rubik, sans-serif";
          ctx.textAlign = "center";
          const short = n.label.length > 22 ? `${n.label.slice(0, 20)}…` : n.label;
          ctx.fillText(short, n.x, n.y + n.radius + 16);
        }

        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);

      return () => {
        window.removeEventListener("resize", onResize);
        canvas.removeEventListener("pointerdown", onDown);
        canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerup", onUp);
      };
    }

    let cleanup: (() => void) | undefined;
    boot().then((fn) => {
      cleanup = fn;
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      cleanup?.();
    };
  }, [username, onNavigate]);

  return (
    <section className="constellation-shell">
      {owner && (
        <button
          type="button"
          className="back-link"
          onClick={() => onNavigate(`/users/${encodeURIComponent(owner.username)}`)}
        >
          <ArrowLeft size={16} /> @{owner.username}
        </button>
      )}

      <div className="page-heading">
        <span className="heading-bar" />
        <h1>
          {owner ? `${owner.display_name || owner.username} · ` : ""}
          {t.constellation}
        </h1>
      </div>
      <p className="muted-text constellation-hint">{t.constellationHint}</p>

      <div className="constellation-controls">
        <div className="segmented-sm">
          {(["all", "posts", "notes", "projects"] as const).map((f) => (
            <button
              key={f}
              type="button"
              className={filter === f ? "is-active" : ""}
              onClick={() => setFilter(f)}
            >
              {f === "all" ? t.allTab : f === "posts" ? t.posts : f === "notes" ? t.notes : t.projects}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`chip-toggle ${showTags ? "is-active" : ""}`}
          onClick={() => setShowTags((v) => !v)}
        >
          <Hash size={14} /> {lang === "tr" ? "Konu Bağları" : "Topic Links"}
        </button>
      </div>

      <div className="constellation-legend">
        <span><i className="dot dot-user" /> {lang === "tr" ? "Profil" : "Profile"}</span>
        <span><i className="dot dot-post" /> {t.posts}</span>
        <span><i className="dot dot-note" /> {t.notes}</span>
        <span><i className="dot dot-project" /> {t.projects}</span>
      </div>

      <div className="constellation-card">
        <canvas ref={canvasRef} className="constellation-canvas" />
        {hovered && (
          <div className="constellation-tooltip">
            <strong>{hovered.label}</strong>
            <span>{hovered.kind === "user" ? `@${hovered.label}` : hovered.kind}</span>
          </div>
        )}
      </div>
    </section>
  );
}
