/** A very small 3D renderer on a 2D canvas: boxes, cylinders and spheres, drawn back to front. No libraries. */
export type V = [number, number, number];
export interface SceneNode { id: string; kind: string; label: string; x: number; z: number }
export interface SceneStep { paths: string[][]; text: string; down: string[] }
export interface SceneData { nodes: SceneNode[]; steps: SceneStep[] }
export interface View { yaw: number; pitch: number; zoom: number }
interface Colors { text: string; surface: string; line: string }
interface Item { depth: number; draw: () => void }

const SPACING = 2.4;
const COLORS: Record<string, string> = {
  user: "#6366F1", phone: "#6366F1", server: "#3B82F6", db: "#10B981", cache: "#F59E0B", lb: "#8B5CF6",
  queue: "#EC4899", cdn: "#06B6D4", gate: "#8B5CF6", worker: "#0EA5E9", screen: "#64748B", store: "#059669",
  cloud: "#94A3B8", doc: "#A78BFA", box: "#60A5FA", lock: "#EAB308",
};
const DOWN = "#EF4444";

const shade = (hex: string, k: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(Math.min(255, v * k)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};

export function makeProjector(data: SceneData, view: View, w: number, h: number) {
  const xs = data.nodes.map(n => n.x * SPACING), zs = data.nodes.map(n => n.z * SPACING);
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
type Projector = ReturnType<typeof makeProjector>;

function face(ctx: CanvasRenderingContext2D, project: Projector, items: Item[], pts: V[], fill: string) {
  const s = pts.map(project);
  items.push({
    depth: s.reduce((a, p) => a + p[2], 0) / s.length,
    draw: () => {
      ctx.beginPath(); s.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath();
      ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = "rgba(15,23,42,.28)"; ctx.lineWidth = 1; ctx.stroke();
    },
  });
}

function box(ctx: CanvasRenderingContext2D, pr: Projector, it: Item[], x: number, y: number, z: number, w: number, h: number, d: number, c: string) {
  const a = x - w / 2, b = x + w / 2, e = z - d / 2, f = z + d / 2, t = y + h;
  face(ctx, pr, it, [[a, t, e], [b, t, e], [b, t, f], [a, t, f]], shade(c, 1.18));
  face(ctx, pr, it, [[a, y, f], [b, y, f], [b, t, f], [a, t, f]], shade(c, 0.95));
  face(ctx, pr, it, [[a, y, e], [b, y, e], [b, t, e], [a, t, e]], shade(c, 0.95));
  face(ctx, pr, it, [[a, y, e], [a, y, f], [a, t, f], [a, t, e]], shade(c, 0.75));
  face(ctx, pr, it, [[b, y, e], [b, y, f], [b, t, f], [b, t, e]], shade(c, 0.75));
}

function cylinder(ctx: CanvasRenderingContext2D, pr: Projector, it: Item[], x: number, y: number, z: number, r: number, h: number, c: string) {
  const n = 18, top: V[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
    const p: V = [x + Math.cos(a) * r, y, z + Math.sin(a) * r], q: V = [x + Math.cos(b) * r, y, z + Math.sin(b) * r];
    face(ctx, pr, it, [p, q, [q[0], y + h, q[2]], [p[0], y + h, p[2]]], shade(c, 0.72 + 0.28 * Math.abs(Math.sin(a))));
    top.push([p[0], y + h, p[2]]);
  }
  face(ctx, pr, it, top, shade(c, 1.2));
}

function sphere(ctx: CanvasRenderingContext2D, pr: Projector, it: Item[], x: number, y: number, z: number, r: number, c: string) {
  const p = pr([x, y, z]), e = pr([x, y + r, z]);
  const rad = Math.max(2, Math.hypot(e[0] - p[0], e[1] - p[1]) / Math.max(0.35, 1)) * 1.25;
  it.push({
    depth: p[2] + r,
    draw: () => {
      const g = ctx.createRadialGradient(p[0] - rad * 0.35, p[1] - rad * 0.35, rad * 0.1, p[0], p[1], rad);
      g.addColorStop(0, shade(c, 1.45)); g.addColorStop(1, shade(c, 0.7));
      ctx.beginPath(); ctx.arc(p[0], p[1], rad, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    },
  });
}

function shape(ctx: CanvasRenderingContext2D, pr: Projector, it: Item[], kind: string, x: number, z: number, c: string) {
  const B = (dx: number, y: number, dz: number, w: number, h: number, d: number, col = c) => box(ctx, pr, it, x + dx, y, z + dz, w, h, d, col);
  const C = (dx: number, y: number, dz: number, r: number, h: number, col = c) => cylinder(ctx, pr, it, x + dx, y, z + dz, r, h, col);
  const S = (dx: number, y: number, dz: number, r: number, col = c) => sphere(ctx, pr, it, x + dx, y, z + dz, r, col);
  switch (kind) {
    case "user": C(0, 0, 0, 0.34, 0.7); S(0, 1.08, 0, 0.27); break;
    case "phone": B(0, 0, 0, 0.62, 1.25, 0.16); B(0, 0.14, 0.09, 0.5, 0.98, 0.02, "#E0E7FF"); break;
    case "server": for (let i = 0; i < 3; i++) B(0, i * 0.44, 0, 0.95, 0.36, 0.8); break;
    case "db": for (let i = 0; i < 3; i++) C(0, i * 0.42, 0, 0.55, 0.34); break;
    case "store": C(0, 0, 0, 0.7, 0.85); C(0, 0.9, 0, 0.74, 0.1); break;
    case "cache": B(0, 0, 0, 1.15, 0.28, 0.8); B(0, 0.36, 0, 0.85, 0.28, 0.6); B(0, 0.72, 0, 0.5, 0.2, 0.4); break;
    case "lb": C(0, 0, 0, 0.62, 0.22); C(0, 0.22, 0, 0.42, 0.4); C(0, 0.62, 0, 0.2, 0.45); break;
    case "queue": for (let i = 0; i < 4; i++) B(-0.57 + i * 0.38, 0, 0, 0.3, 0.55, 0.5); break;
    case "cdn": C(0, 0, 0, 0.16, 0.45, "#64748B"); S(0, 0.9, 0, 0.48); break;
    case "gate": B(-0.48, 0, 0, 0.24, 1.1, 0.4); B(0.48, 0, 0, 0.24, 1.1, 0.4); B(0, 1.1, 0, 1.2, 0.24, 0.45); break;
    case "worker": B(0, 0, 0, 0.82, 0.7, 0.72); B(0, 0.76, 0, 0.4, 0.34, 0.4, "#F59E0B"); break;
    case "screen": B(0, 0, 0, 0.5, 0.1, 0.4); B(0, 0.1, 0, 0.12, 0.35, 0.12); B(0, 0.45, 0, 1.15, 0.75, 0.1); break;
    case "cloud": S(-0.38, 0.62, 0, 0.32); S(0.38, 0.62, 0, 0.32); S(0, 0.85, 0, 0.45); break;
    case "doc": for (let i = 0; i < 4; i++) B(i * 0.04, i * 0.16, -i * 0.04, 0.85, 0.1, 1.0); break;
    case "lock": B(0, 0, 0, 0.85, 0.65, 0.5); B(-0.25, 0.65, 0, 0.12, 0.35, 0.14, "#94A3B8"); B(0.25, 0.65, 0, 0.12, 0.35, 0.14, "#94A3B8"); B(0, 1.0, 0, 0.62, 0.12, 0.14, "#94A3B8"); break;
    default: B(0, 0, 0, 0.9, 0.8, 0.8);
  }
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
  const at = new Map(data.nodes.map(n => [n.id, [n.x * SPACING, 0.5, n.z * SPACING] as V]));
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

  const items: Item[] = [];
  for (const n of data.nodes) {
    const [x, , z] = at.get(n.id)!;
    shape(ctx, pr, items, n.kind, x, z, step.down.includes(n.id) ? DOWN : COLORS[n.kind] ?? "#60A5FA");
  }
  // messages travelling along this step's paths
  for (const path of step.paths) {
    const pts = path.map(id => at.get(id)!);
    if (pts.length < 2) continue;
    for (let k = 0; k < 3; k++) {
      const p = along(pts, (time / (0.9 * (pts.length - 1) + 0.6) + k / 3) % 1);
      sphere(ctx, pr, items, p[0], p[1] + 0.35, p[2], 0.13, "#FBBF24");
    }
  }
  items.sort((a, b) => a.depth - b.depth).forEach(i => i.draw());

  // labels last, so they are never hidden
  const size = w < 520 ? 11 : 13;
  ctx.font = `600 ${size}px system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const wanted = data.nodes.map(n => {
    const [x, , z] = at.get(n.id)!;
    const p = pr([x, 1.75, z]);
    const text = step.down.includes(n.id) ? n.label + " (down)" : n.label;
    return { id: n.id, text, x: p[0], y: p[1], w: ctx.measureText(text).width + 12, h: size * 1.6 };
  });
  for (const l of placeLabels(wanted, w)) {
    ctx.fillStyle = col.surface; ctx.globalAlpha = 0.92; ctx.fillRect(l.x - l.w / 2, l.y - l.h / 2, l.w, l.h); ctx.globalAlpha = 1;
    ctx.strokeStyle = step.down.includes(l.id) ? DOWN : active.has(l.id) ? "#3B82F6" : col.line; ctx.lineWidth = 1; ctx.strokeRect(l.x - l.w / 2, l.y - l.h / 2, l.w, l.h);
    ctx.fillStyle = col.text; ctx.fillText(l.text, l.x, l.y);
  }
}
