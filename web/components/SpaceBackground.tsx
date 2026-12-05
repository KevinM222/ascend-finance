"use client";

import { useEffect, useRef } from "react";

type Star = { x: number; y: number; r: number; depth: number; phase: number; speed: number; hue: number };

/**
 * Deep-space backdrop: nebula image (from the original Ascend staking page) + vignette + a light canvas starfield.
 * - Pure CSS + one <canvas>; no libraries. DPR capped at 1.5, star count scales with screen area, redraw throttled to 15–20fps.
 * - Parallax on scroll (stars at different depths) and a slow twinkle; a rare shooting star on wide screens.
 * - prefers-reduced-motion: stars are drawn once (static), no animation loop, no drift.
 * - Pauses when the tab is hidden. Decorative only (aria-hidden, pointer-events none).
 */
export function SpaceBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const root = rootRef.current;
    if (!canvas || !root) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let w = 0;
    let h = 0;
    let dpr = 1;
    let stars: Star[] = [];
    let raf = 0;
    let scrollY = window.scrollY;
    let shoot: { x: number; y: number; vx: number; vy: number; life: number } | null = null;
    let nextShoot = performance.now() + 9000 + Math.random() * 12000;

    const build = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const count = Math.round(Math.min(260, Math.max(70, (w * h) / 6500)));
      stars = Array.from({ length: count }, () => {
        const depth = Math.random();
        return {
          x: Math.random() * w,
          y: Math.random() * (h * 1.6),
          r: 0.35 + depth * depth * 1.5,
          depth,
          phase: Math.random() * Math.PI * 2,
          speed: 0.4 + Math.random() * 1.4,
          hue: Math.random() < 0.18 ? 185 : Math.random() < 0.12 ? 280 : 210,
        };
      });
    };

    const draw = (t: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const animate = !reduce.matches;
      for (const s of stars) {
        const tw = animate ? 0.65 + 0.35 * Math.sin(t / 1000 * s.speed + s.phase) : 0.85;
        const y = (((s.y - scrollY * (0.02 + s.depth * 0.09)) % (h * 1.6)) + h * 1.6) % (h * 1.6);
        if (y > h) continue;
        const a = (0.25 + s.depth * 0.7) * tw;
        ctx.fillStyle = `hsla(${s.hue}, 80%, ${82 + s.depth * 15}%, ${a})`;
        ctx.beginPath();
        ctx.arc(s.x, y, s.r, 0, Math.PI * 2);
        ctx.fill();
        if (s.r > 1.5) {
          ctx.strokeStyle = `hsla(${s.hue}, 90%, 90%, ${a * 0.35})`;
          ctx.lineWidth = 0.6;
          ctx.beginPath();
          ctx.moveTo(s.x - s.r * 3, y);
          ctx.lineTo(s.x + s.r * 3, y);
          ctx.moveTo(s.x, y - s.r * 3);
          ctx.lineTo(s.x, y + s.r * 3);
          ctx.stroke();
        }
      }
      if (animate && w >= 768) {
        if (!shoot && t > nextShoot) {
          shoot = { x: Math.random() * w * 0.7, y: Math.random() * h * 0.35, vx: 7 + Math.random() * 4, vy: 3 + Math.random() * 2, life: 1 };
          nextShoot = t + 14000 + Math.random() * 20000;
        }
        if (shoot) {
          const g = ctx.createLinearGradient(shoot.x, shoot.y, shoot.x - shoot.vx * 9, shoot.y - shoot.vy * 9);
          g.addColorStop(0, `rgba(185,253,212,${0.85 * shoot.life})`);
          g.addColorStop(1, "rgba(52,218,219,0)");
          ctx.strokeStyle = g;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(shoot.x, shoot.y);
          ctx.lineTo(shoot.x - shoot.vx * 9, shoot.y - shoot.vy * 9);
          ctx.stroke();
          shoot.x += shoot.vx;
          shoot.y += shoot.vy;
          shoot.life -= 0.016;
          if (shoot.life <= 0 || shoot.x > w + 50 || shoot.y > h + 50) shoot = null;
        }
      }
    };

    // The glass panels blur whatever is behind them, so every canvas repaint is paid twice. Twinkle is slow,
    // so ~20fps (15 on small / low-power devices) looks identical and keeps the page smooth.
    const lowPower = window.innerWidth < 768 || (navigator.hardwareConcurrency ?? 8) <= 4 || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    const frameMs = 1000 / (lowPower ? 15 : 20);
    let last = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (t - last < frameMs) return;
      last = t;
      draw(t);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      if (reduce.matches || document.hidden) draw(0);
      if (!reduce.matches && !document.hidden) raf = requestAnimationFrame(loop);
    };
    const onScroll = () => {
      scrollY = window.scrollY;
      root.style.setProperty("--space-shift", `${(-scrollY * 0.04).toFixed(1)}px`);
      if (reduce.matches) draw(0);
    };
    const onResize = () => {
      build();
      start();
    };

    build();
    start();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", start);
    reduce.addEventListener("change", start);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", start);
      reduce.removeEventListener("change", start);
    };
  }, []);

  return (
    <div ref={rootRef} className="space-bg" aria-hidden="true" data-testid="space-bg">
      <div className="space-nebula" />
      <div className="space-vignette" />
      <canvas ref={canvasRef} className="space-stars" />
    </div>
  );
}
