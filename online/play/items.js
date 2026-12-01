/* Playing together: GIVE an item to a friend standing close, or DROP it on the ground for the friend (or yourself) to pick up.
   Needs window.__PLAYINV (build/patches/apply_play_items_01.py).

   Never duplicated, never lost. Everything in flight is written inside the saved inventory itself, so each step is one atomic save:
     INV.playOut  {id:{to,s,st}}  st 'offer': taken out of the pockets, comes back on refusal / timeout / disconnect / reload.
                                  st 'sent' : we have said "it is yours". Never comes back; repeated until the friend answers "got it".
     INV.playDrop {id:{s,x,y,z}}  things on the ground. The player who dropped them is the only one who can hand them out.
     INV.playIn   [stack]         arrived (or came back) while the pockets were full: slides in when there is room.
     INV.playSeen ['from:id']     already received: a repeat is only answered, never added again.
   Gift:   it_offer -> it_ready | it_no -> it_commit (repeated) -> it_done
   Ground: it_drops (the owner's list) ; it_take -> it_commit (repeated) -> it_done | it_gone */
export default function init(N, ONL) {
  const W = window, THREE = ONL.THREE, P = ONL.P, scene = ONL.scene;
  const H = W.__PLAYINV; if (!H) return;
  const OFFER_MS = 8000, RESEND_MS = 3000, LIST_MS = 5000, MAX_DROPS = 6, NEAR = 6;

  /* ---------- what may change hands: a list of what is allowed. Anything else (story, quest, reward, letter, key) stays. ---------- */
  const PLAIN = new Set(('stick coal raw_iron raw_gold iron gold diamond flint string leather reeds paper gunpowder rocket rocket_l rocket_m ' +
    'snowball flare thermos birdseed battery oil telys snus_empty akebrett ski_set skates').split(' '));
  const NEVER = /^(gift_|hive_|nl_|lost_|mumbrev|oppskrift|counterbatch|shelter|elytra|jetpack|nisse|grocery|snow_shovel|th_|old_)|^(hint|notebook_page)$|^tape:/;
  function giveable(id) {
    if (typeof id !== 'string' || NEVER.test(id)) return false;
    const d = H.def(id); if (!d) return false;
    try { const Q = W.__QUESTS; if (Q && Q.list) for (const q of Q.list) { const s = Q.st[q.id]; if ((s === 'active' || s === 'ready') && q.targets && q.targets.item === id) return false; } } catch (_) { return false; }
    if (PLAIN.has(id)) return true;
    if (d.paper || d.letter || d.rar) return false;
    return !!(d.block || d.armor || (d.tool && d.tier) || d.food || d.ammo || d.gun || d.snus || d.ingredient || d.wear || d.snowhat || d.creature);
  }

  /* ---------- pockets ---------- */
  const INV = () => H.inv();
  const outs = () => INV().playOut || (INV().playOut = {});
  const drops = () => INV().playDrop || (INV().playDrop = {});
  const waiting = () => INV().playIn || (INV().playIn = []);
  const seen = () => INV().playSeen || (INV().playSeen = []);
  const isPlain = (s) => Object.keys(s).every((k) => k === 'id' || k === 'n');
  function fits(s) {
    if (waiting().length) return false;
    const S = INV().slots, mx = H.max(s.id); let room = 0;
    for (let i = 0; i < S.length; i++) { const q = S[i]; if (!q) { if (!isPlain(s)) return true; room += mx; } else if (isPlain(s) && q.id === s.id) room += Math.max(0, mx - q.n); }
    return isPlain(s) && room >= s.n;
  }
  /* puts as much as fits into the slots, returns what is left over (or null) */
  function put(s) {
    if (!H.def(s.id)) return s;
    const S = INV().slots, mx = H.max(s.id);
    if (!isPlain(s)) { const i = S.indexOf(null); const j = i >= 0 ? i : S.findIndex((q) => !q); if (j < 0) return s; S[j] = Object.assign({}, s); return null; }
    let n = s.n;
    for (let i = 0; i < S.length && n > 0; i++) { const q = S[i]; if (q && q.id === s.id && q.n < mx) { const k = Math.min(n, mx - q.n); q.n += k; n -= k; } }
    for (let i = 0; i < S.length && n > 0; i++) if (!S[i]) { const k = Math.min(n, mx); S[i] = { id: s.id, n: k }; n -= k; }
    return n > 0 ? { id: s.id, n } : null;
  }
  function stow(s) { const left = put(s); if (left) waiting().push(left); }
  function save() { const ok = H.saveNow(); H.redraw(); return ok; }
  /* a safe copy of a stack that came over the net */
  function clean(s) {
    if (!s || typeof s !== 'object' || typeof s.id !== 'string' || s.id.length > 40 || !Number.isInteger(s.n) || s.n < 1 || s.n > 999) return null;
    const o = {}; for (const k of Object.keys(s).slice(0, 8)) { const v = s[k]; if (k !== '__proto__' && (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean')) o[k] = v; }
    return o;
  }
  const newId = () => N.me.slice(0, 2) + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
  /* takes n from slot i into a journal entry; returns the stack */
  function lift(i, n) {
    const S = INV().slots, q = S[i]; if (!q || !giveable(q.id)) return null;
    n = Math.max(1, Math.min(q.n, n | 0 || 1));
    if (Object.keys(q).length > 8 || Object.values(q).some((v) => v !== null && typeof v === 'object')) return null; /* would not survive the trip whole */
    if (!isPlain(q)) n = q.n;
    const s = clean(Object.assign({}, q, { n })); if (!s || JSON.stringify(s).length > 160) return null;
    if (n >= q.n) S[i] = null; else q.n -= n;
    return s;
  }
  const label = (s) => (s.n > 1 ? s.n + ' x ' : '') + H.name(s.id);

  /* ---------- can we do this now ---------- */
  const free = () => N.safe() && !N.busy() && ONL.started();
  function close(name) {
    const r = N.avatar(name);
    return !!r && !r.v && !P.driving && Math.hypot(r.x - P.x, r.z - P.z) < NEAR && Math.abs(r.y - P.y) < 4;
  }

  /* ---------- giving ---------- */
  const offerAt = {}, sentAt = {};
  function give(to, i, n) {
    if (!free()) return false;
    if (!close(to)) { N.toast('Get closer to ' + N.nice(to) + ' first.'); return false; }
    for (const k in outs()) if (outs()[k].st === 'offer') { N.toast('One gift at a time.'); return false; }
    const s = lift(i, n); if (!s) { N.toast('That one stays with you.'); return false; }
    const id = newId(); outs()[id] = { to, s, st: 'offer' };
    if (!save()) { delete outs()[id]; stow(s); H.redraw(); N.toast('Could not save, so nothing was given.'); return false; }
    offerAt[id] = performance.now(); busyWork = true;
    N.send('it_offer', { id, s }, to);
    return id;
  }
  function takeBack(id, why) {
    const e = outs()[id]; if (!e || e.st !== 'offer') return;
    delete outs()[id]; delete offerAt[id]; stow(e.s); save();
    if (why) N.toast(why + ' You keep ' + label(e.s) + '.');
  }
  function commit(id) { const e = outs()[id]; if (!e) return; sentAt[id] = performance.now(); N.send('it_commit', { id, s: e.s }, e.to); }

  /* test aid: kinds listed here are ignored when they arrive, as if the relay had lost them */
  const lose = {};
  const on = (kind, f) => N.on(kind, (d, from) => { if (lose[kind] || !d || typeof d.id !== 'string' && kind !== 'it_drops') return; f(d, from); });

  on('it_offer', (d, from) => {
    const s = clean(d.s);
    let why = '';
    if (!s || !giveable(s.id)) why = 'cannot';
    else if (!free()) why = 'busy';
    else if (!fits(s)) why = 'full';
    if (why) N.send('it_no', { id: d.id, why }, from);
    else N.send('it_ready', { id: d.id }, from); /* nothing is added here: only it_commit does that */
  });
  on('it_ready', (d, from) => {
    const e = outs()[d.id]; if (!e || e.to !== from) return;
    if (e.st === 'offer') {
      e.st = 'sent';
      if (!save()) { e.st = 'offer'; return; }
      delete offerAt[d.id];
      N.toast('You gave ' + N.nice(from) + ' ' + label(e.s) + '.');
    }
    commit(d.id);
  });
  on('it_no', (d, from) => {
    const e = outs()[d.id]; if (!e || e.to !== from) return;
    takeBack(d.id, d.why === 'full' ? N.nice(from) + '\'s pockets are full.' : d.why === 'busy' ? N.nice(from) + ' is busy.' : N.nice(from) + ' cannot take that.');
  });
  on('it_commit', (d, from) => {
    const key = from + ':' + d.id;
    if (seen().includes(key)) { N.send('it_done', { id: d.id }, from); return; }
    const s = clean(d.s); if (!s) return;
    const before = JSON.stringify([INV().slots, waiting()]);
    stow(s); seen().push(key); if (seen().length > 300) seen().splice(0, seen().length - 300);
    if (!H.saveNow()) { const b = JSON.parse(before); INV().slots.splice(0, INV().slots.length, ...b[0]); INV().playIn = b[1]; seen().pop(); H.redraw(); return; }
    H.redraw(); busyWork = true;
    N.send('it_done', { id: d.id }, from);
    N.toast('From ' + N.nice(from) + ': ' + label(s) + (waiting().length ? ' (waits until you have room)' : ''));
    removeView(from + ':' + d.id);
  });
  on('it_done', (d, from) => {
    const e = outs()[d.id]; if (!e || e.to !== from || e.st !== 'sent') return;
    delete outs()[d.id]; delete sentAt[d.id]; save();
  });

  /* ---------- the ground ---------- */
  const view = [];  /* everything visible on the ground: {key, owner, id, item, n, x, y, z, mesh} */
  const boxGeo = new THREE.BoxGeometry(.36, .36, .36), mats = new Map();
  function matFor(item) {
    let m = mats.get(item); if (m) return m;
    const c = document.createElement('canvas'); c.width = c.height = 20;
    const g = c.getContext('2d'); g.fillStyle = '#6e4a26'; g.fillRect(0, 0, 20, 20); g.fillStyle = '#d9b97a'; g.fillRect(1, 1, 18, 18); g.imageSmoothingEnabled = false;
    try { g.drawImage(H.icon(item), 2, 2, 16, 16); } catch (_) {}
    const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
    m = new THREE.MeshLambertMaterial({ map: t }); mats.set(item, m); return m;
  }
  function removeView(key) { for (let i = view.length - 1; i >= 0; i--) if (view[i].key === key) { scene.remove(view[i].mesh); view.splice(i, 1); } }
  function addView(owner, id, item, n, x, y, z) {
    const key = owner + ':' + id;
    for (const v of view) if (v.key === key) return;
    const mesh = new THREE.Mesh(boxGeo, matFor(item)); mesh.position.set(x, y + .22, z); mesh.rotation.y = x * 3.1;
    mesh.userData.noLOD = true; mesh.userData.keep = true; scene.add(mesh);
    view.push({ key, owner, id, item, n, x, y, z, mesh });
  }
  function myViews() { for (const id in drops()) { const e = drops()[id]; if (H.def(e.s.id)) addView(N.me, id, e.s.id, e.s.n, e.x, e.y, e.z); } }
  let listT = 0;
  function sendList(to) {
    listT = performance.now(); myViews();
    const l = []; for (const id in drops()) { const e = drops()[id]; l.push([id, e.s.id, e.s.n, e.x, e.y, e.z]); }
    N.send('it_drops', { l }, to);
  }
  /* where a dropped thing lands: a step ahead, ON the ground there (never inside a raised bank of snow). If the ground ahead is far off
     (wall, roof, ledge, indoors) it lands at your own feet instead. */
  function landing() {
    const x = P.x - Math.sin(P.yaw) * 1.2, z = P.z - Math.cos(P.yaw) * 1.2;
    try { const y = W.__PHYS.spawnY(x, z); if (Number.isFinite(y) && Math.abs(y - P.y) <= 1.3) return { x, y, z }; } catch (_) {}
    return { x: P.x, y: P.y, z: P.z };
  }
  function drop(i, n) {
    if (!free()) return false;
    if (P.driving || P.fly || P.glide) { N.toast('Stand on the ground first.'); return false; }
    if (Object.keys(drops()).length >= MAX_DROPS) { N.toast('You already have ' + MAX_DROPS + ' things on the ground.'); return false; }
    const s = lift(i, n); if (!s) { N.toast('That one stays with you.'); return false; }
    const r = (v) => Math.round(v * 10) / 10;
    const at = landing();
    const id = newId(); drops()[id] = { s, x: r(at.x), y: r(at.y), z: r(at.z) };
    if (!save()) { delete drops()[id]; stow(s); H.redraw(); return false; }
    busyWork = true; myViews(); sendList();
    N.toast('You put down ' + label(s) + '.');
    return id;
  }
  function pickUp(v) {
    if (!free()) return false;
    if (v.owner === N.me) {
      const e = drops()[v.id]; if (!e) { removeView(v.key); return false; }
      if (!fits(e.s)) { N.toast('Your pockets are full.'); return false; }
      delete drops()[v.id]; stow(e.s); save(); removeView(v.key); sendList();
      N.toast('You picked up ' + label(e.s) + '.');
      return true;
    }
    if (!fits({ id: v.item, n: v.n })) { N.toast('Your pockets are full.'); return false; }
    N.send('it_take', { id: v.id }, v.owner);
    return true;
  }
  on('it_take', (d, from) => {
    const e = drops()[d.id];
    if (e) {
      outs()[d.id] = { to: from, s: e.s, st: 'sent' }; delete drops()[d.id];
      if (!save()) { drops()[d.id] = e; delete outs()[d.id]; return; }
      busyWork = true; removeView(N.me + ':' + d.id); sendList();
      if (N.safe()) N.toast(N.nice(from) + ' picked up ' + label(e.s) + '.');
      commit(d.id);
    } else if (outs()[d.id] && outs()[d.id].to === from) commit(d.id);
    else N.send('it_gone', { id: d.id }, from);
  });
  on('it_gone', (d, from) => { removeView(from + ':' + d.id); N.toast('It is gone.'); });
  on('it_drops', (d, from) => {
    if (!Array.isArray(d.l)) return;
    const keep = new Set();
    for (const a of d.l.slice(0, MAX_DROPS)) {
      if (!Array.isArray(a) || typeof a[0] !== 'string' || !H.def(a[1]) || ![a[2], a[3], a[4], a[5]].every(Number.isFinite)) continue;
      keep.add(from + ':' + a[0]); addView(from, a[0], a[1], a[2], a[3], a[4], a[5]);
    }
    for (let i = view.length - 1; i >= 0; i--) if (view[i].owner === from && !keep.has(view[i].key)) removeView(view[i].key);
  });
  N.onLeave((name) => {
    for (const id in outs()) { const e = outs()[id]; if (e.st === 'offer' && (name === '*' || e.to === name)) takeBack(id, 'The connection was lost.'); }
    for (let i = view.length - 1; i >= 0; i--) if (view[i].owner !== N.me && (name === '*' || view[i].owner === name)) removeView(view[i].key);
  });

  /* ---------- screen: the item list and the pick-up prompt ---------- */
  const css = document.createElement('style');
  css.textContent = '#plItems{position:fixed;inset:0;z-index:8;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45);color:#fff;font:13px var(--label,monospace)}#plItems[hidden],#plPick[hidden],body.film #plItems,body.film #plPick{display:none}' +
    '#plItems .p{background:rgba(0,0,0,.9);border:3px solid #000;padding:10px;width:min(380px,calc(100vw - 24px));max-height:min(70vh,480px);overflow:auto}#plItems .h{color:#ffd23f;margin-bottom:8px}' +
    '#plItems .r{display:flex;align-items:center;gap:8px;margin:4px 0}#plItems .r span{flex:1}#plItems canvas{width:28px;height:28px;image-rendering:pixelated}' +
    '#plItems button,#plPick{font:11px var(--label,monospace);background:rgba(60,60,60,.9);color:#fff;border:3px solid #000;padding:6px 10px;cursor:pointer}#plItems button:hover{background:rgba(110,110,110,.95)}' +
    '#plPick{position:fixed;z-index:5;left:50%;top:calc(50% + 62px);transform:translateX(-50%);text-align:center;line-height:1.5;max-width:90vw}';
  document.head.appendChild(css);
  const el = (t, txt) => { const e = document.createElement(t); if (txt) e.textContent = txt; if (t === 'button') e.type = 'button'; return e; };
  const box = el('div'); box.id = 'plItems'; box.className = 'bxOv'; box.hidden = true; /* bxOv: the controller can walk through it */
  const panel = el('div'); panel.className = 'p'; box.appendChild(panel);
  const tip = el('button'); tip.id = 'plPick'; tip.hidden = true;
  document.body.append(box, tip);
  let regd = false;
  function hudReg() { const L = W.__HUDLAYOUT; if (regd || !L || !L.register) return; regd = true; L.register(tip, { priority: 55, anchor: 'bottom' }); L.register(panel, { priority: 95 }); }
  function shut() { box.hidden = true; }
  function open(to) { /* to = a friend's name: give. null: put on the ground. */
    if (!free()) return false;
    hudReg(); panel.textContent = '';
    const h = el('div', to ? 'Give to ' + N.nice(to) : 'Put on the ground'); h.className = 'h'; panel.appendChild(h);
    let any = false;
    INV().slots.forEach((s, i) => {
      if (!s || !giveable(s.id)) return; any = true;
      const r = el('div'); r.className = 'r';
      const c = el('canvas'); c.width = c.height = 16; try { c.getContext('2d').drawImage(H.icon(s.id), 0, 0); } catch (_) {}
      r.append(c, el('span', label(s)));
      const go = (n) => { const cur = INV().slots[i]; shut(); if (cur !== s) return; if (to) give(to, i, n); else drop(i, n); };
      if (s.n > 1 && isPlain(s)) { const one = el('button', '1'); one.onclick = () => go(1); r.appendChild(one); }
      const all = el('button', s.n > 1 ? 'ALL' : to ? 'GIVE' : 'DROP'); all.onclick = () => go(s.n); r.appendChild(all);
      panel.appendChild(r);
    });
    if (!any) panel.appendChild(el('div', 'Nothing you can part with. Story things stay with you.'));
    const x = el('button', 'CLOSE'); x.onclick = shut; panel.appendChild(x);
    box.hidden = false;
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) {}
    return true;
  }
  box.addEventListener('click', (e) => { if (e.target === box) shut(); });
  N.action('itgive', 'GIVE ITEM', (n) => open(n), (n) => close(n));
  N.action('itdrop', 'DROP ITEM', () => open(null), () => !P.driving);

  let near = null;
  tip.onclick = () => { if (near) pickUp(near); };
  addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && !box.hidden) { e.stopImmediatePropagation(); shut(); return; }
    if (e.code !== 'KeyG' || e.repeat || !near || tip.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    const tg = (document.activeElement && document.activeElement.tagName) || ''; if (/INPUT|TEXTAREA|SELECT/.test(tg)) return;
    e.stopImmediatePropagation(); e.preventDefault(); pickUp(near);
  }, true);

  function showNear() {
    let best = null, bd = 1.9 * 1.9;
    if (view.length && !P.driving && free() && box.hidden) for (let i = 0; i < view.length; i++) {
      const v = view[i], dx = v.x - P.x, dz = v.z - P.z, d = dx * dx + dz * dz;
      if (d < bd && Math.abs(v.y - P.y) < 2.5) { bd = d; best = v; }
    }
    if (best !== near) {
      near = best;
      if (best) { hudReg(); tip.textContent = (ONL.touch ? 'Tap here' : (W.__KEYS ? W.__KEYS.how('interact').replace(/^p/, 'P') : 'Press G')) + ' to pick up ' + label({ id: best.item, n: best.n }) + (best.owner === N.me ? '' : ' (from ' + N.nice(best.owner) + ')'); }
      tip.hidden = !best;
    }
  }

  /* ---------- the slow clock: timeouts, repeats, the ground list. Does nothing when nothing is going on. ---------- */
  let busyWork = true, acc = 0;
  function tick() {
    const now = performance.now(); let again = false;
    const O = outs();
    let others = null;
    for (const id in O) {
      const e = O[id]; again = true;
      if (e.st === 'offer') { if (now - (offerAt[id] || 0) > OFFER_MS) takeBack(id, 'No answer.'); }
      else if (now - (sentAt[id] || 0) > RESEND_MS) { others = others || N.others(); if (others.includes(e.to)) commit(id); }
    }
    const w = waiting();
    if (w.length) {
      again = true; let moved = false;
      for (let i = w.length - 1; i >= 0; i--) { const left = put(w[i]); if (left === w[i]) continue; moved = true; if (left) w[i] = left; else w.splice(i, 1); }
      if (moved) save();
    }
    let have = false; for (const id in drops()) { have = true; break; }
    if (have) { again = true; if (now - listT > LIST_MS) { others = others || N.others(); if (others.length) sendList(); } }
    busyWork = again;
  }
  N.onFrame((dt) => {
    if (!busyWork && !view.length && box.hidden && tip.hidden) return;
    for (let i = 0; i < view.length; i++) view[i].mesh.rotation.y += dt * .8;
    acc += dt; if (acc < .2) return; acc = 0;
    if (!box.hidden && !free()) shut();
    showNear();
    if (busyWork) tick();
  });

  /* after a reload: offers that never got an answer come back; things on the ground are shown again */
  (function recover() {
    const O = outs(); let ch = false;
    for (const id in O) if (O[id].st === 'offer') { stow(O[id].s); delete O[id]; ch = true; }
    if (ch) save();
    myViews();
  })();

  /* test hooks */
  W.__PLAY_ITEMS = {
    give, drop, open, shut, lose, giveable,
    take: (id) => { const v = view.find((q) => q.id === id); return v ? pickUp(v) : false; },
    slots: () => INV().slots.map((s) => (s ? Object.assign({}, s) : null)),
    count: (id) => INV().slots.reduce((a, s) => a + (s && s.id === id ? s.n : 0), 0),
    set: (i, s) => { INV().slots[i] = s; save(); },
    clear: () => { const I = INV(); I.slots.fill(null); I.playOut = {}; I.playDrop = {}; I.playIn = []; for (let i = view.length - 1; i >= 0; i--) if (view[i].owner === N.me) removeView(view[i].key); save(); sendList(); },
    state: () => ({ out: Object.assign({}, outs()), drop: Object.assign({}, drops()), wait: waiting().slice(), view: view.map((v) => ({ owner: v.owner, id: v.id, item: v.item, n: v.n, x: v.x, z: v.z })), near: near && near.id }),
  };
}
