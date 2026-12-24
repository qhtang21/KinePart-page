"use strict";

/* The KinePart emblem: a person, a dog and a car on a turntable, built the way the paper builds a scene.
   Every body part is a 3D ellipsoid with its own motion (person 10, dog 10, car 6), and the camera orbits the three.
   The picture is worked out pixel by pixel: the nearest surface shows, and where two ellipsoids run into each other a
   white line follows the curve on which they meet. So parts slide past each other and never change layer at once.
   Whoever passes the front of the table has one part "controlled": it turns violet, the colour parts have in the KPS
   control maps, and leaves its usual motion. Drag the hero emblem to orbit.

   Markup: <img data-turntable="hero|mark"> with a still picture; this script puts a canvas in its place. */
(() => {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;      // the still picture stays

  const TAU = Math.PI * 2;
  const INK = [27, 27, 26], FAR = [158, 158, 154], PART = [91, 73, 214];
  const OPEN = TAU * 88 / 360;            // opening pose: the person at the front, the other two clear on either side
  const FRONT = TAU * 80 / 360;           // a subject is controlled within this stretch around the front

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;

  /* ---------- ellipsoids: a centre and three half-axis vectors (x forward, y up, z outward) ---------- */
  const blob = (c, rx, ry, rz) => ({ c, a: [[rx, 0, 0], [0, ry, 0], [0, 0, rz]] });

  // A limb from p to q: long axis along the bone, round in section.
  function bone(p, q, w, over = 1.14) {
    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const len = Math.hypot(d[0], d[1], d[2]) || 1e-6;
    const u = d.map((v) => v / len);
    const n0 = [u[1], -u[0], 0];
    const nl = Math.hypot(n0[0], n0[1]);
    const n = nl > 1e-4 ? n0.map((v) => v / nl) : [1, 0, 0];
    const m = [u[1] * n[2] - u[2] * n[1], u[2] * n[0] - u[0] * n[2], u[0] * n[1] - u[1] * n[0]];
    const h = (len / 2) * over;
    return { c: p.map((v, i) => (v + q[i]) / 2), a: [u.map((v) => v * h), n.map((v) => v * w), m.map((v) => v * w)] };
  }

  function yaw(part, angle, px, pz) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const turn = ([x, y, z]) => [x * c + z * s, y, -x * s + z * c];
    const t = turn([part.c[0] - px, part.c[1], part.c[2] - pz]);
    return { ...part, c: [t[0] + px, t[1], t[2] + pz], a: part.a.map(turn) };
  }

  const tint = (list, k) => list.map((p) => ({ ...p, k }));

  /* ---------- the three subjects; k is how far their one controlled part has left its usual motion ---------- */
  function person(t, k) {
    const w = t * 4.4 + Math.PI, bob = 0.018 * Math.cos(2 * w), parts = [];
    for (const side of [1, -1]) {
      const p = w + (side > 0 ? 0 : Math.PI);
      const thigh = 0.42 * Math.sin(p), shin = thigh - 0.1 - 0.85 * Math.pow(Math.max(0, Math.cos(p)), 1.6);
      const hip = [0, 0.93 + bob, side * 0.1];
      const knee = [hip[0] + 0.45 * Math.sin(thigh), hip[1] - 0.45 * Math.cos(thigh), side * 0.105];
      const foot = [knee[0] + 0.46 * Math.sin(shin), knee[1] - 0.46 * Math.cos(shin), side * 0.1];
      parts.push(bone(hip, knee, 0.092), bone(knee, foot, 0.072, 1.08));

      const lift = side > 0 ? k : 0, out = side * mix(0.085, 0.13, lift);
      const upper = mix(-0.4 * Math.sin(p), 2.18, lift);
      const shoulder = [0.01, 1.43 + bob, side * 0.235];
      const elbow = [shoulder[0] + 0.29 * Math.sin(upper), shoulder[1] - 0.29 * Math.cos(upper), shoulder[2] + out];
      const fore = upper + mix(0.42, 0.5 + 0.42 * Math.sin(t * 6.2), lift);
      const hand = [elbow[0] + 0.3 * Math.sin(fore), elbow[1] - 0.3 * Math.cos(fore), elbow[2] + out * 0.4];
      parts.push(...tint([bone(shoulder, elbow, 0.066), bone(elbow, hand, 0.058)], lift));
    }
    parts.push(blob([0.005, 1.205 + bob, 0], 0.14, 0.33, 0.2), blob([0.03, 1.705 + bob, 0], 0.13, 0.16, 0.126));
    return parts;
  }

  function dog(t, k) {
    const w = t * 7.2, bob = 0.012 * Math.cos(2 * w), parts = [];
    for (const [x, front] of [[0.33, 1], [-0.38, 0]]) {
      for (const side of [1, -1]) {
        const p = w + (front === (side > 0 ? 1 : 0) ? 0 : Math.PI), a = 0.36 * Math.sin(p) * (front ? 1 : 0.9);
        const hip = [x, 0.55 + bob, side * 0.115];
        parts.push(bone(hip, [hip[0] + 0.52 * Math.sin(a), hip[1] - 0.52 * Math.cos(a), hip[2]], front ? 0.076 : 0.084, 1.06));
      }
    }
    parts.push({ c: [-0.01, 0.69 + bob, 0], a: [[0.55, 0.1, 0], [-0.0374, 0.2057, 0], [0, 0, 0.19]] });
    parts.push(bone([-0.48, 0.7 + bob, 0], [-0.7, 1.08, 0.16 * Math.sin(t * 9)], 0.068));
    const at = (x, y, z = 0) => [x - 0.06, y - 0.06 + bob, z];
    const head = [blob(at(0.64, 1.06), 0.17, 0.15, 0.135), bone(at(0.74, 1.03), at(0.95, 0.98), 0.066)];
    for (const z of [0.075, -0.075]) head.push(bone(at(0.56, 1.14, z), at(0.5, 1.35, z * 1.35), 0.046));
    parts.push(...tint(head.map((p) => yaw(p, -1.75 * k, 0.4, 0)), k));
    return parts;
  }

  function car(t, k, spin) {
    const bob = 0.012 * Math.sin(t * 9);
    const parts = [blob([0, 0.38 + bob, 0], 1.0, 0.21, 0.42), blob([-0.1, 0.62 + bob, 0], 0.52, 0.225, 0.345)];
    for (const x of [0.6, -0.6]) for (const z of [0.36, -0.36]) parts.push(blob([x, 0.19, z], 0.19, 0.19, 0.085));
    return tint(parts.map((p) => yaw(p, spin, 0, 0)), k);
  }

  /* ---------- the parts that share one pixel (scratch, refilled for every pixel) ---------- */
  const MOST = 26, shared = () => new Float64Array(MOST);
  const who = new Uint8Array(MOST);                     // which part
  const cover = shared(), fill = shared();              // how much of the pixel it covers: with its white rim, without it
  const weight = shared(), line = shared();             // how much of it shows; how much of that is a white meeting line
  const middle = shared(), front = shared();            // depth of its middle plane and of its front surface
  const rise = shared(), reach = shared();              // 1 at its centre to 0 at its outline; 0 to 1, squared
  const slopeX = shared(), slopeY = shared();
  let ahead = 0, seam = 0;                              // what meet() found

  // Two parts at one pixel: b as a solid body, a as a surface that may run into it.
  // ahead: how surely b is in front of a. seam: strength of the white line along the curve where they meet.
  function meet(parts, a, b, half) {
    const B = parts[who[b]], soft = B.soft, u = front[a] - middle[b];
    ahead = 1; seam = 0;
    if (u <= -soft) return;                             // over this depth b's white rim gives way to the meeting line
    const A = parts[who[a]], v = u / B.deep, inside = 1 - reach[b] - v * v;
    const ra = A.deep / Math.max(0.12, rise[a]), ax = A.lx - slopeX[a] * ra, ay = A.ly - slopeY[a] * ra;
    const hx = 2 * (slopeX[b] + (v / B.deep) * (ax - B.lx)), hy = 2 * (slopeY[b] + (v / B.deep) * (ay - B.ly));
    const d = (inside / (Math.sqrt(hx * hx + hy * hy) + 1e-6)) * B.s;             // pixels from the curve
    const own = d < -0.5 ? 0 : d > 0.5 ? 1 : d + 0.5, rim = smooth(0.5 - u / (2 * soft));
    ahead = own > rim ? own : rim;
    if (d < half && d > -half) {                        // the line fades where the two surfaces run almost side by side
      const rb = B.deep / Math.max(0.12, rise[b]), ex = ax - B.lx + slopeX[b] * rb, ey = ay - B.ly + slopeY[b] * rb;
      seam = Math.min(1, half - Math.abs(d)) * (1 - rim) * smooth((Math.sqrt(ex * ex + ey * ey) - 0.04) / 0.16) * fill[a];
    }
  }

  /* ---------- one emblem ---------- */
  class Turntable {
    constructor(img) {
      // The nav mark is 44 px wide: larger, solid subjects on a tighter ring, no ticks, no controlled part.
      this.o = img.dataset.turntable === "mark"
        ? { w: 88, h: 64, cx: 44, cy: 48, unit: 21, ring: 1.94, at: 1.12, tilt: 0.28, gap: 1.2, fat: 1.25, line: 2, ticks: 0, control: false, size: [1.06, 1.06, 0.84], inks: ["#1d1d1c"] }
        : { w: 420, h: 256, cx: 210, unit: 82, ring: 2.24, at: 1.36, tilt: 0.29, gap: 1.6, fat: 0.55, line: 1, ticks: 72, control: true, size: [1.0, 0.98, 0.92], inks: ["#cfcfcb", "#b4b4af"] };
      this.time = 1.65;
      this.angle = OPEN;
      this.speed = TAU / 26;
      this.tilt = this.o.tilt;
      this.spinV = 0;                     // the table starts gently out of the still picture
      this.k = [0, 0, 0];
      this.spin = 0;
      this.wait = 0;
      this.follow(1);

      const canvas = this.canvas = document.createElement("canvas");
      canvas.className = img.className;
      if (img.alt) { canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", img.alt); }
      else canvas.setAttribute("aria-hidden", "true");
      this.ctx = canvas.getContext("2d");
      img.replaceWith(canvas);
      this.resize();
    }

    // One pixel of the drawing for one pixel of the screen; two per CSS pixel are enough for shapes this simple.
    resize(dpr = Math.min(2, window.devicePixelRatio || 1)) {
      const o = this.o, canvas = this.canvas;
      canvas.style.width = canvas.style.height = "";
      const W = Math.round(canvas.offsetWidth * dpr), H = Math.round((W * o.h) / o.w);
      if (!W) return;
      canvas.style.width = W / dpr + "px";
      canvas.style.height = H / dpr + "px";
      if (W === this.W) return;
      this.W = canvas.width = W;
      this.H = canvas.height = H;
      this.px = W / o.w;                  // pixels in one unit of the drawing
      this.ctx.globalCompositeOperation = "destination-over";       // the table is drawn after the subjects, but under them
      this.image = this.ctx.createImageData(W, H);
      this.head = new Int32Array(W * H).fill(-1);
      this.box = [0, 0, W - 1, H - 1];
      this.room(W * H);
      this.draw();
    }

    // One entry for every part that covers a pixel; the entries of a pixel are chained, starting at head.
    room(n) {
      const old = this.entries;
      const e = this.entries = { size: n, next: new Int32Array(n), part: new Uint8Array(n), cover: new Float32Array(n), fill: new Float32Array(n) };
      if (old && old.size < n) for (const key of ["next", "part", "cover", "fill"]) e[key].set(old[key]);
    }

    // Camera: orbit angle is folded into the table's own angle, then tilt, then a mild perspective.
    see([x, y, z]) {
      const c = this.cosT, s = this.sinT;
      return [x, y * c - z * s, y * s + z * c];
    }

    place(v) {
      const s = 9 / (9 - v[2]);
      return [this.o.cx + v[0] * s * this.unit, this.cy - v[1] * s * this.unit, s * this.unit];
    }

    // Seen from higher up the table gets taller on screen: scale it so it never leaves its frame.
    aim() {
      const o = this.o;
      const c = this.cosT = Math.cos(this.tilt), s = this.sinT = Math.sin(this.tilt);
      const below = (o.ring * s * 9) / (9 - o.ring * c);
      const above = ((2.05 * c + o.at * s) * 9) / (9 + o.at * c - 2.05 * s);
      this.unit = o.control ? Math.min(o.unit, (o.h - 10) / (above + below)) : o.unit;
      this.cy = o.control ? o.h - 6 - below * this.unit : o.cy;
    }

    // One part of a subject is controlled while that subject passes the front of the table, the place nearest to you:
    // k goes 0..1..0, and the car turns once around itself. ease 1 = at once; less = part of the way, so that a quick
    // drag does not make the figures twitch.
    follow(ease) {
      if (!this.o.control) return;
      for (let i = 0; i < 3; i++) {
        const a = this.angle + (i / 3 - 0.25) * TAU, pass = Math.round(a / TAU), u = 0.5 + (a - pass * TAU) / FRONT;
        this.k[i] += (smooth(u / 0.22) * smooth((1 - u) / 0.22) - this.k[i]) * ease;
        if (i === 2) this.spin += (TAU * (pass + smooth((u - 0.08) / 0.84)) - this.spin) * ease;
      }
    }

    // Every ellipsoid as the camera has it. At an offset d from its centre it covers the picture where d·P·d < 1,
    // and its surface lies at the depth z + l·d ± deep·√(1 − d·P·d).
    parts() {
      const o = this.o, px = this.px, t = this.time, list = [];
      [person(t, this.k[0]), dog(t, this.k[1]), car(t, this.k[2], this.spin)].forEach((parts, i) => {
        const a = this.angle + (i / 3) * TAU, ca = Math.cos(a), sa = Math.sin(a), size = o.size[i];
        const turn = ([x, y, z]) => [(-sa * x + ca * z) * size, y * size, (ca * x + sa * z) * size];
        for (const part of parts) {
          const c = turn(part.c), v = this.see([c[0] + ca * o.at, c[1], c[2] + sa * o.at]), [x, y, s] = this.place(v);
          let A = 0, B = 0, C = 0, D = 0, E = 0, F = 0;
          for (const axis of part.a) {
            const e = this.see(turn(axis));
            A += e[0] * e[0]; B += e[0] * e[1]; C += e[1] * e[1]; D += e[0] * e[2]; E += e[1] * e[2]; F += e[2] * e[2];
          }
          const det = Math.max(1e-9, A * C - B * B), pxx = C / det, pxy = -B / det, pyy = A / det;
          const lx = pxx * D + pxy * E, ly = pxy * D + pyy * E, deep = Math.sqrt(Math.max(1e-6, F - D * lx - E * ly));
          const thin = Math.sqrt(Math.max(1e-6, (A + C) / 2 - Math.hypot((A - C) / 2, B)));
          const shade = Math.pow(clamp((v[2] + 1.75) / 3.3, 0, 1), 0.62), k = part.k || 0;
          const rgb = INK.map((ink, j) => mix(mix(FAR[j], ink, shade), mix(mix(FAR[j], PART[j], 0.55), PART[j], shade), k));
          list.push({ x: x * px, y: y * px, s: s * px, z: v[2], w: Math.sqrt(A), h: Math.sqrt(C), pxx, pxy, pyy, lx, ly, deep, thin, soft: Math.min(0.03, 0.2 * deep), rgb });
        }
      });
      return list;
    }

    draw() {
      this.aim();
      const parts = this.list = this.parts();
      this.collect(parts);
      this.paint(parts);
      this.ctx.putImageData(this.image, 0, 0);
      this.table();
    }

    // Which parts cover which pixels.
    collect(parts) {
      const o = this.o, W = this.W, H = this.H, head = this.head, data = this.image.data, box = this.box;
      const rim = o.gap * this.px, grow = (o.fat - o.gap / 2) * this.px, more = rim + grow + 0.6;
      for (let Y = box[1]; Y <= box[3]; Y++) {          // wipe what the last picture used
        const from = Y * W + box[0], to = Y * W + box[2] + 1;
        head.fill(-1, from, to); data.fill(0, from * 4, to * 4);
      }
      box[0] = W; box[1] = H; box[2] = box[3] = 0;
      let n = 0, { next, part, cover: covers, fill: fills, size: room } = this.entries;
      for (let i = 0; i < parts.length; i++) {
        const s = parts[i], k = s.s, ik = 1 / k, { pxx, pxy, pyy } = s;
        const far = 1 + more / (k * s.thin), near = Math.max(0, 1 - (0.6 - grow) / (k * s.thin)), full = near * near;
        const y0 = Math.max(0, Math.ceil(s.y - s.h * far * k - 0.5)), y1 = Math.min(H - 1, Math.floor(s.y + s.h * far * k - 0.5));
        if (y0 < box[1]) box[1] = y0;
        if (y1 > box[3]) box[3] = y1;
        for (let Y = y0; Y <= y1; Y++) {
          const dy = (s.y - Y - 0.5) * ik, mid = -pxy * dy, wide = mid * mid - pxx * (pyy * dy * dy - far * far);
          if (wide <= 0) continue;
          const half = Math.sqrt(wide);
          const x0 = Math.max(0, Math.ceil(s.x + ((mid - half) / pxx) * k - 0.5)), x1 = Math.min(W - 1, Math.floor(s.x + ((mid + half) / pxx) * k - 0.5));
          if (x0 < box[0]) box[0] = x0;
          if (x1 > box[2]) box[2] = x1;
          if (n + x1 - x0 + 1 > room) { this.room(room * 2); ({ next, part, cover: covers, fill: fills, size: room } = this.entries); }
          let dx = (x0 + 0.5 - s.x) * ik, gx = pxx * dx + pxy * dy, gy = pxy * dx + pyy * dy;
          const sx = pxx * ik, sy = pxy * ik;
          for (let p = Y * W + x0, end = Y * W + x1; p <= end; p++, dx += ik, gx += sx, gy += sy) {
            const q = gx * dx + gy * dy;
            let a = 1, f = 1;
            if (q > full) {
              const r = Math.sqrt(q), d = ((1 - r) * r * k) / Math.sqrt(gx * gx + gy * gy) + grow;       // pixels inside the outline
              a = d + rim + 0.5;
              if (a <= 0) continue;
              if (a > 1) a = 1;
              f = d + 0.5; f = f < 0 ? 0 : f > 1 ? 1 : f;
            }
            part[n] = i; covers[n] = a; fills[n] = f; next[n] = head[p]; head[p] = n++;
          }
        }
      }
    }

    // The colour of every covered pixel.
    paint(parts) {
      const { head, W, box } = this, { next, part, cover: covers, fill: fills } = this.entries, out = this.image.data;
      const half = (this.o.gap * this.px) / 2 + 0.5;
      for (let Y = box[1]; Y <= box[3]; Y++) for (let p = Y * W + box[0], X = box[0]; X <= box[2]; p++, X++) {
        let c = head[p];
        if (c < 0) continue;
        const at = p * 4;
        if (next[c] < 0) {                              // one part alone
          const rgb = parts[part[c]].rgb, v = fills[c] / covers[c];
          out[at] = 255 + (rgb[0] - 255) * v; out[at + 1] = 255 + (rgb[1] - 255) * v; out[at + 2] = 255 + (rgb[2] - 255) * v; out[at + 3] = 255 * covers[c];
          continue;
        }
        let n = 0, clear = 1;
        for (; c >= 0; c = next[c], n++) {
          const s = parts[who[n] = part[c]], dx = (X + 0.5 - s.x) / s.s, dy = (s.y - Y - 0.5) / s.s;
          const gx = s.pxx * dx + s.pxy * dy, gy = s.pxy * dx + s.pyy * dy, q = gx * dx + gy * dy;
          cover[n] = weight[n] = covers[c]; fill[n] = fills[c]; line[n] = 0; clear *= 1 - cover[n];
          slopeX[n] = gx; slopeY[n] = gy; reach[n] = q; rise[n] = q < 1 ? Math.sqrt(1 - q) : 0;
          middle[n] = s.z + s.lx * dx + s.ly * dy;
          front[n] = middle[n] + s.deep * rise[n];
        }
        for (let i = 1; i < n; i++) for (let j = 0; j < i; j++) {
          // The part nearer its own outline is the better one to take as the body; about halfway, both ways are blended.
          const lead = smooth(0.5 + (rise[i] - rise[j]) / 0.3);
          let over = 0, white = 0;                      // how surely i is in front of j; the white line between them
          if (lead > 0) { meet(parts, i, j, half); over += lead * (1 - ahead); white += lead * seam; }
          if (lead < 1) { meet(parts, j, i, half); over += (1 - lead) * ahead; white += (1 - lead) * seam; }
          if (white > line[i]) line[i] = white;
          if (white > line[j]) line[j] = white;
          weight[i] *= 1 - cover[j] * (1 - over);
          weight[j] *= 1 - cover[i] * over;
        }
        let sum = 1e-9, r = 0, g = 0, b = 0;
        for (let i = 0; i < n; i++) {
          if (weight[i] <= 0) continue;
          const rgb = parts[who[i]].rgb, ink = weight[i] * (fill[i] / cover[i]) * (1 - line[i]);
          sum += weight[i]; r += ink * (rgb[0] - 255); g += ink * (rgb[1] - 255); b += ink * (rgb[2] - 255);
        }
        out[at] = 255 + r / sum; out[at + 1] = 255 + g / sum; out[at + 2] = 255 + b / sum; out[at + 3] = 255 * (1 - clear);
      }
    }

    // The turning table under the three.
    table() {
      const o = this.o, px = this.px, ctx = this.ctx;
      const at = (a, r) => { const p = this.place(this.see([Math.cos(a) * r, 0, Math.sin(a) * r])); return [p[0] * px, p[1] * px]; };
      ctx.lineWidth = o.line * px;
      if (o.ticks) {
        ctx.beginPath();
        for (let i = 0; i < o.ticks; i++) {
          const a = this.angle + (i / o.ticks) * TAU;
          ctx.moveTo(...at(a, o.ring)); ctx.lineTo(...at(a, o.ring - (i % 6 === 0 ? 0.15 : 0.07)));
        }
        ctx.strokeStyle = o.inks[1]; ctx.stroke();
      }
      ctx.beginPath();
      for (let i = 0; i < 72; i++) ctx.lineTo(...at((i / 72) * TAU, o.ring));
      ctx.closePath();
      ctx.strokeStyle = o.inks[0]; ctx.stroke();
    }

    step(dt) {
      this.time += dt;
      if (!this.dragging) {
        this.spinV += (this.speed - this.spinV) * Math.min(1, dt * 1.6);
        this.angle += this.spinV * dt;
        this.tilt += (this.o.tilt - this.tilt) * Math.min(1, dt * 0.5);
      }
      this.follow(1 - Math.exp(-9 * dt));
      this.draw();
    }

    // Drag = move the camera: sideways to orbit, up and down to change its height.
    orbit() {
      const el = this.canvas;
      let x = 0, y = 0, last = 0;
      el.addEventListener("pointerdown", (event) => {
        this.dragging = true;
        x = event.clientX; y = event.clientY; last = performance.now();
        this.spinV = 0;
        el.setPointerCapture(event.pointerId);
      });
      el.addEventListener("pointermove", (event) => {
        if (!this.dragging) return;
        const dx = event.clientX - x, dy = event.clientY - y, now = performance.now();
        x = event.clientX; y = event.clientY;
        this.angle -= dx * 0.009;
        this.tilt = clamp(this.tilt + dy * 0.005, 0.06, 1.1);
        this.spinV = mix(this.spinV, (-dx * 0.009) / Math.max(0.008, (now - last) / 1000), 0.35);
        last = now;
      });
      const end = () => { this.dragging = false; this.spinV = clamp(this.spinV, -5, 5); };
      el.addEventListener("pointerup", end);
      el.addEventListener("pointercancel", end);
    }
  }

  const tables = Array.from(document.querySelectorAll("img[data-turntable]"), (img) => new Turntable(img));
  const visible = new Set();
  const watcher = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) visible.add(entry.target);
      else visible.delete(entry.target);
    }
  });
  for (const table of tables) {
    watcher.observe(table.canvas);
    if (table.o.control) table.orbit();
  }
  const refit = () => { for (const table of tables) table.resize(); };
  window.addEventListener("resize", refit);

  // The hero is redrawn with every refresh of the screen, or about 30 times a second where drawing it takes long.
  // For the nav mark 30 is always plenty.
  let previous = 0, pace = 6, slow = false, ratio = window.devicePixelRatio;
  const frame = (now) => {
    const dt = Math.min(0.1, (now - previous) / 1000);
    previous = now;
    if (ratio !== window.devicePixelRatio) { ratio = window.devicePixelRatio; refit(); }       // moved to another screen
    for (const table of tables) {
      if (!visible.has(table.canvas)) continue;
      table.wait += dt;
      if (table.wait < (slow || !table.o.control ? 0.03 : 0.01)) continue;
      const from = performance.now();
      table.step(Math.min(0.1, table.wait));
      table.wait = 0;
      if (!table.o.control) continue;
      pace += (performance.now() - from - pace) * 0.05;
      slow = pace > (slow ? 6 : 9);       // two limits, so that it does not switch back and forth
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame((now) => { previous = now; requestAnimationFrame(frame); });
  window.KinePartEmblem = { tables, figures: [person, dog, car] };
})();
