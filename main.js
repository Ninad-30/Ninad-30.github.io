const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (t) => t * t * (3 - 2 * t);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Run `fn(visible)` whenever el enters/leaves the viewport.
const watch = (el, fn) => new IntersectionObserver(([e]) => fn(e.isIntersecting)).observe(el);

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

/* ---------- Scroll state (hero stages + statement) ---------- */
const hero = $('#hero'), stages = $$('.stage');
let heroS = 0; // 0..3, which hero stage we're at (fractional)
const progress = (el) => {
  const r = el.getBoundingClientRect();
  return clamp(-r.top / (r.height - innerHeight));
};
const onScroll = () => {
  heroS = Math.min(3, progress(hero) * 3.3);
  stages.forEach((el, k) => {
    const o = clamp(1 - Math.abs(heroS - k) * 2.6);
    el.style.opacity = o;
    el.style.transform = `translateY(${k === 0 ? `calc(-50% - ${heroS * 60}px)` : `${(1 - o) * 24}px`})`;
  });
  const on = Math.floor(clamp(progress(stSection) * 1.25) * words.length);
  words.forEach((w, i) => w.classList.toggle('on', i < on));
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

  // Each shape: N positions + N colours. Order = scroll order.
  const make = (fn) => {
    const p = new Float32Array(N * 3), c = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const [x, y, z] = fn(i);
      p.set([x, y, z], i * 3);
      c.set([col.r, col.g, col.b], i * 3);
    }
    return { p, c };
  };
  const shapes = [
    // 0: noise
    make(() => {
      const r = 4.2 * Math.cbrt(Math.random()), th = Math.random() * 6.283, ph = Math.acos(rnd());
      col.setHSL(0.58, 0.25, 0.3 + Math.random() * 0.25);
      return [r * Math.sin(ph) * Math.cos(th), r * Math.sin(ph) * Math.sin(th), r * Math.cos(ph)];
    }),
    // 1: torus knot (structure)
    make(() => {
      const u = Math.random() * 6.283, k = 0.8, j = 0.17;
      col.setHSL(0.5 + 0.1 * (0.5 + 0.5 * Math.sin(u)), 0.9, 0.62);
      return [
        k * (2 + Math.cos(3 * u)) * Math.cos(2 * u) + rnd(j),
        k * (2 + Math.cos(3 * u)) * Math.sin(2 * u) + rnd(j),
        k * 1.2 * Math.sin(3 * u) + rnd(j),
      ];
    }),
    // 2: red blood cell (biconcave disc, Evans-Fung profile), tilted toward camera
    make(() => {
      const r = Math.sqrt(Math.random()), th = Math.random() * 6.283, R = 2.3;
      const h = 0.5 * R * Math.sqrt(1 - r * r) * (0.207 + 2.003 * r * r - 1.123 * r ** 4) * (Math.random() < 0.5 ? -1 : 1);
      const x = R * r * Math.cos(th), z0 = R * r * Math.sin(th), t = 0.95;
      col.setHSL(0.99, 0.85, 0.42 + 0.2 * r);
      return [x, h * Math.cos(t) + z0 * Math.sin(t), z0 * Math.cos(t) - h * Math.sin(t)];
    }),
    // 3: time series with one anomaly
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
    const i = Math.min(2, Math.floor(heroS)), t = smooth(clamp((heroS - i - 0.2) / 0.6));
    const a = shapes[i], b = shapes[i + 1], time = now / 1000;
    for (let j = 0; j < N * 3; j++) {
      pos[j] = a.p[j] + (b.p[j] - a.p[j]) * t + Math.sin(time * 0.7 + j) * 0.012;
      colr[j] = a.c[j] + (b.c[j] - a.c[j]) * t;
    }
    geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;

    // Spin freely, but face the camera for the time-series stage.
    const flat = i === 2 ? t : 0;
    if (!reduced) ang = (ang + dt * 0.16 * (1 - flat)) % 6.283;
    const a0 = ang > Math.PI ? ang - 6.283 : ang;
    cx += (mx - cx) * 0.05; cy += (my - cy) * 0.05;
    points.rotation.y = a0 * (1 - flat) + cx * 0.5;
    points.rotation.x = cy * 0.35;
    renderer.render(scene, camera);
  };
  requestAnimationFrame(frame);
}
initCloud().catch((e) => console.warn('3D hero unavailable:', e)); // text-only hero still works

/* ---------- Anomaly demo (2D canvas) ---------- */
{
  const cv = $('#anom'), ctx = cv.getContext('2d'), label = $('#anomCount');
  const LEN = 260, WIN = 50, vals = [], flags = [];
  let t = 0, spike = 0, dir = 1, cooldown = 0, injected = 0, caught = 0, idle = 0, visible = false;

  const inject = () => { spike = 5; dir = Math.random() < 0.5 ? -1 : 1; injected++; idle = 0; };
  cv.addEventListener('click', inject);
  cv.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inject(); } });

  const step = () => {
    t++;
    let v = 0.5 * Math.sin(t * 0.07) + 0.28 * Math.sin(t * 0.023) + (Math.random() - 0.5) * 0.14;
    if (spike > 0) { v += dir * 1.5; spike--; }
    // Rolling z-score on first differences.
    let flag = false;
    if (vals.length > WIN) {
      const d = []; for (let i = vals.length - WIN; i < vals.length; i++) d.push(vals[i] - vals[i - 1]);
      const m = d.reduce((a, b) => a + b) / WIN, sd = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / WIN);
      if (cooldown-- <= 0 && Math.abs(v - vals.at(-1) - m) / sd > 4) { flag = true; caught++; cooldown = 25; }
    }
    vals.push(v); flags.push(flag);
    if (vals.length > LEN) { vals.shift(); flags.shift(); }
    if (++idle > 240) inject(); // keep it alive if nobody clicks
    label.textContent = `Injected ${injected} · Caught ${caught}`;
  };

  const draw = () => {
    const dpr = Math.min(devicePixelRatio, 2), w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const X = (i) => (i / (LEN - 1)) * w, Y = (v) => h / 2 - v * (h / 5.2);
    flags.forEach((f, i) => {
      if (!f) return;
      ctx.fillStyle = 'rgba(255,69,58,.16)'; ctx.fillRect(X(i) - 9, 0, 18, h);
      ctx.fillStyle = '#ff453a'; ctx.beginPath(); ctx.arc(X(i), Y(vals[i]), 4, 0, 6.283); ctx.fill();
    });
    ctx.beginPath();
    vals.forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))));
    ctx.strokeStyle = '#f5f5f7'; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.stroke();
  };

  for (let i = 0; i < LEN; i++) step();
  injected = caught = idle = 0;
  draw();
  watch(cv, (v) => { visible = v; });
  if (!reduced) setInterval(() => { if (visible) { step(); draw(); } }, 33);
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
  const net = await (await fetch('assets/snake-dqn.json')).json();
  let snake, dir, food, score, frames, best = 0, human = false, queued = null, visible = false, acc = 0, last = 0;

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
    if (hits(...head) || (!human && ++frames > 100 * snake.length)) { if (!human) best = Math.max(best, score); return reset(); }
    snake.unshift(head);
    if (head[0] === food[0] && head[1] === food[1]) { score++; placeFood(); } else snake.pop();
    if (!human) best = Math.max(best, score);
  };
  const draw = () => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W * B, H * B);
    ctx.fillStyle = '#ff453a'; ctx.beginPath(); ctx.arc((food[0] + 0.5) * B, (food[1] + 0.5) * B, B * 0.4, 0, 6.283); ctx.fill();
    snake.forEach(([x, y], i) => {
      ctx.fillStyle = i ? (human ? '#30c8b8' : '#0a84ff') : '#f5f5f7';
      ctx.beginPath(); ctx.roundRect(x * B + 1.5, y * B + 1.5, B - 3, B - 3, 5); ctx.fill();
    });
    scoreEl.textContent = human ? `You ${score} · Network's best ${best}` : `Score ${score} · Best ${best}`;
  };

  btn.addEventListener('click', () => {
    human = !human; reset();
    btn.textContent = human ? 'Hand it back' : 'Take over';
    if (human) cv.focus({ preventScroll: true });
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
