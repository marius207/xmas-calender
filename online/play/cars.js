/* Playing together: you SEE the vehicle your friend is driving (cars, mopeds, off-roaders, police car, Night Wing, kick-sled, akebrett / skis / skates).
   Needs the hook window.__PLAYCARS (build/patches/apply_play_cars_01.py). Without it nothing changes: friends stay name tags.
   Sender: only while driving, 8 messages a second when moving, about 2 when parked. Receiver: at most 2 vehicles, 0.22 s behind, interpolated.
   Nothing is allocated per frame (only when a message is sent or a vehicle is first built). */
export default function init(N, ONL) {
  const W = window, THREE = ONL.THREE, P = ONL.P, scene = ONL.scene;
  const DELAY = 220, SLOTS = 10, GA = ['wings', 'rocket', 'plough', 'armour', 'lights', 'chains'];
  const OPEN = { atv: 1, six: 1, moped: 1 };
  const H = () => W.__PLAYCARS;

  /* ---------- sending ---------- */
  let sendT = 0, was = false, lastCar = null, desc = null, descT = 0, lx = 1e9, ly = 0, lz = 0, lqy = 0, idleT = 0;
  function paintOf(c) {
    if (c.kind === 'police') return -1;
    const u = c.m.userData; const k = u.c3col || u.v4col; if (k) return k.getHex();
    for (const o of c.m.children) if (o.isMesh && !(o.userData && o.userData.ga) && o.material && o.material.color) return o.material.color.getHex();
    return 0x888888;
  }
  function describe(c) {
    if (c.ws) return { s: 'ws', w: String(c.ws) };
    if (c.sled) return { s: 'spark' };
    const d = { s: 'car', k: String(c.kind || 'sedan'), c: paintOf(c) };
    if (c.gu) { let m = 0; for (let i = 0; i < GA.length; i++) if (c.gu[GA[i]]) m |= 1 << i; if (m) d.u = m; }
    if (c.m.userData.rtStripe) d.st = 1;
    return d;
  }
  function airborne(c) {
    if (c.ga && c.ga.air) return 1;
    const nw = c.m.userData.nw; const w = nw && nw.wings && nw.wings.children[0];
    return w && w.scale.x > .5 ? 1 : 0;
  }
  const r2 = (v) => Math.round(v * 100) / 100, r4 = (v) => Math.round(v * 1e4) / 1e4;
  function sendStep(dt) {
    const c = P.driving;
    if (!c || !c.m) {
      if (was) { was = false; lastCar = null; N.send('car', { off: 1 }); }
      return;
    }
    sendT += dt; descT += dt; idleT += dt;
    if (sendT < .12) return;
    sendT = 0;
    if (!N.others().length) return;
    if (c !== lastCar || descT > 2) { lastCar = c; desc = describe(c); descT = 0; idleT = 9; }
    const m = c.m, p = m.position, q = m.quaternion;
    const near = Math.abs(p.x - c.x) < 5 && Math.abs(p.z - c.z) < 5;
    const x = near ? p.x : c.x, y = near ? p.y : c.y, z = near ? p.z : c.z;
    if (idleT < .6 && Math.abs(x - lx) + Math.abs(y - ly) + Math.abs(z - lz) < .03 && Math.abs(q.y - lqy) < .005) return;
    idleT = 0; lx = x; ly = y; lz = z; lqy = q.y; was = true;
    const msg = { t: Math.round(performance.now()), p: [r2(x), r2(y), r2(z)], q: [r4(q.x), r4(q.y), r4(q.z), r4(q.w)], d: desc, a: airborne(c) };
    if (c.ga && c.ga.bt > 0) msg.b = 1; /* rocket boosters burning: friends see the flames */
    N.send('car', msg);
  }

  /* ---------- building the friend's vehicle (once per look) ---------- */
  const ray = new THREE.Raycaster(), from = new THREE.Vector3(), dir = new THREE.Vector3(), nrm = new THREE.Vector3(), nm = new THREE.Matrix3();
  function shirtOf(av) { try { return av.hip.children[0].material.color.getHex(); } catch (_) { return 0x548bd1; } }
  function headOf(av) { const h = av.neck.clone(true); h.rotation.set(0, 0, 0); h.position.set(0, 0, 0); return h; }
  /* a closed car has a solid cabin, so the driver is a flat relief of the friend's own head sitting in the window glass */
  function windowHead(g, av, ox, oy, oz, dx, dz) {
    from.set(ox, oy, oz); dir.set(dx, 0, dz); ray.set(from, dir);
    const hit = ray.intersectObject(g, true)[0];
    if (!hit || !hit.face) return null;
    nrm.copy(hit.face.normal).applyMatrix3(nm.getNormalMatrix(hit.object.matrixWorld)).normalize();
    /* bare head only (first child of the neck): a hat added by the clothes system would poke up through the roof */
    const holder = new THREE.Group(), h = new THREE.Group(), s = .85;
    h.add(av.neck.children[0] ? av.neck.children[0].clone(true) : headOf(av));
    h.position.y = -.24; holder.add(h);
    holder.scale.set(s, s, .16);
    holder.position.copy(hit.point).addScaledVector(nrm, .03);
    holder.rotation.set(-Math.asin(Math.max(-1, Math.min(1, nrm.y))), Math.atan2(nrm.x, nrm.z), 0, 'YXZ'); /* never upside down */
    return holder;
  }
  function addWindowDriver(g, av, kind) {
    const spec = H().spec(kind); let glass = null;
    if (spec) for (const q of spec) if (q[6] === 0x1c2a38) { glass = q; break; }
    if (!glass) glass = kind === 'nightwing' ? [1.5, .5, 2.0, 0, 1.25, .6] : [1.66, .6, 2.0, 0, 1.38, .15];
    const y = glass[4], front = glass[5] - glass[2] / 2, x = -.42; /* the wheel is on the left; the nose points to -z */
    g.updateMatrixWorld(true);
    const made = [windowHead(g, av, x, y, -9, 0, 1), windowHead(g, av, -6, y, front + .55, 1, 0)];
    let n = 0; for (const h of made) if (h) { g.add(h); n++; }
    return n;
  }
  function addOpenDriver(g, av) {
    const rd = g.userData.rider; if (!rd) return 0;
    const shirt = shirtOf(av); let headAt = null;
    rd.visible = true;
    for (const o of rd.children) {
      if (!o.isMesh) continue;
      const hex = o.material.color.getHex();
      if (hex === 0x2a5aa8) o.material.color.setHex(shirt);
      else if (hex === 0xd8a98a) { headAt = o.position; o.visible = false; }
      else if (hex === 0xc8102e) o.visible = false;
    }
    if (!headAt) return 1;
    const h = headOf(av); h.scale.setScalar(.85); h.rotation.y = Math.PI; h.position.set(headAt.x, headAt.y - .2, headAt.z); rd.add(h);
    return 1;
  }
  function build(d, av) {
    const hk = H(); if (!hk) return null;
    let g = null, driver = 0;
    if (d.s === 'spark') {
      if (!hk.spark) return null;
      g = hk.spark(shirtOf(av), 0xc8102e);
      const rd = g.userData.rider; if (rd) { const h = headOf(av); h.scale.setScalar(.85); h.rotation.y = Math.PI; h.position.set(0, 1.42, -.08); rd.add(h); driver = 1; }
    } else if (d.s === 'ws') {
      if (!hk.ws || !/^(sled|ski|skate)$/.test(d.w)) return null;
      g = hk.ws(d.w); if (!g) return null; driver = 1;
    } else {
      const kind = String(d.k);
      if (!/^[a-z0-9_]{1,16}$/.test(kind) || kind in {}) return null; /* never trust a remote client */
      if (kind === 'police') g = hk.police();
      else g = hk.make(Number.isInteger(d.c) && d.c >= 0 && d.c <= 0xffffff ? d.c : 0x888888, kind);
      if (!g) return null;
      const drop = []; g.traverse((o) => { if (o.isLight) drop.push(o); }); for (const l of drop) l.parent.remove(l); /* a new light would recompile every shader */
      const nw = g.userData.nw; if (nw && nw.flames) for (const f of nw.flames) f.visible = false;
      if (kind === 'nightwing' && d.c >= 0 && d.c !== 0x888888 && d.c !== 0x0d0e12) { /* Gullvingen: repaint the dark body */
        g.traverse((o) => { if (o.isMesh && o.material.color && o.material.color.getHex() === 0x0d0e12) o.material.color.setHex(d.c); });
      }
      driver = OPEN[kind] ? addOpenDriver(g, av) : addWindowDriver(g, av, kind);
      if (d.st) { const w = new THREE.MeshLambertMaterial({ color: 0xf4f4f4 }); for (const s of [[.32, .03, 2.2, .89, -1.1], [.32, .03, 1.1, .89, 1.75], [.3, .03, 1.5, 1.375, .4]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(s[0], s[1], s[2]), w); b.position.set(0, s[3], s[4]); g.add(b); } }
      if (d.u && W.__GARAGE && W.__GARAGE.refresh) {
        const up = {}; for (let i = 0; i < GA.length; i++) if (d.u & (1 << i)) up[GA[i]] = 1;
        const fake = { m: g, kind, gu: up }; try { W.__GARAGE.refresh(fake); g.userData.gup = fake.gup || null; } catch (_) {}
      }
    }
    g.userData.noLOD = true; g.userData.keep = true; g.userData.devId = undefined;
    if (ONL.touch) g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    g.position.set(0, 0, 0); g.quaternion.set(0, 0, 0, 1); g.visible = true; g.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(g);
    g.userData.top = isFinite(bb.max.y) ? Math.min(3.4, Math.max(1.4, bb.max.y)) : 2;
    g.userData.driver = driver;
    g.visible = false; scene.add(g);
    return g;
  }

  /* ---------- the friends' vehicles ---------- */
  const R = {};          /* name -> record, never more than 2 */
  const list = [];       /* same records, for the frame loop */
  const cache = new Map(); /* name + look -> group */
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  function rec(name) {
    if (R[name]) return R[name];
    if (list.length >= 2) return null;
    const buf = []; for (let i = 0; i < SLOTS; i++) buf.push({ t: 0, x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 });
    const r = { name, buf, n: 0, head: -1, off: 0, got: 0, key: '', g: null, d: null, a: 0, shown: false };
    R[name] = r; list.push(r); return r;
  }
  function hide(r) { if (r.g) r.g.visible = false; r.shown = false; r.n = 0; r.head = -1; }
  function setLook(r, d, av) {
    const key = r.name + '|' + d.s + '|' + (d.k || d.w || '') + '|' + (d.c || 0) + '|' + (d.u || 0) + '|' + (d.st || 0);
    if (key === r.key) return;
    let g = cache.get(key);
    if (g === undefined) {
      try { g = build(d, av); } catch (e) { console.warn('play cars build', e); g = null; }
      if (g === null && !H()) return;
      if (cache.size >= 8) { const k0 = cache.keys().next().value; const old = cache.get(k0); if (old) scene.remove(old); cache.delete(k0); for (const q of list) if (q.key === k0) { q.key = ''; q.g = null; } }
      cache.set(key, g);
    }
    if (r.g && r.g !== g) r.g.visible = false;
    if (g && g.parent !== scene) scene.add(g);
    r.key = key; r.g = g; r.d = d;
  }
  N.on('car', (m, from_) => {
    if (!m) return;
    if (m.off) { const r = R[from_]; if (r) hide(r); return; }
    const av = N.avatar(from_); if (!av || !m.d || !Array.isArray(m.p) || !Array.isArray(m.q)) return;
    if (![m.t, m.p[0], m.p[1], m.p[2], m.q[0], m.q[1], m.q[2], m.q[3]].every(Number.isFinite)) return;
    const r = rec(from_); if (!r) return;
    const now = performance.now();
    if (now - r.got > 3000) { r.n = 0; r.head = -1; }
    const off = now - m.t;
    if (!r.n || Math.abs(off - r.off) > 4000) { r.off = off; r.n = 0; r.head = -1; } else r.off = Math.min(off, r.off + 2);
    if (r.n && m.t <= r.buf[r.head].t) return;
    r.head = (r.head + 1) % SLOTS; if (r.n < SLOTS) r.n++;
    const s = r.buf[r.head];
    s.t = m.t; s.x = m.p[0]; s.y = m.p[1]; s.z = m.p[2]; s.qx = m.q[0]; s.qy = m.q[1]; s.qz = m.q[2]; s.qw = m.q[3];
    r.got = now; r.a = m.a | 0; r.b = m.b === 1;
    if (!ONL.started()) return;
    setLook(r, m.d, av);
  });
  N.onLeave((name) => {
    for (let i = list.length - 1; i >= 0; i--) {
      const r = list[i]; if (name !== '*' && r.name !== name) continue;
      hide(r); delete R[r.name]; list.splice(i, 1);
      for (const [k, g] of cache) if (k.startsWith(r.name + '|')) { if (g) scene.remove(g); cache.delete(k); } /* geometry is shared with the game: never disposed */
    }
  });

  function wheels(g, ds) {
    const u = g.userData, d = u.c3 || u.v4; if (!d || !d.W) return;
    for (let i = 0; i < d.W.length; i++) { const w = d.W[i]; w.me.rotation.x = (w.me.rotation.x - ds / (w.r || .4)) % (Math.PI * 2); }
  }
  function wings(g, open) {
    const u = g.userData;
    if (u.nw && u.nw.wings) { const a = u.nw.wings.children; for (let i = 0; i < a.length; i++) a[i].scale.x = open ? 1 : .02; }
    const gw = u.gup && u.gup.userData.wings; if (gw) for (let i = 0; i < gw.length; i++) gw[i].scale.x = open ? 1 : .12;
  }
  function place(r, now) {
    const g = r.g, av = N.avatar(r.name);
    if (!g || !r.n || !av || now - r.got > 3500 || (!av.v && now - r.got > 1200)) { if (r.shown) hide(r); return; }
    const t = now - r.off - DELAY, B = r.buf;
    let bi = r.head, ai = r.head;
    for (let k = 1; k < r.n; k++) { ai = (r.head - k + SLOTS) % SLOTS; if (B[ai].t <= t) break; bi = ai; }
    const a = B[ai], b = B[bi]; /* past the newest sample: these are the last two, so it carries on a little */
    let f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1;
    const fmax = b.t > a.t ? 1 + Math.min(250, b.t - a.t) / (b.t - a.t) : 1;
    f = f < 0 ? 0 : f > fmax ? fmax : f;
    if (Math.abs(b.x - a.x) + Math.abs(b.z - a.z) > 40 || b.t - a.t > 1500) f = 1;
    const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f, z = a.z + (b.z - a.z) * f;
    const dx = x - g.position.x, dz = z - g.position.z, ds = Math.sqrt(dx * dx + dz * dz);
    qa.set(a.qx, a.qy, a.qz, a.qw); qb.set(b.qx, b.qy, b.qz, b.qw);
    g.quaternion.slerpQuaternions(qa, qb, f > 1 ? 1 : f);
    g.position.set(x, y, z);
    if (r.shown && ds < 5) { const fx = -(2 * (g.quaternion.x * g.quaternion.z + g.quaternion.w * g.quaternion.y)), fz = -(1 - 2 * (g.quaternion.x * g.quaternion.x + g.quaternion.y * g.quaternion.y)); wheels(g, dx * fx + dz * fz < 0 ? -ds : ds); }
    wings(g, r.a);
    const fl = g.userData.gup && g.userData.gup.userData.flames; if (fl) for (let i = 0; i < fl.length; i++) { fl[i].visible = !!r.b; if (r.b) fl[i].scale.set(.24, .24, 2.2 + 1.6 * Math.random()); }
    g.visible = true; r.shown = true;
    if (av.tag) av.tag.position.set(x, y + g.userData.top + .35, z);
  }

  N.onFrame((dt) => {
    if (was || P.driving) sendStep(dt);
    if (!list.length) return;
    const now = performance.now();
    for (let i = 0; i < list.length; i++) place(list[i], now);
  });

  /* test hooks */
  W.__PLAY_CARS = {
    ready: () => !!H(),
    drive: (kind, col) => !!H().testDrive(kind, col),
    exit: () => H().testExit(),
    move: (dx, dz) => { const c = P.driving; if (!c) return null; c.x += dx; c.z += dz; c.m.position.set(c.x, c.y, c.z); return [c.x, c.y, c.z]; },
    mine: () => (P.driving ? Object.assign({ x: P.driving.x, y: P.driving.y, z: P.driving.z }, describe(P.driving)) : null),
    remote: (name) => { const r = R[name]; if (!r || !r.g) return null; let lights = 0; r.g.traverse((o) => { if (o.isLight) lights++; }); return { visible: r.shown && r.g.visible, kind: r.d.k || r.d.w || r.d.s, color: r.d.c, x: r.g.position.x, y: r.g.position.y, z: r.g.position.z, driver: r.g.userData.driver, lights, inScene: r.g.parent === scene }; },
    count: () => list.filter((r) => r.shown).length,
  };
}
