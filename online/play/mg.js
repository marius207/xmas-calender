/* Shared parts of the play-together mini-games (snowball.js, lasertag.js, hide.js). Not a feature of its own: do not list it in "play".
   session(): invite -> join -> run -> end, with a heartbeat so a friend who leaves, reloads or hangs never leaves anybody stuck.
   Messages (hub kinds), <p> = the game's prefix: <p>_go <p>_hb <p>_quit <p>_no, all carrying the session id.
   Nothing runs while no mini-game is active, except a 4 Hz check that lets a controller answer an invite. */
const W = window;
const now = () => performance.now();

/* true when this player is not simply out in town: a cutscene, boss, arena, cave, bunker, backrooms, or dead */
export function elsewhere(arenaOk) {
  try {
    const b = W.__BUSY ? W.__BUSY('scene,dead,-dayscene' + (arenaOk ? ',-arena' : '')) : '';
    return !!(b || document.body.classList.contains('dsOn') || (W.__SHELTER && W.__SHELTER.inStair));
  } catch (_) { return false; }
}

/* ---------- screen ---------- */
let css = false;
function style() {
  if (css) return; css = true;   /* ids start with plmg: the game already has its own #mgHud (magic bar), which hides anything with that id */
  const s = document.createElement('style');
  s.textContent = '#plmgHud{position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:99996;background:rgba(8,12,26,.85);border:3px solid #000;box-shadow:inset 0 0 0 2px #ffd23f;color:#fff;font:13px var(--label,monospace);padding:6px 12px;text-align:center;min-width:200px;max-width:min(420px,calc(100vw - 20px));pointer-events:none;text-shadow:1px 1px 0 #000}' +
    '#plmgHud b{display:block;color:#ffd23f;font-size:15px}#plmgHud i{display:block;font-style:normal;white-space:pre-line}#plmgHud small{display:block;opacity:.7;font-size:10px;margin-top:3px}' +
    '#plmgHud button,#mgEnd button{font:11px var(--label,monospace);background:#3c3c3c;color:#fff;border:3px solid #000;padding:6px 10px;margin:5px 3px 0;cursor:pointer;pointer-events:auto}' +
    '#mgEnd{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:99997;background:#0e1630;border:4px solid #000;box-shadow:inset 0 0 0 3px #ffd23f;color:#fff;font:14px/1.7 var(--label,monospace);padding:16px 24px;text-align:center;min-width:240px;max-width:calc(100vw - 24px)}' +
    '#mgEnd b{display:block;color:#ffd23f;font-size:20px;margin-bottom:6px}#plmgHud[hidden],#mgEnd[hidden],#plmgHud button[hidden],#mgEnd button[hidden]{display:none}body.film #plmgHud,body.film #mgEnd{display:none}';
  document.head.appendChild(s);
}
const reg = (e, o) => { try { W.__HUDLAYOUT && W.__HUDLAYOUT.register(e, o); } catch (_) {} };
const el = (t, p, txt) => { const e = document.createElement(t); if (txt) e.textContent = txt; if (p) p.appendChild(e); return e; };
let hudE = null, hT, hB, hS, hBtn, hudQuit = null, last = '';
export function hud(title, body, onQuit, hint) {
  style();
  if (!hudE) {
    hudE = el('div'); hudE.id = 'plmgHud'; hT = el('b', hudE); hB = el('i', hudE); hS = el('small', hudE); hBtn = el('button', hudE, 'LEAVE GAME'); hBtn.type = 'button';
    hBtn.onclick = (e) => { e.stopPropagation(); hBtn.blur(); if (hudQuit) hudQuit(); };
    document.body.appendChild(hudE); reg(hudE, { priority: 85, anchor: 'top' });
  }
  hudQuit = onQuit;
  const h = hint === undefined ? (W.__PAD_ACTIVE ? 'Hold ◯ to leave' : 'Hold Backspace to leave') : hint;
  const k = title + '|' + body + '|' + h + '|' + hudE.hidden;
  if (k === last) return;
  hT.textContent = title; hB.textContent = body; hS.textContent = h; hudE.hidden = false; last = title + '|' + body + '|' + h + '|false';
}
export function hudOff() { if (hudE) hudE.hidden = true; last = ''; }

let endE = null, endT = 0, eT, eL, eAgain;
export function endScreen(title, lines, again) {
  style();
  if (!endE) {
    endE = el('div'); endE.id = 'mgEnd'; endE.setAttribute('role', 'dialog'); eT = el('b', endE); eL = el('div', endE);
    eAgain = el('button', endE, 'PLAY AGAIN'); const c = el('button', endE, 'CLOSE'); eAgain.type = c.type = 'button';
    c.onclick = (e) => { e.stopPropagation(); endOff(); };
    document.body.appendChild(endE); reg(endE, { priority: 95 });
  }
  eT.textContent = title; eL.textContent = ''; for (const l of lines) el('div', eL, l);
  eAgain.hidden = !again; eAgain.onclick = (e) => { e.stopPropagation(); endOff(); if (again) again(); };
  endE.hidden = false; clearTimeout(endT); endT = setTimeout(endOff, 15000);
  try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) {}
}
export function endOff() { if (endE) endE.hidden = true; clearTimeout(endT); }

/* ---------- controller: answer an invite with square (yes) / circle (no); the hub itself only knows Y / N ---------- */
function pad() { try { for (const g of navigator.getGamepads()) if (g && g.connected) return g; } catch (_) {} return null; }
const down = (g, i) => !!(g && g.buttons[i] && g.buttons[i].pressed);
function padInvites(N) {
  if (W.__PLAY_PADASK) return; W.__PLAY_PADASK = true;
  let ask = null, was = false;
  setInterval(() => {
    ask = ask || document.getElementById('plAsk');
    if (!ask || ask.hidden) { was = true; return; }
    const g = pad(), y = down(g, 2), n = down(g, 1);
    if (!was && (y || n)) N.dev.answer(y);
    was = y || n;
  }, 250);
}

/* ---------- the session ---------- */
export function session(N, game, o) {
  const p = o.prefix, ME = N.me;
  let S = null, timer = 0, holdKb = 0, holdPad = 0;
  padInvites(N);
  const others = () => S.players.filter((n) => n !== ME);
  function startTimer() { if (!timer) timer = setInterval(tick, 100); }
  function end(why, quiet) {
    if (!S) return; const was = S; S = null; clearInterval(timer); timer = 0; holdKb = holdPad = 0; hudOff(); N.release(game);
    try { o.onEnd(why, was); } catch (e) { console.warn(game, e); }
    if (why && !quiet) { N.say(why); N.toast(why); }
  }
  function quit(why) { if (!S) return; N.send(p + '_quit', { id: S.id }); end(why === undefined ? 'You left the game.' : why); }
  function begin() {
    if (!S || S.state !== 'asking') return;
    if (S.players.length < 2) return quit('Nobody joined.');
    S.state = 'run'; S.t = now(); for (const n of others()) S.seen[n] = now();
    const extra = o.setup ? o.setup(S) : null; S.extra = extra;
    for (const n of others()) N.send(p + '_go', { id: S.id, players: S.players, extra }, n);
    o.onStart(S);
  }
  function drop(name, why) {
    if (!S) return;
    if (name === '*') return end('Connection lost. The game is over.');
    if (S.state === 'asking') { S.pending.delete(name); S.players = S.players.filter((n) => n !== name); if (!S.pending.size) begin(); return; }
    if (name === S.host && (S.state === 'joined' || !o.hostless)) return end(why || N.nice(name) + ' left. The game is over.');
    if (S.state !== 'run' || !S.players.includes(name)) return;
    S.players = S.players.filter((n) => n !== name); delete S.seen[name];
    if (S.players.length < 2) return end(why || N.nice(name) + ' left. The game is over.');
    N.say(N.nice(name) + ' left the game.'); if (name === S.host) S.host = S.players.slice().sort()[0];
    if (o.onDrop) o.onDrop(S, name);
  }
  function tick() {
    if (!S) return; const t = now();
    if (W.__INTRO_ON || W.__BOSS_ON || (W.__OPENING && W.__OPENING.on)) return quit('The mini-game stopped: something else is happening.');
    if (S.state === 'asking') {
      if (t - S.t > 30000 || (S.goAt && t > S.goAt)) return begin();
      hud(o.title, 'Waiting for an answer...', () => quit());
    } else if (S.state === 'joined') {
      if (t - S.t > 45000) return quit('The game never started.');
      hud(o.title, 'Waiting for ' + N.nice(S.host) + '...', () => quit());
    }
    if (t - S.hb > 2000) { S.hb = t; if (S.state !== 'asking') N.send(p + '_hb', { id: S.id }); else for (const n of others()) N.send(p + '_hb', { id: S.id }, n); }
    if (S.state === 'run') { for (const n of S.players) if (n !== ME && t - (S.seen[n] || 0) > 14000) return drop(n); }
    const g = pad(); if (down(g, 1)) { if (!holdPad) holdPad = t; else if (t - holdPad > 1500) return quit(); } else holdPad = 0;
    if (holdKb && t - holdKb > 1000) return quit();
    if (S.state === 'run' && o.onTick) o.onTick(S, t);
  }
  addEventListener('keydown', (e) => {
    if (!S || e.code !== 'Backspace' || /INPUT|TEXTAREA|SELECT/.test((document.activeElement && document.activeElement.tagName) || '')) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) holdKb = now();
  }, true);
  addEventListener('keyup', (e) => { if (e.code === 'Backspace') holdKb = 0; }, true);

  /* inviting side */
  function ask(first) {
    if (S) return false;
    if (o.canStart) { const no = o.canStart(); if (no) { N.toast(no); return false; } }
    const here = N.others().filter((n) => n !== ME), list = here.includes(first) ? [first].concat(here.filter((n) => n !== first)) : here;   /* never ask somebody who has gone */
    if (!list.length) return false;
    const id = ME + '.' + Math.floor(Math.random() * 1e9), asked = [];
    endOff();
    for (const n of list) if (N.invite(game, o.label, n, { id })) asked.push(n);
    if (!asked.length || !N.claim(game)) return false;
    S = { id, state: 'asking', host: ME, players: [ME], pending: new Set(asked), seen: {}, t: now(), hb: 0, goAt: 0 };
    startTimer(); return true;
  }
  N.onInvite(game, (from, data) => {           /* invited side, after YES */
    /* YES to a friend while my own question for the same game is still out: tell them no, or they would start without me */
    if (S && data && data.id !== S.id) return void N.send(p + '_quit', { id: data.id }, from);
    if (S || !data || !N.claim(game)) return;
    endOff(); S = { id: data.id, state: 'joined', host: from, players: [from, ME], seen: {}, t: now(), hb: 0 }; startTimer();
  }, (from, data) => {                          /* inviting side: a friend said yes */
    if (!S || !data || S.id !== data.id || S.host !== ME) return void N.send(p + '_no', { id: data && data.id }, from);
    if (S.players.includes(from)) return;
    S.players.push(from); S.seen[from] = now();
    if (S.state === 'asking') { S.pending.delete(from); if (!S.pending.size) begin(); else S.goAt = now() + 8000; }
    else { for (const n of others()) N.send(p + '_go', { id: S.id, players: S.players, extra: S.extra }, n); if (o.onLate) o.onLate(S, from); }
  });
  N.on('inv_no', (d, from) => { if (S && S.state === 'asking' && d && d.game === game && S.pending.has(from)) drop(from); });
  N.on(p + '_go', (d, from) => {
    if (!S || !d || d.id !== S.id || !Array.isArray(d.players) || !d.players.includes(ME)) return;
    if (S.state === 'run') { S.players = d.players.slice(); for (const n of S.players) if (!S.seen[n]) S.seen[n] = now(); return; }
    if (from !== S.host) return;
    S.state = 'run'; S.players = d.players.slice(); S.extra = d.extra; S.t = now(); for (const n of others()) S.seen[n] = now();
    o.onStart(S);
  });
  N.on(p + '_hb', (d, from) => { if (S && d && d.id === S.id) S.seen[from] = now(); });
  N.on(p + '_quit', (d, from) => { if (S && d && d.id === S.id) drop(from); });
  N.on(p + '_no', (d, from) => { if (S && d && d.id === S.id && from === S.host) end('The game is already over.'); });
  N.onLeave((name) => drop(name));
  addEventListener('pagehide', () => { if (S) N.send(p + '_quit', { id: S.id }); });
  N.action(game, o.button, (n) => ask(n), () => !N.busy());
  return { ask, quit, end, get s() { return S; }, mine: (d, from) => !!(S && S.state === 'run' && d && d.id === S.id && S.players.includes(from)) };
}
