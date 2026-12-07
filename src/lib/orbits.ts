
const COLOR = '#88888825';
let MU = 0.01215;
let NEAR = 0.15;
let THRUST = 0;
const DURATION = 24;
const START = 0.03;
const FEW = 2000;

const random = () => Math.random();

type Member = { s: Float64Array; path: number[]; times: number[]; t: number };
type Flight = { path: ArrayLike<number>; times: ArrayLike<number> };
type Strand = { pts: Float64Array; times: Float32Array };
type Project = (flight: Flight) => Strand;
function accel(s: Float64Array, a: Float64Array): number {
  const x = s[0], y = s[1], z = s[2];
  const dx1 = x + MU, dx2 = x - 1 + MU;
  const r1 = Math.sqrt(dx1 * dx1 + y * y + z * z), r2 = Math.sqrt(dx2 * dx2 + y * y + z * z);
  const k1 = (1 - MU) / (r1 * r1 * r1), k2 = MU / (r2 * r2 * r2);
  a[0] = s[3]; a[1] = s[4]; a[2] = s[5];
  a[3] = 2 * s[4] + x - k1 * dx1 - k2 * dx2;
  a[4] = -2 * s[3] + y - k1 * y - k2 * y;
  a[5] = -k1 * z - k2 * z;
  if (THRUST !== 0) {
    const ux = s[3] - y, uy = s[4] + x, u = Math.hypot(ux, uy, s[5]);
    a[3] += (THRUST * ux) / u; a[4] += (THRUST * uy) / u; a[5] += (THRUST * s[5]) / u;
  }
  return r2 < r1 ? r2 : r1 * 0.4;
}

const k1 = new Float64Array(6), k2 = new Float64Array(6), k3 = new Float64Array(6), k4 = new Float64Array(6);
const mid = new Float64Array(6);
function step(s: Float64Array, h: number): number {
  const near = accel(s, k1);
  const dt = h * Math.min(1, near / NEAR);
  for (let i = 0; i < 6; i++) mid[i] = s[i] + 0.5 * dt * k1[i];
  accel(mid, k2);
  for (let i = 0; i < 6; i++) mid[i] = s[i] + 0.5 * dt * k2[i];
  accel(mid, k3);
  for (let i = 0; i < 6; i++) mid[i] = s[i] + dt * k3[i];
  accel(mid, k4);
  for (let i = 0; i < 6; i++) s[i] += (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  return dt;
}

function toCrossing(s0: Float64Array, h: number, tmin: number, tmax: number, path?: number[], times?: number[], count = 1) {
  const s = Float64Array.from(s0);
  let t = 0;
  const record = () => {
    if (path) path.push(s[0], s[1], s[2]);
    if (times) times.push(t);
  };
  record();
  let prev = s[1], left = count;
  for (let n = 0; n < 100000; n++) {
    t += step(s, h);
    if (t > tmin && (s[1] === 0 || s[1] > 0 !== prev > 0) && --left === 0) {
      const dtc = -s[1] / s[4];
      const a = new Float64Array(6);
      accel(s, a);
      for (let i = 0; i < 6; i++) s[i] += dtc * a[i];
      t += dtc;
      record();
      return { s, t, hit: true };
    }
    prev = s[1];
    record();
    if (t > tmax) return { s, t, hit: false };
  }
  return { s, t, hit: false };
}

function propagate(s0: Float64Array, h: number, tmax: number, path: number[], times: number[], stop?: (s: Float64Array) => boolean): Float64Array {
  const s = Float64Array.from(s0);
  let t = 0;
  path.push(s[0], s[1], s[2]);
  times.push(0);
  while (t < tmax) {
    t += step(s, h);
    path.push(s[0], s[1], s[2]);
    times.push(t);
    if (stop && stop(s)) break;
  }
  return s;
}

function correct(s0: Float64Array, free: number[], target: number[], h: number, tmin: number, tmax: number, iters: number, count = 1): Member | null {
  const s = Float64Array.from(s0);
  let path: number[] = [], times: number[] = [];
  for (let it = 0; it < iters; it++) {
    path = []; times = [];
    const base = toCrossing(s, h, tmin, tmax, path, times, count);
    if (!base.hit) return null;
    const f = target.map((i) => base.s[i]);
    if (f.every((v) => Math.abs(v) < 1e-6)) return { s, path, times, t: base.t };
    const J: number[][] = [];
    for (let j = 0; j < free.length; j++) {
      const d = 1e-6;
      const sp = Float64Array.from(s);
      sp[free[j]] += d;
      const r = toCrossing(sp, h, tmin, tmax, undefined, undefined, count);
      if (!r.hit) return null;
      J.push(target.map((i, k) => (r.s[i] - f[k]) / d));
    }
    const dx: number[] = [];
    if (free.length === 1) {
      dx.push(f[0] / J[0][0]);
    } else {
      const a = J[0][0], b = J[1][0], c = J[0][1], d = J[1][1];
      const det = a * d - b * c;
      dx.push((d * f[0] - b * f[1]) / det, (-c * f[0] + a * f[1]) / det);
    }
    if (!dx.every((v) => Math.abs(v) < 0.1)) return null;
    for (let j = 0; j < free.length; j++) s[free[j]] -= dx[j];
  }
  path = []; times = [];
  const r = toCrossing(s, h, tmin, tmax, path, times, count);
  return r.hit ? { s, path, times, t: r.t } : null;
}

function family(guess: (v: number) => Float64Array, p: number, values: number[], free: number[], target: number[], h: number, tmin: (v: number) => number, tmax: (v: number) => number, skip: number, count = 1): Member[] {
  const out: Member[] = [];
  let prev: Member | null = null, prev2: Member | null = null;
  const accept = (r: Member | null) => (r && (!prev || Math.abs(r.t - prev.t) < prev.t / 3) ? r : null);
  for (const v of values) {
    let r: Member | null = null;
    if (prev && prev2) {
      const s0 = Float64Array.from(prev.s);
      s0[p] = v;
      for (const i of free) s0[i] = prev.s[i] + ((prev.s[i] - prev2.s[i]) / (prev.s[p] - prev2.s[p])) * (v - prev.s[p]);
      r = accept(correct(s0, free, target, h, tmin(v), tmax(v), 6, count));
    }
    if (!r) r = accept(correct(guess(v), free, target, h, tmin(v), tmax(v), 8, count));
    if (!r) break;
    out.push(r);
    prev2 = prev;
    prev = r;
  }
  return out.slice(skip);
}

function ramp(a: number, b: number, factor: number): number[] {
  const out: number[] = [];
  for (let x = a; x < b; x *= factor) out.push(x);
  return out;
}

function system<T>(mu: number, near: number, draw: () => T): T {
  const mu0 = MU, near0 = NEAR;
  MU = mu; NEAR = near;
  try {
    return draw();
  } finally {
    MU = mu0; NEAR = near0;
  }
}

function jacobi(s: ArrayLike<number>): number {
  const r1 = Math.hypot(s[0] + MU, s[1], s[2]), r2 = Math.hypot(s[0] - 1 + MU, s[1], s[2]);
  return s[0] * s[0] + s[1] * s[1] + (2 * (1 - MU)) / r1 + (2 * MU) / r2 - s[3] * s[3] - s[4] * s[4] - s[5] * s[5];
}

function spaced(a: number, b: number, count: number, p: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(a + (b - a) * Math.pow(i / (count - 1), p));
  return out;
}

function lagrange(n: number): number {
  let x = n === 1 ? 1 - MU - Math.cbrt(MU / 3) : n === 2 ? 1 - MU + Math.cbrt(MU / 3) : -1 - (5 * MU) / 12;
  for (let i = 0; i < 30; i++) {
    const d1 = x + MU, d2 = x - 1 + MU;
    const f = x - ((1 - MU) * Math.sign(d1)) / (d1 * d1) - (MU * Math.sign(d2)) / (d2 * d2);
    const df = 1 + (2 * (1 - MU)) / Math.abs(d1 * d1 * d1) + (2 * MU) / Math.abs(d2 * d2 * d2);
    x -= f / df;
  }
  return x;
}

function lyapunovFamily(n: number, amplitudes: number[], h: number, start = 0.003): Member[] {
  const xL = lagrange(n);
  const d1 = Math.abs(xL + MU), d2 = Math.abs(xL - 1 + MU);
  const c2 = (1 - MU) / (d1 * d1 * d1) + MU / (d2 * d2 * d2);
  const w2 = (2 - c2 + Math.sqrt(9 * c2 * c2 - 8 * c2)) / 2;
  const guess = (x0: number) => {
    const s = new Float64Array(6);
    s[0] = x0;
    s[4] = ((xL - x0) * (w2 + 1 + 2 * c2)) / 2;
    return s;
  };
  const sign = n === 1 ? -1 : 1;
  const lead = ramp(start, amplitudes[0], 1.2);
  const values = lead.concat(amplitudes).map((A) => xL + sign * A);
  return family(guess, 0, values, [4], [3], h, () => 0.3, () => 6, lead.length);
}

function droFamily(distances: number[], h: number): Member[] {
  const guess = (x0: number) => {
    const d = 1 - MU - x0;
    const s = new Float64Array(6);
    s[0] = x0;
    s[4] = Math.sqrt(MU / d) + d;
    return s;
  };
  const tmin = (x0: number) => {
    const d = 1 - MU - x0;
    return (0.4 * Math.PI) / (Math.sqrt(MU / (d * d * d)) + 1);
  };
  const lead = ramp(0.02, distances[0], 1.12);
  const values = lead.concat(distances).map((d) => 1 - MU - d);
  return family(guess, 0, values, [4], [3], h, tmin, (x0) => 10 * tmin(x0), lead.length);
}

function haloFamily(n: number, heights: number[], h: number): Member[] {
  const seed = new Float64Array(6);
  if (n === 1) {
    seed[0] = 0.8234; seed[2] = 0.0224; seed[4] = 0.1343;
  } else {
    seed[0] = 1.1809; seed[2] = 0.005; seed[4] = -0.156;
  }
  const first = correct(seed, [0, 4], [3, 5], h, 0.5, 4, 10);
  if (!first) return [];
  const guess = (z0: number) => {
    const s = Float64Array.from(first.s);
    s[2] = z0;
    return s;
  };
  const lead = ramp(first.s[2], heights[0], 1.15);
  return family(guess, 2, lead.concat(heights), [0, 4], [3, 5], h, () => 0.5, () => 4, lead.length);
}

function resonantFamily(p: number, q: number, side: number, apoapses: number[], h: number): Member[] {
  const a = Math.pow(q / p, 2 / 3), half = Math.PI * q, tmin = 0.05 * half;
  const guess = (x0: number) => {
    const ra = Math.abs(x0 + MU);
    const v = Math.sqrt((1 - MU) * Math.max(0, 2 / ra - 1 / a));
    const s = new Float64Array(6);
    s[0] = x0;
    s[4] = side * (v - ra);
    return s;
  };
  const values = apoapses.map((ra) => -MU + side * ra);
  const s = guess(values[0]);
  let t = 0, prev = s[1], count = 1;
  while (t < 0.95 * half) {
    t += step(s, h);
    if (t > tmin && s[1] > 0 !== prev > 0) count += 1;
    prev = s[1];
  }
  return family(guess, 0, values, [4], [3], h, () => tmin, () => 1.5 * half, 0, count);
}

function closed(member: Member): Flight {
  const p = member.path, q = member.times, n = p.length / 3, m = 2 * n;
  const T = 2 * member.t, start = Math.floor(random() * m);
  const timeAt = (k: number) => (k < n ? q[k] : T - q[m - 1 - k]);
  const t0 = timeAt(start);
  const path = new Float64Array(3 * (m + 1)), times = new Float32Array(m + 1);
  for (let i = 0; i <= m; i++) {
    const k = (start + i) % m, j = k < n ? k : m - 1 - k, sign = k < n ? 1 : -1;
    path[3 * i] = p[3 * j]; path[3 * i + 1] = sign * p[3 * j + 1]; path[3 * i + 2] = p[3 * j + 2];
    let rel = timeAt(k) - t0;
    if (rel < 0 || (rel === 0 && i > 0)) rel += T;
    times[i] = i === m ? T : rel;
  }
  return { path, times };
}

function manifold(orbit: Member, h: number, count: number, toEarth: boolean, tmax: number, visible: number, scale = 1, stop?: (s: Float64Array) => boolean): Flight[] {
  const T = 2 * orbit.t;
  const base = propagate(orbit.s, h, T, [], []);
  const M: number[][] = [];
  for (let j = 0; j < 6; j++) {
    const sp = Float64Array.from(orbit.s);
    sp[j] += 1e-6;
    const e = propagate(sp, h, T, [], []);
    M.push(Array.from(e, (v, i) => (v - base[i]) / 1e-6));
  }
  let v = [1, 0.3, -0.2, 0.5, 0.1, -0.4], lam = 1;
  for (let k = 0; k < 40; k++) {
    const w = v.map((_, i) => M.reduce((acc, col, j) => acc + col[i] * v[j], 0));
    lam = Math.hypot(...w);
    v = w.map((x) => x / lam);
  }
  const sign = v[3] < 0 === toEarth ? 1 : -1;
  const growth = Math.log(lam) / T;
  const flights: Flight[] = [];
  for (let i = 0; i < count; i++) {
    const eps = 1e-5 * scale * Math.pow(lam, i / count);
    const s = Float64Array.from(orbit.s);
    for (let j = 0; j < 6; j++) s[j] += sign * eps * v[j];
    const skip = Math.max(0, Math.log(visible / eps) / growth);
    const path: number[] = [], times: number[] = [];
    let t = 0;
    while (t < tmax) {
      t += step(s, h);
      if (t < skip) continue;
      path.push(s[0], s[1], s[2]);
      times.push(t);
      if (stop ? stop(s) : Math.hypot(s[0] + MU, s[1], s[2]) < 0.05 || Math.hypot(s[0] - 1 + MU, s[1], s[2]) < 0.01 || Math.hypot(s[0], s[1]) > 2.2) break;
    }
    if (path.length > 6) flights.push({ path, times });
  }
  return flights;
}

function reversed({ path, times }: Flight): Flight {
  const n = times.length, end = times[n - 1], p = new Float64Array(3 * n), q = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const j = n - 1 - i;
    p[3 * i] = path[3 * j]; p[3 * i + 1] = -path[3 * j + 1]; p[3 * i + 2] = path[3 * j + 2];
    q[i] = end - times[j];
  }
  return { path: p, times: q };
}

function halfTurned({ path, times }: Flight): Flight {
  const p = Float64Array.from(path);
  for (let i = 0; i < p.length; i += 3) {
    p[i] = -p[i]; p[i + 1] = -p[i + 1];
  }
  return { path: p, times };
}

export type OrbitsWindow = Pick<
  Window,
  | 'devicePixelRatio'
  | 'addEventListener'
  | 'setTimeout'
  | 'clearTimeout'
  | 'requestAnimationFrame'
  | 'cancelAnimationFrame'
>;

export function traceOrbits(canvas: HTMLCanvasElement, win: OrbitsWindow = window) {
  const ctx = canvas.getContext('2d')!;
  let width = 0;
  let height = 0;
  let narrow = false;
  let cornerIndex = 0;
  let strands: Strand[] = [];
  let drawn: number[] = [];
  let rate = 1;
  let started = 0;
  let entry = 0;
  let running = 0;


  function view(ax: number, ay: number, px: number, py: number, theta: number, phi: number, scale: number): Project {
    const c = Math.cos(theta), s = Math.sin(theta);
    const se = Math.sin(Math.abs(phi)), ce = Math.cos(phi) * Math.sign(phi);
    return ({ path, times }) => {
      const n = path.length / 3, pts = new Float64Array(2 * n);
      for (let i = 0; i < n; i++) {
        const x = path[3 * i] - ax, y = path[3 * i + 1] - ay, z = path[3 * i + 2];
        pts[2 * i] = px + (x * c - y * s) * scale;
        pts[2 * i + 1] = py - ((x * s + y * c) * se + z * ce) * scale;
      }
      return { pts, times: Float32Array.from(times) };
    };
  }

  function corner(placement: number, fx: number, fy: number) {
    const c = placement === 0 ? cornerIndex : cornerIndex ^ 3;
    const right = (c & 1) === 1, bottom = (c & 2) === 2;
    return { x: right ? width * (1 - fx) : width * fx, y: bottom ? height * (1 - fy) : height * fy };
  }

  function pixels(low: number, high: number, far: boolean): number {
    return (low + random() * (high - low)) * Math.hypot(width, height) * (far && narrow ? 0.7 : 1);
  }

  const turn = () => random() * Math.PI * 2;
  const slant = (low: number, high: number) => (low + random() * (high - low)) * (random() < 0.5 ? 1 : -1);

  function middle(scale: number): Project {
    const dx = (cornerIndex & 1 ? 1 : -1) * 0.12, dy = (cornerIndex & 2 ? 1 : -1) * 0.12;
    return view(-MU, 0, width * (0.5 + dx), height * (0.5 + dy), cornerIndex * 1.7 + 0.4, Math.PI / 2, scale * span());
  }

  const span = () => Math.max(Math.min(width, height), 0.6 * Math.max(width, height));

  function lyapunovNest(placement: number): Strand[] {
    const h = 0.03, k = corner(placement, 0.08 + random() * 0.1, 0.1 + random() * 0.15);
    const proj = view(1 - MU, 0, k.x, k.y, turn(), Math.PI / 2 - random() * 0.5, pixels(0.73, 1.0, false));
    return lyapunovFamily(1, spaced(0.012, 0.13, 18, 1.15), h).concat(lyapunovFamily(2, spaced(0.012, 0.17, 18, 1.15), h)).map((m) => proj(closed(m)));
  }

  function neighborhood(placement: number): Strand[] {
    const h = 0.03, left = (cornerIndex & 1) === placement;
    const theta = (left ? 0 : Math.PI) + (random() - 0.5) * 0.8;
    const px = left ? width * 0.12 : width * 0.88, py = height * (0.3 + random() * 0.4);
    const proj = view(1 - MU, 0, px, py, theta, Math.PI / 2 - random() * 0.4, pixels(0.73, 1.0, true));
    const members = lyapunovFamily(1, spaced(0.012, 0.12, 12, 1.15), h).concat(lyapunovFamily(2, spaced(0.012, 0.16, 12, 1.15), h), droFamily(spaced(0.05, 0.5, 12, 1.15), h));
    return members.map((m) => proj(closed(m)));
  }

  function manifoldWing(placement: number): Strand[] {
    const h = 0.02, k = corner(placement, 0.1 + random() * 0.1, 0.15 + random() * 0.15);
    const proj = view(lagrange(1), 0, k.x, k.y, turn(), Math.PI / 2 - random() * 0.5, pixels(0.64, 0.92, false));
    const fam = lyapunovFamily(1, [0.03 + random() * 0.04], h);
    if (fam.length === 0) return [];
    const orbit = fam[0];
    const flights = manifold(orbit, h, 16, true, 5.5, 0.008).concat(manifold(orbit, h, 8, false, 4, 0.008));
    return [proj(closed(orbit))].concat(flights.map(proj));
  }

  function haloShells(placement: number): Strand[] {
    const h = 0.02, k = corner(placement, 0.1 + random() * 0.1, 0.15 + random() * 0.15);
    const proj = view(1 - MU, 0, k.x, k.y, turn(), slant(0.3, 0.9), pixels(0.82, 1.19, false));
    return haloFamily(1, spaced(0.03, 0.17, 18, 1.2), h).concat(haloFamily(2, spaced(0.03, 0.19, 18, 1.2), h)).map((m) => proj(closed(m)));
  }

  function centerManifold(placement: number): Strand[] {
    const h = 0.02, k = corner(placement, 0.1 + random() * 0.1, 0.15 + random() * 0.15);
    const n = (placement + cornerIndex) % 2 === 0 ? 1 : 2;
    const proj = view(lagrange(n), 0, k.x, k.y, turn(), slant(0.35, 0.85), pixels(0.7, 1.0, false));
    const members = lyapunovFamily(n, spaced(0.015, n === 1 ? 0.13 : 0.17, 16, 1.1), h).concat(haloFamily(n, spaced(0.04, n === 1 ? 0.17 : 0.19, 16, 1.1), h));
    return members.map((m) => proj(closed(m)));
  }

  function transferSheaf(placement: number): Strand[] {
    const h = 0.02, k = corner(placement, 0.12 + random() * 0.1, 0.15 + random() * 0.15);
    const proj = view(1 - MU, 0, k.x, k.y, turn(), Math.PI / 2 - random() * 0.5, pixels(0.55, 0.8, true));
    const rp = 0.02, out: Strand[] = [];
    for (let i = 0; i < 24; i++) {
      const ra = 0.92 + random() * 0.2, a = (rp + ra) / 2;
      const v = Math.sqrt((1 - MU) * (2 / rp - 1 / a));
      const alpha = -2.0 + (random() - 0.5) * 0.4;
      const s = new Float64Array(6);
      s[0] = -MU + rp * Math.cos(alpha); s[1] = rp * Math.sin(alpha);
      s[3] = -(v - rp) * Math.sin(alpha); s[4] = (v - rp) * Math.cos(alpha);
      const path: number[] = [], times: number[] = [];
      propagate(s, h, 3.5, path, times, (q) => Math.hypot(q[0] + MU, q[1]) < 0.015 || Math.hypot(q[0] - 1 + MU, q[1]) < 0.005 || Math.hypot(q[0], q[1]) > 2);
      out.push(proj({ path, times }));
    }
    return out;
  }

  function ribbons(placement: number): Strand[] {
    const h = 0.03, k = corner(placement, 0.08 + random() * 0.1, 0.1 + random() * 0.15);
    const proj = view(1 - MU, 0, k.x, k.y, turn(), slant(0.5, 1.3), pixels(0.5, 0.75, true));
    const out: Strand[] = [];
    for (const m of droFamily(spaced(0.07, 0.42, 25, 1.2), h).filter((_, i) => i % 6 === 0)) {
      const s = Float64Array.from(m.s);
      s[4] *= 1 + 0.003 + random() * 0.006;
      s[2] = (random() - 0.5) * 0.03;
      const path: number[] = [], times: number[] = [];
      propagate(s, h, 2 * m.t * (8 + random() * 5), path, times);
      out.push(proj({ path, times }));
    }
    return out;
  }

  const INNER = [[3, 1, 1, 0.52, 0.78], [4, 1, -1, 0.44, 0.7], [5, 1, 1, 0.4, 0.65], [5, 2, 1, 0.6, 0.8], [7, 2, 1, 0.5, 0.75]];
  const OUTER = [[1, 3, -1, 2.3, 3.0], [1, 4, 1, 2.6, 3.6], [2, 5, 1, 1.9, 2.8], [3, 5, 1, 1.5, 2.2]];
  function rosettes(placement: number): Strand[] {
    const h = 0.03, proj = middle(0.72);
    const inner = INNER[cornerIndex % INNER.length], outer = OUTER[cornerIndex % OUTER.length];
    const [p, q, side, lo, hi] = placement === 0 ? inner : outer;
    return resonantFamily(p, q, side, spaced(lo, hi, placement === 0 ? 7 : 5, 1), h).map((m) => proj(closed(m)));
  }

  function horseshoes(placement: number): Strand[] {
    const h = 0.05, proj = middle(0.46), out: Strand[] = [];
    for (const d of placement === 0 ? spaced(0.04, 0.07, 4, 1) : spaced(0.08, 0.12, 3, 1)) {
      const r = 1 - d;
      const s = new Float64Array(6);
      s[0] = -MU - r; s[4] = -(Math.sqrt((1 - MU) / r) - r);
      const path: number[] = [], times: number[] = [];
      propagate(s, h, 2.6 / d + 10, path, times, (q) => Math.hypot(q[0] - 1 + MU, q[1]) < 0.03);
      out.push(proj({ path, times }));
    }
    if (placement === 1) for (const m of lyapunovFamily(3, spaced(0.05, 0.5, 5, 1), 0.03)) out.push(proj(closed(m)));
    return out;
  }

  function haloTube(placement: number): Strand[] {
    const h = 0.02, k = corner(placement, 0.12 + random() * 0.1, 0.15 + random() * 0.15);
    const n = (placement + cornerIndex) % 2 === 0 ? 1 : 2;
    const proj = view(lagrange(n), 0, k.x, k.y, turn(), slant(0.3, 0.9), pixels(0.9, 1.35, false));
    const fam = haloFamily(n, [0.08 + random() * 0.08], h);
    if (fam.length === 0) return [];
    const orbit = fam[0];
    const flights = manifold(orbit, h, 14, true, 5, 0.01).concat(manifold(orbit, h, 10, false, 4, 0.01));
    return [proj(closed(orbit))].concat(flights.map(proj));
  }

  function flybyFan(placement: number): Strand[] {
    const h = 0.01, k = corner(placement, 0.15 + random() * 0.1, 0.2 + random() * 0.15);
    const scale = pixels(1.3, 1.9, true), theta = turn(), ct = Math.cos(theta), st = Math.sin(theta);
    const se = Math.sin(Math.PI / 2 - random() * 0.6);
    const speed = 0.4 + random() * 0.3, ang = random() * Math.PI * 2, out: Strand[] = [];
    const ux = Math.cos(ang), uy = Math.sin(ang);
    for (const b of spaced(-0.1, 0.1, 21, 1)) {
      const s = new Float64Array(6);
      s[0] = 1 - MU - 0.4 * ux - b * uy; s[1] = -0.4 * uy + b * ux;
      s[3] = speed * ux + s[1]; s[4] = speed * uy - (s[0] - 1 + MU);
      const path: number[] = [], times: number[] = [];
      propagate(s, h, 2.5, path, times, (q) => Math.hypot(q[0] - 1 + MU, q[1]) < 0.006 || Math.hypot(q[0] - 1 + MU, q[1]) > 0.5);
      const n = path.length / 3, pts = new Float64Array(2 * n);
      for (let i = 0; i < n; i++) {
        const t = times[i], c = Math.cos(t), sn = Math.sin(t);
        const x = path[3 * i] - 1 + MU, y = path[3 * i + 1];
        const xi = x * c - y * sn, yi = x * sn + y * c;
        pts[2 * i] = k.x + (xi * ct - yi * st) * scale;
        pts[2 * i + 1] = k.y - (xi * st + yi * ct) * se * scale;
      }
      out.push({ pts, times: Float32Array.from(times) });
    }
    return out;
  }

  function arenstorf(placement: number): Strand[] {
    const h = 0.02, proj = middle(0.42), out: Strand[] = [];
    const [vy, count, half] = placement === 0 ? [-2.0015851, 3, 8.53] : [-2.0317326, 2, 5.56];
    const s = new Float64Array(6);
    s[0] = 0.994; s[4] = vy;
    const m = correct(s, [4], [3], h, 0.3, 1.3 * half, 10, count);
    if (!m) return out;
    out.push(proj(closed(m)));
    for (const d of [-0.004, -0.002, 0.002, 0.004]) {
      const p = Float64Array.from(m.s);
      p[4] *= 1 + d;
      const path: number[] = [], times: number[] = [];
      propagate(p, h, 2 * m.t, path, times, (q) => Math.hypot(q[0] + MU, q[1]) < 0.017);
      out.push(proj({ path, times }));
    }
    return out;
  }

  function tadpoles(placement: number): Strand[] {
    const h = 0.1, k = corner(placement, 0.1 + random() * 0.1, 0.15 + random() * 0.15);
    const sign = (placement + cornerIndex) % 2 === 0 ? 1 : -1, ang = (sign * Math.PI) / 3;
    const proj = view(0.5 - MU, (sign * Math.sqrt(3)) / 2, k.x, k.y, turn(), Math.PI / 2 - random() * 0.4, pixels(0.4, 0.6, true));
    const out: Strand[] = [];
    for (const d of spaced(0.03, 0.105, 4, 1)) {
      const r = 1 - d, v = Math.sqrt(1 / r) - r;
      const s = new Float64Array(6);
      s[0] = r * Math.cos(ang); s[1] = r * Math.sin(ang);
      s[3] = -v * Math.sin(ang); s[4] = v * Math.cos(ang);
      const path: number[] = [], times: number[] = [];
      propagate(s, h, 100 + random() * 20, path, times, (q) => Math.hypot(q[0] - 1 + MU, q[1]) < 0.05);
      out.push(proj({ path, times }));
    }
    return out;
  }

  function lissajous(placement: number): Strand[] {
    const k = corner(placement, 0.1 + random() * 0.1, 0.15 + random() * 0.15);
    const n = (placement + cornerIndex) % 2 === 0 ? 1 : 2, xL = lagrange(n);
    const d1 = Math.abs(xL + MU), d2 = Math.abs(xL - 1 + MU);
    const c2 = (1 - MU) / (d1 * d1 * d1) + MU / (d2 * d2 * d2);
    const w = Math.sqrt((2 - c2 + Math.sqrt(9 * c2 * c2 - 8 * c2)) / 2), nu = Math.sqrt(c2), kappa = (w * w + 1 + 2 * c2) / (2 * w);
    const proj = view(xL, 0, k.x, k.y, turn(), slant(0.3, 0.9), pixels(0.9, 1.35, false));
    const out: Strand[] = [];
    for (let i = 0; i < 7; i++) {
      const A = 0.02 + random() * 0.06, B = A * (0.6 + random() * 1.2), phi = turn(), psi = turn();
      const T = ((2 * Math.PI) / w) * (5 + random() * 3), dt = 0.05;
      const path: number[] = [], times: number[] = [];
      for (let t = 0; t <= T; t += dt) {
        path.push(xL - A * Math.cos(w * t + phi), kappa * A * Math.sin(w * t + phi), B * Math.sin(nu * t + psi));
        times.push(t);
      }
      out.push(proj({ path, times }));
    }
    return out;
  }

  function tubeLace(placement: number): Strand[] {
    const h = 0.02, k = corner(placement, 0.1 + random() * 0.1, 0.15 + random() * 0.15);
    const proj = view(1 - MU, 0, k.x, k.y, turn(), Math.PI / 2 - random() * 0.5, pixels(0.8, 1.2, false));
    const one = lyapunovFamily(1, [0.04 + random() * 0.05], h), two = lyapunovFamily(2, [0.04 + random() * 0.06], h);
    if (one.length === 0 || two.length === 0) return [];
    const out = [proj(closed(one[0])), proj(closed(two[0]))];
    for (const f of manifold(one[0], h, 14, false, 4, 0.008)) out.push(proj(f));
    for (const f of manifold(two[0], h, 14, true, 4, 0.008)) out.push(proj(reversed(f)));
    return out;
  }

  function copenhagen(placement: number): Strand[] {
    return system(0.5, 0.3, () => {
      const h = 0.02, dx = (cornerIndex & 1 ? 1 : -1) * 0.1, dy = (cornerIndex & 2 ? 1 : -1) * 0.1;
      const proj = view(0, 0, width * (0.5 + dx), height * (0.5 + dy), cornerIndex * 1.7 + 0.4, Math.PI / 2, (0.3 + random() * 0.1) * span());
      const members = placement === 0
        ? droFamily(spaced(0.06, 0.42, 14, 1.2), h)
        : lyapunovFamily(1, spaced(0.02, 0.42, 12, 1.2), h).concat(lyapunovFamily(2, spaced(0.02, 0.5, 10, 1.2), h));
      const out: Strand[] = [];
      for (const m of members) {
        const f = closed(m);
        out.push(proj(f));
        if (!(placement === 1 && m.s[0] < 0.01 && m.s[0] > -0.01)) out.push(proj(halfTurned(f)));
      }
      return out;
    });
  }

  function whorl(placement: number): Strand[] {
    const k = corner(placement, 0.12 + random() * 0.1, 0.15 + random() * 0.15);
    const h = 0.02, out: Strand[] = [], phase = turn();
    const proj = view(-MU, 0, k.x, k.y, turn(), Math.PI / 2 - random() * 0.5, pixels(0.5, 0.75, true));
    const xL = lagrange(1), C1 = xL * xL + (2 * (1 - MU)) / (xL + MU) + (2 * MU) / (1 - MU - xL);
    const thrust = 0.14 + random() * 0.1, r0 = 0.1 + random() * 0.04, v = Math.sqrt((1 - MU) / r0) - r0;
    for (let i = 0; i < 4; i++) {
      const ang = phase + (i * Math.PI) / 2, s = new Float64Array(6), path: number[] = [], times: number[] = [];
      s[0] = -MU + r0 * Math.cos(ang); s[1] = r0 * Math.sin(ang); s[3] = -v * Math.sin(ang); s[4] = v * Math.cos(ang);
      THRUST = thrust;
      try {
        let t = 0, off = 0, seen = 0;
        while (t < 80) {
          t += step(s, h);
          if (Math.hypot(s[0] + MU, s[1]) > 0.2) {
            if (!seen) seen = t;
            path.push(s[0], s[1], s[2]); times.push(t - seen);
          }
          if (THRUST !== 0 && jacobi(s) < C1 - 0.004) {
            THRUST = 0; off = t;
          }
          if (THRUST === 0 && (t - off > 7 || Math.hypot(s[0] - 1 + MU, s[1]) < 0.01 || Math.hypot(s[0], s[1]) > 1.8)) break;
        }
      } finally {
        THRUST = 0;
      }
      out.push(proj({ path, times }));
    }
    return out;
  }

  function hillContours(placement: number): Strand[] {
    if (placement === 1) return [];
    const k = corner(0, 0.1 + random() * 0.1, 0.15 + random() * 0.15);
    const proj = view(1 - MU, 0, k.x, k.y, (cornerIndex & 1 ? Math.PI : 0) + (random() - 0.5) * 0.4, Math.PI / 2 - random() * 0.3, pixels(0.55, 0.7, true));
    const level = (x: number, y: number) => x * x + y * y + (2 * (1 - MU)) / Math.hypot(x + MU, y) + (2 * MU) / Math.hypot(x - 1 + MU, y);
    const grad = (x: number, y: number) => {
      const r1 = Math.hypot(x + MU, y), r2 = Math.hypot(x - 1 + MU, y);
      const k1 = (2 * (1 - MU)) / (r1 * r1 * r1), k2 = (2 * MU) / (r2 * r2 * r2);
      return [2 * x - k1 * (x + MU) - k2 * (x - 1 + MU), 2 * y - k1 * y - k2 * y];
    };
    const half = (c: number, x0: number, y0: number, dir: number, axis: number): number[] => {
      let x = x0, y = y0;
      const pts: number[] = [x, y, 0];
      for (let i = 0; i < 1500; i++) {
        const g = grad(x, y), gn = Math.hypot(g[0], g[1]);
        x += (dir * 0.012 * -g[1]) / gn; y += (dir * 0.012 * g[0]) / gn;
        for (let j = 0; j < 2; j++) {
          const f = level(x, y) - c, q = grad(x, y), qn = q[0] * q[0] + q[1] * q[1];
          x -= (f * q[0]) / qn; y -= (f * q[1]) / qn;
        }
        pts.push(x, y, 0);
        const p = axis === 1 ? y : x - (0.5 - MU);
        if ((i > 3 && p * dir * (axis === 1 ? 1 : -1) < 0) || Math.hypot(x, y) > 2.4) break;
      }
      return pts;
    };
    const strand = (pts: number[]) => {
      const times = pts.filter((_, i) => i % 3 === 0).map((_, i) => i * 0.012);
      return proj({ path: pts, times });
    };
    const xL1 = lagrange(1), c1 = level(xL1, 0), c3 = level(lagrange(3), 0), c4 = level(0.5 - MU, Math.sqrt(3) / 2);
    const levels = [c4 + 0.004, c3 - 0.004, c3 + 0.004, c1 - 0.008, c1 + 0.006, c1 + 0.03, c1 + 0.08, c1 + 0.16, c1 + 0.3, c1 + 0.55, c1 + 0.9];
    const out: Strand[] = [];
    for (const c of levels) {
      let prev = level(-2.2, 0) - c;
      for (let x = -2.2 + 0.004; x < 2.2; x += 0.004) {
        const f = level(x, 0) - c;
        if (f > 0 !== prev > 0 && Math.abs(f) < 50) {
          const x0 = x - (0.004 * f) / (f - prev);
          out.push(strand(half(c, x0, 0, 1, 1)), strand(half(c, x0, 0, -1, 1)));
        }
        prev = f;
      }
      if (c < c3) {
        for (const sign of [1, -1]) {
          let pv = level(0.5 - MU, sign * 0.3) - c;
          for (let y = 0.3 + 0.004; y < 1.6; y += 0.004) {
            const f = level(0.5 - MU, sign * y) - c;
            if (f > 0 !== pv > 0) {
              const y0 = sign * (y - (0.004 * f) / (f - pv));
              out.push(strand(half(c, 0.5 - MU, y0, 1, 0)), strand(half(c, 0.5 - MU, y0, -1, 0)));
            }
            pv = f;
          }
        }
      }
    }
    return out;
  }

  function petals(placement: number): Strand[] {
    return system(3.0e-6, 0.012, () => {
      const h = 0.02, k = corner(placement, 0.12 + random() * 0.1, 0.15 + random() * 0.15);
      const n = (placement + cornerIndex) % 2 === 0 ? 1 : 2;
      const proj = view(1 - MU, 0, k.x, k.y, turn(), Math.PI / 2 - random() * 0.5, pixels(11, 17, true));
      const fam = lyapunovFamily(n, [0.0025 + random() * 0.003], h, 0.00015);
      if (fam.length === 0) return [];
      const orbit = fam[0];
      const stop = (q: Float64Array) => {
        const r2 = Math.hypot(q[0] - 1 + MU, q[1]);
        return r2 < 0.00006 || r2 > 0.03;
      };
      const flights = manifold(orbit, h, 18, n === 2, 7, 0.0003, 0.01, stop);
      return [proj(closed(orbit))].concat(flights.map(proj));
    });
  }

  const scenes = [lyapunovNest, neighborhood, manifoldWing, haloShells, centerManifold, transferSheaf, ribbons, rosettes, horseshoes, haloTube, flybyFan, arenstorf, tadpoles, lissajous, tubeLace, copenhagen, whorl, hillContours, petals];

  function size() {
    const dpr = win.devicePixelRatio || 1;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    narrow = width < 500;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineWidth = 1;
    ctx.strokeStyle = COLOR;
  }

  function layout() {
    const pick = Math.floor(random() * scenes.length);
    cornerIndex = Math.floor(random() * 4);
    const place = (scene: (placement: number) => Strand[]) => scene(0).concat(scene(1)).filter((s) => s.times.length > 1);
    strands = place(scenes[pick]);
    const segments = strands.reduce((n, s) => n + s.pts.length / 2 - 1, 0);
    if (segments < FEW) strands = place(centerManifold);
    drawn = strands.map(() => 0);
    const longest = strands.reduce((t, s) => Math.max(t, s.times[s.times.length - 1]), 0);
    const chords: [number, number][] = [];
    for (const { pts, times } of strands) {
      for (let i = 1; i < times.length; i++) {
        const x = pts[2 * i], y = pts[2 * i + 1];
        if (x >= 0 && x <= width && y >= 0 && y <= height) chords.push([times[i], Math.hypot(x - pts[2 * i - 2], y - pts[2 * i - 1])]);
      }
    }
    chords.sort((p, q) => p[0] - q[0]);
    const ink = chords.reduce((n, c) => n + c[1], 0);
    let laid = 0, k = 0;
    while (k < chords.length && laid < START * ink) laid += chords[k++][1];
    entry = k > 0 && chords[k - 1][0] < longest ? chords[k - 1][0] : 0;
    rate = (longest - entry) / DURATION;
    started = 0;
  }

  function tick(now: number) {
    if (!started) started = now;
    const t = entry + ((now - started) / 1000) * rate;
    let pending = false;
    for (let i = 0; i < strands.length; i++) {
      const { pts, times } = strands[i], count = times.length;
      if (drawn[i] >= count) continue;
      pending = true;
      let to = drawn[i];
      while (to < count && times[to] <= t) to += 1;
      if (to <= Math.max(drawn[i], 1)) continue;
      const from = Math.max(drawn[i], 1);
      ctx.beginPath();
      ctx.moveTo(pts[2 * (from - 1)], pts[2 * (from - 1) + 1]);
      for (let j = from; j < to; j++) ctx.lineTo(pts[2 * j], pts[2 * j + 1]);
      ctx.stroke();
      drawn[i] = to;
    }
    if (pending) running = win.requestAnimationFrame(tick);
  }

  function start() {
    win.cancelAnimationFrame(running);
    size();
    ctx.clearRect(0, 0, width, height);
    layout();
    running = win.requestAnimationFrame(tick);
  }

  let resizeTimer = 0;
  win.addEventListener('resize', () => {
    win.clearTimeout(resizeTimer);
    resizeTimer = win.setTimeout(() => {
      if (canvas.clientWidth !== width || canvas.clientHeight !== height) start();
    }, 200);
  });
  start();
}
