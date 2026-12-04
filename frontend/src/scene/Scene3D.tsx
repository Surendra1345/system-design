import { useEffect, useRef, useState } from "react";
import { render, type SceneData, type View } from "./engine";

/** Phones look down more steeply, which spreads the rows apart and leaves room for the labels. */
const start = (): View => ({ yaw: -0.42, pitch: typeof window !== "undefined" && window.innerWidth < 600 ? 1.05 : 0.85, zoom: 1 });
const STEP_MS = 4500;

/** A lesson told as a 3D scene: step through it, watch messages move, drag to turn the picture. */
export function Scene3D({ data, title, onPlay }: { data: SceneData; title: string; onPlay?: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>(start());
  const [step, setStep] = useState(0);
  const [auto, setAuto] = useState(false);
  const stepRef = useRef(0);
  stepRef.current = step;
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    const el = canvas.current; const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    let raf = 0;
    const draw = (ms: number) => {
      const w = el.clientWidth, h = el.clientHeight, ratio = window.devicePixelRatio || 1;
      if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) { el.width = Math.round(w * ratio); el.height = Math.round(h * ratio); }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const css = getComputedStyle(el);
      const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
      render(ctx, data, Math.min(stepRef.current, data.steps.length - 1), view.current, w, h, reduced ? 0.4 : ms / 1000,
        { text: v("--text", "#111827"), surface: v("--surface", "#fff"), line: v("--line", "#E5E7EB") });
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [data, reduced]);

  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => { if (step < data.steps.length - 1) setStep(step + 1); else setAuto(false); }, STEP_MS);
    return () => clearTimeout(t);
  }, [auto, step, data]);

  const drag = useRef<{ x: number; y: number } | null>(null);
  const turn = (yaw: number) => { view.current.yaw += yaw; };
  const zoom = (k: number) => { view.current.zoom = Math.max(0.6, Math.min(1.8, view.current.zoom * k)); };
  const go = (n: number) => { setAuto(false); setStep(n); };
  const last = data.steps.length - 1;
  const s = data.steps[Math.min(step, last)];

  return (
    <section className="scene card" aria-label={"3D view of " + title}>
      <canvas ref={canvas} className="scene-canvas" role="img" aria-label={"3D picture. " + s.text}
        onPointerDown={e => { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={e => {
          if (!drag.current) return;
          turn((e.clientX - drag.current.x) * 0.008);
          view.current.pitch = Math.max(0.3, Math.min(1.35, view.current.pitch + (e.clientY - drag.current.y) * 0.005));
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />
      <div className="scene-tools" role="group" aria-label="Camera">
        <button className="btn sm" onClick={() => turn(-0.35)} aria-label="Turn left">↺</button>
        <button className="btn sm" onClick={() => turn(0.35)} aria-label="Turn right">↻</button>
        <button className="btn sm" onClick={() => zoom(1.15)} aria-label="Zoom in">+</button>
        <button className="btn sm" onClick={() => zoom(0.87)} aria-label="Zoom out">−</button>
        <button className="btn sm" onClick={() => { view.current = start(); }}>Reset view</button>
        <span className="muted">Drag the picture to turn it</span>
      </div>
      <p className="scene-caption" aria-live="polite"><b>Step {Math.min(step, last) + 1} of {last + 1}.</b> {s.text}</p>
      <div className="scene-nav">
        <button className="btn" disabled={step === 0} onClick={() => go(step - 1)}>Back</button>
        <button className="btn" onClick={() => { if (!auto && step >= last) setStep(0); setAuto(!auto); }} aria-pressed={auto}>{auto ? "Pause" : "Play all"}</button>
        <button className="btn pri" disabled={step >= last} onClick={() => go(step + 1)}>Next</button>
        {onPlay && <button className="btn" onClick={onPlay}>Now try it yourself</button>}
      </div>
      <details>
        <summary>All steps as text</summary>
        <ol>{data.steps.map((x, n) => <li key={n}><button className="linklike" onClick={() => go(n)}>{x.text}</button></li>)}</ol>
      </details>
    </section>
  );
}
