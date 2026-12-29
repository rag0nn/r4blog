import { useEffect, useRef } from "react";
import type { GravityMode, Theme } from "../lib/types";

interface OrbitDot {
  xOffset: number; // px from right edge
  wobbleAmp: number;
  wobblePhase: number;
  wobbleSpeed: number;
  yRatio: number; // 0.20 .. 0.80
  vy: number;
  r: number;
  alpha: number;
  colorIndex: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  color: string;
  life: number;
  maxLife: number;
}

interface Props {
  theme: Theme;
  gravity: GravityMode;
  burstKey: number;
}

export function AmbientCanvas({ theme, gravity, burstKey }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const burstsRef = useRef<BurstParticle[]>([]);
  const dotsRef = useRef<OrbitDot[]>([
    { xOffset: 42, wobbleAmp: 5, wobblePhase: 0.4, wobbleSpeed: 0.018, yRatio: 0.46, vy: 0, r: 13, alpha: 0.72, colorIndex: 0 },
    { xOffset: 68, wobbleAmp: 4, wobblePhase: 2.1, wobbleSpeed: 0.024, yRatio: 0.51, vy: 0, r: 8, alpha: 0.62, colorIndex: 1 },
    { xOffset: 30, wobbleAmp: 3, wobblePhase: 4.0, wobbleSpeed: 0.015, yRatio: 0.56, vy: 0, r: 5, alpha: 0.58, colorIndex: 2 },
  ]);
  const gravityRef = useRef<GravityMode>(gravity);
  const themeRef = useRef<Theme>(theme);

  gravityRef.current = gravity;
  themeRef.current = theme;

  const paletteForTheme = (t: Theme) => {
    if (t === "midnight") return ["#ff5964", "#ffb703", "#8ecae6"];
    if (t === "colorful") return ["#ffffff", "#ffd166", "#06d6a0"];
    if (t === "reading") return ["#e63946", "#b08968", "#6f5643"];
    return ["#e63946", "#457b9d", "#2b2d42"];
  };

  useEffect(() => {
    if (burstKey === 0) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const colors = ["#e63946", "#ffbe0b", "#00bfa5", "#457b9d", "#ff006e"];
    for (let i = 0; i < 48; i++) {
      const angle = (Math.PI * 2 * i) / 48 + Math.random() * 0.25;
      const speed = 2.5 + Math.random() * 6.5;
      burstsRef.current.push({
        x: w / 2,
        y: h * 0.42,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.2,
        r: 3 + Math.random() * 4,
        alpha: 1,
        color: colors[i % colors.length],
        life: 0,
        maxLife: 65 + Math.random() * 35,
      });
    }
  }, [burstKey]);

  useEffect(() => {
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canvas = canvasRef.current;
    if (!canvas || prefersReduced) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", onResize);

    const MIN_Y = 0.2;
    const MAX_Y = 0.8;

    let rafId = 0;
    const loop = () => {
      ctx.clearRect(0, 0, width, height);
      const gMode = gravityRef.current;
      const activeColors = paletteForTheme(themeRef.current);

      // 3 gravity-reactive dots clustered along the far right edge
      for (const dot of dotsRef.current) {
        dot.wobblePhase += dot.wobbleSpeed;
        const x = width - dot.xOffset + Math.sin(dot.wobblePhase) * dot.wobbleAmp;

        if (gMode === "zero") {
          // Freeze / damp smoothly in place at 0.0g
          dot.vy *= 0.92;
          if (Math.abs(dot.vy) < 0.000001) dot.vy = 0;
        } else if (gMode === "normal") {
          // Ultra-slow, calm pull downward toward 80% height limit
          dot.vy += 0.000005;
          dot.vy = Math.min(dot.vy, 0.00042);
        } else {
          // Ultra-slow, calm anti-gravity rise toward 20% height limit
          dot.vy -= 0.0000055;
          dot.vy = Math.max(dot.vy, -0.00042);
        }

        dot.yRatio += dot.vy;
        if (dot.yRatio >= MAX_Y) {
          dot.yRatio = MAX_Y;
          dot.vy *= -0.14;
          if (Math.abs(dot.vy) < 0.00002) dot.vy = 0;
        } else if (dot.yRatio <= MIN_Y) {
          dot.yRatio = MIN_Y;
          dot.vy *= -0.14;
          if (Math.abs(dot.vy) < 0.00002) dot.vy = 0;
        }

        const y = dot.yRatio * height;
        ctx.save();
        ctx.globalAlpha = dot.alpha;
        ctx.fillStyle = activeColors[dot.colorIndex % activeColors.length];
        ctx.beginPath();
        ctx.arc(x, y, dot.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Celebration confetti burst particles
      const nextBursts: BurstParticle[] = [];
      for (const p of burstsRef.current) {
        p.life += 1;
        p.vy += gMode === "anti" ? -0.08 : gMode === "zero" ? 0.01 : 0.14;
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.985;
        p.alpha = Math.max(0, 1 - p.life / p.maxLife);
        if (p.life >= p.maxLife) continue;

        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        nextBursts.push(p);
      }
      ctx.globalAlpha = 1;
      burstsRef.current = nextBursts;

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return <canvas ref={canvasRef} className="ambient-canvas" aria-hidden="true" />;
}
