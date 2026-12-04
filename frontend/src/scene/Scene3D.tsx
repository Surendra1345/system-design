import { useEffect, useRef, useState } from "react";
import { arrivedAt, hitTest, momentAt, render, storyLength, type Hit, type SceneData, type View } from "./engine";

/** Phones look down more steeply, which spreads the rows apart; wider screens can start closer. */
const narrow = () => typeof window !== "undefined" && window.innerWidth < 600;
const start = (): View => ({ yaw: -0.42, pitch: narrow() ? 1.05 : 0.85, zoom: narrow() ? 1 : 1.25 });
const STEP_MS = 4500;

/** A lesson told as a 3D scene: step through it, watch messages move, drag to turn the picture. */
export function Scene3D({ data, title, onPlay }: { data: SceneData; title: string; onPlay?: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>(start());
  const [step, setStep] = useState(0);
  const [auto, setAuto] = useState(false);
  const [msg, setMsg] = useState(0);
  const [held, setHeld] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const stepRef = useRef(0);
  stepRef.current = step;
  const heldRef = useRef(false);
  heldRef.current = held;
  const pickedRef = useRef<string | null>(null);
  pickedRef.current = picked;
  /** Seconds into the current step's story. It stops while the story is held. */
  const clock = useRef(0);
  const hits = useRef<Hit[]>([]);
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    const el = canvas.current; const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    let raf = 0, last = 0;
    const draw = (ms: number) => {
      const dt = last ? Math.min(0.1, (ms - last) / 1000) : 0;
      last = ms;
      const w = el.clientWidth, h = el.clientHeight, ratio = window.devicePixelRatio || 1;
      if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) { el.width = Math.round(w * ratio); el.height = Math.round(h * ratio); }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const css = getComputedStyle(el);
      const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
      const index = Math.min(stepRef.current, data.steps.length - 1);
      const msgs = data.steps[index].msgs;
      let moment;
      if (msgs) {
        if (!heldRef.current && !reduced) clock.current += dt;
        const now = momentAt(msgs, reduced && !heldRef.current ? arrivedAt(msgs, 0) : clock.current);
        moment = now.moment;
        setMsg(now.index); // React ignores this unless the message changed
      }
      hits.current = render(ctx, data, index, view.current, w, h, reduced ? 0.4 : ms / 1000,
        { text: v("--text", "#111827"), surface: v("--surface", "#fff"), line: v("--line", "#E5E7EB") },
        { moment, picked: pickedRef.current ?? undefined });
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [data, reduced]);

  useEffect(() => {
    if (!auto) return;
    const msgs = data.steps[Math.min(step, data.steps.length - 1)].msgs;
    const wait = msgs ? (storyLength(msgs) + 1) * 1000 : STEP_MS;
    const t = setTimeout(() => { if (step < data.steps.length - 1) goStep(step + 1); else setAuto(false); }, wait);
    return () => clearTimeout(t);
  }, [auto, step, data]);

  const goStep = (n: number) => { clock.current = 0; setMsg(0); setHeld(false); setStep(n); };

  const drag = useRef<{ x: number; y: number; moved: number } | null>(null);
  const turn = (yaw: number) => { view.current.yaw += yaw; };
  const zoom = (k: number) => { view.current.zoom = Math.max(0.6, Math.min(1.8, view.current.zoom * k)); };
  const go = (n: number) => { setAuto(false); goStep(n); };
  const last = data.steps.length - 1;
  const s = data.steps[Math.min(step, last)];
  const name = (id: string) => data.nodes.find(n => n.id === id)?.label ?? id;
  const showMessage = (i: number) => { setAuto(false); setHeld(true); setMsg(i); clock.current = arrivedAt(s.msgs!, i); };
  const part = data.nodes.find(n => n.id === picked);

  return (
    <section className="scene card" aria-label={"3D view of " + title}>
      <p className="scene-caption" aria-live="polite"><b>Step {Math.min(step, last) + 1} of {last + 1}.</b> {s.text}</p>
      <canvas ref={canvas} className="scene-canvas" role="img" aria-label={"3D picture. " + s.text}
        onPointerDown={e => { drag.current = { x: e.clientX, y: e.clientY, moved: 0 }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={e => {
          if (!drag.current) return;
          const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y, moved = drag.current.moved + Math.abs(dx) + Math.abs(dy);
          if (moved > 6) { turn(dx * 0.008); view.current.pitch = Math.max(0.3, Math.min(1.35, view.current.pitch + dy * 0.005)); }
          drag.current = { x: e.clientX, y: e.clientY, moved };
        }}
        onPointerUp={e => {
          if (drag.current && drag.current.moved <= 6) { // a tap, not a turn
            const box = e.currentTarget.getBoundingClientRect();
            setPicked(hitTest(hits.current, e.clientX - box.left, e.clientY - box.top));
          }
          drag.current = null;
        }} onPointerCancel={() => { drag.current = null; }} />
      <div className="scene-parts" role="group" aria-label="Learn about a part">
        {data.nodes.map(n => <button key={n.id} className="chip" aria-pressed={picked === n.id} onClick={() => setPicked(picked === n.id ? null : n.id)}>{n.label}</button>)}
      </div>
      {part && (
        <div className="scene-about" role="status">
          <button className="btn sm" onClick={() => setPicked(null)} aria-label="Close">×</button>
          <b>{part.label}</b>
          {part.about ? <><p>{part.about.what}</p><p className="muted"><b>Like:</b> {part.about.like}</p></> : (
            <>
              <p className="muted">Where it takes part in this lesson:</p>
              <ul>{data.steps.map((x, n) => (x.paths.flat().includes(part.id) || x.down.includes(part.id)) && <li key={n}><button className="linklike" onClick={() => go(n)}>Step {n + 1}: {x.text}</button></li>)}</ul>
            </>
          )}
        </div>
      )}
      <div className="scene-nav">
        <button className="btn" disabled={step === 0} onClick={() => go(step - 1)}>Back</button>
        <button className="btn" onClick={() => { if (!auto) { goStep(step >= last ? 0 : step); } setAuto(!auto); }} aria-pressed={auto}>{auto ? "Pause" : "Play all"}</button>
        <button className="btn pri" disabled={step >= last} onClick={() => go(step + 1)}>Next</button>
        {s.msgs && !reduced && <button className="btn sm" onClick={() => setHeld(!held)} aria-pressed={held}>{held ? "Play messages" : "Pause messages"}</button>}
        {onPlay && <button className="btn" onClick={onPlay}>Now try it yourself</button>}
      </div>
      {s.msgs && (
        <ol className="scene-msgs" aria-label="Messages in this step, in order">
          {s.msgs.map((m, n) => (
            <li key={`${step}-${n}`}>
              <button aria-current={msg === n ? "step" : undefined} onClick={() => showMessage(n)}>
                <span className="num">{n + 1}</span>
                <span><small>{name(m.from)} → {name(m.to)}</small><b className={m.reply ? "reply" : "ask"}>{m.tag}</b>{m.say && <em>{name(m.from)}: “{m.say}”</em>}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
      <div className="scene-tools" role="group" aria-label="Camera">
        <button className="btn sm" onClick={() => turn(-0.35)} aria-label="Turn left">↺</button>
        <button className="btn sm" onClick={() => turn(0.35)} aria-label="Turn right">↻</button>
        <button className="btn sm" onClick={() => zoom(1.15)} aria-label="Zoom in">+</button>
        <button className="btn sm" onClick={() => zoom(0.87)} aria-label="Zoom out">−</button>
        <button className="btn sm" onClick={() => { view.current = start(); }}>Reset view</button>
        <span className="muted">Drag to turn. Tap a part to learn what it is.</span>
      </div>
      <details>
        <summary>All steps as text</summary>
        <ol>{data.steps.map((x, n) => <li key={n}><button className="linklike" onClick={() => go(n)}>{x.text}</button></li>)}</ol>
      </details>
    </section>
  );
}
