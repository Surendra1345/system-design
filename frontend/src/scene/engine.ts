/** A very small 3D renderer on a 2D canvas: the floor, the links, the objects drawn back to front, and the labels. No libraries. */
import { DOWN, drawObject, orb, type Pen } from "./shapes";

export type V = [number, number, number];
export interface SceneNode { id: string; kind: string; label: string; x: number; z: number }
export interface SceneStep { paths: string[][]; text: string; down: string[] }
export interface SceneData { nodes: SceneNode[]; steps: SceneStep[] }
export interface View { yaw: number; pitch: number; zoom: number }
interface Colors { text: string; surface: string; line: string }
interface Item { depth: number; draw: () => void }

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

export function render(ctx: CanvasRenderingContext2D, data: SceneData, stepIndex: number, view: View, w: number, h: number, time: number, col: Colors) {
  const pr = makeProjector(data, view, w, h);
  const step = data.steps[stepIndex];
  const at = new Map(data.nodes.map(n => [n.id, [n.x * SPACING, 0.5, n.z * ROW] as V]));
  const active = new Set(step.paths.flat());
  ctx.clearRect(0, 0, w, h);

  // floor tiles under each node
  for (const n of data.nodes) {
    const [x, , z] = at.get(n.id)!;
    const c = [[x - 0.95, 0, z - 0.85], [x + 0.95, 0, z - 0.85], [x + 0.95, 0, z + 0.85], [x - 0.95, 0, z + 0.85]].map(p => pr(p as V));
    ctx.beginPath(); c.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath();
    ctx.fillStyle = step.down.includes(n.id) ? "rgba(239,68,68,.20)" : active.has(n.id) ? "rgba(59,130,246,.18)" : "rgba(100,116,139,.12)"; ctx.fill();
  }
  // links: every connection the lesson ever uses, with this step's ones highlighted
  const seen = new Map<string, boolean>();
  data.steps.forEach((s, si) => s.paths.forEach(p => p.slice(1).forEach((b, i) => {
    const key = [p[i], b].sort().join("~");
    seen.set(key, seen.get(key) || si === stepIndex);
  })));
  for (const [key, on] of seen) {
    const [a, b] = key.split("~");
    if (a === b) continue;
    const p = pr([at.get(a)![0], 0.05, at.get(a)![2]]), q = pr([at.get(b)![0], 0.05, at.get(b)![2]]);
    ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]);
    ctx.strokeStyle = on ? "#3B82F6" : col.line; ctx.lineWidth = on ? 3 : 1.5; ctx.setLineDash(on ? [] : [4, 5]); ctx.stroke();
  }
  ctx.setLineDash([]);

  // objects are drawn a little larger than their world size, more so on a narrow screen
  const grow = w < 520 ? 1.35 : 1.05;
  const items: Item[] = data.nodes.map(n => {
    const [x, , z] = at.get(n.id)!;
    const larger = (p: V): V => pr([x + (p[0] - x) * grow, p[1] * grow, z + (p[2] - z) * grow]);
    const pen: Pen = { ctx, pr: larger, view, time };
    return { depth: pr([x, 0.6, z])[2], draw: () => drawObject(pen, n.kind, x, z, COLORS[n.kind] ?? "#60A5FA", step.down.includes(n.id)) };
  });
  const loose: Pen = { ctx, pr, view, time };
  // messages travelling along this step's paths
  for (const path of step.paths) {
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
  const size = w < 520 ? 11 : 13;
  ctx.font = `600 ${size}px system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const wanted = data.nodes.map(n => {
    const [x, , z] = at.get(n.id)!;
    const p = pr([x, 0, z + 0.62 * grow]), middle = pr([x, 0, z]);
    const text = step.down.includes(n.id) ? n.label + " (down)" : n.label;
    // under the object, so the label never hides it
    const y = Math.min(h - size, Math.max(p[1], middle[1] + size * 0.9) + size * 0.5);
    return { id: n.id, text, x: middle[0], y, w: ctx.measureText(text).width + 12, h: size * 1.6 };
  });
  for (const l of placeLabels(wanted, w)) {
    ctx.fillStyle = col.surface; ctx.globalAlpha = 0.92; ctx.fillRect(l.x - l.w / 2, l.y - l.h / 2, l.w, l.h); ctx.globalAlpha = 1;
    ctx.strokeStyle = step.down.includes(l.id) ? DOWN : active.has(l.id) ? "#3B82F6" : col.line; ctx.lineWidth = 1; ctx.strokeRect(l.x - l.w / 2, l.y - l.h / 2, l.w, l.h);
    ctx.fillStyle = col.text; ctx.fillText(l.text, l.x, l.y);
  }
}
