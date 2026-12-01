/* Playing together: SCORES. One board with everybody's best at every scored activity, Marius / Chris / Martin side by side.
   Opened from the PLAY TOGETHER panel (also when alone) and, for the controller, from the pause menu.
   My bests are READ from the game's own saves (this file never writes a game save). Friends send theirs when they appear and when one
   changes; they are kept in localStorage 'kv-scores-<me>' so they show while the friend is away. Only the ids below with a plain,
   clamped number are accepted. A row shows only when somebody has a score, so nothing hidden is given away.
   In-world boards (ninja timer, bowling wall, ice race list) read window.__SCOREWALL (patch apply_play_scores_01).
   Nothing per frame: one small check every 4 s. */
export default function init(N, ONL) {
  const W = window, ME = N.me, NAMES = ['marius', 'chris', 'martin'];
  if (!NAMES.includes(ME)) return;
  const COL = { marius: '#c65a4c', chris: '#548bd1', martin: '#63ad66' };
  const UP = ME.toUpperCase();
  /* id, label, kind (t = seconds, lower wins; n = points, p = percent, higher wins), min, max */
  const ROWS = [
    ['ninja', 'Ninja course', 't', 15, 3600],
    ['bowl', 'Bowling, one game', 'n', 1, 300],
    ['race_f', 'Street race, from Hunsbedt bru', 't', 20, 3600],
    ['race_r', 'Street race, from the green bridge', 't', 20, 3600],
    ['ice_total', 'Ice race, 3 laps', 't', 20, 3600],
    ['ice_lap', 'Ice race, best lap', 't', 8, 1200],
    ['spark', 'Spark race (kick-sled)', 't', 10, 3600],
    ['jet', 'Jetpack rings', 't', 10, 3600],
    ['hill_h1', 'Sledding hill east', 't', 3, 600],
    ['hill_h2', 'Sledding hill west', 't', 3, 600],
    ['job_square', 'Job race: Torgrunden', 't', 5, 3600],
    ['job_valley', 'Job race: Dalen Dash', 't', 5, 3600],
    ['job_bowl', 'Job race: Bowling Run', 't', 5, 3600],
    ['arc_snake', 'Arcade: snake', 'n', 1, 999999],
    ['arc_bricks', 'Arcade: bricks', 'n', 1, 999999],
    ['arc_invaders', 'Arcade: invaders', 'n', 1, 999999],
    ['arc_car', "Arcade: Martin's car", 'n', 1, 999999],
    ['arc_jog', "Arcade: Chris's jog", 'n', 1, 999999],
    ['phone_snake', 'Phone snake', 'n', 1, 9999],
    ['cards', 'Card wins against townsfolk', 'n', 1, 9999],
    ['hose', 'Hose aim, % on target', 'p', 1, 100],
    ['chores', 'Quiet chores', 't', 5, 180],
  ];
  const DEF = new Map(ROWS.map((r) => [r[0], r]));

  /* ---------- validating ---------- */
  function clean(id, v) {
    const d = DEF.get(id);
    if (!d || typeof v !== 'number' || !isFinite(v) || v <= 0) return null;
    const c = Math.min(d[4], Math.max(d[3], v));
    return d[2] === 't' ? Math.round(c * 100) / 100 : Math.round(c);
  }
  const better = (id, a, b) => (a == null ? b : b == null ? a : DEF.get(id)[2] === 't' ? Math.min(a, b) : Math.max(a, b));
  const cleanDate = (s) => (typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) ? s : '');
  function cleanRec(d) {
    const out = { s: {}, bd: cleanDate(d && d.bd) };
    const s = d && d.s;
    if (s && typeof s === 'object') for (const [id] of ROWS) { if (!Object.prototype.hasOwnProperty.call(s, id)) continue; const v = clean(id, s[id]); if (v != null) out.s[id] = v; }
    return out;
  }

  /* ---------- my bests, read from the game's saves ---------- */
  const cache = new Map();   /* key -> {raw, v}: the big saves (ninja ghost) are parsed only when they changed */
  const raw = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
  function json(k) {
    const r = raw(k); let c = cache.get(k);
    if (c && c.raw === r) return c.v;
    let v = null; try { v = JSON.parse(r); } catch (_) {}
    cache.set(k, { raw: r, v }); return v;
  }
  const num = (k) => parseFloat(raw(k));
  const list = (a) => (Array.isArray(a) ? a.filter((e) => e && typeof e === 'object') : []);
  const low = (a) => a.reduce((m, v) => (isFinite(v) && v > 0 && v < m ? v : m), Infinity);
  /* the arcade tables come filled with made-up names and numbers: those are not records */
  const SEED = { sauron: [2500, 1500, 800], breakout: [1800, 1100, 600] };
  function arcade(g) {
    const seed = (SEED[g] || [300, 200, 120])[NAMES.indexOf(ME)];
    return list(json('kv-arcade2-' + g)).reduce((m, e) => (e.n === UP && e.s !== seed && e.s > m ? e.s : m), 0);
  }
  function mine() {
    const s = {}; let bd = '';
    const put = (id, v) => { const c = clean(id, +v); if (c != null) s[id] = c; };
    const nj = json('kv-ninja-v1'); if (nj && nj.best && nj.best[ME]) put('ninja', nj.best[ME].t);
    const HS = W.__BOWLHS; let bowl = 0;
    for (const e of list(json('kv-bowl-top')).concat(list(HS && HS.pub))) if (String(e.name).toUpperCase() === UP && +e.score > bowl) { bowl = +e.score; bd = cleanDate(e.date); }
    put('bowl', bowl);
    put('race_f', num('kv-race-hb-f')); put('race_r', num('kv-race-hb-r'));
    const ice = json('kv-icerace-v1');
    if (ice) {   /* the ice save is shared by everybody on one computer: take only my own lines when others drove here too */
      const board = list(ice.board), my = board.filter((e) => e.p === UP), alone = my.length === board.length;
      put('ice_total', low(my.map((e) => +e.t).concat(alone ? [+ice.bestTotal] : [])));
      put('ice_lap', low(my.map((e) => +e.l).concat(alone ? [+ice.bestLap] : [])));
    }
    put('spark', num('kv-race-spark')); put('jet', num('kv-race-jet'));
    put('hill_h1', num('kv-ws-best-h1')); put('hill_h2', num('kv-ws-best-h2'));
    const jobs = json('kv-sq-missions'), jb = (jobs && jobs.best) || {};
    for (const k of ['square', 'valley', 'bowl']) if (jb['r_' + k]) put('job_' + k, jb['r_' + k].t);
    put('arc_snake', arcade('snake')); put('arc_bricks', arcade('breakout')); put('arc_invaders', arcade('sauron')); put('arc_car', arcade('audi')); put('arc_jog', arcade('jog'));
    put('phone_snake', num('kv-sq-snake'));
    const p = String(W.__PLAYER || ''), rec = json('kvent.rec.v1.' + p) || {}, coll = json('kvent.coll.v1.' + p) || {}, cw = coll.wins || {};
    let wins = 0; for (const id of new Set(Object.keys(rec).concat(Object.keys(cw)))) wins += Math.max((rec[id] && +rec[id].w) || 0, +cw[id] || 0);
    put('cards', wins);
    const rv = json('dt-rv-v1'); if (rv) put('hose', rv.hoseBest);
    put('chores', num('kv-noise-best'));
    return { s, bd };
  }

  /* ---------- friends' bests, kept for when they are away ---------- */
  const KEY = 'kv-scores-' + ME, FR = {};
  try { const j = JSON.parse(raw(KEY) || '{}'); for (const n of NAMES) if (n !== ME && j[n]) FR[n] = cleanRec(j[n]); } catch (_) {}
  function wall() {
    const w = { ninja: {}, bowl: [], ice: [] };
    for (const n in FR) {
      const r = FR[n], s = r.s;
      if (s.ninja) w.ninja[n] = s.ninja * 1000;
      if (s.bowl) w.bowl.push({ name: n.toUpperCase(), score: s.bowl, date: r.bd });
      if (s.ice_total) w.ice.push({ p: n.toUpperCase(), t: s.ice_total, l: s.ice_lap || null, d: '', pub: 1 });
    }
    W.__SCOREWALL = w;
    try { if (W.__NINJA && W.__NINJA.board) W.__NINJA.board.dirty = true; if (W.__BOWLHS) W.__BOWLHS.draw(); } catch (_) {}
  }
  function take(d, from) {
    if (from === ME || !NAMES.includes(from) || !d || typeof d !== 'object') return;
    const got = cleanRec(d), old = FR[from] || { s: {}, bd: '' };
    let changed = false;
    for (const id in got.s) {
      const v = better(id, old.s[id], got.s[id]);
      if (v !== old.s[id]) { old.s[id] = v; changed = true; if (id === 'bowl') old.bd = got.bd; }
    }
    if (changed) {
      FR[from] = old;
      try { localStorage.setItem(KEY, JSON.stringify(FR)); } catch (_) {}
      wall(); if (isOpen()) render();
    }
    if (d.ask) N.send('sc', mine(), from);   /* the answer carries no "ask", so this never bounces */
  }
  N.on('sc', take);

  /* ---------- sending: when a friend appears, and when one of mine changes ---------- */
  const known = new Set(); let sent = '';
  function scan() {
    if (isOpen() && !document.hidden && !N.safe()) close();
    if (document.hidden || !ONL.started()) return;
    const here = N.others();
    for (const n of known) if (!here.includes(n)) known.delete(n);
    if (!here.length) return;
    const me = mine(), sig = JSON.stringify(me);
    if (sig !== sent && known.size) { if (N.send('sc', me)) sent = sig; }
    for (const n of here) if (!known.has(n) && N.send('sc', { s: me.s, bd: me.bd, ask: 1 }, n)) { known.add(n); sent = sig; }
  }
  N.onLeave((n) => { if (n === '*') known.clear(); else known.delete(n); });
  setInterval(() => { try { scan(); } catch (e) { console.warn('play scores', e); } }, 4000);

  /* ---------- the board ---------- */
  const css = document.createElement('style');
  css.textContent = '#plScores{z-index:99990;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55);color:#fff;font:13px var(--label,monospace)}#plScores[hidden],body.film #plScores{display:none}' +
    '#plScores .p{background:#0e1630;border:4px solid #000;box-shadow:inset 0 0 0 3px #ffd23f;padding:14px;width:min(620px,calc(100vw - 16px));box-sizing:border-box;display:flex;flex-direction:column;max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px)}' +
    '#plScores h3{margin:0 0 8px;font-weight:normal;font-size:18px;color:#ffd23f;text-align:center}#plScores .s{overflow:auto;min-height:0}' +
    '#plScores table{width:100%;border-collapse:collapse}#plScores th,#plScores td{padding:4px 5px;text-align:center;border-bottom:1px solid #2a3560;white-space:nowrap;font-weight:normal}' +
    '#plScores th{position:sticky;top:0;background:#0e1630;font-size:14px}#plScores td:first-child,#plScores th:first-child{text-align:left;white-space:normal}' +
    '#plScores td.best{background:rgba(255,210,63,.22);color:#ffe36e;font-weight:bold}#plScores td.no{color:#6a739a}' +
    '#plScores button{font:12px var(--label,monospace);background:#3c3c3c;color:#fff;border:3px solid #000;padding:8px 18px;margin:10px auto 0;cursor:pointer;flex:none}' +
    '@media (max-width:520px){#plScores{font-size:11px}#plScores .p{padding:9px}#plScores th,#plScores td{padding:3px 2px}#plScores th{font-size:11px}}';
  document.head.appendChild(css);
  let box = null, body = null;
  const el = (t, p, txt) => { const e = document.createElement(t); if (txt !== undefined) e.textContent = txt; if (p) p.appendChild(e); return e; };
  function fmt(kind, v) {
    if (kind === 'p') return v + ' %';
    if (kind !== 't') return String(v);
    const c = Math.round(v * 100), m = Math.floor(c / 6000), s = (c - m * 6000) / 100;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2);
  }
  function build() {
    box = el('div'); box.id = 'plScores'; box.className = 'bxOv'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Scores');
    const p = el('div', box); p.className = 'p'; el('h3', p, 'SCORES'); body = el('div', p); body.className = 's';
    const x = el('button', p, 'CLOSE'); x.type = 'button'; x.className = 'close'; x.onclick = () => close();
    for (const ev of ['pointerdown', 'mousedown', 'click', 'touchstart']) box.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
    box.addEventListener('click', (e) => { if (e.target === box) close(); });
    document.body.appendChild(box);
    try { W.__HUDLAYOUT && W.__HUDLAYOUT.register(box, { priority: 95 }); } catch (_) {}
  }
  function render() {
    const me = mine().s, who = (n) => (n === ME ? me : (FR[n] && FR[n].s) || {});
    const table = el('table'), head = el('tr', table);
    el('th', head, 'Best');
    for (const n of NAMES) el('th', head, N.nice(n)).style.color = COL[n];
    let rows = 0;
    for (const [id, label, kind] of ROWS) {
      const vals = NAMES.map((n) => who(n)[id]);
      const top = vals.reduce((a, v) => better(id, a, v), undefined);
      if (top === undefined) continue;
      const tr = el('tr', table); tr.dataset.id = id; el('td', tr, label); rows++;
      vals.forEach((v, i) => { const td = el('td', tr, v === undefined ? '-' : fmt(kind, v)); td.dataset.p = NAMES[i]; if (v === undefined) td.className = 'no'; else if (v === top) td.className = 'best'; });
    }
    const at = body.scrollTop; body.textContent = '';
    if (rows) body.appendChild(table); else el('div', body, 'No scores yet. Go and set one!').style.textAlign = 'center';
    body.scrollTop = at;
  }
  const isOpen = () => !!box && !box.hidden;
  function open() {
    if (!N.safe()) return;
    if (!box) build();
    try { scan(); } catch (_) {}
    box.hidden = false; render();
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) {}
  }
  function close() { if (box) box.hidden = true; }
  /* Escape (the controller's circle sends it too) closes the board and nothing else */
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && isOpen()) { e.stopImmediatePropagation(); e.preventDefault(); close(); } }, true);
  /* ...and first in line: some game screens swallow Escape before we hear it */
  const firstKey = W.__PLKEY;
  W.__PLKEY = (e) => { if (e.code === 'Escape' && isOpen()) { close(); return true; } return !!(firstKey && firstKey(e)); };

  N.button('scores', 'SCORES', open);
  /* the controller reaches it through the pause menu (Options) */
  const row = document.querySelector('#padMenu .row');
  if (row) {
    const b = el('button', row, 'Scores'); b.type = 'button'; b.id = 'padScores';
    b.addEventListener('click', (e) => { e.stopPropagation(); const m = document.getElementById('padMenu'); if (m) m.hidden = true; setTimeout(open, 80); });
  }

  wall();
  W.__PLAY_SCORES = { open, close, scan, mine, isOpen, friends: () => JSON.parse(JSON.stringify(FR)), key: KEY };
}
