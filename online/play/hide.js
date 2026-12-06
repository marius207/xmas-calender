/* Hide and seek in the real town, 2 or 3 players. The seeker's screen is covered (and the seeker held still) while the others hide inside a
   circle around the spot where the game was started; getting close to a hider with nothing solid between catches them. Everybody seeks once.
   During the game the name tags are hidden and (patch apply_play_hide_01) friends are not shown on the big map. The inviting player is the referee.
   No rewards, no health, nobody is teleported. */
import { session, hud, hudOff, endScreen, elsewhere } from './mg.js';
export default function init(N, ONL) {
  const W = window, P = ONL.P, ME = N.me, nice = N.nice;
  const cfg = { count: 40, seek: 180, between: 7, radius: 90, catch: 1.8, out: 12 };
  let G = null;   /* {S, c:[x,z], r, ph, s(seeker), caught:[], left, sc:{}, order:[], got, sent, t} */
  let blind = null, bText, frozen = false, fx = 0, fy = 0, fz = 0, car = null, cx = 0, cz = 0, acc = 0, outT = 0, hintT = 0, hint = '';
  const dur = (ph) => (ph === 'count' ? G.cfg.count : ph === 'seek' ? G.cfg.seek : G.cfg.between);

  function cover(on) {
    if (on && !blind) {
      blind = document.createElement('div'); blind.id = 'mgBlind';
      blind.style.cssText = 'position:fixed;inset:0;z-index:99995;background:#04060d;color:#fff;display:flex;align-items:center;justify-content:center;text-align:center;font:22px/1.8 var(--label,monospace);white-space:pre-line;padding:20px';
      bText = blind.appendChild(document.createElement('div')); document.body.appendChild(blind);
      try { W.__HUDLAYOUT && W.__HUDLAYOUT.register(blind, { priority: 99 }); } catch (_) {}
    }
    if (blind) { const d = on ? 'flex' : 'none'; if (blind.style.display !== d) blind.style.display = d; }
    if (on && !frozen) { frozen = true; fx = P.x; fy = P.y; fz = P.z; try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) {} }
    if (!on) { frozen = false; car = null; }
  }
  /* while covered: no map, bag, search or walking keys. Chat (Enter), invite answers and leaving still work. */
  addEventListener('keydown', (e) => {
    if (!frozen || /INPUT|TEXTAREA|SELECT/.test((document.activeElement && document.activeElement.tagName) || '')) return;
    if (/^(Enter|Escape|Backspace|KeyY|KeyN|F5)$/.test(e.code) || e.metaKey || e.ctrlKey) return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);

  /* hidering: the edge of the play area. Two small meshes (720 + 720 triangles), built when a game starts and thrown away when it ends. */
  const RING = 360, WALL = 2.6;
  let ring = null;
  function ringY(x, z) {   /* the surface you see there: road or verge, block top, or the water */
    const F = W.__PHYS, b = Math.round(F.Hm(x, z));
    if (F.typeAt(x, z) === 3) return b;
    const y = W.__gt ? W.__gt(x, z, b) : b;
    return isFinite(y) ? y : b;
  }
  function ringOn() {
    try {
      const C = W.__CINE; if (!G || !C || !C.scene || !W.__PHYS) return;
      const T = C.THREE, r = G.cfg.radius, cx = G.c[0], cz = G.c[1];
      if (!ring) {
        const mesh = (itemSize) => {
          const g = new T.BufferGeometry(), idx = [];
          g.setAttribute('position', new T.BufferAttribute(new Float32Array(RING * 12), 3));
          if (itemSize) g.setAttribute('color', new T.BufferAttribute(new Float32Array(RING * 16), 4));
          for (let i = 0; i < RING; i++) { const v = i * 4; idx.push(v, v + 1, v + 2, v + 2, v + 1, v + 3); }
          g.setIndex(idx);
          const m = new T.MeshBasicMaterial(itemSize ? { vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide } : { color: 0xffa200, side: T.DoubleSide });
          m.toneMapped = false;
          const o = new T.Mesh(g, m); o.userData.noHide = 1; return o;
        };
        ring = { line: mesh(0), wall: mesh(4), g: new T.Group() };
        const col = ring.wall.geometry.attributes.color.array, c = new T.Color(0xffb52e);
        for (let i = 0; i < RING * 4; i++) col.set([c.r, c.g, c.b, i % 4 < 2 ? .42 : 0], i * 4);   /* 0,1 = foot, 2,3 = top */
        ring.wall.renderOrder = 5; ring.g.userData.noHide = 1; ring.g.add(ring.line, ring.wall); C.scene.add(ring.g);
      }
      const lp = ring.line.geometry.attributes.position, wp = ring.wall.geometry.attributes.position, ys = [];
      for (let i = 0; i <= RING; i++) { const a = (i % RING) / RING * Math.PI * 2; ys.push(ringY(cx + Math.cos(a) * r, cz + Math.sin(a) * r)); }
      for (let i = 0; i < RING; i++) {
        const a = i / RING * Math.PI * 2, b = (i + 1) / RING * Math.PI * 2, y = Math.max(ys[i], ys[i + 1]);
        const ax = Math.cos(a), az = Math.sin(a), bx = Math.cos(b), bz = Math.sin(b), i0 = r - .35, i1 = r + .35, k = i * 12;
        lp.array.set([cx + ax * i0, y + .14, cz + az * i0, cx + bx * i0, y + .14, cz + bz * i0, cx + ax * i1, y + .14, cz + az * i1, cx + bx * i1, y + .14, cz + bz * i1], k);
        const lo = Math.min(ys[i], ys[i + 1]) - .3;
        wp.array.set([cx + ax * r, lo, cz + az * r, cx + bx * r, lo, cz + bz * r, cx + ax * r, y + WALL, cz + az * r, cx + bx * r, y + WALL, cz + bz * r], k);
      }
      for (const o of [ring.line, ring.wall]) { o.geometry.attributes.position.needsUpdate = true; o.geometry.computeBoundingSphere(); }
    } catch (e) { console.warn('hide ring', e); ringOff(); }
  }
  function ringOff() {
    if (!ring) return;
    try { if (ring.g.parent) ring.g.parent.remove(ring.g); for (const o of [ring.line, ring.wall]) { o.geometry.dispose(); o.material.dispose(); } } catch (_) {}
    ring = null;
  }
  /* /hidering */

  function clear() { ringOff(); cover(false); hudOff(); W.__PLAY_NOMAP = false; G = null; hint = ''; outT = 0; }
  const ses = session(N, 'hide', {
    prefix: 'hs', title: 'HIDE AND SEEK', button: 'HIDE AND SEEK', label: 'Hide and seek',
    canStart: () => (P.driving || P.glide || P.fly ? 'Stand on the ground first.' : elsewhere() ? 'You cannot start hide and seek from here.' : ''),
    setup(S) { return { c: [Math.round(P.x), Math.round(P.z)], cfg: Object.assign({}, cfg), order: S.players.slice() }; },
    onStart(S) {
      if (elsewhere()) return ses.quit('You cannot join hide and seek from here.');
      const x = S.extra || {};
      G = { S, c: x.c || [P.x, P.z], cfg: Object.assign({}, cfg, x.cfg), order: (x.order || S.players).slice(), r: 0, ph: 'wait', s: '', caught: [], left: 0, sc: {}, sent: 0, t: performance.now(), got: performance.now() };
      for (const n of S.players) G.sc[n] = 0;
      W.__PLAY_NOMAP = true;
      ringOn();
      N.toast('Hide and seek! Stay within ' + G.cfg.radius + ' m of the start spot.');
      if (S.host === ME) round(0);
    },
    onTick(S, t) {
      if (!G) return;
      /* never keep the screen covered over a death or a cutscene */
      if (G.ph === 'count' && G.s === ME && elsewhere()) return ses.quit('Hide and seek stopped: something else is happening.');
      if (S.host === ME) {
        G.left = dur(G.ph) - (t - G.t) / 1000;
        if (G.left <= 0) {
          if (G.ph === 'count') phase('seek');
          else if (G.ph === 'seek') over();
          else if (G.r + 1 < G.order.length) round(G.r + 1); else return finish();
        }
        if (!G) return;
        if (t - G.sent > 2000) push();
      } else {
        G.left = Math.max(0, G.left - .1);
        if (t - G.got > 20000) return ses.quit('Lost the referee. The game is over.');
      }
      draw();
    },
    onDrop(S, name) {
      if (!G) return;
      const i = G.order.indexOf(name); if (i >= 0) { G.order.splice(i, 1); if (i <= G.r) G.r--; }
      delete G.sc[name];
      if (S.host === ME && G.s === name) { G.s = ''; phase('between'); }
      else if (S.host === ME && G.ph === 'seek') allCaught();
    },
    onLate(S, name) { if (!G) return; G.order.push(name); G.sc[name] = 0; if (G.ph !== 'between') G.caught.push(name); push(); },
    onEnd() { clear(); },
  });

  /* ---------- referee ---------- */
  function push() { if (!G) return; G.sent = performance.now(); N.send('hs_st', { id: G.S.id, r: G.r, ph: G.ph, s: G.s, c: G.caught, left: Math.round(G.left * 10) / 10, sc: G.sc, order: G.order }); }
  function phase(ph) { G.ph = ph; G.t = performance.now(); G.left = dur(ph); entered(); push(); draw(); }
  function round(r) { G.r = r; G.s = G.order[r]; G.caught = []; phase('count'); }
  const hiders = () => G.order.filter((n) => n !== G.s);
  function over() {
    for (const n of hiders()) if (!G.caught.includes(n)) G.sc[n] = (G.sc[n] || 0) + 1;
    phase('between');
  }
  function allCaught() { if (hiders().every((n) => G.caught.includes(n))) over(); }
  function caught(v) {
    if (!G || G.ph !== 'seek' || v === G.s || !G.S.players.includes(v) || G.caught.includes(v)) return;
    G.caught.push(v); G.sc[G.s] = (G.sc[G.s] || 0) + 1; if (v === ME) N.toast('You have been found!'); else N.toast(nice(v) + ' has been found!');
    push(); allCaught();
  }
  function finish() { const sc = Object.assign({}, G.sc); N.send('hs_end', { id: G.S.id, sc }); result(sc); }
  function result(sc) {
    const rows = Object.keys(sc).sort((a, b) => sc[b] - sc[a]);
    const tie = rows.length > 1 && sc[rows[0]] === sc[rows[1]];
    const hosted = ses.s && ses.s.host === ME, friend = rows.find((n) => n !== ME);
    ses.end('', true);
    endScreen(tie ? 'IT IS A DRAW' : rows[0] === ME ? 'YOU WIN' : nice(rows[0]).toUpperCase() + ' WINS',
      ['1 point per catch, 1 point for staying hidden'].concat(rows.map((n) => (n === ME ? 'You' : nice(n)) + '  ' + sc[n])), hosted ? () => ses.ask(friend) : null);
    api.last = { sc };
  }

  /* ---------- everybody ---------- */
  function entered() { ringOn(); outT = 0; hint = ''; hintT = performance.now(); if (G.ph === 'count' && G.s !== ME) N.toast('Hide! ' + nice(G.s) + ' is counting.'); if (G.ph === 'seek') N.toast(G.s === ME ? 'Ready or not, here you come!' : nice(G.s) + ' is coming!'); }
  const mmss = (v) => { const l = Math.max(0, Math.ceil(v)); return Math.floor(l / 60) + ':' + ('0' + (l % 60)).slice(-2); };
  function draw() {
    if (!G) return;
    const seek = G.s === ME, board = G.order.map((n) => (n === ME ? 'You' : nice(n)) + ' ' + (G.sc[n] || 0)).join('   ');
    cover(seek && G.ph === 'count');
    if (seek && G.ph === 'count') { const t = 'YOU ARE SEEKING\nNo peeking!\n' + Math.max(0, Math.ceil(G.left)); if (bText.textContent !== t) bText.textContent = t; }
    let line;
    const d = Math.hypot(P.x - G.c[0], P.z - G.c[1]), far = d > G.cfg.radius;
    if (G.ph === 'count') line = seek ? 'Counting... ' + mmss(G.left) : 'Hide! ' + mmss(G.left) + '  ·  ' + nice(G.s) + ' seeks';
    else if (G.ph === 'seek') line = (seek ? 'Find them! ' : G.caught.includes(ME) ? 'You were found. ' : 'Stay hidden! ') + mmss(G.left) + '\nFound ' + G.caught.length + ' of ' + (G.order.length - 1) + (seek && hint ? '  ·  ' + hint : '');
    else if (G.ph === 'between') line = 'Round over\n' + board;
    else line = 'Starting...';
    if (far && (G.ph === 'seek' || G.ph === 'count')) line += '\nTOO FAR! Go back (' + Math.round(d - G.cfg.radius) + ' m outside)';
    hud('HIDE AND SEEK  ' + (G.r + 1) + '/' + G.order.length, line, () => ses.quit());
  }
  function clearLine(r) {   /* nothing solid between my chest and theirs */
    const F = W.__PHYS; if (!F || !F.blockSolid) return true;
    const ay = P.y + 1.2, dx = r.x - P.x, dy = r.y + 1 - ay, dz = r.z - P.z;
    for (let i = 1; i < 6; i++) { const k = i / 6; if (F.blockSolid(Math.floor(P.x + dx * k), Math.floor(ay + dy * k), Math.floor(P.z + dz * k))) return false; }
    return true;
  }
  N.onFrame((dt) => {
    if (!G) return;
    if (ring) ring.wall.material.opacity = .8 + .2 * Math.sin(performance.now() / 500);
    if (frozen) {
      const D = P.driving;   /* a seeker sitting in a car (or on a controller's throttle) stays parked */
      if (D) { if (car !== D) { car = D; cx = D.x; cz = D.z; } D.x = cx; D.z = cz; D.v = 0; if (D.m) { D.m.position.x = cx; D.m.position.z = cz; } P.x = cx; P.z = cz; }
      else { P.x = fx; P.y = fy; P.z = fz; }
      P.vx = P.vy = P.vz = 0;
    }
    const L = G.S.players;
    for (let i = 0; i < L.length; i++) { const r = L[i] === ME ? null : N.avatar(L[i]); if (r) { if (r.tag) r.tag.visible = false; if (r.em) r.em.visible = false; } }
    acc += dt; if (acc < .2) return; const step = acc; acc = 0;
    if (G.ph !== 'seek') return;
    if (G.s !== ME) {   /* a hider who stays outside the area counts as found */
      if (!G.caught.includes(ME) && Math.hypot(P.x - G.c[0], P.z - G.c[1]) > G.cfg.radius) { outT += step; if (outT > G.cfg.out) { outT = 0; if (G.S.host === ME) caught(ME); else N.send('hs_out', { id: G.S.id }, G.S.host); } } else outT = 0;
      return;
    }
    let near = 1e9;
    for (let i = 0; i < L.length; i++) {
      const n = L[i]; if (n === ME || G.caught.includes(n)) continue; const r = N.avatar(n); if (!r) continue;
      const d = Math.hypot(r.x - P.x, r.z - P.z); if (d < near) near = d;
      if (d < (r.v ? 3 : G.cfg.catch) && Math.abs(r.y - P.y) < 2 && clearLine(r)) { if (G.S.host === ME) caught(n); else N.send('hs_catch', { id: G.S.id, v: n }, G.S.host); if (!G) return; }
    }
    const t = performance.now();   /* second half: a rough distance now and then, so nobody searches forever */
    if (G.left < G.cfg.seek / 2 && near < 1e9 && t - hintT > 15000) { hintT = t; hint = 'someone is about ' + Math.max(5, Math.round(near / 5) * 5) + ' m away'; }
  });
  N.on('hs_st', (d, from) => {
    if (!ses.mine(d, from) || !G || from !== G.S.host) return;
    const changed = d.ph !== G.ph || d.r !== G.r;
    for (const v of d.c) if (!G.caught.includes(v)) N.toast(v === ME ? 'You have been found!' : nice(v) + ' has been found!');
    G.r = d.r; G.ph = d.ph; G.s = d.s; G.caught = d.c.slice(); G.left = d.left; G.sc = d.sc; G.order = d.order; G.got = performance.now();
    if (changed) entered(); draw();
  });
  N.on('hs_catch', (d, from) => { if (ses.mine(d, from) && G && G.S.host === ME && from === G.s) caught(d.v); });
  N.on('hs_out', (d, from) => { if (ses.mine(d, from) && G && G.S.host === ME) caught(from); });
  N.on('hs_end', (d, from) => { if (ses.mine(d, from) && G && from === G.S.host) result(d.sc); });
  const api = W.__PLAY_HIDE = {
    cfg, ring: () => (ring ? { on: !!ring.g.parent, tris: (ring.line.geometry.index.count + ring.wall.geometry.index.count) / 3, line: ring.line.geometry.attributes.position.array, wall: ring.wall } : null), last: null, ask: (n) => ses.ask(n), quit: () => ses.quit(),
    state: () => (G ? { on: true, ph: G.ph, r: G.r, seeker: G.s, caught: G.caught.slice(), sc: Object.assign({}, G.sc), covered: frozen, host: G.S.host, players: G.S.players.slice() } : { on: false, covered: frozen }),
  };
}
