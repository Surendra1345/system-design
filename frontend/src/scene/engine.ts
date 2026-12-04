/** A very small 3D renderer on a 2D canvas: the floor, the links, the objects drawn back to front, and the labels. No libraries. */
import { DOWN, drawObject, orb, type Pen } from "./shapes";

export type V = [number, number, number];
export interface SceneNode { id: string; kind: string; label: string; x: number; z: number; about?: { what: string; like: string } }
/** One message of a story: who sends it, to whom, what it says, and what the sender says first. */
export interface Message { from: string; to: string; tag: string; say: string; reply: boolean }
export interface SceneStep { paths: string[][]; text: string; down: string[]; msgs?: Message[] }
/** The message being shown now: either the sender is speaking, or the message is travelling (progress 0 to 1). */
export interface Moment extends Message { saying: boolean; progress: number }
export interface RenderOptions { moment?: Moment; picked?: string }
/** Where each object ended up on screen, so a tap can find it. */
export interface Hit { id: string; x: number; y: number; r: number; label: Label }
export interface SceneData { nodes: SceneNode[]; steps: SceneStep[] }
export interface View { yaw: number; pitch: number; zoom: number }
interface Colors { text: string; surface: string; line: string }
interface Item { depth: number; draw: () => void }

const REQUEST = "#D97706", REPLY = "#059669";

const SPACING = 2.4;
/** Rows sit further apart than columns, so a tall object does not hide the one behind it. */
const ROW = 3.2;
const COLORS: Record<string, string> = {
  user: "#6366F1", phone: "#6366F1", server: "#3B82F6", db: "#10B981", cache: "#F59E0B", lb: "#8B5CF6",
  queue: "#EC4899", cdn: "#06B6D4", gate: "#8B5CF6", worker: "#0EA5E9", screen: "#64748B", store: "#059669",
  cloud: "#94A3B8", doc: "#A78BFA", box: "#60A5FA", lock: "#EAB308",
};

export function makeProjector(data: SceneData, view: View, w: number, h: number) {
  const xs = data.nodes.map(n => n.x * SPACING), zs = data.nodes.map(n => n.z * ROW);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const spanX = Math.max(...xs) - Math.min(...xs) + 3, spanZ = Math.max(...zs) - Math.min(...zs) + 3;
  const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
  const wide = Math.abs(spanX * cy) + Math.abs(spanZ * sy), tall = (Math.abs(spanX * sy) + Math.abs(spanZ * cy)) * sp + 3 * cp;
  const scale = Math.min(w / wide, h / tall) * 0.9 * view.zoom;
  /** World point to screen x, y and depth (bigger is nearer the viewer). */
  return (p: V): V => {
    const x = p[0] - cx, z = p[2] - cz;
    const rx = x * cy - z * sy, rz = x * sy + z * cy;
    const y = p[1] - 0.7;
    const depth = rz * cp + y * sp;
    const persp = 1 + depth * 0.018;
    return [w / 2 + rx * scale * persp, h / 2 + (rz * sp - y * cp) * scale * persp, depth];
  };
}
const along = (pts: V[], t: number): V => {
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[2] - pts[i][2]));
  const total = lens.reduce((a, b) => a + b, 0);
  let d = t * total;
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) {
      const k = lens[i] ? Math.min(1, d / lens[i]) : 0, a = pts[i], b = pts[i + 1];
      return [a[0] + (b[0] - a[0]) * k, a[1] + Math.sin(k * Math.PI) * 0.45, a[2] + (b[2] - a[2]) * k];
    }
    d -= lens[i];
  }
  return pts[0];
};

export interface Label { id: string; text: string; x: number; y: number; w: number; h: number }

/** Keeps labels inside the picture and moves one up or down when it would cover another. */
export function placeLabels(labels: Label[], width: number): Label[] {
  const done: Label[] = [];
  for (const raw of [...labels].sort((a, b) => b.y - a.y)) {
    const l = { ...raw, x: Math.max(raw.w / 2 + 2, Math.min(width - raw.w / 2 - 2, raw.x)) };
    const top = l.h / 2 + 2;
    const hits = (y: number) => done.some(d => Math.abs(d.x - l.x) < (d.w + l.w) / 2 + 2 && Math.abs(d.y - y) < (d.h + l.h) / 2 + 1);
    const base = Math.max(top, l.y);
    let y = base;
    for (let k = 1; k <= 12 && hits(y); k++) y = Math.max(top, base + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * (l.h + 2));
    done.push({ ...l, y });
  }
  return done;
}

const TALK = 1.4, TRAVEL = 1.3, REST = 0.9;
const length = (m: Message) => (m.say ? TALK : 0) + TRAVEL + REST;
export const storyLength = (msgs: Message[]) => msgs.reduce((a, m) => a + length(m), 0);
const startOf = (msgs: Message[], i: number) => storyLength(msgs.slice(0, i));
/** A clock value at which message i has just arrived, used to show it standing still. */
export const arrivedAt = (msgs: Message[], i: number) => startOf(msgs, i) + length(msgs[i]) - REST / 2;

/** Which message is on show at a given time; the story pauses a moment and then starts again. */
export function momentAt(msgs: Message[], clock: number): { index: number; moment: Moment } {
  let t = clock % (storyLength(msgs) + 1.2);
  let index = 0;
  while (index < msgs.length - 1 && t >= length(msgs[index])) t -= length(msgs[index++]);
  const m = msgs[index], talk = m.say ? TALK : 0;
  return { index, moment: { ...m, saying: t < talk, progress: Math.max(0, Math.min(1, (t - talk) / TRAVEL)) } };
}

/** A box of text in the strip kept clear along the top of the picture, with a thin line down to what it belongs to. */
function note(ctx: CanvasRenderingContext2D, text: string, w: number, size: number, fill: string, ink: string, edge: string, lead: string, to: [number, number]) {
  ctx.font = `600 ${size}px system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const bw = Math.min(w - 4, ctx.measureText(text).width + 18), bh = size * 2;
  const bx = Math.max(bw / 2 + 2, Math.min(w - bw / 2 - 2, to[0])), by = bh / 2 + 4;
  ctx.beginPath(); ctx.moveTo(bx, by + bh / 2); ctx.lineTo(to[0], Math.max(by + bh / 2, to[1])); ctx.strokeStyle = lead; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(bx - bw / 2, by - bh / 2, bw, bh, 8); else ctx.rect(bx - bw / 2, by - bh / 2, bw, bh);
  ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = edge; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = ink; ctx.fillText(text, bx, by, bw - 10);
}

export function render(ctx: CanvasRenderingContext2D, data: SceneData, stepIndex: number, view: View, w: number, h: number, time: number, col: Colors, options: RenderOptions = {}): Hit[] {
  const { moment, picked } = options;
  const step = data.steps[stepIndex];
  const size = w < 520 ? 11 : 13;
  // story steps keep a strip free at the top for the words, so they never cover a part
  const strip = step.msgs ? size * 2 + 14 : 0;
  const fitted = makeProjector(data, view, w, h - strip);
  const pr = (p: V): V => { const q = fitted(p); return [q[0], q[1] + strip, q[2]]; };
  const at = new Map(data.nodes.map(n => [n.id, [n.x * SPACING, 0.5, n.z * ROW] as V]));
  // the parts that matter right now; everything else fades into the background
  const active = new Set(moment ? [moment.from, moment.to] : step.paths.flat());
  const focused = (id: string) => active.has(id) || id === picked || step.down.includes(id);
  ctx.clearRect(0, 0, w, h);

  // floor tiles under each node
  for (const n of data.nodes) {
    const [x, , z] = at.get(n.id)!;
    const c = [[x - 0.95, 0, z - 0.85], [x + 0.95, 0, z - 0.85], [x + 0.95, 0, z + 0.85], [x - 0.95, 0, z + 0.85]].map(p => pr(p as V));
    ctx.beginPath(); c.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath();
    ctx.fillStyle = step.down.includes(n.id) ? "rgba(239,68,68,.20)" : active.has(n.id) ? "rgba(59,130,246,.18)" : "rgba(100,116,139,.12)"; ctx.fill();
    if (n.id === picked) { ctx.strokeStyle = "#3B82F6"; ctx.lineWidth = 2.5; ctx.stroke(); }
  }
  // links: every connection the lesson ever uses, with this step's ones highlighted
  const seen = new Map<string, boolean>();
  data.steps.forEach((s, si) => s.paths.forEach(p => p.slice(1).forEach((b, i) => {
    const key = [p[i], b].sort().join("~");
    seen.set(key, seen.get(key) || (!moment && si === stepIndex));
  })));
  const current = moment ? [moment.from, moment.to].sort().join("~") : "";
  if (moment) seen.set(current, true);
  for (const [key, on] of seen) {
    const [a, b] = key.split("~");
    if (a === b) continue;
    const p = pr([at.get(a)![0], 0.05, at.get(a)![2]]), q = pr([at.get(b)![0], 0.05, at.get(b)![2]]);
    ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]);
    ctx.strokeStyle = on ? (moment ? (moment.reply ? REPLY : REQUEST) : "#3B82F6") : col.line; ctx.lineWidth = on ? 3 : 1.5; ctx.setLineDash(on ? [] : [4, 5]); ctx.stroke();
  }
  ctx.setLineDash([]);

  // objects are drawn a little larger than their world size, more so on a narrow screen
  const grow = w < 520 ? 1.35 : 1.05;
  const items: Item[] = data.nodes.map(n => {
    const [x, , z] = at.get(n.id)!;
    const larger = (p: V): V => pr([x + (p[0] - x) * grow, p[1] * grow, z + (p[2] - z) * grow]);
    const pen: Pen = { ctx, pr: larger, view, time };
    return { depth: pr([x, 0.6, z])[2], draw: () => { ctx.globalAlpha = focused(n.id) ? 1 : 0.45; drawObject(pen, n.kind, x, z, COLORS[n.kind] ?? "#60A5FA", step.down.includes(n.id)); ctx.globalAlpha = 1; } };
  });
  const loose: Pen = { ctx, pr, view, time };
  // messages travelling: the story's current one, or dots along all of this step's paths
  let carried: V | null = null;
  if (moment && !moment.saying) {
    const p = along([at.get(moment.from)!, at.get(moment.to)!], moment.progress);
    const here: V = [p[0], p[1] + 0.55, p[2]];
    carried = here;
    items.push({ depth: 1e6, draw: () => orb(loose, here, 0.2, moment.reply ? "#34D399" : "#FBBF24") });
  }
  for (const path of moment ? [] : step.paths) {
    const pts = path.map(id => at.get(id)!);
    if (pts.length < 2) continue;
    for (let k = 0; k < 3; k++) {
      const p = along(pts, (time / (0.9 * (pts.length - 1) + 0.6) + k / 3) % 1);
      const dot: V = [p[0], p[1] + 0.35, p[2]];
      items.push({ depth: pr(dot)[2], draw: () => orb(loose, dot, 0.13, "#FBBF24") });
    }
  }
  items.sort((a, b) => a.depth - b.depth).forEach(i => i.draw());

  // labels last, so they are never hidden
  ctx.font = `600 ${size}px system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const wanted = data.nodes.map(n => {
    const [x, , z] = at.get(n.id)!;
    const p = pr([x, 0, z + 0.62 * grow]), middle = pr([x, 0, z]);
    const text = step.down.includes(n.id) ? n.label + " (down)" : n.label;
    // under the object, so the label never hides it
    const y = Math.min(h - size, Math.max(p[1], middle[1] + size * 0.9) + size * 0.5);
    return { id: n.id, text, x: middle[0], y, w: ctx.measureText(text).width + 12, h: size * 1.6 };
  });
  const placed = placeLabels(wanted, w);
  for (const l of placed) {
    ctx.globalAlpha = focused(l.id) ? 1 : 0.5;
    ctx.fillStyle = col.surface; ctx.globalAlpha *= 0.92; ctx.fillRect(l.x - l.w / 2, l.y - l.h / 2, l.w, l.h); ctx.globalAlpha = 1;
    ctx.strokeStyle = step.down.includes(l.id) ? DOWN : active.has(l.id) ? "#3B82F6" : col.line; ctx.lineWidth = 1; ctx.strokeRect(l.x - l.w / 2, l.y - l.h / 2, l.w, l.h);
    ctx.fillStyle = col.text; ctx.fillText(l.text, l.x, l.y);
    ctx.globalAlpha = 1;
  }

  // the words: first the sender speaks, then the message carries its own tag along the top
  if (moment) {
    if (moment.saying) {
      const n = at.get(moment.from)!, head = pr([n[0], 1.5 * grow, n[2]]);
      note(ctx, moment.say, w, size, col.surface, col.text, "#3B82F6", "#3B82F6", [head[0], head[1]]);
    } else if (carried) {
      const p = pr(carried), colour = moment.reply ? REPLY : REQUEST;
      note(ctx, moment.tag, w, size, colour, "#FFFFFF", "#FFFFFF", colour, [p[0], p[1]]);
    }
  }
  return data.nodes.map(n => {
    const [x, , z] = at.get(n.id)!;
    const p = pr([x, 0.7 * grow, z]), top = pr([x, 1.5 * grow, z]);
    return { id: n.id, x: p[0], y: p[1], r: Math.max(24, Math.abs(p[1] - top[1]) * 1.2), label: placed.find(l => l.id === n.id)! };
  });
}

/** The object or label under a tap, if any. */
export function hitTest(hits: Hit[], x: number, y: number): string | null {
  const label = hits.find(t => Math.abs(x - t.label.x) <= t.label.w / 2 && Math.abs(y - t.label.y) <= t.label.h / 2);
  if (label) return label.id;
  const near = hits.map(t => ({ id: t.id, d: Math.hypot(x - t.x, y - t.y) / t.r })).sort((a, b) => a.d - b.d)[0];
  return near && near.d <= 1 ? near.id : null;
}
