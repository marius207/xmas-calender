/* SAVE JULIUS - the 8-bit map (real Downtown streets), Julius, Warden drones, votes, drinks, checkpoints, stats.
   Uses window.H (host.js), window.SCRIPT / PLACES / OPTIONS (calls.js), window.LINES (lines.js). */
(() => {
  const H = window.H, $ = (id) => document.getElementById(id);
  const { MORSE, pretty, NAMES, NICE, COLOR, q } = JN;
  const P = H.P, W = 480, HH = 270;
  const cv = $('game'), cx = cv.getContext('2d'); cx.imageSmoothingEnabled = false;
  const light = document.createElement('canvas'); light.width = W; light.height = HH; const lx = light.getContext('2d');
  const BOTS = q.get('bots') === '1', FAST = Number(q.get('fast') || 1), SOLO = q.get('solo') === '1';

  /* ---------- assets ---------- */
  const mapImg = new Image(); mapImg.src = 'map.png';
  let MAP = null, ADJ = [], NODES = [];
  fetch('map.json').then((r) => r.json()).then((m) => {
    MAP = m; NODES = m.graph.n; ADJ = NODES.map(() => []);
    for (const [a, b] of m.graph.e) { const d = Math.hypot(NODES[a][0] - NODES[b][0], NODES[a][1] - NODES[b][1]); ADJ[a].push([b, d]); ADJ[b].push([a, d]); }
    const s = PL(window.START); J.x = s[0]; J.y = s[1]; cam.x = J.x; cam.y = J.y;
    for (let i = 0; i < 2; i++) drones.push(newDrone('patrol', farNode(200)));
  });
  const PL = (p) => typeof p === 'string' ? window.PLACES[p] : p;
  function nearest(p) { let b = 0, bd = 1e9; for (let i = 0; i < NODES.length; i++) { if (!ADJ[i].length) continue; const d = (NODES[i][0] - p[0]) ** 2 + (NODES[i][1] - p[1]) ** 2; if (d < bd) { bd = d; b = i; } } return b; }
  function route(from, to) {   /* Dijkstra on the real road graph; returns [[x,y],...] from 'from' to 'to' */
    from = PL(from); to = PL(to); if (!MAP) return [from, to];
    const s = nearest(from), t = nearest(to), dist = new Float64Array(NODES.length).fill(1e18), prev = new Int32Array(NODES.length).fill(-1), done = new Uint8Array(NODES.length);
    dist[s] = 0;
    for (;;) { let u = -1, ud = 1e18; for (let i = 0; i < NODES.length; i++) if (!done[i] && dist[i] < ud) { ud = dist[i]; u = i; } if (u < 0 || u === t) break; done[u] = 1; for (const [v, d] of ADJ[u]) if (dist[u] + d < dist[v]) { dist[v] = dist[u] + d; prev[v] = u; } }
    if (dist[t] >= 1e18) return [from, to];
    const path = []; for (let u = t; u >= 0; u = prev[u]) path.unshift(NODES[u].slice());
    path.unshift(from.slice()); path.push(to.slice()); return path;
  }
  const plen = (p) => { let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return L; };
  function along(p, d) { for (let i = 1; i < p.length; i++) { const L = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (d <= L) { const u = L ? d / L : 0; return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * u, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * u]; } d -= L; } return p[p.length - 1].slice(); }
  function farNode(minD) { for (let k = 0; k < 200; k++) { const i = Math.floor(Math.random() * NODES.length); if (ADJ[i].length && Math.hypot(NODES[i][0] - J.x, NODES[i][1] - J.y) > minD) return NODES[i].slice(); } return [J.x + minD, J.y]; }

  /* ---------- world state ---------- */
  const J = { x: 0, y: 0, path: null, d: 0, spd: 30, hidden: false, face: 1, t: 0, show: true };
  const cam = { x: 0, y: 0, shake: 0, focus: null };
  let drones = [], marks = [], tags = [], snow = [], cozy = 0, radioFake = false, heat = 0, level = 0, levelName = '', levelT0 = 0, runT0 = 0;
  for (let i = 0; i < 90; i++) snow.push([Math.random() * W, Math.random() * HH, .3 + Math.random() * .6]);
  function newDrone(kind, at, o) { return Object.assign({ kind, x: at[0], y: at[1], tx: at[0], ty: at[1], ang: Math.random() * 6, sweep: Math.random() * 6, spd: 14 + Math.random() * 6, blink: Math.random() * 6, cone: kind !== 'decoy' && kind !== 'red' }, o || {}); }
  function setDrones(n) { drones = drones.filter((d) => d.kind !== 'patrol'); for (let i = 0; i < n; i++) drones.push(newDrone('patrol', farNode(120 + i * 15))); }
  function patrolStep(d) {   /* random walk on the graph; with heat they lean toward Julius */
    const i = nearest([d.x, d.y]); const nb = ADJ[i]; if (!nb || !nb.length) { d.tx = J.x + (Math.random() - .5) * 200; d.ty = J.y + (Math.random() - .5) * 200; return; }
    const lean = 0.15 + heat * 0.22;
    let pick = nb[Math.floor(Math.random() * nb.length)][0];
    if (Math.random() < lean) { let bd = 1e9; for (const [v] of nb) { const dd = Math.hypot(NODES[v][0] - J.x, NODES[v][1] - J.y); if (dd < bd) { bd = dd; pick = v; } } }
    d.tx = NODES[pick][0]; d.ty = NODES[pick][1];
    if (Math.hypot(d.x - J.x, d.y - J.y) > 260) { const f = farNode(150); if (Math.hypot(f[0] - J.x, f[1] - J.y) < 240) { d.x = f[0]; d.y = f[1]; } }
  }

  /* ---------- pixel sprites ---------- */
  const PAL = { g: '#c9c9c9', h: '#151515', s: '#5a3a24', y: '#ffd23a', r: '#d0283a', w: '#f4f4f4', b: '#2a2e44', p: '#8a5a30', k: '#30343c', L: '#ff2020', l: '#4a4f5a', e: '#ffe27a', G: '#6a7078', n: '#ff4ad0' };
  const SPR = {
    j0: ['..gggg..', '.gggggg.', 'hggggggh', 'hsyssysh', '.ssssss.', '..rrrr..', '.rrwwrr.', 'srrrrrrs', '.rrrrrr.', '.bb..bb.', '.pp..pp.'],
    j1: ['..gggg..', '.gggggg.', 'hggggggh', 'hsyssysh', '.ssssss.', '..rrrr..', '.rrwwrr.', 'srrrrrrs', '.rrrrrr.', '..bbbb..', '..pppp..'],
    bin: ['.llllll.', 'GGGGGGGG', '.llllll.', '.lelel l.'.replace(' ', ''), '.llllll.', '.llllll.', '.llllll.', '..llll..'],
    dr0: ['k.......k', 'kk.....kk', '.kkkkkkk.', '.kkLkkkk.', '..k...k..'],
    dr1: ['.k.....k.', 'kk.....kk', '.kkkkkkk.', '.kkkkkkk.', '..k...k..'],
  };
  const sprCache = {};
  function spr(name, flip) {
    const key = name + (flip ? 'f' : ''); if (sprCache[key]) return sprCache[key];
    const rows = SPR[name], c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length; const g = c.getContext('2d');
    rows.forEach((r, y) => r.split('').forEach((ch, x) => { if (PAL[ch]) { g.fillStyle = PAL[ch]; g.fillRect(flip ? c.width - 1 - x : x, y, 1, 1); } }));
    return (sprCache[key] = c);
  }
  /* lamp glow: stepped rings (8-bit light pools) */
  const glow = (() => { const c = document.createElement('canvas'), R = 22; c.width = c.height = R * 2; const g = c.getContext('2d');
    [[22, '#3a2c18'], [16, '#806640'], [10, '#d0aa70'], [5, '#ffe0a0']].forEach(([r, col]) => { g.fillStyle = col; g.beginPath(); for (let a = 0; a < 16; a++) { const t = a / 16 * Math.PI * 2; g.lineTo(R + Math.round(Math.cos(t) * r), R + Math.round(Math.sin(t) * r)); } g.fill(); }); return c; })();

  /* ---------- render ---------- */
  let last = performance.now(), acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000) * FAST; last = now; acc += dt;
    if (acc < 1 / 30) return; const step = acc; acc = 0;
    update(step); draw(now / 1000);
  }
  function update(dt) {
    if (!MAP) return;
    if (!paused) {
      if (J.path) { J.d += J.spd * dt; const L = plen(J.path); const p = along(J.path, Math.min(J.d, L)); if (Math.abs(p[0] - J.x) > .05) J.face = p[0] > J.x ? 1 : -1; J.x = p[0]; J.y = p[1]; J.t += dt; if (J.d >= L) { J.path = null; J.done && J.done(); } }
      for (const d of drones) {
        d.blink += dt; d.sweep += dt * (d.kind === 'guard' ? 1.4 : 0.9);
        if (d.kind === 'patrol' || d.kind === 'chase' || d.kind === 'red') {
          if (d.kind === 'chase') { d.tx = J.x; d.ty = J.y; }
          const dx = d.tx - d.x, dy = d.ty - d.y, L = Math.hypot(dx, dy);
          if (L < 2) { if (d.kind === 'patrol') patrolStep(d); }
          else { const s = Math.min(L, d.spd * (d.kind === 'chase' ? 2.2 : 1) * dt); d.x += dx / L * s; d.y += dy / L * s; d.ang = Math.atan2(dy, dx); }
        }
        d.look = d.ang + Math.sin(d.sweep) * (d.kind === 'guard' ? 0.9 : 0.45);
      }
      for (const s of snow) { s[1] += s[2] * dt * 14; s[0] += Math.sin(s[1] / 20) * dt * 3; if (s[1] > HH) { s[1] = 0; s[0] = Math.random() * W; } }
      for (const c of H.confettiList) { c.x += c.vx; c.y += c.vy; c.vy += 0.25; c.t += dt; }
      H.confettiList = H.confettiList.filter((c) => c.t < 3);
      /* near miss: a cone passes over Julius while he waits (no punishment, just a scare and a point) */
      if (inGame && !J.hidden) for (const d of drones) if (d.cone && d.kind === 'patrol' && Math.hypot(d.x - J.x, d.y - J.y) < 26 && Date.now() - (d.nm || 0) > 30000) { d.nm = Date.now(); team.dodged++; }
    }
    const fx = cam.focus ? cam.focus[0] : J.x, fy = cam.focus ? cam.focus[1] : J.y;
    cam.x += (fx - cam.x) * Math.min(1, dt * 2.5); cam.y += (fy - cam.y) * Math.min(1, dt * 2.5);
    const near = drones.reduce((m, d) => Math.min(m, d.cone ? Math.hypot(d.x - J.x, d.y - J.y) : 999), 999);
    if (inGame) H.droneLevel((near < 120 ? 0.35 * (1 - near / 120) + 0.05 : 0.04) * (H.quiet ? 0.3 : H.talking ? 0.5 : 1));
  }
  function draw(t) {
    cx.globalCompositeOperation = 'source-over'; cx.fillStyle = '#05060c'; cx.fillRect(0, 0, W, HH);
    if (!MAP || !mapImg.complete) return;
    if (zoom) { drawZoom(t); return; }
    const sh = cam.shake ? (Math.random() - .5) * cam.shake : 0;
    const ox = Math.round(Math.max(0, Math.min(MAP.box[2] - W, cam.x - W / 2)) + sh), oy = Math.round(Math.max(0, Math.min(MAP.box[3] - HH, cam.y - HH / 2)));
    cx.drawImage(mapImg, -ox, -oy);
    /* lighting: ambient night * (lamps + searchlights + warm safehouse) */
    lx.globalCompositeOperation = 'source-over';
    lx.fillStyle = cozy ? `rgb(${70 + cozy * 60},${60 + cozy * 40},${80 - cozy * 10})` : '#2c3462'; lx.fillRect(0, 0, W, HH);
    lx.globalCompositeOperation = 'lighter';
    for (const [x, y] of MAP.lamps) { const sx = x - ox, sy = y - oy; if (sx > -30 && sx < W + 30 && sy > -30 && sy < HH + 30) lx.drawImage(glow, sx - 22, sy - 22); }
    for (const m of marks) if (m.glow) { lx.globalAlpha = .9; lx.drawImage(glow, m.x - ox - 22, m.y - oy - 22); lx.globalAlpha = 1; }
    for (const d of drones) if (d.cone) {
      const L = d.kind === 'guard' ? 40 : 46, a = d.look || 0, w = 0.38, sx = d.x - ox, sy = d.y - oy;
      [[L, 'rgb(90,90,70)'], [L * .7, 'rgb(150,150,120)'], [L * .4, 'rgb(220,220,180)']].forEach(([r, c]) => { lx.fillStyle = c; lx.beginPath(); lx.moveTo(sx, sy); lx.lineTo(sx + Math.cos(a - w) * r, sy + Math.sin(a - w) * r); lx.lineTo(sx + Math.cos(a + w) * r, sy + Math.sin(a + w) * r); lx.fill(); });
    }
    lx.fillStyle = 'rgb(40,70,40)'; lx.fillRect(J.x - ox - 6, J.y - oy - 6, 12, 12);
    cx.globalCompositeOperation = 'multiply'; cx.drawImage(light, 0, 0); cx.globalCompositeOperation = 'source-over';
    /* option routes + tags */
    for (const tg of tags) {
      cx.fillStyle = tg.col; for (let d = 6; d < plen(tg.path); d += 6) { const p = along(tg.path, d); if (d / 6 % 2 < 1) cx.fillRect(Math.round(p[0] - ox), Math.round(p[1] - oy), 2, 2); }
      const p = along(tg.path, Math.min(plen(tg.path) * .55, 60)); const s = tg.c, wbox = s.length * 6 + 6, bx = Math.round(p[0] - ox - wbox / 2), by = Math.round(p[1] - oy - 14);
      cx.fillStyle = '#000'; cx.fillRect(bx - 1, by - 1, wbox + 2, 12); cx.fillStyle = tg.col; cx.fillRect(bx, by, wbox, 10); cx.fillStyle = '#000'; cx.font = '8px Pix'; cx.fillText(s, bx + 3, by + 8);
    }
    /* labels and markers */
    cx.font = '8px Pix'; cx.fillStyle = cozy ? '#ffe9b0' : '#7f9fb0';
    for (const l of MAP.labels) { const sx = l.x - ox, sy = l.y - oy; if (sx > -40 && sx < W && sy > 0 && sy < HH) cx.fillText(l.t, Math.round(sx - l.t.length * 2.5), Math.round(sy)); }
    for (const m of marks) {
      const sx = Math.round(m.x - ox), sy = Math.round(m.y - oy);
      if (m.kind === 'shack') { cx.fillStyle = '#5a4030'; cx.fillRect(sx - 5, sy - 4, 10, 8); cx.fillStyle = '#888'; cx.fillRect(sx + 3, sy - 14, 1, 10); if (Math.floor(t * 2) % 2) { cx.fillStyle = '#ff3030'; cx.fillRect(sx + 2, sy - 15, 3, 2); } }
      if (m.kind === 'bowl') { cx.fillStyle = Math.floor(t * 3) % 3 ? '#ff4ad0' : '#8a2a70'; cx.fillRect(sx - 14, sy - 16, 28, 7); cx.fillStyle = '#000'; cx.fillText('BOWLING', sx - 13, sy - 10); }
      if (m.kind === 'reddot' && Math.floor(t * 4 + m.ph) % 2) { cx.fillStyle = '#ff2020'; cx.fillRect(sx - 1, sy - 1, 3, 3); }
      if (m.label) { cx.fillStyle = m.col || '#ffe27a'; cx.fillText(m.label, sx - m.label.length * 2.5, sy + 14); }
    }
    /* drones */
    for (const d of drones) {
      const sx = Math.round(d.x - ox), sy = Math.round(d.y - oy);
      if (d.kind === 'decoy') { if (Math.floor(d.blink * 7) % 3 === 0) { cx.fillStyle = '#ff2020'; cx.fillRect(sx - 1, sy - 1, 3, 3); } continue; }
      if (d.kind === 'red') { if (Math.floor(d.blink * 3) % 2) { cx.fillStyle = '#ff2020'; cx.fillRect(sx - 1, sy - 1, 3, 3); } continue; }
      cx.drawImage(spr(Math.floor(d.blink * 8) % 2 ? 'dr0' : 'dr1'), sx - 4, sy - 3);
      if (Math.floor(d.blink * 2) % 2) { cx.fillStyle = '#ff2020'; cx.fillRect(sx - 1, sy, 2, 1); }
    }
    /* Julius */
    if (J.show) {
      const sx = Math.round(J.x - ox), sy = Math.round(J.y - oy);
      if (J.hidden) { cx.drawImage(spr('bin'), sx - 4, sy - 8); if (Math.floor(t * 1.5) % 4) { cx.fillStyle = '#fff'; cx.fillRect(sx - 2, sy - 6, 1, 1); cx.fillRect(sx + 1, sy - 6, 1, 1); } }
      else {
        const walk = J.path && Math.floor(J.t * 8) % 2; cx.drawImage(spr(walk ? 'j1' : 'j0', J.face < 0), sx - 4, sy - 10);
        if (!J.path && Math.floor(t * 1.2) % 2) { cx.fillStyle = '#7dff7a'; cx.fillRect(sx + 5, sy - 12, 1, 1); cx.fillRect(sx + 6, sy - 13, 1, 1); }  /* radio waves */
      }
    }
    /* snow + confetti */
    cx.fillStyle = 'rgba(235,240,255,.8)'; for (const s of snow) cx.fillRect(Math.round(s[0]), Math.round(s[1]), 1, 1);
    for (const c of H.confettiList) { cx.fillStyle = c.c; cx.fillRect(Math.round(c.x), Math.round(c.y), 2, 2); }
    drawWave(t);
  }
  /* satellite zoom: through the clouds, then down onto Julius (no planet: nothing may hint at day 23/24) */
  let zoom = null;
  function drawZoom(t) {
    const e = (performance.now() - zoom.t0) / 1000 * FAST;
    if (e < 2.2) {   /* through the clouds: grey cloud blocks drifting apart over the dark town */
      cx.drawImage(mapImg, J.x - W * 12.5, J.y - HH * 12.5, W * 25, HH * 25, 0, 0, W, HH); cx.fillStyle = 'rgba(10,14,40,.6)'; cx.fillRect(0, 0, W, HH);
      for (let i = 0; i < 70; i++) { const r1 = (Math.sin(i * 12.9898) * 43758.5) % 1, r2 = (Math.sin(i * 78.233) * 12345.6) % 1; const side = r1 < .5 ? -1 : 1; const x = W / 2 + (Math.abs(r1) * W - W / 2) + side * e * 60, y = Math.abs(r2) * HH; cx.fillStyle = i % 3 ? '#5a6070' : '#7a8090'; cx.fillRect(Math.round(x), Math.round(y), 40 + (i % 5) * 12, 10 + (i % 4) * 6); }
      if (Math.floor(e * 4) % 2) { cx.strokeStyle = '#ff3030'; cx.strokeRect(W / 2 - 6, HH / 2 - 6, 12, 12); }
      cx.fillStyle = '#4dff5a'; cx.font = '8px Pix'; cx.fillText('MAYOR SAT-2 // CAM 4 // LOCKING ON', 8, 14);
      return;
    }
    const u = Math.min(1, (e - 2.2) / 3), s = Math.pow(0.04, 1 - u);   /* wide town view -> Julius */
    const vw = W / s, vh = HH / s;
    cx.drawImage(mapImg, J.x - vw / 2, J.y - vh / 2, vw, vh, 0, 0, W, HH);
    cx.fillStyle = `rgba(10,14,40,${.55 * u})`; cx.fillRect(0, 0, W, HH);
    if (Math.floor(t * 4) % 2) { cx.fillStyle = '#ff3030'; cx.fillRect(W / 2 - 2, HH / 2 - 2, 5, 5); }
    cx.fillStyle = '#4dff5a'; cx.font = '8px Pix'; cx.fillText('ZOOM x' + Math.round(1 + u * 24), 8, 14);
    for (let y = 0; y < HH; y += 3) { cx.fillStyle = 'rgba(0,0,0,.25)'; cx.fillRect(0, y, W, 1); }
    if (u >= 1) zoom.done && zoom.done();
  }
  const wv = $('wave'), wx = wv.getContext('2d');
  function drawWave(t) { wx.clearRect(0, 0, 60, 16); wx.fillStyle = radioFake ? '#ff4030' : '#7dff7a'; for (let i = 0; i < 15; i++) { const h = H.waveOn ? 2 + Math.abs(Math.sin(t * 9 + i * 1.7) * Math.sin(t * 3.1 + i)) * 12 : 1 + (Math.random() < .1 ? 2 : 0); wx.fillRect(i * 4, 8 - h / 2, 3, h); } }
  requestAnimationFrame(frame);

  /* ---------- helpers ---------- */
  let paused = false, inGame = false;
  const sleep = (ms) => new Promise((res) => { let left = ms / FAST, lastT = performance.now(); const iv = setInterval(() => { const n = performance.now(); if (!paused) left -= n - lastT; lastT = n; if (left <= 0) { clearInterval(iv); res(); } }, 50); });
  const walkTo = (to) => new Promise((res) => { const p = route([J.x, J.y], to); J.hidden = false; J.path = p; J.d = 0; J.done = res; const L = plen(p); J.spd = Math.max(20, Math.min(55, L / 7)); if (L < 1) { J.path = null; res(); } });
  async function say(id, opt) { if (Array.isArray(id)) { for (const i of id) await say(i, opt); return; } H.lastLine = [id, opt]; await H.say(id, opt); await sleep(250); }
  const pick = (arr, recent) => { const ok = arr.filter((x) => !recent.includes(x)); const v = (ok.length ? ok : arr)[Math.floor(Math.random() * (ok.length ? ok : arr).length)]; recent.push(v); if (recent.length > 3) recent.shift(); return v; };
  const recentDrink = [], recentName = {};

  /* ---------- HUD ---------- */
  const cards = $('cards');
  for (const n of NAMES) { const c = document.createElement('div'); c.className = 'card'; c.id = 'card_' + n; c.innerHTML = `<img src="img/${n}-head.png" style="background:${COLOR[n]}"><div><div class="nm">${NICE[n].toUpperCase()} <span class="di"></span></div><div class="sp"></div></div><div class="dots"></div><div class="let"></div>`; cards.append(c); }
  const S = {}; for (const n of NAMES) S[n] = { sips: 0, mercy: 0, sig: 0, sigOk: 0, tsum: 0, tn: 0, genius: 0, sheep: 0, hawk: 0, race: null };
  const team = { dodged: 0, spotted: 0, wrong: {}, t0: 0, calls: 0 };
  H.drawCards = () => {
    for (const n of NAMES) {
      const c = $('card_' + n), p = P[n]; if (!c) continue;
      c.classList.toggle('away', !p.on || p.away);
      c.querySelector('.di').textContent = p.dr ? H.DRINK_ICON[p.dr] : '';
      c.querySelector('.sp').textContent = !p.on ? 'offline' : p.away ? 'away' : (S[n].sips + ' sip' + (S[n].sips === 1 ? '' : 's'));
    }
  };
  function cardState(n, st) { const c = $('card_' + n); if (!c) return; c.classList.remove('maj', 'min', 'flip'); const m = c.querySelector('.mug'); if (m) m.remove(); c.querySelector('.let').textContent = ''; c.querySelector('.dots').textContent = st || ''; }
  setInterval(() => { if (!vote) return; for (const n of NAMES) { const c = $('card_' + n); if (!c || vote.votes[n]) continue; c.querySelector('.dots').textContent = Date.now() - P[n].tap < 700 ? ['\u2022', '\u2022\u2022', '\u2022\u2022\u2022'][Math.floor(Date.now() / 200) % 3] : ''; } }, 200);
  function setHeat(v) { heat = Math.max(0, Math.min(3, v)); [...$('heat').children].forEach((i, k) => i.classList.toggle('on', k < heat)); H.music(heat >= 2 ? 'tense' : (cozy ? 'cozy' : 'sneak')); }
  setInterval(() => { if (!inGame) return; const s = Math.floor((Date.now() - runT0) / 1000); $('clock').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 500);

  /* ---------- votes ---------- */
  let vote = null, kbName = NAMES[0], kbText = '';
  H.onVote = (n, t, id, ms) => {
    if (!vote || id !== vote.id || vote.votes[n] || !H.active().includes(n)) return;
    vote.votes[n] = { t, ms: ms || (Date.now() - vote.t0) };
    if (t) { const c = $('card_' + n); c.querySelector('.dots').textContent = '\u2713'; H.sfx('tick'); }
    if (H.active().every((m) => vote.votes[m])) vote.close();
  };
  H.onTap = () => {};
  function ask(call) {
    return new Promise((res) => {
      const id = call.id + '_' + Date.now().toString(36);
      const w = (call.w || 15) * 1000;
      vote = { id, call, votes: {}, t0: Date.now(), close: null };
      for (const n of NAMES) cardState(n, '');
      H.setState({ ph: 'ask', id, deadline: Date.now() + w, nc: call.nc ? 1 : 0, gap: H.gap || 900, o: call.kind === 'choice' ? call.opts.map((x) => x.c) : call.kind === 'split' ? null : (call.target ? [call.target] : null) });
      const tb = $('tbar').firstChild; let left = w, lt = performance.now(), beeped = 0;
      const iv = setInterval(() => { const nw = performance.now(); if (!paused) left -= nw - lt; lt = nw; tb.style.width = Math.max(0, left / w * 100) + '%'; const s = Math.ceil(left / 1000); if (s <= 3 && s > 0 && s !== beeped) { beeped = s; H.sfx('tick'); } if (left <= -800) vote.close(); }, 100);
      if (BOTS) for (const n of H.active()) setTimeout(() => botVote(n, call), 800 + Math.random() * Math.min(w - 1500, 5000) / FAST);
      vote.close = () => { if (!vote || vote.id !== id) return; clearInterval(iv); const v = vote; vote = null; H.setState({ ph: 'wait', id }); res(v.votes); };
      H.skipVote = () => { if (vote && vote.id === id) { vote.skipped = true; vote.close(); } };
    });
  }
  function botVote(n, call) {
    if (!vote) return; let t;
    const r = Math.random();
    if (call.kind === 'choice') { const good = call.opts.find((o) => o.good) || call.opts[0]; t = r < .7 ? good.c : r < .9 ? call.opts[Math.floor(Math.random() * call.opts.length)].c : ''; }
    else if (call.kind === 'split') t = vote.groups[n];
    else if (call.kind === 'jam') t = call.target || 'K';
    else t = r < .8 ? call.target : 'E';
    H.onVote(n, t, vote.id, Date.now() - vote.t0);
  }
  /* the rule table from the design: returns {v, maj, drink[], how} */
  function tally(call, act, votes) {
    const valid = call.kind === 'choice' ? call.opts.map((o) => o.c) : null;
    const v = {}; for (const n of act) { const t = (votes[n] && votes[n].t) || ''; v[n] = t && (!valid || valid.includes(t)) ? t : ''; }
    const ms = (n) => (votes[n] ? votes[n].ms : 1e9);
    const cnt = {}; for (const n of act) if (v[n]) cnt[v[n]] = (cnt[v[n]] || 0) + 1;
    const sent = act.filter((n) => v[n]).sort((a, b) => ms(a) - ms(b));
    let maj = null, drink = [], how = 'static';
    if (act.length >= 3) {
      const top = Object.keys(cnt).find((k) => cnt[k] >= 2);
      if (top) { maj = top; drink = act.filter((n) => v[n] !== top); how = drink.length ? 'minority' : 'agree'; }
      else if (sent.length === 1) { maj = v[sent[0]]; drink = act.filter((n) => n !== sent[0]); how = 'silent'; }
      else if (sent.length > 1) { maj = v[sent[0]]; drink = act.slice(); how = 'split'; }
    } else if (act.length === 2) {
      if (sent.length === 2 && v[act[0]] === v[act[1]]) { maj = v[act[0]]; how = 'agree'; }
      else if (sent.length) { maj = v[sent[0]]; drink = act.filter((n) => n !== sent[0]); how = sent.length === 1 ? 'silent' : 'minority'; }
    } else if (act.length === 1) { if (v[act[0]]) { maj = v[act[0]]; how = 'agree'; } }
    return { v, maj, drink, how };
  }
  async function reveal(act, votes, majSet, drinkers) {
    H.sfx('reveal');
    for (const n of act) {
      const c = $('card_' + n), t = (votes[n] && votes[n].t) || '';
      c.classList.add('flip'); c.querySelector('.dots').textContent = ''; c.querySelector('.let').textContent = t ? t.slice(0, 4) : '~';
      if (majSet.includes(n)) c.classList.add('maj'); if (drinkers.includes(n)) { c.classList.add('min'); const m = document.createElement('div'); m.className = 'mug'; m.textContent = P[n].dr ? H.DRINK_ICON[P[n].dr] : '\u{1F37A}'; c.append(m); }
      H.sfx('tick'); await sleep(420);
    }
    await sleep(900);
  }
  /* drinks: mercy, max sips per call, TV + phones + Julius by name */
  async function drinks(list, how, opt) {
    opt = opt || {};
    if (!list.length) return;
    const n2 = opt.dbl ? 2 : 1;
    if (opt.practice) { H.showCheer('PRACTICE SIP: ' + list.map((n) => NICE[n].toUpperCase()).join(' + ')); await sleep(1200); return; }
    if (!H.drinkingOn) return;
    let real = list.slice(), mercied = [];
    if (H.mercyOn && list.length < H.active().length) {
      const min = Math.min(...H.active().map((n) => S[n].sips));
      mercied = real.filter((n) => S[n].sips >= min + 3); real = real.filter((n) => !mercied.includes(n));
    }
    for (const n of real) S[n].sips += n2;
    for (const n of mercied) S[n].mercy++;
    H.drawCards();
    if (real.length) {
      const why = (how === 'split' || how === 'splitcode') ? 'No two of you agreed. Everybody sips.' : how === 'silent' ? 'Silence is static. Static drinks.' : how === 'everybody' ? 'Everybody drinks!' : how === 'last' ? 'Last in the name race.' : 'Odd one out: the static tax.';
      H.drinkMsg(real.map((n) => [n, n2]), why);
      const show = H.showDrink(real, why, n2 > 1);
      if (how === 'minority' || how === 'last' || how === 'genius' || how === 'route') {
        const n = real[0]; recentName[n] = recentName[n] || [];
        await say(pick([`jj_name_${n}_1`, `jj_name_${n}_2`, `jj_name_${n}_3`], recentName[n]), { text: NICE[n] + (pick(['!', '...', '.'], []) ) });
        if (how === 'last') await say('jj_race_last');
        else await say(how === 'genius' ? 'jj_drink11' : how === 'route' ? 'jj_drink5' : pick(['jj_drink1', 'jj_drink2', 'jj_drink3', 'jj_drink4', 'jj_drink6', 'jj_drink7', 'jj_drink8', 'jj_drink9', 'jj_drink10'], recentDrink));
      } else if (how === 'silent') await say('jj_silent');
      else if (how === 'splitcode') await say('jj_split3');
      else if (how === 'split') await say(pick(opt.distinct >= 3 ? ['jj_split1', 'jj_split2', 'jj_split3'] : ['jj_split2', 'jj_split3'], recentDrink));
      await show;
    }
    if (mercied.length) { H.sfx('glug'); H.showCheer('JULIUS DRINKS FOR ' + mercied.map((n) => NICE[n].toUpperCase()).join(' + ')); await say(pick(['jj_mercy1', 'jj_mercy2'], recentDrink)); }
  }
  function statVotes(call, act, votes, t, majLetter, rightLetters) {
    for (const n of act) {
      const s = S[n], vt = votes[n];
      if (vt && vt.t) { s.tsum += vt.ms; s.tn++; }
      if (call.kind === 'signal' || call.kind === 'jam' || call.kind === 'split' || call.kind === 'practice') { s.sig++; if (vt && rightLetters(n) === vt.t) s.sigOk++; }
      if (majLetter && t.v[n] === majLetter) s.sheep++;
      if (vt && vt.t && rightLetters(n) && vt.t !== rightLetters(n)) team.wrong[vt.t] = (team.wrong[vt.t] || 0) + 1;
    }
  }

  /* ---------- one call ---------- */
  let autoWin = false;
  async function doCall(call) {
    if (false) call = { id: call.id, kind: 'practice', ask: null, text: 'Quick! Send me an E so I know you are still there.', q: 'Send E', target: 'E', w: 15 };
    team.calls++;
    const act = () => H.active();
    /* TV panel */
    const panel = $('ask'), opts = $('opts'); opts.innerHTML = ''; panel.classList.toggle('hot', !!call.hot); $('nc').classList.toggle('hide', !call.nc);
    $('askq').textContent = call.q || ''; tags = [];
    const optBox = (code, label, extra) => { const d = document.createElement('div'); d.className = 'opt'; d.innerHTML = `<div class="code">${code}</div><div class="mo">${JN.encode(code).split(' ').map((c) => pretty(c)).join('  ')}</div>${label ? `<div class="lb">${label}</div>` : ''}${extra || ''}`; opts.append(d); return d; };
    let groups = null;
    if (call.kind === 'choice') {
      const COLS = ['#ffe27a', '#5ee0ff', '#ff6ad0'];
      call.opts.forEach((o, i) => { o.el = optBox(o.c, o.label); o.el.style.borderColor = COLS[i]; if (o.go) { const p = route([J.x, J.y], o.go); tags.push({ path: p, col: COLS[i], c: o.c }); if (o.risk) drones.push(newDrone('guard', along(p, Math.min(plen(p) * .6, 70)), { ang: Math.random() * 6, tmp: true })); } });
      if (tags.length) { const xs = tags.flatMap((t) => [along(t.path, 50)]); cam.focus = [(J.x + xs.reduce((a, p) => a + p[0], 0)) / (xs.length + 1), (J.y + xs.reduce((a, p) => a + p[1], 0)) / (xs.length + 1)]; }
    } else if (call.kind === 'split') {
      const a = act().slice(); groups = {};
      if (a.length >= 3) { const solo = a[Math.floor(Math.random() * a.length)]; for (const n of a) groups[n] = n === solo ? call.codes[1] : call.codes[0]; }
      else a.forEach((n, i) => groups[n] = call.codes[i % 2]);
      for (const code of call.codes) { const who = Object.keys(groups).filter((n) => groups[n] === code); if (who.length) optBox(code, who.map((n) => NICE[n].toUpperCase()).join(' + ') + ' send'); }
    } else if (call.kind === 'jam') optBox(call.target || '?', call.target ? 'ALL THREE, within seconds' : 'ALL THREE: the SAME letter, any letter');
    else optBox(call.target, call.kind === 'practice' ? 'practice' : 'everybody');
    if (call.decoy) drones.push(newDrone('decoy', [J.x + 40, J.y - 30], { tmp: true }));
    let chase = null; if (call.hot) { chase = newDrone('chase', [J.x + 90, J.y - 60], { tmp: true, spd: 10 }); drones.push(chase); cam.shake = 2; H.sfx('alarm'); H.music('tense'); }
    if (call.fx === 'squeal') H.sfx('squeal');
    /* Julius asks, then the window opens */
    panel.classList.remove('hide');
    if (call.ask || call.text) await say(call.ask, { text: call.text || undefined, fake: call.fake });
    if (autoWin || !act().length) { autoWin = false; await sleep(800); return finishCall(call, { auto: true }); }
    const vp = ask(call); if (vote) vote.groups = groups;
    const votes = await vp;
    cam.shake = 0;
    if (vote === null && votes && Object.keys(votes).length === 0 && H._skip) { H._skip = false; }
    return finishCall(call, { votes, groups, chase });
  }
  async function finishCall(call, o) {
    const act = H.active(), votes = o.votes || {};
    let result = { ok: true, opt: null };
    const cleanup = () => { drones = drones.filter((d) => !d.tmp); tags = []; cam.focus = null; $('ask').classList.add('hide'); for (const n of NAMES) cardState(n, ''); };
    if (o.auto) {
      if (call.kind === 'choice') result.opt = call.opts.find((x) => x.good) || call.opts[0];
      H.showCheer('LUCKY BREAK!');
    } else if (call.kind === 'jam') {
      const ts = act.map((n) => (votes[n] && votes[n].t) || '');
      const ok = act.length > 0 && ts.every((t) => t && t === ts[0] && (!call.target || t === call.target));
      await reveal(act, votes, ok ? act : [], []);
      statVotes(call, act, votes, { v: {} }, null, () => call.target || ts[0]);
      result.ok = ok;
    } else if (call.kind === 'split') {
      const bad = act.filter((n) => ((votes[n] && votes[n].t) || '') !== o.groups[n]);
      await reveal(act, votes, act.filter((n) => !bad.includes(n)), bad);
      statVotes(call, act, votes, { v: {} }, null, (n) => o.groups[n]);
      result.ok = !bad.length;
      if (bad.length) await drinks(bad, bad.length === 1 ? 'minority' : 'splitcode');
      else await say(pick(['jj_agree1', 'jj_agree2', 'jj_agree3'], recentDrink));
    } else {
      const t = tally(call, act, votes);
      const majSet = act.filter((n) => t.maj && t.v[n] === t.maj);
      let drinkers = t.drink.slice();
      if (call.nodrink) drinkers = [];
      await reveal(act, votes, majSet, drinkers);
      const goodOpt = call.kind === 'choice' ? (call.opts.find((x) => x.good) || null) : null;
      statVotes(call, act, votes, t, t.maj, () => (call.kind === 'choice' ? null : call.target));
      if (call.hawk) for (const n of act) if (votes[n] && call.hawk.includes(votes[n].t)) S[n].hawk++;
      if (call.kind === 'choice') {
        result.opt = t.maj ? call.opts.find((x) => x.c === t.maj) : null;
        if (!result.opt) { result.opt = call.opts[Math.floor(Math.random() * call.opts.length)]; result.static = true; }
        for (const n of drinkers) if (goodOpt && t.v[n] === goodOpt.c && result.opt !== goodOpt) S[n].genius++;
        result.opt.el && result.opt.el.classList.add('pick');
      } else {
        result.ok = t.maj === call.target;
        for (const n of drinkers) if (!result.ok && t.v[n] === call.target) S[n].genius++;
      }
      if (call.kind === 'practice') await drinks(drinkers, t.how, { practice: true });
      else if (t.how === 'agree' && !call.nodrink) await say(pick(['jj_agree1', 'jj_agree2', 'jj_agree3'], recentDrink));
      else if (drinkers.length) {
        const genius = call.kind === 'signal' && !result.ok && drinkers.length === 1 && t.v[drinkers[0]] === call.target;
        const badRoute = call.kind === 'choice' && drinkers.length === 1 && result.opt && result.opt.good && t.v[drinkers[0]] && (call.opts.find((x) => x.c === t.v[drinkers[0]]) || {}).risk;
        await drinks(drinkers, genius ? 'genius' : badRoute ? 'route' : t.how, { dbl: call.dbl, distinct: new Set(Object.values(t.v).filter(Boolean)).size });
      }
      if (t.how === 'static') { result.static = true; if (call.kind !== 'practice') addHeat(1); }
    }
    cleanup();
    /* consequences */
    if (call.kind === 'choice' && result.opt) {
      const op = result.opt;
      if (op.hide) J.hidden = true;
      if (level === 3 && !op.react) { H.sfx('tick'); if (op.risk) { await sleep(300); H.sfx('tick'); } await sleep(500); }
      if (op.react) await say(op.react);
      if (op.heal) setHeat(heat - op.heal);
      if (op.risk) addHeat(op.risk);
      if (op.go) { await walkTo(op.go); if (op.then) await walkTo(op.then); }
      if (op.hide) { await sleep(1500); J.hidden = false; }
    } else if (call.kind === 'jam') {
      if (result.ok) { if (call.ok) await say(call.ok); }
      else { addHeat(1); if (call.fail) await say(call.fail); }
    } else if (call.kind === 'signal' || call.kind === 'split') {
      if (!result.ok) addHeat(1);
      if (result.ok ? call.ok : call.fail) await say(result.ok ? call.ok : call.fail);
    }
    await checkHeat();
    return result;
  }
  function addHeat(n) {
    if (Date.now() - levelT0 > 7 * 60e3 && !H.luckUsed) { H.luckUsed = true; H.showCheer('LUCKY BREAK!'); return; }
    setHeat(heat + n);
  }

  /* ---------- spotted + checkpoints ---------- */
  const SPOTTED = { spotted: true };
  let cpIndex = 0, cpPos = null, cpSpotted = 0;
  async function checkHeat() { if (heat >= 3) throw SPOTTED; }
  async function spottedSeq() {
    team.spotted++; cpSpotted++;
    const ch = newDrone('chase', [J.x + 70, J.y - 50], { tmp: true, spd: 18 }); drones.push(ch);
    H.sfx('spotted'); H.flash(); cam.shake = 3; H.music('tense'); H.setState({ ph: 'wait', id: 'spot' + Date.now() });
    J.path = null; const away = route([J.x, J.y], cpPos); J.path = away; J.d = 0; J.spd = 60; J.done = null;
    await sleep(3000); H.flash(); await sleep(2000); cam.shake = 0; drones = drones.filter((d) => !d.tmp); J.path = null;
    J.x = cpPos[0]; J.y = cpPos[1]; J.hidden = false;
    if (cpSpotted >= 2) { H.sfx('plough'); await say('jj_plough'); autoWin = true; setHeat(0); return; }
    await say(pick(['jj_cp1', 'jj_cp2', 'jj_cp3'], []));
    await drinks(H.active(), 'everybody');
    setHeat(1);
  }

  /* ---------- the run ---------- */
  async function fxStep(k) {
    if (k === 'jingle') { H.sfx('jingle'); await sleep(1400); }
    else if (k === 'jingle_wrong') { H.sfx('jingle'); await sleep(600); H.sfx('jingle'); await sleep(1400); }
    else if (k === 'reddots') { for (let i = 0; i < 3; i++) { const d = newDrone('red', [J.x + 220 - i * 10, J.y - 140 + i * 40], { tx: J.x + 60, ty: J.y - 20, spd: 6 }); drones.push(d); } await sleep(1500); }
    else if (k === 'reddots_safe') { const s = window.PLACES.oldSafe; for (let i = 0; i < 7; i++) marks.push({ kind: 'reddot', x: s[0] + 12 + (i % 4) * 5, y: s[1] - 6 + Math.floor(i / 4) * 6, ph: i }); await sleep(800); }
    else if (k === 'fake') { radioFake = true; $('radio').classList.add('fake'); $('freq').textContent = '88.0 FM'; H.sfx('reveal'); await sleep(600); }
    else if (k === 'unfake') { radioFake = false; $('radio').classList.remove('fake'); $('freq').textContent = '87.5 FM'; }
    else if (k === 'squeal') H.sfx('squeal');
    else if (k === 'cozy') { cozy = 1; drones = []; H.music('cozy'); H.droneLevel(0); marks = marks.filter((m) => m.kind !== 'reddot'); }
    else if (k === 'music_on') { H.music('sneak'); await sleep(1500); }
    else if (k === 'pins') { H.sfx('pins'); await sleep(900); }
  }
  async function levelCard(st) {
    level = st.level; levelName = st.name; levelT0 = Date.now(); H.luckUsed = false; H.gap = st.gap || 900; cpSpotted = 0;
    $('lvname').textContent = 'LEVEL ' + st.level + ' \u00b7 ' + st.name; setHeat(st.level === 1 ? 0 : Math.min(heat, 1));
    drones = drones.filter((d) => d.kind !== 'red'); setDrones(st.drones || 2);
    H.showCheer('LEVEL ' + st.level + ': ' + st.name); H.music(heat >= 2 ? 'tense' : 'sneak'); await sleep(2200);
  }
  async function finalDash() {
    const door = window.PLACES.bowlDoor, back = window.PLACES.bowlS;
    const p = route([J.x, J.y], door), half = along(p, plen(p) * .55);
    await walkTo(half);
    const ch = newDrone('chase', [J.x - 60, J.y - 40], { tmp: true, spd: 25 }); drones.push(ch);
    H.sfx('spotted'); H.flash(); cam.shake = 3; await say('jj_final_spotted'); team.spotted++;
    await walkTo(back); drones = drones.filter((d) => !d.tmp); cam.shake = 0;
    await sleep(800); H.showCheer('AGAIN!'); await walkTo(door); J.show = false; H.sfx('reveal');
  }
  async function runFrom(i) {
    while (i < window.SCRIPT.length) {
      const st = window.SCRIPT[i];
      while (paused) await sleep(200);
      try {
        if (st.cp) { cpIndex = i; cpPos = [J.x, J.y]; cpSpotted = 0; }
        else if (st.level) await levelCard(st);
        else if (st.walk) await walkTo(st.walk);
        else if (st.fx) await fxStep(st.fx);
        else if (st.call) await doCall(st.call);
        else if (st.finaldash) await finalDash();
        else if (st.stats) { await showStats(); return; }
        else if (st.say) {
          if (st.optional && !window.OPTIONS[st.optional]) { i++; continue; }
          if (st.quiet) H.quiet = true;
          await say(st.say); H.quiet = false;
          if (st.everybody) await drinks(H.active(), 'everybody');
        }
        i++;
      } catch (e) {
        if (e !== SPOTTED) { console.error(e); i++; continue; }
        await spottedSeq(); i = cpIndex + 1;
      }
    }
  }
  async function startGame() {
    H.music(null);
    $('lobby').classList.add('hide'); $('lobby').classList.remove('racing'); $('hud').classList.remove('hide'); inGame = true; runT0 = Date.now(); team.t0 = Date.now();
    H.phase = 'game'; H.setState({ ph: 'wait', id: 'start' }); H.drawCards(); $('lvname').textContent = 'ON AIR \u00b7 PRACTICE';
    marks.push({ kind: 'shack', x: window.PLACES.shack[0], y: window.PLACES.shack[1], label: 'SHACK', col: '#7dff7a' });
    marks.push({ kind: 'bowl', x: window.PLACES.bowl[0], y: window.PLACES.bowl[1], glow: true });
    marks.push({ kind: 'safe', x: window.PLACES.oldSafe[0], y: window.PLACES.oldSafe[1], label: 'SAFEHOUSE', col: '#ffe27a' });
    const from = Number(q.get('from') || 0);
    if (from) { const tgt = window.SCRIPT.slice(0, from).filter((s) => s.walk || (s.call && s.call.opts)).pop(); }
    await runFrom(from);
  }

  /* ---------- satellite hack intro (Enter in the lobby) ---------- */
  const HACK = [
    ['$ ssh julius@mayor-sat-2.downtown.gov', 0], ['connecting.......... [||||||||||] 100%', 0], ['$ sudo bypass warden_firewall --gently', 0],
    ['ACCESS DENIED', 'deny', 'jj_hack1'], ['$ bypass warden_firewall --not-gently', 0], ['decrypting  [||||||    ] 61%', 0], ['decrypting  [||||||||||] 100%', 0],
    ['$ login mayor  password: ********', 0], ['ACCESS DENIED', 'deny', 'jj_hack2'], ['$ login mayor  password: *************', 0, 'jj_hack3'], ['camera 4: night mode ON / lens 0.2 m', 0],
    ['$ point_camera --at downtown --find julius', 'ok'],
  ];
  async function intro() {
    H.phase = 'intro'; H.unlock && H.unlock(); $('enter').classList.add('hide'); $('lobby').classList.add('hide'); H.music(null); H.setState({ ph: 'wait', id: 'intro' });
    const sat = $('sat'), log = $('satlog'); sat.classList.remove('hide'); log.innerHTML = '';
    const orb = $('satorbit').getContext('2d'); let oa = 0; const oiv = setInterval(() => { oa += 1; orb.fillStyle = '#020802'; orb.fillRect(0, 0, 120, 120); orb.fillStyle = '#4dff5a'; for (let i = 0; i < 24; i++) { const h = 6 + Math.abs(Math.sin(oa * .2 + i * .7) * Math.sin(oa * .05 + i)) * 70; orb.fillRect(4 + i * 5, 110 - h, 3, h); } orb.fillStyle = '#b6ffb0'; orb.font = '9px Pix'; orb.fillText('SIGNAL', 4, 12); }, 80);
    for (const [txt, cls, line] of HACK) {
      const d = document.createElement('div'); if (cls) d.className = cls; log.append(d);
      for (let i = 0; i <= txt.length; i++) { d.textContent = txt.slice(0, i); if (i % 3 === 0) H.sfx('tick'); await sleep(cls === 'deny' ? 4 : 22); }
      if (cls === 'deny') { H.flash(); H.playFile('sfx/warden_denied.m4a', 1); await sleep(2400); }
      if (line) await say(line); else await sleep(250);
    }
    const g = $('satgrant'); g.classList.remove('hide'); H.playFile('sfx/warden_granted.m4a', 1);
    await sleep(3200); await sleep(2000); H.sfx('jingle'); g.classList.add('hide'); sat.classList.add('hide'); clearInterval(oiv);
    setTimeout(() => H.showCheer('SAVE JULIUS'), 2400 / FAST);
    await new Promise((res) => { zoom = { t0: performance.now(), done: res }; }); zoom = null;
    await say('jj_who');
    /* only now: QR + room code, phones log in (room code, full name, drink in Morse) */
    H.phase = 'lobby'; H.setState({ ph: 'lobby' }); $('lobby').classList.remove('hide'); H.music('lobby'); H.drawLobby();
    await new Promise((res) => { let all = 0; const iv = setInterval(() => { const on = H.online().length; if (H.loginGo || (SOLO && on >= 1 && (all = all || Date.now()) && Date.now() - all > 3000) || (on >= 3 && (all = all || Date.now()) && Date.now() - all > 2500)) { clearInterval(iv); H.loginGo = false; res(); } }, 300); });
    await race();
  }

  /* ---------- name race (lobby) ---------- */
  async function race() {
    $('lobby').classList.remove('hide'); $('lobby').classList.add('racing');
    H.startRace(); await say('jj_race_start');
    const t0 = Date.now();
    await new Promise((res) => { const iv = setInterval(() => { const a = H.active(); if ((H.race.fin.length >= a.length && a.length) || Date.now() - t0 > 90000 || H.raceStop) { clearInterval(iv); res(); } }, 300);
      if (BOTS) H.active().forEach((n) => setTimeout(() => H.raceInput(n, n.toUpperCase()), 2000 + Math.random() * 4000)); });
    H.race.done = true; H.setState({ ph: 'wait', id: 'racedone' });
    const fin = H.race.fin; for (const f of fin) S[f.n].race = f.ms;
    if (fin.length) {
      const w = fin[0].n; H.showCheer(NICE[w].toUpperCase() + ' 1ST!'); H.sfx('cheer'); H.confetti();
      await say(`jj_name_${w}_1`, { text: NICE[w].toUpperCase() + '!' }); await say('jj_race_win');
      const lastN = H.active().filter((n) => !fin.find((f) => f.n === n)).concat(fin.length > 1 ? [fin[fin.length - 1].n] : []);
      if (lastN.length && H.active().length > 1) await drinks([lastN[0]], 'last');
    }
    await sleep(800);
    startGame();
  }

  /* ---------- stats ---------- */
  async function showStats() {
    inGame = false; H.setState({ ph: 'end', id: 'end' }); H.music('cozy');
    const all = NAMES.filter((n) => P[n].on || S[n].tn || S[n].sips);
    const best = (f, low) => { let b = null, bv = low ? 1e18 : -1e18; for (const n of all) { const v = f(n); if (v === null || v === undefined || isNaN(v)) continue; if (low ? v < bv : v > bv) { bv = v; b = n; } } return b; };
    const wrongL = Object.entries(team.wrong).sort((a, b) => b[1] - a[1])[0];
    const awards = [
      ['THE SPONGE', best((n) => S[n].sips), (n) => S[n].sips + ' sips' + (S[n].mercy ? ` (Julius drank for you x${S[n].mercy})` : ''), 'jj_stat_sponge'],
      ['OPERATOR OF THE NIGHT', best((n) => S[n].sig ? S[n].sigOk / S[n].sig - (S[n].tn ? S[n].tsum / S[n].tn / 1e7 : 0) : null), (n) => Math.round(S[n].sigOk / Math.max(1, S[n].sig) * 100) + '% clean signals', 'jj_stat_operator'],
      ['FASTEST THUMB', best((n) => S[n].tn ? S[n].tsum / S[n].tn : null, true), (n) => (S[n].tsum / Math.max(1, S[n].tn) / 1000).toFixed(1) + ' s average', 'jj_stat_thumb'],
      ['FASTEST OPERATOR (NAME RACE)', best((n) => S[n].race, true), (n) => S[n].race ? (S[n].race / 1000).toFixed(1) + ' s' : '', null],
      ['LONELY GENIUS', best((n) => S[n].genius || null), (n) => S[n].genius + 'x right but outvoted', 'jj_stat_genius'],
      ['THE SHEEP', best((n) => S[n].sheep), (n) => S[n].sheep + 'x with the crowd', 'jj_stat_sheep'],
      ['HAWK EYE', best((n) => S[n].hawk || null), (n) => S[n].hawk + ' fakes spotted', 'jj_stat_hawk'],
    ];
    const st = $('stats'); const mins = Math.floor((Date.now() - team.t0) / 60000), secs = Math.floor((Date.now() - team.t0) / 1000) % 60;
    st.innerHTML = `<h1>SAVE JULIUS</h1><div style="font-size:1.6vw;color:#7dff7a">JULIUS IS SAFE. LIVE, AND VERY MUCH NOT ARRESTED.</div><div class="grid"></div>
      <div class="team">TEAM TIME ${mins}:${String(secs).padStart(2, '0')} &middot; DRONES DODGED ${team.dodged} &middot; TIMES SPOTTED ${team.spotted} &middot; LETTER OF THE NIGHT: <b style="color:#ffe27a;font-size:2.4vw">${wrongL ? wrongL[0] : '-'}</b></div>`;
    st.classList.remove('hide'); $('hud').classList.add('hide');
    const g = st.querySelector('.grid');
    await say('jj_stat_intro', { keep: true });
    for (const [title, who, txt, line] of awards) {
      if (!who) continue;
      const d = document.createElement('div'); d.className = 'aw'; d.innerHTML = `<img src="img/${who}-head.png" style="background:${COLOR[who]}"><div><b>${title}</b><span>${NICE[who].toUpperCase()} &middot; ${txt(who)}</span></div>`;
      g.append(d); await sleep(100); d.classList.add('show'); H.sfx('ding');
      if (line) await say(line, { keep: true }); else await sleep(1500);
    }
    if (wrongL) await say('jj_stat_letter', { keep: true });
    window.__STATS = { S, team };
  }

  /* ---------- host keys ---------- */
  window.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k === 'F' || k === 'f') { if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); else document.exitFullscreen(); return; }
    if (H.phase === 'title') { if (k === 'Enter') { e.preventDefault(); intro(); } return; }
    if (H.phase === 'lobby') { if (k === 'Enter' && H.online().length) { e.preventDefault(); H.loginGo = true; } return; }
    if (H.phase === 'race') { if (k === 'Enter') H.raceStop = true; return; }
    if (vote && /^[a-zA-Z0-9]$/.test(k) && !e.metaKey && !e.ctrlKey) { kbText = (kbText + k.toUpperCase()).slice(-6); showKb(); return; }
    if (vote && k === 'Tab') { e.preventDefault(); kbName = NAMES[(NAMES.indexOf(kbName) + 1) % 3]; showKb(); return; }
    if (vote && k === 'Backspace') { kbText = kbText.slice(0, -1); showKb(); return; }
    if (vote && k === 'Enter') { if (kbText) { const was = P[kbName].on; if (!was) { P[kbName].on = true; P[kbName].last = Date.now() + 1e9; } H.onVote(kbName, kbText, vote.id, Date.now() - vote.t0); kbText = ''; showKb(); } return; }
    if (k === ' ') { e.preventDefault(); paused = !paused; $('paused').classList.toggle('hide', !paused); if (H.voice) paused ? H.voice.pause() : H.voice.play().catch(() => {}); }
    else if (k === 'r' || k === 'R') { if (H.lastLine) H.say(H.lastLine[0], H.lastLine[1]); }
    else if (k === 'n' || k === 'N') { if (vote) { autoWin = false; const c = vote.call; const fake = {}; for (const n of H.active()) fake[n] = { t: c.kind === 'choice' ? (c.opts.find((o) => o.good) || c.opts[0]).c : c.kind === 'split' ? vote.groups[n] : (c.target || 'E'), ms: 1 }; vote.votes = fake; vote.close(); } else if (H.skipLine) H.skipLine(); }
    else if (k === 'c' || k === 'C') { setHeat(0); H.showCheer('HEAT CLEARED'); }
    else if (k === 'm' || k === 'M') { H.mercyOn = !H.mercyOn; H.showCheer('MERCY ' + (H.mercyOn ? 'ON' : 'OFF')); }
    else if (k === 'd' || k === 'D') { H.drinkingOn = !H.drinkingOn; H.showCheer('DRINKING ' + (H.drinkingOn ? 'ON' : 'OFF (soft mode)')); }
    else if (k >= '1' && k <= '3') { const n = NAMES[+k - 1]; P[n].away = !P[n].away; H.drawCards(); H.showCheer(NICE[n].toUpperCase() + (P[n].away ? ' AWAY' : ' BACK')); }
  });
  H.isTyping = () => !!vote;
  function showKb() { const b = $('kbvote'); b.classList.toggle('hide', !kbText); b.textContent = `KEYBOARD VOTE AS ${NICE[kbName].toUpperCase()} (TAB): ${kbText}  [ENTER]`; }

  /* solo test (?solo=1): no race, the game starts 4 s after the first phone joins; votes and drinks only count phones that are there */
  if (SOLO) H.soloMode = true;
  document.getElementById('enter').addEventListener('click', () => { if (H.phase === 'title') intro(); });
  /* test hooks */
  window.__GAME = { intro, J, get heat() { return heat; }, get vote() { return vote; }, get drones() { return drones; }, S, team, route, race, startGame, setHeat, get paused() { return paused; } };
  if (BOTS) { for (const n of NAMES) { P[n].on = true; P[n].last = Date.now() + 1e9; P[n].dr = 'BGW'[NAMES.indexOf(n)]; } H.drawLobby(); }
})();
