/** The objects in a 3D scene (people, phones, server racks, conveyor belts...), built from a few solid shapes. */
import type { V, View } from "./engine";

export interface Pen { ctx: CanvasRenderingContext2D; pr: (p: V) => V; view: View; time: number }
/** One solid of an object. Higher layers sit on top; within a layer the farther one is drawn first. */
interface Part { layer: number; depth: number; draw: () => void }
/** A flat detail painted on a face. Points are fractions of the face: u to the right, v upwards. */
interface Decal { pts: [number, number][]; fill: string }
type Side = "front" | "back" | "top" | "left" | "right";

export const DOWN = "#EF4444";

export const shade = (hex: string, k: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(Math.max(0, Math.min(255, v * k))));
  return "#" + c.map(v => v.toString(16).padStart(2, "0")).join("");
};

const rect = (u: number, v: number, w: number, h: number, fill: string): Decal => ({ pts: [[u, v], [u + w, v], [u + w, v + h], [u, v + h]], fill });
const poly = (pts: [number, number][], fill: string): Decal => ({ pts, fill });
/** A round dot; rx and ry are fractions of the face's width and height. */
const dot = (u: number, v: number, rx: number, ry: number, fill: string): Decal => ({
  pts: Array.from({ length: 12 }, (_, i): [number, number] => [u + Math.cos(i * Math.PI / 6) * rx, v + Math.sin(i * Math.PI / 6) * ry]), fill,
});

/** How much a surface with this outward direction faces the viewer (positive means visible). */
const facing = (view: View, nx: number, ny: number, nz: number) => (nx * Math.sin(view.yaw) + nz * Math.cos(view.yaw)) * Math.cos(view.pitch) + ny * Math.sin(view.pitch);

/** Screen pixels per world unit around a point. */
const unit = (p: Pen, at: V) => {
  const a = p.pr(at), b = p.pr([at[0] + 0.1, at[1], at[2]]), c = p.pr([at[0], at[1], at[2] + 0.1]);
  return Math.hypot(b[0] - a[0], c[0] - a[0]) * 10;
};

function trace(p: Pen, pts: V[]) {
  p.ctx.beginPath();
  pts.map(p.pr).forEach((q, i) => (i ? p.ctx.lineTo(q[0], q[1]) : p.ctx.moveTo(q[0], q[1])));
}

function fillFace(p: Pen, pts: V[], fill: string, edge = "rgba(15,23,42,.3)") {
  trace(p, pts); p.ctx.closePath();
  p.ctx.fillStyle = fill; p.ctx.fill(); p.ctx.strokeStyle = edge; p.ctx.lineWidth = 1; p.ctx.stroke();
}

function builder(p: Pen, x: number, z: number) {
  const parts: Part[] = [];
  const add = (layer: number, centre: V, draw: () => void) => parts.push({ layer, depth: p.pr(centre)[2], draw });

  function box(layer: number, dx: number, y: number, dz: number, w: number, h: number, d: number, c: string, decals: Partial<Record<Side, Decal[]>> = {}) {
    const a = x + dx - w / 2, b = a + w, e = z + dz - d / 2, f = e + d, t = y + h;
    // each side: outward direction, brightness, bottom-left corner, "right" edge, "up" edge
    const sides: [Side, V, number, V, V, V][] = [
      ["top", [0, 1, 0], 1.18, [a, t, f], [w, 0, 0], [0, 0, -d]],
      ["front", [0, 0, 1], 0.98, [a, y, f], [w, 0, 0], [0, h, 0]],
      ["back", [0, 0, -1], 0.9, [b, y, e], [-w, 0, 0], [0, h, 0]],
      ["left", [-1, 0, 0], 0.76, [a, y, e], [0, 0, d], [0, h, 0]],
      ["right", [1, 0, 0], 0.76, [b, y, f], [0, 0, -d], [0, h, 0]],
    ];
    add(layer, [x + dx, y + h / 2, z + dz], () => {
      for (const [name, n, k, o, U, W] of sides) {
        if (facing(p.view, n[0], n[1], n[2]) <= 0) continue;
        const at = (u: number, v: number): V => [o[0] + U[0] * u + W[0] * v, o[1] + U[1] * u + W[1] * v, o[2] + U[2] * u + W[2] * v];
        fillFace(p, [at(0, 0), at(1, 0), at(1, 1), at(0, 1)], shade(c, k));
        for (const dec of decals[name] ?? []) { trace(p, dec.pts.map(([u, v]) => at(u, v))); p.ctx.closePath(); p.ctx.fillStyle = dec.fill; p.ctx.fill(); }
      }
    });
  }

  /** An upright cylinder, or a cone shape when the top radius differs. */
  function cyl(layer: number, dx: number, y: number, dz: number, r: number, h: number, c: string, top = r, cap = shade(c, 1.2)) {
    const n = 22, ring = (rad: number, yy: number, i: number): V => [x + dx + Math.cos(i / n * Math.PI * 2) * rad, yy, z + dz + Math.sin(i / n * Math.PI * 2) * rad];
    add(layer, [x + dx, y + h / 2, z + dz], () => {
      for (let i = 0; i < n; i++) {
        const m = (i + 0.5) / n * Math.PI * 2;
        if (facing(p.view, Math.cos(m), (r - top) / h, Math.sin(m)) <= 0) continue;
        const light = shade(c, 0.78 + 0.3 * Math.max(0, Math.cos(m + p.view.yaw - 2.2)));
        fillFace(p, [ring(r, y, i), ring(r, y, i + 1), ring(top, y + h, i + 1), ring(top, y + h, i)], light, light);
      }
      fillFace(p, Array.from({ length: n }, (_, i) => ring(top, y + h, i)), cap);
    });
  }

  function ball(layer: number, dx: number, y: number, dz: number, r: number, c: string, over?: () => void) {
    const centre: V = [x + dx, y, z + dz];
    add(layer, centre, () => { orb(p, centre, r, c); over?.(); });
  }

  /** A thick line through some points, for cables, antennas and shackles. */
  function tube(layer: number, pts: [number, number, number][], width: number, c: string) {
    const world = pts.map(([a, b, d]): V => [x + a, b, z + d]);
    const mid = world[Math.floor(world.length / 2)];
    add(layer, mid, () => {
      trace(p, world); p.ctx.strokeStyle = c; p.ctx.lineWidth = Math.max(1.5, width * unit(p, mid)); p.ctx.lineCap = "round"; p.ctx.lineJoin = "round"; p.ctx.stroke();
    });
  }

  const draw = () => parts.sort((a, b) => a.layer - b.layer || a.depth - b.depth).forEach(q => q.draw());
  return { box, cyl, ball, tube, draw };
}

/** A shaded sphere. */
export function orb(p: Pen, centre: V, r: number, c: string) {
  const q = p.pr(centre), rad = Math.max(1.5, unit(p, centre) * r);
  const g = p.ctx.createRadialGradient(q[0] - rad * 0.35, q[1] - rad * 0.4, rad * 0.08, q[0], q[1], rad);
  g.addColorStop(0, shade(c, 1.45)); g.addColorStop(1, shade(c, 0.68));
  p.ctx.beginPath(); p.ctx.arc(q[0], q[1], rad, 0, Math.PI * 2); p.ctx.fillStyle = g; p.ctx.fill();
}

/** Latitude lines and slowly turning meridians on the visible half of a sphere. */
function globeLines(p: Pen, centre: V, r: number, spin: number) {
  const point = (lat: number, lon: number): [V, boolean] => {
    const n: V = [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)];
    return [[centre[0] + n[0] * r, centre[1] + n[1] * r, centre[2] + n[2] * r], facing(p.view, n[0], n[1], n[2]) > 0.05];
  };
  const line = (f: (t: number) => [V, boolean]) => {
    let run: V[] = [];
    const flush = () => { if (run.length > 1) { trace(p, run); p.ctx.strokeStyle = "rgba(255,255,255,.75)"; p.ctx.lineWidth = 1; p.ctx.stroke(); } run = []; };
    for (let i = 0; i <= 28; i++) { const [v, seen] = f(i / 28); if (seen) run.push(v); else flush(); }
    flush();
  };
  for (const lat of [-0.6, 0, 0.6]) line(t => point(lat, t * Math.PI * 2));
  for (let k = 0; k < 6; k++) line(t => point((t - 0.5) * Math.PI, spin + k * Math.PI / 3));
}

/** Draws one object standing at (x, z). A broken one is red all over, with red warning lights. */
export function drawObject(p: Pen, kind: string, x: number, z: number, colour: string, down: boolean) {
  const { box, cyl, ball, tube, draw } = builder(p, x, z);
  const c = down ? DOWN : colour;
  /** Fixed colours (metal, skin, paper) turn reddish when the object is broken. */
  const K = (hex: string) => {
    if (!down) return hex;
    const n = parseInt(hex.slice(1), 16), light = (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255;
    return shade(DOWN, 0.35 + light * 0.85);
  };
  const t = down ? 0 : p.time;
  const blink = (seed: number, on: string, off: string) => (down ? (Math.floor(p.time * 2 + seed) % 2 ? "#FCA5A5" : "#7F1D1D") : Math.floor(t * 3 + seed * 1.7 + x) % 4 ? on : off);
  const towards = (r: number): [number, number] => [Math.sin(p.view.yaw) * r, Math.cos(p.view.yaw) * r];

  switch (kind) {
    case "user": {
      for (const s of [-0.13, 0.13]) box(0, s, 0, 0, 0.18, 0.46, 0.22, K("#334155"));
      for (const s of [-0.4, 0.4]) box(1, s, 0.5, 0, 0.12, 0.42, 0.18, shade(c, 0.85));
      cyl(1, 0, 0.45, 0, 0.34, 0.56, c, 0.24);
      ball(2, 0, 1.24, 0, 0.25, K("#F2C29B"));
      cyl(3, 0, 1.38, 0, 0.22, 0.12, K("#5B4330"), 0.12);
      break;
    }
    case "phone": {
      const screen = [rect(0.08, 0.08, 0.84, 0.84, K("#EEF2FF")), rect(0.08, 0.78, 0.84, 0.14, c), rect(0.16, 0.62, 0.5, 0.09, K("#C7D2FE")),
        rect(0.34, 0.47, 0.5, 0.09, c), rect(0.16, 0.32, 0.58, 0.09, K("#C7D2FE")), rect(0.16, 0.13, 0.68, 0.08, K("#FFFFFF")),
        rect(0.36, 0.945, 0.28, 0.022, "#64748B"), rect(0.34, 0.028, 0.32, 0.022, "#9CA3AF")];
      box(0, 0, 0, 0, 0.8, 0.08, 0.38, K("#475569"));
      box(1, 0, 0.08, 0, 0.74, 1.35, 0.12, K("#1F2937"), { front: screen, back: [rect(0.06, 0.04, 0.88, 0.92, c), dot(0.25, 0.86, 0.09, 0.05, "#111827"), dot(0.25, 0.72, 0.09, 0.05, "#111827")] });
      break;
    }
    case "server": {
      const front: Decal[] = [], side: Decal[] = [];
      for (let i = 0; i < 4; i++) {
        const v = 0.05 + i * 0.235;
        front.push(rect(0.07, v, 0.86, 0.19, c), rect(0.07, v + 0.165, 0.86, 0.025, shade(c, 1.35)));
        for (let k = 0; k < 5; k++) front.push(rect(0.13 + k * 0.085, v + 0.04, 0.035, 0.1, shade(c, 0.45)));
        front.push(dot(0.68, v + 0.095, 0.035, 0.025, blink(i, "#4ADE80", "#14532D")), dot(0.81, v + 0.095, 0.035, 0.025, blink(i + 2, "#FDE047", "#713F12")));
        side.push(rect(0.14, v + 0.05, 0.72, 0.03, K("#475569")), rect(0.14, v + 0.12, 0.72, 0.03, K("#475569")));
      }
      for (const s of [-0.36, 0.36]) box(0, s, 0, 0, 0.18, 0.08, 0.62, K("#0F172A"));
      box(1, 0, 0.08, 0, 1.0, 1.34, 0.74, K("#1E293B"), { front, back: front, left: side, right: side, top: [rect(0.12, 0.2, 0.76, 0.08, K("#475569")), rect(0.12, 0.46, 0.76, 0.08, K("#475569")), rect(0.12, 0.72, 0.76, 0.08, K("#475569"))] });
      break;
    }
    case "db": {
      for (let i = 0; i < 3; i++) {
        const y = i * 0.45;
        cyl(i * 3, 0, y, 0, 0.6, 0.35, c);
        if (i < 2) cyl(i * 3 + 1, 0, y + 0.35, 0, 0.44, 0.1, K("#334155"));
        const [lx, lz] = towards(0.61);
        ball(i * 3 + 2, lx, y + 0.17, lz, 0.05, blink(i, "#BBF7D0", "#065F46"));
      }
      cyl(9, 0, 1.25, 0, 0.4, 0.012, shade(c, 1.3)); cyl(10, 0, 1.262, 0, 0.1, 0.02, K("#E2E8F0"));
      break;
    }
    case "store": {
      cyl(0, 0, 0, 0, 0.46, 0.9, c, 0.66);
      cyl(1, 0, 0.9, 0, 0.7, 0.09, shade(c, 1.15), 0.7, K("#064E3B"));
      box(2, -0.24, 0.96, -0.04, 0.3, 0.34, 0.26, K("#FBBF24"), { front: [rect(0.18, 0.55, 0.64, 0.12, K("#FEF3C7"))] });
      box(2, 0.22, 0.96, 0.14, 0.28, 0.22, 0.26, K("#60A5FA"), { front: [poly([[0.35, 0.2], [0.75, 0.5], [0.35, 0.8]], K("#FFFFFF"))] });
      ball(2, 0.14, 1.14, -0.27, 0.16, K("#F472B6"));
      tube(3, [[-0.68, 0.96, 0], [-0.48, 1.36, 0], [0, 1.5, 0], [0.48, 1.36, 0], [0.68, 0.96, 0]], 0.05, K("#94A3B8"));
      break;
    }
    case "cache": {
      box(0, 0, 0, 0, 1.45, 0.12, 1.2, K("#065F46"), { top: [rect(0.04, 0.12, 0.2, 0.025, K("#34D399")), rect(0.76, 0.84, 0.2, 0.025, K("#34D399")), dot(0.08, 0.88, 0.035, 0.042, K("#FCD34D")), dot(0.92, 0.12, 0.035, 0.042, K("#FCD34D"))] });
      for (let i = 0; i < 4; i++) {
        const s = -0.3 + i * 0.2;
        for (const side of [-0.53, 0.53]) box(1, side, 0.12, s * 0.9, 0.2, 0.08, 0.08, K("#CBD5E1"));
        for (const side of [-0.45, 0.45]) box(1, s, 0.12, side, 0.08, 0.08, 0.2, K("#CBD5E1"));
      }
      const glow = down || Math.sin(t * 4) > -0.4 ? K("#FFFFFF") : "#FDE68A";
      box(2, 0, 0.12, 0, 0.88, 0.34, 0.72, c, { top: [poly([[0.58, 0.94], [0.3, 0.46], [0.48, 0.46], [0.4, 0.06], [0.72, 0.6], [0.53, 0.6]], glow)] });
      break;
    }
    case "lb": {
      cyl(0, 0, 0, 0, 0.42, 0.1, K("#475569"));
      cyl(1, 0, 0.1, 0, 0.16, 0.3, K("#64748B"));
      cyl(2, 0, 0.4, 0, 0.76, 0.34, c, 0.76, shade(c, 1.12));
      // one way in from the left, three ways out to the right
      const flat = (pts: [number, number][]) => tube(3, pts.map(([a, d]): [number, number, number] => [a, 0.76, d]), 0.075, down ? "#FEE2E2" : "#FFFFFF");
      flat([[-0.6, 0], [-0.14, 0]]);
      for (const dz of [-0.38, 0, 0.38]) { flat([[-0.14, 0], [0.5, dz]]); const a = Math.atan2(dz, 0.64); flat([[0.5 - Math.cos(a - 0.6) * 0.18, dz - Math.sin(a - 0.6) * 0.18], [0.5, dz], [0.5 - Math.cos(a + 0.6) * 0.18, dz - Math.sin(a + 0.6) * 0.18]]); }
      ball(4, -0.14, 0.82, 0, 0.11, blink(0, "#FDE047", "#FACC15"));
      break;
    }
    case "queue": {
      for (const a of [-0.68, 0.68]) for (const d of [-0.24, 0.24]) box(0, a, 0, d, 0.1, 0.34, 0.1, K("#475569"));
      const stripes = Array.from({ length: 6 }, (_, i) => rect(((i / 6 + t * 0.18) % 1) * 0.95, 0.06, 0.035, 0.88, K("#64748B")));
      const rollers = [rect(0.02, 0.2, 0.96, 0.6, c), ...Array.from({ length: 5 }, (_, i) => dot(0.12 + i * 0.19, 0.5, 0.028, 0.24, K("#F8FAFC")))];
      box(1, 0, 0.34, 0, 1.74, 0.2, 0.7, K("#1E293B"), { top: stripes, front: rollers, back: rollers });
      // parcels waiting their turn, in a line
      for (let k = 0; k < 3; k++) {
        const u = down ? 0.1 + k * 0.27 : (t * 0.18 + k / 3) % 1;
        box(2, -0.7 + u * 1.4, 0.54, 0, 0.32, 0.32, 0.4, K("#D9A066"), { top: [rect(0.4, 0, 0.2, 1, c)], front: [rect(0.4, 0.45, 0.2, 0.55, c)], back: [rect(0.4, 0.45, 0.2, 0.55, c)] });
      }
      break;
    }
    case "cdn": {
      cyl(0, 0, 0, 0, 0.38, 0.1, K("#475569"));
      cyl(1, 0, 0.1, 0, 0.07, 0.24, K("#94A3B8"));
      const centre: V = [x, 0.9, z];
      ball(2, 0, 0.9, 0, 0.58, c, () => {
        globeLines(p, centre, 0.58, t * 0.4);
        for (const [lat, lon] of [[0.5, 0.4], [-0.2, 2.4], [0.2, 4.5]]) {
          const n: V = [Math.cos(lat) * Math.cos(lon + t * 0.4), Math.sin(lat), Math.cos(lat) * Math.sin(lon + t * 0.4)];
          if (facing(p.view, n[0], n[1], n[2]) > 0.1) orb(p, [x + n[0] * 0.6, 0.9 + n[1] * 0.6, z + n[2] * 0.6], 0.08, K("#FBBF24"));
        }
      });
      break;
    }
    case "gate": {
      const shield = [poly([[0.5, 0.08], [0.43, 0.4], [0.43, 0.88], [0.57, 0.88], [0.57, 0.4]], K("#FFFFFF")), dot(0.14, 0.5, 0.035, 0.2, blink(0, "#4ADE80", "#14532D")), dot(0.86, 0.5, 0.035, 0.2, blink(0, "#4ADE80", "#14532D"))];
      for (const s of [-0.62, 0.62]) { box(0, s, 0, 0, 0.34, 0.1, 0.52, K("#475569")); box(1, s, 0.1, 0, 0.22, 1.05, 0.34, c); }
      for (let i = 0; i < 6; i++) box(2, -0.425 + i * 0.17, 0.52, 0, 0.17, 0.13, 0.1, i % 2 ? K("#FFFFFF") : K("#DC2626"));
      box(3, 0, 1.15, 0, 1.58, 0.28, 0.42, shade(c, 0.9), { front: shield, back: shield });
      break;
    }
    case "worker": {
      for (const s of [-0.2, 0.2]) box(0, s, 0, 0, 0.24, 0.18, 0.42, K("#334155"));
      for (const s of [-0.47, 0.47]) box(1, s, 0.3, 0, 0.14, 0.46, 0.2, K("#94A3B8"));
      const panel = [rect(0.18, 0.28, 0.64, 0.48, K("#E2E8F0")), dot(0.33, 0.52, 0.07, 0.09, blink(0, "#22C55E", "#166534")), dot(0.5, 0.52, 0.07, 0.09, blink(1, "#F59E0B", "#92400E")), dot(0.67, 0.52, 0.07, 0.09, blink(2, "#3B82F6", "#1E40AF"))];
      box(1, 0, 0.18, 0, 0.76, 0.62, 0.52, c, { front: panel });
      const face = [rect(0.1, 0.14, 0.8, 0.72, K("#0F172A")), dot(0.32, 0.6, 0.09, 0.11, down ? "#FCA5A5" : "#22D3EE"), dot(0.68, 0.6, 0.09, 0.11, down ? "#FCA5A5" : "#22D3EE"), rect(0.34, 0.27, 0.32, 0.08, down ? "#FCA5A5" : "#22D3EE")];
      box(2, 0, 0.84, 0, 0.6, 0.44, 0.46, K("#CBD5E1"), { front: face });
      tube(3, [[0, 1.28, 0], [0, 1.45, 0]], 0.05, K("#64748B"));
      ball(4, 0, 1.49, 0, 0.08, blink(1, "#FBBF24", "#B45309"));
      break;
    }
    case "screen": {
      const ui = [rect(0.05, 0.07, 0.9, 0.86, K("#EFF6FF")), rect(0.05, 0.78, 0.9, 0.15, c), ...[0.22, 0.4, 0.3, 0.52, 0.44].map((h, i) => rect(0.13 + i * 0.1, 0.15, 0.065, h, K(i % 2 ? "#3B82F6" : "#10B981"))),
        rect(0.66, 0.52, 0.22, 0.07, K("#94A3B8")), rect(0.66, 0.38, 0.17, 0.07, K("#CBD5E1")), rect(0.66, 0.24, 0.2, 0.07, K("#CBD5E1"))];
      box(0, 0, 0, -0.14, 0.58, 0.07, 0.4, K("#475569"));
      box(1, 0, 0.07, -0.2, 0.14, 0.38, 0.1, K("#64748B"));
      box(2, 0, 0.42, -0.14, 1.34, 0.9, 0.1, K("#1F2937"), { front: ui, back: [rect(0.04, 0.05, 0.92, 0.9, c)] });
      const keys: Decal[] = [];
      for (let r = 0; r < 3; r++) for (let k = 0; k < 8; k++) keys.push(rect(0.05 + k * 0.115, 0.1 + r * 0.29, 0.085, 0.2, K("#FFFFFF")));
      box(0, 0, 0, 0.44, 1.0, 0.07, 0.36, K("#94A3B8"), { top: keys });
      break;
    }
    case "cloud": {
      const puff = down ? DOWN : "#DCE6F2";
      ball(0, -0.48, 0.66, 0, 0.34, puff); ball(0, 0.48, 0.66, 0, 0.34, puff); ball(0, 0, 0.9, -0.08, 0.5, puff);
      ball(0, -0.2, 0.64, 0.22, 0.34, puff); ball(0, 0.24, 0.64, 0.2, 0.33, puff);
      break;
    }
    case "doc": {
      const lines = [rect(0.12, 0.8, 0.52, 0.09, c), ...[0.66, 0.55, 0.44, 0.33, 0.22, 0.11].map((v, i) => rect(0.12, v, i % 3 === 2 ? 0.48 : 0.76, 0.045, K("#94A3B8"))), poly([[0.76, 1], [1, 0.82], [1, 1]], shade(c, 0.9))];
      box(0, 0, 0, -0.06, 1.1, 0.09, 0.62, K("#475569"));
      box(1, 0.16, 0.09, -0.24, 0.88, 1.18, 0.05, shade(c, 0.8));
      box(2, 0.08, 0.09, -0.11, 0.9, 1.2, 0.05, shade(c, 1.1));
      box(3, -0.02, 0.09, 0.03, 0.92, 1.22, 0.06, K("#F8FAFC"), { front: lines, back: [rect(0, 0, 1, 1, c)] });
      break;
    }
    case "lock": {
      tube(0, [[-0.28, 0.68, 0], ...Array.from({ length: 11 }, (_, i): [number, number, number] => [-Math.cos(i / 10 * Math.PI) * 0.28, 1.02 + Math.sin(i / 10 * Math.PI) * 0.3, 0]), [0.28, 0.68, 0]], 0.13, K("#94A3B8"));
      const hole = [dot(0.5, 0.6, 0.1, 0.14, K("#422006")), poly([[0.45, 0.56], [0.55, 0.56], [0.6, 0.18], [0.4, 0.18]], K("#422006"))];
      box(1, 0, 0, 0, 0.98, 0.78, 0.46, c, { front: hole, back: hole });
      break;
    }
    default: {
      // any other component: a module with a label plate and connection ports
      const plate = [rect(0.1, 0.52, 0.8, 0.34, K("#EFF6FF")), rect(0.18, 0.71, 0.5, 0.06, c), rect(0.18, 0.6, 0.64, 0.05, K("#94A3B8")), ...[0, 1, 2, 3].map(i => rect(0.13 + i * 0.2, 0.17, 0.12, 0.18, K("#1E293B")))];
      box(0, 0, 0, 0, 1.06, 0.1, 0.92, K("#475569"));
      box(1, 0, 0.1, 0, 0.94, 0.82, 0.8, c, { front: plate, back: plate, top: [rect(0.3, 0.3, 0.4, 0.4, shade(c, 1.35)), dot(0.82, 0.8, 0.05, 0.06, blink(0, "#4ADE80", "#14532D"))] });
    }
  }
  draw();
}
