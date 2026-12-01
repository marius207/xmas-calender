/* KVENT between friends, over the game's own online connection (no extra server, nothing to type).
   The card screen (build/kvent/prototype.html, an iframe on the same site) runs the ordinary relay code (RelayCore) on a per-player
   localStorage database: keys 'kvent.net.<Me>.m:<match id>' and 'kvent.net.<Me>.u:<Me>'. This file keeps the two players' copies of
   each match equal: a change made on one side is sent to the other (only the new moves when possible), confirmed with an 'ack', and
   everything is compared again whenever the two meet. So a move made while the friend is away arrives the next time you are both in the game.
   Nothing runs per frame; with no change there is no traffic.
   Messages (kind 'kvent'; base64 of JSON, so the hub's chunks stay under the server's size limit):
     {t:'hi', d:{id:digest}, r}   {t:'rec', m:record}   {t:'mv', id, at, moves}   {t:'ack', id, d:digest|null}      digest = [status, moves, hash] */

const NAMES = ['Marius', 'Chris', 'Martin'];
const ID = /^[a-z0-9_-]{4,40}$/i;
const MAX_MOVES = 2000;
const nice = (n) => String(n || '').charAt(0).toUpperCase() + String(n || '').slice(1).toLowerCase();
const prefix = (me) => 'kvent.net.' + me + '.';
const pack = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o))));
const unpack = (s) => { try { return JSON.parse(decodeURIComponent(escape(atob(s)))); } catch (_) { return null; } };
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const digest = (r) => [r.status, r.moves.length, hash((r.salt || '') + JSON.stringify(r.moves))];
const same = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

const moveOk = (a) => !!a && (a.p === 0 || a.p === 1) && typeof a.t === 'string' && a.t.length < 16;
const deckOk = (d) => !!d && typeof d.faction === 'string' && typeof d.leader === 'string' && Array.isArray(d.cards) && d.cards.length <= 80 && d.cards.every((x) => typeof x === 'string' && x.length < 24);
/* a record from the other side: only a match between exactly these two, and only well formed */
export function recordOk(r, me, friend) {
  return !!r && typeof r.id === 'string' && ID.test(r.id) && r.from !== r.to && (r.from === me || r.to === me) && (r.from === friend || r.to === friend)
    && (r.status === 'pending' || r.status === 'active' || r.status === 'declined') && deckOk(r.hostDeck) && (r.status !== 'active' || deckOk(r.guestDeck))
    && Array.isArray(r.moves) && r.moves.length <= MAX_MOVES && r.moves.every(moveOk);
}
/* join my copy and the sender's copy. Both sides reach the same result: the invited player decides accept/decline,
   a longer log wins, and if two logs ever differ the player whose move it was is right. */
export function mergeRecord(mine, theirs, sender) {
  if (!mine) return { rec: theirs, changed: true, diverged: false };
  const out = Object.assign({}, mine);
  let changed = false, diverged = false;
  if (mine.from !== theirs.from || mine.to !== theirs.to) return { rec: out, changed, diverged };
  const answer = () => { out.status = theirs.status; out.salt = theirs.salt; out.guestDeck = theirs.guestDeck; changed = true; };
  if (mine.status === 'pending' && theirs.status !== 'pending') answer();
  else if (theirs.status !== 'pending' && (mine.status !== theirs.status || mine.salt !== theirs.salt) && sender === mine.to) { answer(); out.moves = theirs.moves; diverged = true; }
  if (out.status === 'active' && theirs.status === 'active' && out.salt === theirs.salt) {
    const a = out.moves, b = theirs.moves, n = Math.min(a.length, b.length);
    let k = 0; while (k < n && JSON.stringify(a[k]) === JSON.stringify(b[k])) k++;
    if (k === n) { if (b.length > a.length) { out.moves = b; changed = true; } }
    else if (sender === (a[k].p === b[k].p && a[k].p === 1 ? out.to : out.from)) { out.moves = b; changed = true; diverged = true; }
  }
  if (changed) out.updated = Math.max(mine.updated || 0, theirs.updated || 0);
  return { rec: out, changed, diverged };
}

/* the whole exchange, free of screen and game so node can test it (build/kvent/test_play.mjs).
   env: {me:'Marius', ls, send(obj, friend), setT, clearT, notify(what, friend, id)} */
export function makeSync(env) {
  const me = env.me, ls = env.ls, P = prefix(me);
  const here = new Set(), greeted = new Set(), known = {}, waiting = new Map(), hellos = new Map();
  const read = (k) => { try { return JSON.parse(ls.getItem(k)); } catch (_) { return null; } };
  const write = (k, v) => { try { ls.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const get = (id) => read(P + 'm:' + id);
  const ids = () => (read(P + 'u:' + me) || { ids: [] }).ids;
  const other = (r) => (r.from === me ? r.to : r.from);
  const records = (friend) => ids().map(get).filter((r) => r && (!friend || other(r) === friend)).sort((a, b) => (b.updated || 0) - (a.updated || 0));
  function put(r) {
    write(P + 'm:' + r.id, r);
    for (const u of [r.from, r.to]) {
      const ix = read(P + 'u:' + u) || { ids: [] };
      if (!ix.ids.includes(r.id)) { ix.ids.push(r.id); if (ix.ids.length > 200) ix.ids.shift(); write(P + 'u:' + u, ix); }
    }
  }
  function settle(key) { const w = waiting.get(key); if (w) { env.clearT(w.timer); waiting.delete(key); } }
  /* make sure the friend has my copy of this match */
  function push(id, force) {
    const r = get(id); if (!r) return;
    const f = other(r); if (!here.has(f)) return;
    const key = f + ':' + id, d = digest(r), k = known[f] && known[f][id];
    let w = waiting.get(key);
    if (same(k, d)) return settle(key);
    if (!force && w && same(w.d, d)) return;
    const tries = w && same(w.d, d) ? w.tries + 1 : 1;
    if (w) env.clearT(w.timer);
    if (tries > 4) { waiting.delete(key); return; } /* the next 'hi' repairs it */
    if (!force && k && k[0] === 'active' && d[0] === 'active' && k[1] < d[1]) env.send({ t: 'mv', id, at: k[1], moves: r.moves.slice(k[1]) }, f);
    else env.send({ t: 'rec', m: r }, f);
    waiting.set(key, { d, tries, timer: env.setT(() => push(id, true), 6000) });
  }
  const learn = (f, id, d) => { (known[f] = known[f] || {})[id] = d; };
  const ack = (f, id) => { const r = get(id); env.send({ t: 'ack', id, d: r ? digest(r) : null }, f); };
  function took(f, before, after) {
    const seat = after.from === f ? 0 : 1;
    if (!before && after.status === 'pending' && after.to === me) env.notify('challenge', f, after.id);
    else if (after.moves.slice(before ? before.moves.length : 0).some((a) => a.p === seat)) env.notify('move', f, after.id);
  }
  function digests(f) { const d = {}; for (const r of records(f).slice(0, 20)) d[r.id] = digest(r); return d; }
  function hello(f, n) {
    const old = hellos.get(f); if (old) env.clearT(old);
    hellos.delete(f);
    if (!here.has(f) || n > 3) return;
    env.send({ t: 'hi', d: digests(f), r: 0 }, f);
    hellos.set(f, env.setT(() => hello(f, n + 1), 4000));
  }
  function onData(m, f) {
    if (!m || !NAMES.includes(f) || f === me) return;
    here.add(f);
    if (m.t === 'hi') {
      const t = hellos.get(f); if (t) env.clearT(t); hellos.delete(f);
      known[f] = m.d && typeof m.d === 'object' ? Object.assign({}, m.d) : {};
      if (!m.r) env.send({ t: 'hi', d: digests(f), r: 1 }, f);
      for (const r of records(f).slice(0, 20)) {
        const mine = digest(r), th = known[f][r.id];
        settle(f + ':' + r.id);
        const theyLead = th && ((mine[0] === 'pending' && th[0] !== 'pending') || (mine[0] === th[0] && th[1] > mine[1]));
        if (!theyLead) push(r.id);
      }
      return;
    }
    if (m.t === 'ack') {
      if (typeof m.id !== 'string' || !ID.test(m.id)) return;
      const r = get(m.id); if (!r || other(r) !== f) return;
      if (same(m.d, digest(r))) { learn(f, m.id, m.d); settle(f + ':' + m.id); }
      else { learn(f, m.id, undefined); push(m.id, true); }
      return;
    }
    if (m.t === 'mv') {
      if (typeof m.id !== 'string' || !ID.test(m.id)) return;
      const r = get(m.id);
      if (r && other(r) === f && r.status === 'active' && Array.isArray(m.moves) && m.moves.every(moveOk) && m.at === r.moves.length && r.moves.length + m.moves.length <= MAX_MOVES) {
        const next = Object.assign({}, r, { moves: r.moves.concat(m.moves), updated: Date.now() });
        put(next); learn(f, m.id, digest(next)); settle(f + ':' + m.id); took(f, r, next);
      }
      ack(f, m.id); /* if it did not fit, the digest tells the sender to send the whole match */
      return;
    }
    if (m.t === 'rec') {
      const th = m.m; if (!recordOk(th, me, f)) return;
      const before = get(th.id); if (before && other(before) !== f) return;
      const x = mergeRecord(before, th, f);
      if (x.changed) put(x.rec);
      if (x.diverged) { const all = read('kvent.matches') || {}; if (all[th.id]) { delete all[th.id]; write('kvent.matches', all); } }
      if (x.changed) took(f, before, x.rec);
      learn(f, th.id, digest(th));
      if (same(digest(x.rec), digest(th))) { settle(f + ':' + th.id); ack(f, th.id); }
      else push(th.id, true);
    }
  }
  return {
    onData, records, get,
    isHere: (f) => here.has(f),
    friendHere(f) { if (greeted.has(f)) return false; greeted.add(f); here.add(f); hello(f, 0); return true; },
    friendGone(f) {
      for (const n of f === '*' ? [...here] : [f]) {
        here.delete(n); greeted.delete(n); delete known[n];
        const t = hellos.get(n); if (t) env.clearT(t); hellos.delete(n);
        for (const key of [...waiting.keys()]) if (key.startsWith(n + ':')) settle(key);
      }
    },
    localChanged: (id) => push(id),
    scan() { for (const f of here) for (const r of records(f).slice(0, 20)) push(r.id); },
    idle: () => !waiting.size && !hellos.size,
  };
}

export default function init(N, ONL) {
  const W = window, me = nice(N.me), P = prefix(me);
  if (!NAMES.includes(me) || W.__KVNET) return;
  const told = new Set();
  const screen = () => { try { const k = W.__KVENT; return k && k.state ? k.state() : null; } catch (_) { return null; } };
  const isOpen = () => { const s = screen(); return !!(s && s.open); };
  const sync = makeSync({
    me, ls: W.localStorage,
    send: (o, f) => N.send('kvent', pack(o), f.toLowerCase()),
    setT: (f, ms) => setTimeout(f, ms), clearT: (t) => clearTimeout(t),
    notify(what, f, id) {
      if (isOpen() || told.has(what + id)) return;
      told.add(what + id);
      const text = what === 'challenge' ? f + ' challenges you to cards. Open Kvent: Friends & online.' : f + ' played a move in your card game. PLAY TOGETHER (Option+P): My card game.';
      N.say(text); if (N.safe()) N.toast(text);
    },
  });
  W.__KVNET = { me, here: (f) => sync.isHere(nice(f)), sync };

  N.on('kvent', (s, from) => { if (typeof s === 'string') sync.onData(unpack(s), nice(from)); });
  N.onLeave((n) => sync.friendGone(n === '*' ? '*' : nice(n)));
  /* the card screen writes a match: the browser tells this page, and the change goes to the friend */
  const dirty = new Set(); let flushT = 0;
  addEventListener('storage', (e) => {
    if (!e.key || !e.key.startsWith(P + 'm:')) return;
    dirty.add(e.key.slice(P.length + 2));
    if (!flushT) flushT = setTimeout(() => { flushT = 0; for (const id of dirty) sync.localChanged(id); dirty.clear(); }, 50);
  });
  setInterval(() => {
    const o = N.others();
    for (let i = 0; i < o.length; i++) sync.friendHere(nice(o[i]));
    if (told.size && isOpen()) told.clear();
    if (isOpen()) sync.scan(); /* safety net while playing; sends nothing when both are equal */
  }, 2000);

  /* ---------- PLAY TOGETHER: "Cards" ---------- */
  const over = (id) => { try { return !!JSON.parse(W.localStorage.getItem(P + 'over') || '{}')[id]; } catch (_) { return false; } };
  const running = (f) => sync.records(f).find((r) => r.status === 'active' && !over(r.id));
  let watch = 0;
  function openScreen(q, tries) {
    const k = W.__KVENT;
    if (!k || !k.open || !k.state || !k.state().on) return void N.toast('The card table is not available here.');
    if (!N.safe() || !N.claim('kvent')) { /* in a cutscene or another game: try again for a minute */
      if ((tries | 0) < 60) setTimeout(() => openScreen(q, (tries | 0) + 1), 1000);
      return;
    }
    if (isOpen()) { const w = k.iframeWin && k.iframeWin(); if (w) w.postMessage({ kventNet: 1, type: 'deal', q }, location.origin); }
    else if (!k.open('friend', null, '&view=hub&' + q)) { N.release('kvent'); return void N.toast('Could not open the card table.'); }
    if (!watch) watch = setInterval(() => { if (!isOpen()) { clearInterval(watch); watch = 0; N.release('kvent'); sync.scan(); } }, 500);
  }
  const query = (friend, d, role) => 'kvwith=' + friend + '&kvid=' + d.nid + '&kvrole=' + role + (d.id ? '&kvopen=' + d.id : '');
  const good = (d) => !!d && ID.test(String(d.nid || '')) && (!d.id || ID.test(String(d.id)));
  N.onInvite('kvent',
    (from, d) => { if (good(d)) openScreen(query(nice(from), d, 'guest')); },
    (from, d) => { if (good(d)) openScreen(query(nice(from), d, 'host')); });
  N.action('kvent', 'Cards', (name) => {
    const old = running(nice(name));
    const d = { id: old ? old.id : '', nid: 'k' + Math.floor(Math.random() * 1e9).toString(36) + Date.now().toString(36).slice(-4) };
    N.invite('kvent', old ? 'Go on with our card game' : 'A game of Kvent (cards)', name, d);
  });
  N.action('kventmine', 'My card game', (name) => {
    const r = running(nice(name));
    if (r) openScreen(query(nice(name), { id: r.id, nid: 'k' + Date.now().toString(36) }, r.from === me ? 'host' : 'guest'));
  }, (name) => !!running(nice(name)));
  /* the yes/no question stays visible above the card screen */
  const css = document.createElement('style'); css.textContent = '#plAsk{z-index:100001}'; document.head.appendChild(css);
}
