const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (t) => t * t * (3 - 2 * t);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Run `fn(visible)` whenever el enters/leaves the viewport.
const watch = (el, fn) => new IntersectionObserver(([e]) => fn(e.isIntersecting)).observe(el);

/* Night owls get a different hero line. */
if (new Date().getHours() < 5) $('#heroLine').textContent = 'Still up? So is my training run.';

/* ---------- Reveal on scroll + count-up ---------- */
const countUp = (el) => {
  const end = +el.dataset.count, dec = +(el.dataset.dec || 0), t0 = performance.now();
  const tick = (t) => {
    const p = clamp((t - t0) / 1400);
    el.textContent = (end * (1 - Math.pow(1 - p, 4))).toFixed(dec);
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    e.target.classList.add('in');
    if (!reduced) $$('[data-count]', e.target).forEach(countUp);
    io.unobserve(e.target);
  }
}, { threshold: 0.15 });
$$('.reveal').forEach((el) => io.observe(el));

/* ---------- Statement: word-by-word reveal ---------- */
const stText = $('#statementText'), stSection = $('#statement');
stText.innerHTML = stText.textContent.trim().split(/\s+/).map((w) => `<span>${w}</span>`).join(' ');
const words = $$('span', stText);

/* The thesis plays once on a timer when it comes on screen, then the numbers appear. */
const statsEl = $('#statStats');
new IntersectionObserver(([e], o) => {
  if (!e.isIntersecting) return;
  o.disconnect();
  let i = reduced ? words.length : 0;
  const id = setInterval(() => {
    if (i < words.length) return words[i++].classList.add('on');
    clearInterval(id);
    statsEl.classList.add('in');
    if (!reduced) $$('[data-count]', statsEl).forEach(countUp);
  }, 55);
}, { threshold: 0.35 }).observe(stSection);

/* ---------- Scroll state (hero stages) ---------- */
const hero = $('#hero'), stages = $$('.stage');
let heroS = 0; // 0..2, which hero stage we're at (fractional)
const progress = (el) => {
  const r = el.getBoundingClientRect();
  return clamp(-r.top / (r.height - innerHeight) || 0); // 0/0 in a zero-height viewport
};
const onScroll = () => {
  heroS = Math.min(2, progress(hero) * 2.2);
  stages.forEach((el, k) => {
    const o = clamp(1 - Math.abs(heroS - k) * 2.6);
    el.style.opacity = o;
    el.style.transform = `translateY(${k === 0 ? `calc(-50% - ${heroS * 60}px)` : `${(1 - o) * 24}px`})`;
  });
};
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', onScroll);
onScroll();

/* ---------- Hero: 3D point cloud that morphs with scroll ---------- */
async function initCloud() {
  const THREE = await import('three');
  const canvas = $('#cloud');
  const N = innerWidth < 700 ? 3500 : 6500;
  const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;
  const col = new THREE.Color();

  // Each shape: N local positions + N colours + per-point x offset (o), so a shape can
  // hold two objects that each spin about their own centre. Order = scroll order.
  const make = (fn) => {
    const p = new Float32Array(N * 3), c = new Float32Array(N * 3), o = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const [x, y, z, ox = 0] = fn(i);
      p.set([x, y, z], i * 3);
      c.set([col.r, col.g, col.b], i * 3);
      o[i] = ox;
    }
    return { p, c, o };
  };
  const knot = () => {
    const u = Math.random() * 6.283, k = 0.8, j = 0.17;
    col.setHSL(0.5 + 0.1 * (0.5 + 0.5 * Math.sin(u)), 0.9, 0.62);
    return [
      k * (2 + Math.cos(3 * u)) * Math.cos(2 * u) + rnd(j),
      k * (2 + Math.cos(3 * u)) * Math.sin(2 * u) + rnd(j),
      k * 1.2 * Math.sin(3 * u) + rnd(j),
    ];
  };
  // red blood cell (biconcave disc, Evans-Fung profile), tilted toward camera
  const cell = () => {
    const r = Math.sqrt(Math.random()), th = Math.random() * 6.283, R = 2.3;
    const h = 0.5 * R * Math.sqrt(1 - r * r) * (0.207 + 2.003 * r * r - 1.123 * r ** 4) * (Math.random() < 0.5 ? -1 : 1);
    const x = R * r * Math.cos(th), z0 = R * r * Math.sin(th), t = 0.95;
    col.setHSL(0.99, 0.85, 0.42 + 0.2 * r);
    return [x, h * Math.cos(t) + z0 * Math.sin(t), z0 * Math.cos(t) - h * Math.sin(t)];
  };
  const S = 0.72, GAP = 2.7; // side-by-side scale and centre offset
  const shapes = [
    // 0: noise
    make(() => {
      const r = 4.2 * Math.cbrt(Math.random()), th = Math.random() * 6.283, ph = Math.acos(rnd());
      col.setHSL(0.58, 0.25, 0.3 + Math.random() * 0.25);
      return [r * Math.sin(ph) * Math.cos(th), r * Math.sin(ph) * Math.sin(th), r * Math.cos(ph)];
    }),
    // 1: structure (torus knot) left, generated red blood cell right
    make((i) => {
      const left = i % 2 === 0, [x, y, z] = left ? knot() : cell();
      return [x * S, y * S, z * S, left ? -GAP : GAP];
    }),
    // 2: time series with one anomaly
    make(() => {
      const x = rnd(4.4);
      const spike = 1.9 * Math.exp(-(((x - 1.5) / 0.13) ** 2));
      spike > 0.25 ? col.setRGB(1, 0.27, 0.23) : col.setHSL(0.6, 0.3, 0.78);
      return [x, 0.55 * Math.sin(2.1 * x) + 0.2 * Math.sin(5.3 * x + 1) + spike + rnd(0.05), rnd(0.12)];
    }),
  ];

  // soft round sprite
  const sc = document.createElement('canvas'); sc.width = sc.height = 64;
  const g = sc.getContext('2d'), grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, '#fff'); grd.addColorStop(0.4, 'rgba(255,255,255,.6)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);

  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(shapes[0].p), colr = new Float32Array(shapes[0].c);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.075, map: new THREE.CanvasTexture(sc), vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.z = 7.5;
  scene.add(points);

  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    points.scale.setScalar(Math.min(1, (w / h) / 1.35)); // keep shapes on-screen in portrait
  };
  addEventListener('resize', resize); resize();

  let mx = 0, my = 0, cx = 0, cy = 0, ang = 0, last = performance.now(), visible = true;
  addEventListener('pointermove', (e) => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; });
  watch(hero, (v) => { visible = v; });

  const frame = (now) => {
    requestAnimationFrame(frame);
    if (!visible) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const i = Math.min(1, Math.floor(heroS)), t = smooth(clamp((heroS - i - 0.2) / 0.6));
    const a = shapes[i], b = shapes[i + 1], time = now / 1000;

    // Spin each object about its own centre, but face the camera for the time-series stage.
    const flat = i === 1 ? t : 0;
    if (!reduced) ang = (ang + dt * 0.16 * (1 - flat)) % 6.283;
    const a0 = (ang > Math.PI ? ang - 6.283 : ang) * (1 - flat), cs = Math.cos(a0), sn = Math.sin(a0);
    for (let n = 0, j = 0; n < N; n++, j += 3) {
      const x = a.p[j] + (b.p[j] - a.p[j]) * t, z = a.p[j + 2] + (b.p[j + 2] - a.p[j + 2]) * t;
      const w = Math.sin(time * 0.7 + j) * 0.012;
      pos[j] = x * cs + z * sn + a.o[n] + (b.o[n] - a.o[n]) * t + w;
      pos[j + 1] = a.p[j + 1] + (b.p[j + 1] - a.p[j + 1]) * t + w;
      pos[j + 2] = z * cs - x * sn + w;
      for (let k = 0; k < 3; k++) colr[j + k] = a.c[j + k] + (b.c[j + k] - a.c[j + k]) * t;
    }
    geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;

    cx += (mx - cx) * 0.05; cy += (my - cy) * 0.05;
    points.rotation.y = cx * 0.5;
    points.rotation.x = cy * 0.35;
    renderer.render(scene, camera);
  };
  requestAnimationFrame(frame);
}
initCloud().catch((e) => console.warn('3D hero unavailable:', e)); // text-only hero still works

/* ---------- Shared by both Falkonry demos: a periodic sensor signal with planted faults, and three toy detectors ---------- */
const FAULTS = ['Spike', 'Slow drift', 'Frequency change', 'Stuck sensor'], FLEN = [2, 90, 42, 24], PERIOD = 42;
const sensorNoise = (n) => Array.from({ length: n }, () => (Math.random() - 0.5) * 0.06);
// events: non-overlapping [{ type, s, e }] with s >= 1. Returns the faulty signal and the healthy cycle it should follow.
const synth = (n, events, noise) => {
  const x = [], base = []; let ph = 0;
  for (let t = 0; t < n; t++) {
    const ev = events.find((e) => t >= e.s && t < e.e), type = ev ? ev.type : -1;
    base[t] = 0.5 * Math.sin((6.283 * (t + 1)) / PERIOD);
    ph += (6.283 / PERIOD) * (type === 2 ? 2 : 1); // doubled frequency for exactly one period, so phase re-syncs after
    let v = 0.5 * Math.sin(ph) + noise[t];
    if (type === 0) v += 1.2;
    if (type === 1) { const u = (t - ev.s) / FLEN[1]; v += 0.4 * clamp(Math.min(u, 1 - u) * 3); }
    if (type === 3) v = x[ev.s - 1] + noise[t] / 6;
    x[t] = v;
  }
  return { x, base };
};
const boxcar = (d, r) => d.map((_, t) => { let s = 0; for (let k = -r; k <= r; k++) s += d[clamp(t + k, 0, d.length - 1)]; return s / (2 * r + 1); });
const HALF = PERIOD >> 1;
const DETECTORS = [
  ['Range', (x) => x.map((v) => Math.max(0, Math.abs(v) - 0.62))], // is the value outside the normal band?
  ['Shape', (x, base) => boxcar(x.map((v, t) => (t < 3 ? 0 : Math.abs(v - x[t - 3] - (base[t] - base[t - 3])))), 3)], // does the slope disagree with a normal cycle?
  ['Average', (x) => boxcar(x, HALF).map((v, t) => (t < HALF || t >= x.length - HALF ? 0 : Math.abs(v)))], // has the one-cycle mean moved off zero?
];
const fitCanvas = (cv, ctx) => { // size the backing store to the CSS box; returns [w, h] in CSS px
  const dpr = Math.min(devicePixelRatio, 2), w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return [w, h];
};

/* ---------- Falkonry demo: rank detectors with no labels and no threshold ---------- */
// The visitor injects faults; the injected spans are the only "ground truth"; each detector gets an AUC.
const auc = (S, pos) => {
  const p = S.filter((_, t) => pos[t]), q = S.filter((_, t) => !pos[t]);
  let win = 0;
  for (const a of p) for (const b of q) win += a > b ? 1 : a === b ? 0.5 : 0;
  return win / (p.length * q.length);
};
{
  const cv = $('#bench'), ctx = cv.getContext('2d'), board = $('#benchBoard'), label = $('#benchCount');
  const N = 400, ROW = 19, noise = sensorNoise(N);
  let events = [], x, rows;

  const update = () => {
    const sig = synth(N, events, noise), pos = sig.x.map((_, t) => events.some((e) => t >= e.s && t < e.e));
    x = sig.x;
    rows = DETECTORS.map(([name, fn]) => { const S = fn(x, sig.base); return { name, S, auc: auc(S, pos) }; });
    label.textContent = `Faults ${events.length} · Labels 0`;
    board.innerHTML = events.length
      ? [...rows].sort((a, b) => b.auc - a.auc).map((r) => `<li><span>${r.name}</span><i><b style="width:${r.auc * 100}%"></b></i><span>${r.auc.toFixed(2)}</span></li>`).join('')
      : '<li class="lb-empty">Inject a fault to start the ranking.</li>';
    draw();
  };
  const add = (type) => {
    for (let tries = 0; tries < 60; tries++) { // random spot that keeps clear of the edges and of other faults
      const s = HALF + 4 + Math.floor(Math.random() * (N - FLEN[type] - 2 * HALF - 8)), e = s + FLEN[type];
      if (events.every((o) => e + 8 < o.s || s > o.e + 8)) { events.push({ type, s, e }); return update(); }
    }
    label.textContent = 'No room left. Clear it.';
  };
  function draw() {
    const [w, h] = fitCanvas(cv, ctx);
    if (!w) return;
    const plot = h - ROW * rows.length - 4, X = (t) => (t / (N - 1)) * w, Y = (v) => plot * 0.72 - v * (plot / 3.1);
    ctx.fillStyle = 'rgba(255,69,58,.16)';
    for (const e of events) ctx.fillRect(X(e.s - 2), 0, X(e.e + 2) - X(e.s - 2), plot);
    ctx.beginPath(); x.forEach((v, t) => (t ? ctx.lineTo(X(t), Y(v)) : ctx.moveTo(X(t), Y(v))));
    ctx.strokeStyle = '#f5f5f7'; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.font = '11px -apple-system, Helvetica, Arial';
    rows.forEach((r, k) => { // one heat strip per detector, each scaled to its own maximum
      const y = plot + 4 + k * ROW, max = Math.max(...r.S) || 1;
      ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(0, y, w, 13);
      r.S.forEach((v, t) => { if (v > 0) { ctx.fillStyle = `rgba(255,69,58,${v / max})`; ctx.fillRect(X(t) - 1, y, w / N + 1, 13); } });
      ctx.fillStyle = '#d1d1d6'; ctx.fillText(r.name, 6, y + 10);
    });
  }
  $$('[data-fault]').forEach((b) => b.addEventListener('click', () => add(+b.dataset.fault)));
  $('#benchClear').addEventListener('click', () => { events = []; update(); });
  addEventListener('resize', draw);
  watch(cv, (v) => { if (v) draw(); });
  add(0); add(1);
}

/* ---------- Chapter 1: spot the generated cells. Each fake passes alone; only the set gives them away. ---------- */
{
  const cv = $('#fake'), ctx = cv.getContext('2d'), out = $('#fakeOut'), count = $('#fakeCount'), revealBtn = $('#fakeReveal');
  const N = 12, FAKES = 6, STRIP = 46, R_LO = 0.2, R_HI = 0.42, rnd = (a, b) => a + Math.random() * (b - a);
  let cells, revealed;

  const gen = () => {
    cells = Array.from({ length: N }, (_, i) => {
      // real cells span the whole range; the "generator" only ever produces something close to the average cell
      const fake = i < FAKES, pick = (lo, hi, mid, w) => (fake ? mid + rnd(-w, w) : rnd(lo, hi));
      return { fake, on: false, r: pick(0.22, 0.4, 0.31, 0.008), ecc: pick(0.78, 1, 0.92, 0.01), pal: pick(0.2, 0.6, 0.42, 0.02), hue: pick(338, 362, 351, 1.5), rot: rnd(0, 3.14), dx: rnd(-0.06, 0.06), dy: rnd(-0.06, 0.06) };
    });
    for (let i = N - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [cells[i], cells[k]] = [cells[k], cells[i]]; }
    revealed = false; revealBtn.disabled = true;
    out.textContent = 'Six of these twelve cells came from a generator. Click the ones you think are generated, then reveal.';
    draw();
  };
  const cols = () => (cv.clientWidth < 520 ? 4 : 6);

  function draw() {
    const c = cols(), s = cv.clientWidth / c, top = s * (N / c);
    if (!s) return;
    cv.style.height = `${top + (revealed ? STRIP : 0)}px`;
    const [w] = fitCanvas(cv, ctx);
    ctx.font = '11px -apple-system, Helvetica, Arial';
    cells.forEach((cell, i) => {
      const x0 = (i % c) * s, y0 = Math.floor(i / c) * s, g0 = 4;
      ctx.fillStyle = '#f3e3df'; ctx.beginPath(); ctx.roundRect(x0 + g0, y0 + g0, s - 2 * g0, s - 2 * g0, 10); ctx.fill();
      ctx.save();
      ctx.translate(x0 + s / 2 + cell.dx * s, y0 + s / 2 + cell.dy * s); ctx.rotate(cell.rot); ctx.scale(1, cell.ecc);
      const R = cell.r * s, g = ctx.createRadialGradient(0, 0, 0, 0, 0, R), hsl = (sat, l) => `hsl(${cell.hue % 360} ${sat}% ${l}%)`;
      g.addColorStop(0, hsl(45, 86)); g.addColorStop(cell.pal, hsl(50, 76)); g.addColorStop(Math.min(0.94, cell.pal + 0.3), hsl(58, 62)); g.addColorStop(1, hsl(55, 52));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.283); ctx.fill();
      ctx.restore();
      const ring = !revealed ? (cell.on ? '#2997ff' : null) : cell.fake ? (cell.on ? '#30c8b8' : '#ff453a') : cell.on ? '#ff9f0a' : null;
      if (ring) { ctx.strokeStyle = ring; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(x0 + g0, y0 + g0, s - 2 * g0, s - 2 * g0, 10); ctx.stroke(); }
      if (revealed && cell.fake) { ctx.fillStyle = '#b3261e'; ctx.textAlign = 'center'; ctx.fillText('generated', x0 + s / 2, y0 + s - 10); }
    });
    if (revealed) { // every cell's size on one axis: real ones spread out, generated ones pile up
      const x0 = 70, x1 = w - 12, y = top + 14;
      ctx.fillStyle = '#a1a1a6'; ctx.textAlign = 'left'; ctx.fillText('Cell size', 6, y + 14);
      ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(x0, y + 8, x1 - x0, 2);
      for (const cell of [...cells].sort((a, b) => a.fake - b.fake)) {
        ctx.fillStyle = cell.fake ? 'rgba(255,69,58,.75)' : '#f5f5f7';
        ctx.fillRect(x0 + ((cell.r - R_LO) / (R_HI - R_LO)) * (x1 - x0) - 1.5, y, 3, 18);
      }
    }
    count.textContent = `Marked ${cells.filter((x) => x.on).length} of ${FAKES}`;
  }

  cv.addEventListener('click', (e) => {
    if (revealed) return;
    const r = cv.getBoundingClientRect(), c = cols(), s = r.width / c;
    const cell = cells[Math.floor((e.clientY - r.top) / s) * c + Math.floor((e.clientX - r.left) / s)];
    if (!cell || (!cell.on && cells.filter((x) => x.on).length >= FAKES)) return;
    cell.on = !cell.on;
    revealBtn.disabled = !cells.some((x) => x.on);
    draw();
  });
  revealBtn.addEventListener('click', () => {
    revealed = true; revealBtn.disabled = true;
    const hit = cells.filter((x) => x.on && x.fake).length, wrong = cells.filter((x) => x.on && !x.fake).length;
    out.textContent = `You caught ${hit} of ${FAKES}` + (wrong ? ` and flagged ${wrong} real one${wrong > 1 ? 's' : ''}` : '')
      + '. Each generated cell passes on its own. The tell is in the set: on the size axis, the real cells (white) spread out, while the generated ones (red) are nearly the same cell six times. Judging samples one at a time, by eye, misses exactly this.';
    draw();
  });
  $('#fakeNew').addEventListener('click', gen);
  addEventListener('resize', draw);
  watch(cv, (v) => { if (v) draw(); });
  gen();
}

/* ---------- Head impact: toy 2D wave equation on a masked grid (the prologue demo) ---------- */
{
  const cv = $('#wave'), ctx = cv.getContext('2d'), label = $('#waveCount');
  const GW = 56, GH = 42, n = GW * GH, inside = new Uint8Array(n);
  let u = new Float32Array(n), prev = new Float32Array(n), next = new Float32Array(n), visible = false, impacts = 0, idle = 0, energy = 0;
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const dx = (x - GW / 2 + 0.5) / (GW * 0.44), dy = (y - GH / 2 + 0.5) / (GH * 0.46);
    inside[y * GW + x] = dx * dx + dy * dy < 1; // top-down head: an ellipse
  }
  const hitAt = (gx, gy) => {
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
      const i = y * GW + x; if (!inside[i]) continue;
      const g = 1.4 * Math.exp(-((x - gx) ** 2 + (y - gy) ** 2) / 7);
      u[i] += g; prev[i] += g;
    }
    idle = 0; label.textContent = `Impacts ${++impacts}`;
  };
  cv.addEventListener('click', (e) => {
    const r = cv.getBoundingClientRect();
    hitAt(((e.clientX - r.left) / r.width) * GW, ((e.clientY - r.top) / r.height) * GH);
  });
  const step = () => { // u_tt = c^2 * laplacian(u), light damping, reflecting skull (Neumann boundary)
    energy = 0;
    for (let i = 0; i < n; i++) {
      if (!inside[i]) continue;
      const c = u[i], nb = (k) => (inside[k] ? u[k] : c);
      next[i] = (2 * c - prev[i] + 0.24 * (nb(i - 1) + nb(i + 1) + nb(i - GW) + nb(i + GW) - 4 * c)) * 0.994;
      energy += Math.abs(next[i]);
    }
    [prev, u, next] = [u, next, prev];
  };
  const draw = () => {
    const dpr = Math.min(devicePixelRatio, 2), w = cv.clientWidth, h = cv.clientHeight;
    if (!w) return;
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const s = w / GW;
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
      const i = y * GW + x; if (!inside[i]) continue;
      const v = clamp(u[i] * 2.2, -1, 1), a = Math.abs(v);
      ctx.fillStyle = a < 0.03 ? '#d9d9de' : v > 0 ? `rgba(255,69,58,${0.25 + 0.75 * a})` : `rgba(10,132,255,${0.25 + 0.75 * a})`;
      // nodes shift slightly with pressure so the mesh visibly deforms
      ctx.beginPath(); ctx.arc((x + 0.5) * s, (y + 0.5 - v * 0.35) * s, s * (0.2 + 0.22 * a), 0, 6.283); ctx.fill();
    }
  };
  draw();
  watch(cv, (v) => { visible = v; });
  const loop = () => {
    requestAnimationFrame(loop);
    if (!visible || reduced) return;
    if (++idle > 600 || (impacts === 0 && idle > 50)) hitAt(7, GH / 2); // demo impact at the forehead
    step(); step(); draw();
  };
  loop();
}

/* ---------- "You're the detector": find four planted faults, then see two toy detectors disagree ---------- */
{
  const cv = $('#detect'), ctx = cv.getContext('2d'), out = $('#detectOut'), count = $('#detectCount'), revealBtn = $('#detectReveal');
  const N = 520, STRIP = 44, NAMES = FAULTS, LEN = FLEN;
  const A_THR = 0.08, B_THR = 0.09, NEAR = 12;
  let x, A, B, events, marks, revealed;

  const gen = () => {
    const order = [0, 1, 2, 3];
    for (let i = 3; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [order[i], order[k]] = [order[k], order[i]]; }
    events = order.map((type, slot) => { const s = 70 + slot * 120 + Math.round((Math.random() - 0.5) * 24) - (LEN[type] >> 1); return { type, s, e: s + LEN[type] }; });
    const sig = synth(N, events, sensorNoise(N));
    x = sig.x; A = DETECTORS[0][1](x); B = DETECTORS[1][1](x, sig.base);
    const peak = (S, e) => Math.max(...S.slice(Math.max(0, e.s - 4), e.e + 4));
    events.forEach((e) => { e.a = peak(A, e) > A_THR; e.b = peak(B, e) > B_THR; });
    marks = []; revealed = false; revealBtn.disabled = true;
    out.textContent = 'I planted four faults in this sensor signal. Click where you think they are, then reveal.';
    draw();
  };
  const hit = (m, e) => m >= e.s - NEAR && m <= e.e + NEAR;

  function draw() {
    const dpr = Math.min(devicePixelRatio, 2), w = cv.clientWidth, h = cv.clientHeight;
    if (!w) return;
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const plot = h - (revealed ? STRIP : 0), X = (t) => (t / (N - 1)) * w, Y = (v) => plot * 0.72 - v * (plot / 3.1);
    ctx.font = '11px -apple-system, Helvetica, Arial';
    if (revealed) for (const e of events) {
      ctx.fillStyle = 'rgba(255,69,58,.14)'; ctx.fillRect(X(e.s - 3), 0, X(e.e + 3) - X(e.s - 3), plot);
      ctx.fillStyle = '#ff6961'; ctx.textAlign = 'center'; ctx.fillText(NAMES[e.type], clamp((X(e.s) + X(e.e)) / 2, 50, w - 50), 16);
    }
    for (const m of marks) {
      const ok = events.some((e) => hit(m, e));
      ctx.fillStyle = !revealed ? 'rgba(41,151,255,.28)' : ok ? 'rgba(48,200,184,.4)' : 'rgba(255,159,10,.35)';
      ctx.fillRect(X(m) - 7, 22, 14, plot - 22);
    }
    ctx.beginPath(); x.forEach((v, t) => (t ? ctx.lineTo(X(t), Y(v)) : ctx.moveTo(X(t), Y(v))));
    ctx.strokeStyle = '#f5f5f7'; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.stroke();
    if (revealed) [[A, A_THR, 'Range detector'], [B, B_THR, 'Shape detector']].forEach(([S, thr, name], r) => {
      const y = plot + 6 + r * 19;
      ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(0, y, w, 12);
      ctx.fillStyle = '#ff453a'; S.forEach((v, t) => { if (v > thr) ctx.fillRect(X(t) - 1.5, y, 3, 12); });
      ctx.fillStyle = '#a1a1a6'; ctx.textAlign = 'left'; ctx.fillText(name, 6, y + 10);
    });
    count.textContent = `Marked ${marks.length} of 4`;
  }

  cv.addEventListener('click', (e) => {
    if (revealed) return;
    const r = cv.getBoundingClientRect(), t = Math.round(((e.clientX - r.left) / r.width) * (N - 1));
    const near = marks.findIndex((m) => Math.abs(m - t) < 14);
    if (near >= 0) marks.splice(near, 1); else if (marks.length < 4) marks.push(t);
    revealBtn.disabled = !marks.length;
    draw();
  });
  revealBtn.addEventListener('click', () => {
    revealed = true; revealBtn.disabled = true;
    const you = events.filter((e) => marks.some((m) => hit(m, e))).length, extra = marks.filter((m) => !events.some((e) => hit(m, e))).length;
    const a = events.filter((e) => e.a).length, b = events.filter((e) => e.b).length;
    const both = events.filter((e) => !e.a && !e.b).map((e) => NAMES[e.type].toLowerCase());
    out.textContent = `You caught ${you} of 4. The range detector caught ${a}, the shape detector caught ${b}, and they disagree about which.`
      + (both.length ? ` Neither noticed the ${both.join(' or the ')}.` : '')
      + (extra ? ` You also marked ${extra} spot${extra > 1 ? 's' : ''} I never touched. Maybe you saw something. Without labels, nobody can say.` : '')
      + ' There is only an answer key because I planted these faults myself. Real machines don\'t come with one, so my benchmark does exactly this: distort healthy signals on purpose, then rank detectors by who notices.';
    draw();
  });
  $('#detectNew').addEventListener('click', gen);
  addEventListener('resize', draw);
  watch(cv, (v) => { if (v) draw(); });
  gen();
}

/* ---------- Amex demo: random vs ranked mailing at a tiny event rate ---------- */
{
  const cv = $('#rank'), ctx = cv.getContext('2d'), label = $('#rankCount'), pct = $('#rankPct'), slider = $('#rankBudget');
  const COLS = 50, ROWS = 24, N = COLS * ROWS, HITS = 12;
  const shuffled = [...Array(N).keys()];
  for (let i = N - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [shuffled[i], shuffled[k]] = [shuffled[k], shuffled[i]]; }
  // Responders: the model isn't perfect, but it pushes them toward the front of the list.
  const front = new Set(); while (front.size < HITS) front.add(Math.floor(N * Math.random() ** 6));
  const hitRank = [...front], rest = [...Array(N).keys()].filter((i) => !front.has(i));
  const dots = shuffled.map((slot, i) => ({ random: slot, ranked: i < HITS ? hitRank[i] : rest[i - HITS], hit: i < HITS, x: slot % COLS, y: Math.floor(slot / COLS) }));
  let mode = 'random', visible = false, auto = true;

  const setMode = (m) => { mode = m; $$('.seg button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m)); };
  $$('.seg button').forEach((b) => b.addEventListener('click', () => { auto = false; setMode(b.dataset.mode); }));
  slider.addEventListener('input', () => { auto = false; });

  const draw = () => {
    const dpr = Math.min(devicePixelRatio, 2), w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const cut = Math.round((slider.value / 100) * N), s = w / COLS;
    let caught = 0;
    for (const d of dots.slice().sort((a, b) => a.hit - b.hit)) { // responders drawn on top
      const slot = d[mode], mailed = slot < cut;
      d.x += ((slot % COLS) - d.x) * (reduced ? 1 : 0.09);
      d.y += (Math.floor(slot / COLS) - d.y) * (reduced ? 1 : 0.09);
      if (d.hit && mailed) caught++;
      ctx.fillStyle = d.hit ? (mailed ? '#30c8b8' : '#ff9f0a') : mailed ? 'rgba(10,132,255,.55)' : '#d9d9de';
      ctx.beginPath(); ctx.arc((d.x + 0.5) * s, (d.y + 0.5) * s, s * (d.hit ? 0.46 : 0.24), 0, 6.283); ctx.fill();
    }
    pct.textContent = `${slider.value}%`;
    label.textContent = `Caught ${caught} of ${HITS} · missed ${HITS - caught}`;
  };
  watch(cv, (v) => {
    visible = v;
    if (v && auto) setTimeout(() => { if (auto) setMode('ranked'); }, 1400); // first reveal: show the trick
  });
  const loop = () => { requestAnimationFrame(loop); if (visible) draw(); };
  draw(); loop();
}

/* ---------- Snake, played by the trained DQN (11 -> 256 -> 3), or by you ---------- */
(async () => {
  const cv = $('#snake'), ctx = cv.getContext('2d'), scoreEl = $('#snakeScore'), btn = $('#snakeToggle');
  const W = 32, H = 24, B = 20, DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // clockwise: R, D, L, U
  const trained = await (await fetch('assets/snake-dqn.json')).json();
  let net = trained, snake, dir, food, score, frames, best = 0, human = false, queued = null, visible = false, acc = 0, last = 0;

  const hits = (x, y, body = snake) => x < 0 || y < 0 || x >= W || y >= H || body.some(([a, b]) => a === x && b === y);
  const placeFood = () => { do food = [Math.floor(Math.random() * W), Math.floor(Math.random() * H)]; while (hits(...food)); };
  const reset = () => { snake = [[16, 12], [15, 12], [14, 12]]; dir = 0; score = frames = 0; queued = null; placeFood(); };

  // Same 11 features as agent.py: danger straight/right/left, heading, food direction.
  const qValues = () => {
    const [hx, hy] = snake[0], danger = (k) => +hits(hx + DIRS[k][0], hy + DIRS[k][1], snake.slice(1));
    const s = [danger(dir), danger((dir + 1) % 4), danger((dir + 3) % 4), +(dir === 2), +(dir === 0), +(dir === 3), +(dir === 1),
      +(food[0] < hx), +(food[0] > hx), +(food[1] < hy), +(food[1] > hy)];
    const q = [...net.b2];
    for (let i = 0; i < 256; i++) {
      let h = net.b1[i];
      for (let k = 0; k < 11; k++) h += net.w1[i * 11 + k] * s[k];
      if (h > 0) for (let o = 0; o < 3; o++) q[o] += net.w2[o * 256 + i] * h;
    }
    return q; // [straight, right, left]
  };
  const showQ = (q) => {
    const lo = Math.min(...q), hi = Math.max(...q), top = q.indexOf(hi);
    q.forEach((v, o) => { const el = $(`#q${o}`); el.style.width = `${8 + 92 * ((v - lo) / (hi - lo || 1))}%`; el.classList.toggle('best', o === top); });
    return top;
  };

  const step = () => {
    const q = qValues(), pick = showQ(q); // bars show what the network would do, even while you drive
    if (human) { if (queued !== null && (queued + 2) % 4 !== dir) dir = queued; queued = null; }
    else dir = (dir + [0, 1, 3][pick]) % 4;
    const head = [snake[0][0] + DIRS[dir][0], snake[0][1] + DIRS[dir][1]];
    if (hits(...head) || (!human && ++frames > 100 * snake.length)) { if (!human && net === trained) best = Math.max(best, score); return reset(); }
    snake.unshift(head);
    if (head[0] === food[0] && head[1] === food[1]) { score++; placeFood(); } else snake.pop();
    if (!human && net === trained) best = Math.max(best, score);
  };
  const draw = () => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W * B, H * B);
    ctx.fillStyle = '#ff453a'; ctx.beginPath(); ctx.arc((food[0] + 0.5) * B, (food[1] + 0.5) * B, B * 0.4, 0, 6.283); ctx.fill();
    snake.forEach(([x, y], i) => {
      ctx.fillStyle = i ? (human ? '#30c8b8' : '#0a84ff') : '#f5f5f7';
      ctx.beginPath(); ctx.roundRect(x * B + 1.5, y * B + 1.5, B - 3, B - 3, 5); ctx.fill();
    });
    scoreEl.textContent = human ? `You ${score} · Network's best ${best}` : net === trained ? `Score ${score} · Best ${best}` : `Untrained ${score} · Trained best ${best}`;
  };

  btn.addEventListener('click', () => {
    human = !human; reset();
    btn.textContent = human ? 'Hand it back' : 'Take over';
    if (human) cv.focus({ preventScroll: true });
  });
  // Easter egg: the Konami code (or `untrain` in the terminal) swaps in random weights, to show what 1,000 games bought.
  const restoreBtn = $('#snakeRestore'), tag = $('#snakeTag');
  const setNet = (n) => {
    net = n; human = false; btn.textContent = 'Take over'; reset();
    restoreBtn.hidden = n === trained;
    tag.textContent = n === trained ? 'Live · running in your browser' : 'Untrained · random weights, zero games played';
  };
  const untrain = () => {
    const rnd = (a) => a.map(() => Math.random() * 2 - 1);
    setNet({ w1: rnd(trained.w1), b1: rnd(trained.b1), w2: rnd(trained.w2), b2: rnd(trained.b2) });
    cv.scrollIntoView({ block: 'center' });
  };
  restoreBtn.addEventListener('click', () => setNet(trained));
  addEventListener('untrain', untrain);
  const KONAMI = 'ArrowUp ArrowUp ArrowDown ArrowDown ArrowLeft ArrowRight ArrowLeft ArrowRight b a'.split(' ');
  let kPos = 0;
  addEventListener('keydown', (e) => {
    kPos = e.key === KONAMI[kPos] ? kPos + 1 : +(e.key === KONAMI[0]);
    if (kPos === KONAMI.length) { kPos = 0; untrain(); }
  });

  const KEYS = { ArrowRight: 0, d: 0, ArrowDown: 1, s: 1, ArrowLeft: 2, a: 2, ArrowUp: 3, w: 3 };
  addEventListener('keydown', (e) => {
    if (!human || !visible || !(e.key in KEYS)) return;
    e.preventDefault(); queued = KEYS[e.key];
  });
  cv.addEventListener('pointerdown', (e) => { // touch: left half turns left, right half turns right
    if (!human) return;
    const r = cv.getBoundingClientRect();
    queued = (dir + (e.clientX - r.left < r.width / 2 ? 3 : 1)) % 4;
  });

  reset(); draw();
  watch(cv, (v) => { visible = v; });
  const loop = (now) => {
    requestAnimationFrame(loop);
    const dt = Math.min(100, now - last); last = now;
    if (!visible || reduced) return;
    acc += dt;
    const tick = human ? 110 : 55;
    while (acc >= tick) { acc -= tick; step(); }
    draw();
  };
  requestAnimationFrame(loop);
})().catch((e) => console.warn('Snake demo unavailable:', e));

/* ---------- Bandit mini-game: you vs Thompson Sampling ---------- */
{
  const arms = $$('.arm'), score = $('#banditScore'), msg = $('#banditMsg'), left = $('#pullsLeft');
  let p, pulls, you, ts, mine, a, b;
  // Beta(a,b) for integer a,b = a-th order statistic of a+b-1 uniforms.
  const beta = (a, b) => Array.from({ length: a + b - 1 }, Math.random).sort((x, y) => x - y)[a - 1];

  const render = () => {
    left.textContent = pulls;
    score.textContent = `You ${you} · Thompson ${ts}`;
    arms.forEach((el, k) => { $('.arm-stat', el).textContent = `${mine[k][0]} / ${mine[k][1]}`; el.disabled = pulls === 0; });
    if (pulls === 0) {
      const odds = p.map((x, k) => `${'ABC'[k]} ${Math.round(x * 100)}%`).join(', ');
      msg.textContent = (you > ts ? 'You win. Regret: sub-linear.' : you === ts ? 'A tie. Exploration paid off, barely.' : 'Thompson wins. It usually does.') + ` Odds were ${odds}.`;
    }
  };
  const reset = () => {
    p = [0.25, 0.5, 0.75].map((x) => x + (Math.random() - 0.5) * 0.2).sort(() => Math.random() - 0.5);
    pulls = 20; you = ts = 0; mine = [[0, 0], [0, 0], [0, 0]]; a = [1, 1, 1]; b = [1, 1, 1];
    msg.innerHTML = '&nbsp;';
    arms.forEach((el) => el.classList.remove('win', 'lose'));
    render();
  };
  arms.forEach((el, k) => el.addEventListener('click', () => {
    if (!pulls) return;
    const r = Math.random() < p[k];
    you += r; mine[k][0] += r; mine[k][1]++; pulls--;
    el.classList.remove('win', 'lose'); void el.offsetWidth; el.classList.add(r ? 'win' : 'lose');
    // Thompson's turn on the same machines.
    const s = [0, 1, 2].map((i) => beta(a[i], b[i])), j = s.indexOf(Math.max(...s)), rt = Math.random() < p[j];
    ts += rt; rt ? a[j]++ : b[j]++;
    render();
  }));
  $('#banditReset').addEventListener('click', reset);
  reset();
}

/* Touch devices have no hover: tap the blurred card to deblur. */
$('.bcard-blur').addEventListener('click', (e) => e.currentTarget.classList.toggle('sharp'));

/* ---------- Terminal easter egg: press ` ---------- */
{
  const term = $('#term'), outEl = $('#termOut'), input = $('#termIn');
  const go = (id) => { close(); $(`#${id}`).scrollIntoView(); return `Scrolling to ${id}...`; };
  const link = (url) => { window.open(url, '_blank', 'noopener'); return `Opening ${url}`; };
  const SECTIONS = ['story', 'projects', 'lessons', 'questions', 'about', 'contact'];
  const FILES = {
    'questions.txt': '01  How do you trust a model you cannot assess?\n02  How far can an agent be trusted when its signal can\'t?\n03  Can synthetic anomalies teach us to find real ones?',
    'about.txt': 'Aerospace engineer by degree. ML engineer by gradient descent.\nIIT Bombay, then American Express, now Falkonry.\nI make models earn their trust when the data falls short.',
  };
  const COMMANDS = {
    help: () => 'whoami          who is this\nls [projects]   look around\ncat <file>      read questions.txt or about.txt\ncd <section>    jump to ' + SECTIONS.join(', ') + '\nopen <thing>    cv, github or linkedin\nclear, exit     tidy up, leave',
    whoami: () => 'ninad: ML engineer at Falkonry. Trains models, then checks whether to believe them.',
    pwd: () => '/home/ninad/portfolio',
    ls: (a) => (a === 'projects' ? 'bandits/  snake-dqn/  point-clouds/  deblur-gan/' : a ? `ls: ${a}: no such directory` : SECTIONS.map((s) => s + '/').join('  ') + '  questions.txt  about.txt  cv.pdf'),
    cat: (a) => FILES[a] || (a === 'cv.pdf' ? 'Binary file. Try: open cv' : a ? `cat: ${a}: no such file` : 'cat what? Try: cat questions.txt'),
    cd: (a) => (SECTIONS.includes(a) ? go(a) : `cd: ${a || '?'}: try one of ${SECTIONS.join(', ')}`),
    open: (a) => ({ cv: () => link('assets/Ninad_Chaphekar_CV.pdf'), github: () => link('https://github.com/Ninad-30/'), linkedin: () => link('https://www.linkedin.com/in/ninad-chaphekar-3215a7204/') }[a] || (() => 'open what? Try: open cv, open github, open linkedin'))(),
    sudo: () => 'Permission denied. The Contact section works better than sudo.',
    rm: () => 'Nice try. The models are backed up.',
    python: () => 'Epoch 1/∞ ... loss still decreasing. Check back later.',
    untrain: () => { close(); dispatchEvent(new Event('untrain')); return 'Forgetting 1,000 games of Snake...'; },
    vim: () => 'You are now stuck in vim. Just kidding. Type exit.',
    clear: () => { outEl.textContent = ''; return ''; },
    exit: () => { close(); return ''; },
  };
  const print = (text, cls) => {
    if (!text) return;
    const line = document.createElement('div'); line.textContent = text; if (cls) line.className = cls;
    outEl.append(line); outEl.scrollTop = outEl.scrollHeight;
  };
  const open = () => {
    term.hidden = false;
    if (!outEl.childElementCount) print('Welcome. Type help to look around, exit or Esc to leave.');
    input.focus({ preventScroll: true });
  };
  function close() { term.hidden = true; }

  $('#termForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = input.value.trim(); input.value = '';
    if (!raw) return;
    print(`$ ${raw}`, 'cmd');
    const [name, arg] = raw.toLowerCase().split(/\s+/);
    print(COMMANDS[name] ? COMMANDS[name](arg) : `command not found: ${name}. Type help.`);
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !term.hidden) return close();
    if (e.key !== '`' || e.metaKey || e.ctrlKey) return;
    e.preventDefault(); term.hidden ? open() : close(); // backtick toggles, even while typing in the terminal
  });
  $('#termOpen').addEventListener('click', open);
  $('#termClose').addEventListener('click', close);
}

/* ---------- Career as a loss curve: falls overall, spikes where I was wrong ---------- */
{
  const svg = $('#lossSvg'), note = $('#lossNote'), W = 640, H = 190, P = 16;
  const EV = [
    { x: 0.14, a: 0.28, t: 'IIT Bombay, diffusion models', n: 'Samples looked real. The model had overfit. Judging by eye was not evaluation.' },
    { x: 0.32, a: 0.16, t: 'IIT Bombay, RL course', n: 'I set out to reproduce a paper and found a limitation instead. Reproducing is not confirming.' },
    { x: 0.58, a: 0.32, t: 'American Express', n: '99.94% accurate by predicting that nothing happens. Point predictions wobbled until I reframed them as a rank order.' },
    { x: 0.86, a: 0.2, t: 'Falkonry', n: 'No labels, no thresholds, no answer key. Still training.' },
  ];
  const f = (x) => 0.12 + 0.8 * Math.exp(-3.2 * x) + EV.reduce((s, e) => s + e.a * Math.exp(-(((x - e.x) / 0.035) ** 2)), 0);
  const X = (x) => P + x * (W - 2 * P), Y = (y) => H - 26 - y * (H - 50);
  const path = Array.from({ length: 161 }, (_, i) => `${i ? 'L' : 'M'}${X(i / 160).toFixed(1)},${Y(f(i / 160)).toFixed(1)}`).join('');
  const bands = [[0, 0.42, 'IIT Bombay'], [0.42, 0.76, 'American Express'], [0.76, 1, 'Falkonry']];
  svg.innerHTML =
    bands.map(([a, b, l], k) => (k ? `<line class="band" x1="${X(a)}" x2="${X(a)}" y1="8" y2="${H - 22}"/>` : '') + `<text x="${X((a + b) / 2)}" y="${H - 6}" text-anchor="middle">${l}</text>`).join('') +
    `<path class="curve" d="${path}"/>` +
    EV.map((e, i) => `<circle cx="${X(e.x)}" cy="${Y(f(e.x))}" r="6" tabindex="0" data-i="${i}" role="button" aria-label="${e.t}: ${e.n}"/>`).join('') +
    `<text x="${W - P}" y="${Y(f(1)) - 10}" text-anchor="end">still training</text>`;
  const pick = (c) => {
    $$('circle', svg).forEach((o) => o.classList.toggle('on', o === c));
    note.textContent = `${EV[c.dataset.i].t}: ${EV[c.dataset.i].n}`;
  };
  $$('circle', svg).forEach((c) => ['mouseenter', 'focus', 'click'].forEach((ev) => c.addEventListener(ev, () => pick(c))));
}

/* ---------- The site models the visitor: a tiny Dirichlet-multinomial guess, shown with its uncertainty ---------- */
{
  const CATS = [
    { name: 'generative models and medical imaging', short: 'Imaging', href: '#ch1' },
    { name: 'anomaly detection and evaluation', short: 'Anomalies', href: '#ch3' },
    { name: 'reinforcement learning and sequential decisions', short: 'RL', href: '#projects' },
  ];
  // dwell: seconds on screen. act: clicks / key presses. Nine signals, three categories.
  const SIG = [
    { sel: '#ch1', cat: 0, dwell: 1, said: 'lingered on the medical-imaging chapter' },
    { sel: '#wave', cat: 0, said: 'sent pressure waves through the head mesh' },
    { sel: '#fake', cat: 0, said: 'hunted for generated cells' },
    { sel: '#ch2', cat: 1, dwell: 1, said: 'read the American Express chapter' },
    { sel: '#rank, #rankBudget', cat: 1, said: 'moved the mailing budget' },
    { sel: '#ch3', cat: 1, dwell: 1, said: 'spent time on anomaly detection' },
    { sel: '#bench, #benchBtns, #detect', cat: 1, said: 'injected or hunted for anomalies' },
    { sel: '#bandit', cat: 2, dwell: 1, said: 'watched the bandit race' },
    { sel: '#snake, #snakeToggle', cat: 2, said: 'took over the Snake agent' },
  ].map((s) => ({ ...s, v: 0 }));
  // dwell strength: 0.05 per second, capped at 1.5. act strength: 0.5 per interaction, capped at 2.
  const strength = (s) => Math.min(s.dwell ? 1.5 : 2, s.v * (s.dwell ? 0.05 : 0.5));

  const bump = (e) => SIG.forEach((s) => { if (!s.dwell && e.target.closest?.(s.sel)) s.v++; });
  addEventListener('pointerdown', bump);
  addEventListener('keydown', bump);
  SIG.filter((s) => s.dwell).forEach((s) => watch($(s.sel), (on) => { s.on = on; }));
  setInterval(() => { if (!document.hidden) SIG.forEach((s) => { if (s.dwell && s.on) s.v += 0.5; }); }, 500);

  const extra = [0, 0, 0]; // belief updates from the visitor's feedback
  const post = () => {
    const a = [0, 1, 2].map((c) => 1 + extra[c] + SIG.filter((s) => s.cat === c).reduce((t, s) => t + strength(s), 0));
    const z = a[0] + a[1] + a[2];
    return a.map((x) => x / z);
  };
  const $g = $('#youGuess'), $bars = $('#youBars'), $meta = $('#youMeta'), $ask = $('#youAsk'), $pick = $('#youPick'), $msg = $('#youMsg'), $link = $('#youLink');
  let answered = false, topCat = 0, topPct = 0;

  const bars = (p, top) => {
    if (!$bars.children.length) $bars.innerHTML = CATS.map(() => '<div class="you-bar"><span></span><i><b></b></i><span></span></div>').join('');
    [...$bars.children].forEach((row, c) => {
      row.classList.toggle('top', c === top);
      row.children[0].textContent = CATS[c].name;
      row.children[2].textContent = Math.round(p[c] * 100) + '%';
      requestAnimationFrame(() => { row.querySelector('b').style.width = p[c] * 100 + '%'; });
    });
  };
  const link = (c) => { $link.href = CATS[c].href; $link.textContent = `Jump to ${['the imaging chapter', 'the anomaly chapter', 'the RL projects'][c]} →`; $link.hidden = false; };

  const show = () => {
    if (answered) return;
    const p = post(), used = SIG.filter((s) => strength(s) > 0).sort((a, b) => strength(b) - strength(a));
    topCat = p.indexOf(Math.max(...p)); topPct = Math.round(p[topCat] * 100);
    bars(p, used.length ? topCat : -1);
    $msg.textContent = ''; $link.hidden = true; $pick.hidden = true;
    if (!used.length) {
      $g.textContent = "You haven't touched anything, so I have no honest guess. Every category sits at its prior of 33%. No data, no claim.";
      $meta.textContent = 'Scroll back up, play with a demo or two, then come back.';
      $ask.hidden = true;
      return;
    }
    $g.textContent = `You ${used.slice(0, 2).map((s) => s.said).join(' and ')}. My bet: you care most about ${CATS[topCat].name}.`;
    const how = topPct < 50 ? 'a weak hunch, so treat it as one' : topPct < 70 ? 'moderately sure' : 'fairly sure';
    $meta.textContent = `${topPct}% confident from ${used.length} signal${used.length > 1 ? 's' : ''}: ${how}.`;
    $ask.hidden = false;
    link(topCat);
  };

  const finish = (text, c) => { answered = true; $ask.hidden = $pick.hidden = true; $msg.textContent = text; link(c); };
  $('#youYes').addEventListener('click', () => finish(`Right, at ${topPct}%. One hit proves little. Calibration means being right about ${topPct}% of the time across many visitors, not once.`, topCat));
  $('#youNo').addEventListener('click', () => { $ask.hidden = true; $pick.hidden = false; });
  $$('button', $pick).forEach((b) => b.addEventListener('click', () => {
    const c = +b.dataset.cat;
    if (c === topCat) return finish('Ha, so I was right after all. Thanks for keeping me honest.', c);
    extra[c] += 1.5; // belief update from feedback
    const p = post(); bars(p, c);
    finish(`A miss. I said ${topPct}%, so being wrong ${100 - topPct}% of the time is within budget. Updated: ${CATS[c].short} now ${Math.round(p[c] * 100)}%.`, c);
  }));

  new IntersectionObserver(([e]) => { if (e.isIntersecting) show(); }, { threshold: 0.4 }).observe($('#you'));
}
