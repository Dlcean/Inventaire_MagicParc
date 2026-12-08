"use client";
import { useEffect, useRef } from "react";

const COLORS = ["#bddad5", "#7db8b4", "#2a7e74", "#014c45", "#ffffff", "#f6d3b3"];

type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number };
type Rocket = { x: number; y: number; vy: number; targetY: number; color: string };

/** Feux d'artifice plein écran (canvas), déclenchés quand `active` passe à true. */
export function Fireworks({ active, duration = 1600 }: { active: boolean; duration?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!active) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth;
    const H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.scale(dpr, dpr);

    const particles: Particle[] = [];
    const rockets: Rocket[] = [];
    const pick = () => COLORS[Math.floor(Math.random() * COLORS.length)];

    const burst = (x: number, y: number, color: string) => {
      const n = 70;
      for (let i = 0; i < n; i++) {
        const angle = (Math.PI * 2 * i) / n + Math.random() * 0.2;
        const speed = 2.5 + Math.random() * 4.5;
        particles.push({
          x, y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          max: 60 + Math.random() * 35,
          color: Math.random() < 0.3 ? "#ffffff" : color,
          size: 2.6 + Math.random() * 2.4,
        });
      }
    };

    const launch = () =>
      rockets.push({
        x: W * (0.15 + Math.random() * 0.7),
        y: H + 10,
        vy: -(18 + Math.random() * 6),
        targetY: H * (0.12 + Math.random() * 0.35),
        color: pick(),
      });

    // Gerbes immédiates et échelonnées + quelques fusées montantes
    const spots: [number, number, number][] = [
      [0, 0.62, 0.2], [120, 0.25, 0.3], [260, 0.8, 0.4], [420, 0.45, 0.14],
      [580, 0.18, 0.5], [740, 0.72, 0.28], [900, 0.5, 0.42], [1060, 0.3, 0.18],
    ];
    const timers = [
      ...spots.map(([t, fx, fy]) => window.setTimeout(() => burst(W * fx, H * fy, pick()), t)),
      ...[60, 330, 650].map((t) => window.setTimeout(launch, t)),
    ];

    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      ctx.clearRect(0, 0, W, H);
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.y += r.vy;
        r.vy *= 0.985;
        ctx.fillStyle = r.color;
        ctx.fillRect(r.x - 1.5, r.y, 3, 10);
        if (r.y <= r.targetY) {
          burst(r.x, r.y, r.color);
          rockets.splice(i, 1);
        }
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life++;
        p.vx *= 0.97;
        p.vy = p.vy * 0.97 + 0.06; // gravité
        p.x += p.vx;
        p.y += p.vy;
        const alpha = Math.max(0, 1 - p.life / p.max);
        if (alpha <= 0) { particles.splice(i, 1); continue; }
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        // contour sombre pour les particules claires sur fond clair
        if (p.color === "#ffffff" || p.color === "#bddad5") {
          ctx.strokeStyle = "#2a7e74";
          ctx.lineWidth = 0.6;
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      if (now - start < duration + 800 || particles.length || rockets.length) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
    };
  }, [active, duration]);

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-50 h-dvh w-screen" />;
}
