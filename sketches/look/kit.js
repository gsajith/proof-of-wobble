// Shared by every look sketch: the fake signal, the four states and the canvas. Sketch only, no sensors.
// ?state=ready|go|flip|pass freezes one state. ?colour= and ?type= swap in another direction's set.
(() => {
  const params = new URLSearchParams(location.search);
  const frozen = params.get("state");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const FLIP_AT = 1.7, END = 5.7, TICK_SECONDS = 0.9;
  const FROZEN_AT = { ready: 0, go: 1.2, flip: 4.35, pass: END };

  const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  // How far the phone has turned: 0 is screen up, PI is upside down, 2 PI is back.
  const angle = (t) => Math.PI * (ease((t - 2) / 1.1) + ease((t - 3.55) / 1.15));
  // Three made-up channels from -1 to 1. z is the one that dips when the phone is upside down.
  function signal(t) {
    const a = angle(t);
    const hand = ease((t - 1.6) / 0.4) * ease((END - 0.1 - t) / 0.7);
    const shake = Math.sin(t * 9.1) * 0.5 + Math.sin(t * 15.7 + 1) * 0.3 + Math.sin(t * 23.3 + 2) * 0.2;
    return {
      z: Math.cos(a) * (1 - 0.06 * hand) + shake * 0.07 * hand,
      x: Math.sin(a) * 0.85 + Math.sin(t * 7.3 + 2) * 0.12 * hand,
      y: (Math.sin(t * 3.1) * 0.3 + Math.sin(t * 11.9) * 0.14) * hand,
    };
  }

  const mix = (a, b, p) => {
    const n = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const [x, y] = [n(a), n(b)];
    return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * p).toString(16).padStart(2, "0")).join("");
  };

  // The tick as points in a unit square, k is how much of it is drawn.
  const TICK = [[0.12, 0.54], [0.4, 0.82], [0.9, 0.2]];
  function tickPoints(k = 1, n = 60) {
    const [a, b, c] = TICK;
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]), corner = l1 / (l1 + l2);
    return Array.from({ length: n + 1 }, (_, i) => {
      let u = (i / n) * k;
      if (Math.abs(u - corner) <= k / (2 * n)) u = corner; // keeps the point of the tick sharp
      const [p, q, v] = u < corner ? [a, b, u / corner] : [b, c, (u - corner) / (1 - corner)];
      return [p[0] + (q[0] - p[0]) * v, p[1] + (q[1] - p[1]) * v];
    });
  }
  function line(ctx, pts, width, colour) {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.lineWidth = width; ctx.strokeStyle = colour; ctx.lineCap = ctx.lineJoin = "round"; ctx.stroke();
  }
  const tick = (ctx, x, y, size, width, colour, k = 1) =>
    k > 0 && line(ctx, tickPoints(k).map(([u, v]) => [x + u * size, y + v * size]), width, colour);

  // A phone seen from above at a slant, turned over its long edge by a. Lying flat when a is 0.
  function phone(ctx, cx, cy, size, a, { body, screen, back }) {
    const tilt = 0.9, W = 0.56, H = 1.22, D = 0.06;
    const project = (x, y, z) => {
      const X = x * Math.cos(a) + z * Math.sin(a), Z = -x * Math.sin(a) + z * Math.cos(a);
      const yy = y * Math.cos(tilt) - Z * Math.sin(tilt), depth = y * Math.sin(tilt) + Z * Math.cos(tilt);
      const s = size / (1 - depth * 0.18);
      // A slight turn, so the flat phone reads as an object on a table.
      const c = Math.cos(-0.5), n = Math.sin(-0.5);
      return [cx + (X * c - yy * n) * s, cy + (X * n + yy * c) * s];
    };
    const face = (inset, z, r) => {
      const w = W / 2 - inset, h = H / 2 - inset, pts = [];
      [[w, h, 0], [-w, h, 1], [-w, -h, 2], [w, -h, 3]].forEach(([x, y, q]) => {
        for (let i = 0; i <= 8; i++) {
          const g = (q + i / 8) * Math.PI / 2;
          pts.push(project(x - Math.sign(x) * r + Math.cos(g) * r, y - Math.sign(y) * r + Math.sin(g) * r, z));
        }
      });
      return pts;
    };
    const fill = (pts, colour) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); ctx.fillStyle = colour; ctx.fill(); };
    // The shadow on the table shrinks as the phone lifts and turns.
    const lift = (1 - Math.cos(a)) / 2;
    ctx.save(); ctx.globalAlpha = 0.16 * (1 - lift * 0.7); ctx.translate(size * 0.03, size * (0.09 + lift * 0.12)); fill(face(0, -D / 2, 0.075), "#000000"); ctx.restore();
    for (let i = 0; i <= 8; i++) fill(face(0, -D / 2 + (D * i) / 8, 0.075), body);
    const up = Math.cos(a) > 0;
    if (up) {
      fill(face(0.03, D / 2, 0.05), screen);
      const island = [];
      for (let i = 0; i < 24; i++) { const g = (i / 24) * Math.PI * 2; island.push(project(Math.sign(Math.cos(g)) * 0.055 + Math.cos(g) * 0.028, -H / 2 + 0.105 + Math.sin(g) * 0.028, D / 2)); }
      fill(island, body);
    }
    else { fill(face(0.008, -D / 2, 0.07), back); fill([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => project(0.13 + Math.cos(i / 6 * Math.PI) * 0.055, -H / 2 + 0.15 + Math.sin(i / 6 * Math.PI) * 0.055, -D / 2)), screen); }
  }

  // page: { layout, copy: {ready, go, flip, pass: [title, sub]}, draw(ctx, {w, h, t, k, state, now}) }
  // t is seconds of signal so far. k runs 0 to 1 as the tick arrives.
  function run(page) {
    const colour = COLOURS[params.get("colour")] || COLOURS[page.layout];
    const type = TYPES[params.get("type")] || TYPES[page.layout];
    const root = document.documentElement.style;
    for (const [role, value] of Object.entries(colour)) root.setProperty("--" + role, value);
    root.setProperty("--display", `"${type.display}"`); root.setProperty("--body", `"${type.body}"`);
    root.setProperty("--weight", type.weight); root.setProperty("--scale", type.scale); root.setProperty("--tracking", type.tracking);
    Object.assign(Kit, { C: colour, type });
    document.querySelector('meta[name="theme-color"]').content = colour.bg;

    const [title, sub, stage, button] = ["title", "sub", "stage", "btn"].map((id) => document.getElementById(id));
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    stage.append(canvas);
    const ctx = canvas.getContext("2d");
    let state, start = 0;

    function enter(next) {
      if (next === state) return;
      state = next;
      document.body.dataset.state = state;
      [title.textContent, sub.textContent] = page.copy[state];
      button.textContent = { ready: "Start", go: "Start over", flip: "Start over", pass: "Go again" }[state];
      page.enter?.(state);
      // Reduced motion: the finished tick fades in, nothing draws, drops or bounces.
      if (state === "pass" && reduced) canvas.animate({ opacity: [0, 1] }, { duration: 400 });
    }
    button.addEventListener("click", () => {
      if (state === "ready" || state === "pass") { start = performance.now(); enter("go"); }
      else enter("ready");
    });

    function frame(now) {
      let t = 0, k = 0;
      if (frozen) { t = FROZEN_AT[frozen]; k = frozen === "pass" ? 1 : 0; }
      else if (state !== "ready") {
        t = (now - start) / 1000;
        enter(t < FLIP_AT ? "go" : t < END ? "flip" : "pass");
        if (t >= END) k = reduced ? 1 : Math.min(1, (t - END) / TICK_SECONDS);
        t = Math.min(t, END);
      }
      const dpr = Math.min(3, devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      page.draw(ctx, { w, h, t, k, state, now: frozen || reduced ? 0 : now / 1000 });
      requestAnimationFrame(frame);
    }
    enter(frozen || "ready");
    document.fonts.ready.then(() => requestAnimationFrame(frame));
  }

  globalThis.Kit = { run, signal, angle, ease, mix, tick, tickPoints, line, phone, reduced, frozen: !!frozen, END, FLIP_AT };
})();
