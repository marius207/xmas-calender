/* Playing together: the shared groundwork for the features in online/play/<name>.js.
   Loaded by online.js ONLY when data/online.json lists features, e.g. "play": ["cars","items"]. No list = nothing here ever loads.
   A feature file does:  export default function init(N, ONL) { ... }
   N (the only thing features should use to talk to each other):
     me                       'marius' | 'chris' | 'martin'
     nice(name)               'Chris'
     others()                 names of the other players who are walking around right now
     avatar(name)             the remote player record from online.js ({x,y,z,yaw,a,v,g:THREE.Group,hip,neck,arms,legs,have}) or null
     send(kind, data, to?)    kind: /^[a-z0-9_]{1,16}$/ ; data: any JSON (big ones are split and joined for you) ; to: one name, else everybody
     on(kind, fn(data, from)) receive
     onFrame(fn(dt, t))       called from the game's own frame loop. Do nothing and allocate nothing when idle.
     onLeave(fn(name))        a friend left, or we lost the connection (name === '*')
     say(text)                a line in the online chat log        toast(text)  the game's toast
     action(id, label, fn(name), when?(name))   adds a button to the PLAY TOGETHER panel, per friend
     invite(game, label, to, data)              asks a friend to start something
     onInvite(game, fn.accept(from,data) , fn.start(from,data))   accept: runs on the invited side after they press YES ; start: runs on the asking side
     button(id, label, fn())  adds a button to the PLAY TOGETHER panel that is always there, also when alone
     claim(game) -> bool / release(game) / busy()    only one mini-game at a time
     safe()                   false during intro, cutscenes, bosses, film mode: never start or show anything then */
export default function hub(ONL, cfg) {
  if (window.__PLAYNET) return window.__PLAYNET;
  const W = window, O = () => W.__ONLINE;
  const ME = String(W.__PLAYER || '').toLowerCase();
  const handlers = {}, frames = [], leaves = [], actions = [], globals = [], invites = {};
  const nice = (n) => n.charAt(0).toUpperCase() + n.slice(1);
  const CHUNK = 500;
  let seq = 0; const parts = new Map();
  /* the server allows 25 'game' messages a second and silently drops the rest. At most 18 in ANY 1.1 s (a sliding window:
     a fixed one let two batches bunch up at the seam, and messages were lost). Order is kept. */
  const queue = []; const times = []; let pumpT = 0;
  function pump() {
    pumpT = 0; const now = performance.now();
    while (times.length && now - times[0] > 1100) times.shift();
    while (queue.length && times.length < 18) { O().send(queue.shift()); times.push(now); }
    if (queue.length) pumpT = setTimeout(pump, 120);
  }
  function raw(k, d, to) { const m = { t: 'game', k, d }; if (to) m.to = to; queue.push(m); if (queue.length > 300) queue.shift(); if (!pumpT) pump(); }
  function send(kind, data, to) {
    if (!O() || O().status !== 'open') return false;
    const s = JSON.stringify(data === undefined ? null : data);
    /* the server drops (silently) a data string over 600 characters or a whole message over 1024: measure after escaping */
    const fits = (k, d) => d.length <= 600 && JSON.stringify({ t: 'game', k, d, to: 'marius' }).length <= 1000;
    if (fits('p_' + kind, s)) { raw('p_' + kind, s, to); return true; }
    const id = (++seq) + '.' + Math.floor(Math.random() * 1e6), cut = [];
    for (let i = 0; i < s.length;) {
      let len = CHUNK;
      while (len > 20 && !fits('p_chunk', JSON.stringify({ id, i: 99, n: 99, k: kind, s: s.slice(i, i + len) }))) len = Math.floor(len * .8);
      cut.push(s.slice(i, i + len)); i += len;
      if (cut.length > 90) return false;
    }
    cut.forEach((part, i) => raw('p_chunk', JSON.stringify({ id, i, n: cut.length, k: kind, s: part }), to));
    return true;
  }
  function dispatch(kind, data, from) { for (const f of handlers[kind] || []) { try { f(data, from); } catch (e) { console.warn('play ' + kind, e); } } }
  function onMsg(ev) {
    let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
    if (!m) return;
    if (m.t === 'leave') { for (const f of leaves) try { f(m.n); } catch (_) {} return; }
    if (m.t !== 'game' || typeof m.k !== 'string' || m.k.slice(0, 2) !== 'p_' || typeof m.d !== 'string') return;
    let d; try { d = JSON.parse(m.d); } catch (_) { return; }
    const kind = m.k.slice(2);
    if (kind !== 'chunk') return dispatch(kind, d, m.n);
    const key = m.n + ':' + d.id; let p = parts.get(key);
    if (!p) { if (parts.size > 20) parts.clear(); parts.set(key, (p = { got: 0, a: new Array(Math.min(99, d.n | 0)) })); }
    if (p.a[d.i] === undefined) { p.a[d.i] = d.s; p.got++; }
    if (p.got === p.a.length) { parts.delete(key); let all; try { all = JSON.parse(p.a.join('')); } catch (_) { return; } dispatch(d.k, all, m.n); }
  }
  let hooked = null;
  setInterval(() => {
    const o = O(); const ws = o && o.ws && o.ws();
    if (ws && ws !== hooked) { hooked = ws; ws.addEventListener('message', onMsg); ws.addEventListener('close', () => { queue.length = 0; for (const f of leaves) try { f('*'); } catch (_) {} }); }
    refresh();
  }, 700);

  const others = () => { const o = O(); const a = []; if (o && o.status === 'open') for (const n in o.R) if (o.R[n].have) a.push(n); return a; };
  const avatar = (n) => { const o = O(); const r = o && o.R && o.R[n]; return r && r.have ? r : null; };
  function safe() {
    try { return !!(ONL.started() && !document.hidden && !W.__INTRO_ON && !(W.__OPENING && W.__OPENING.on) && !W.__CINE_MUTE && !W.__ITEMGET_ON && !W.__BOSS_ON && !document.body.classList.contains('film')); } catch (_) { return false; }
  }
  let claimed = null;

  /* ---------- screen: the PLAY TOGETHER button, panel and yes/no question ---------- */
  const css = document.createElement('style');
  css.textContent = '#plBtn,#plBox button,#plAsk button{font:11px var(--label,monospace);background:rgba(60,60,60,.85);color:#fff;border:3px solid #000;padding:5px 8px;cursor:pointer}' +
    '#plBtn:hover,#plBox button:hover,#plAsk button:hover{background:rgba(110,110,110,.95)}' +
    '#plBox,#plAsk{position:fixed;z-index:6;left:10px;background:rgba(0,0,0,.85);border:3px solid #000;color:#fff;font:13px var(--label,monospace);padding:10px;max-width:min(360px,calc(100vw - 20px))}' +
    '#plBox{bottom:calc(env(safe-area-inset-bottom,0px) + 110px)}#plAsk{bottom:calc(env(safe-area-inset-bottom,0px) + 150px);border-color:#ffd23f}' +
    '#plBox[hidden],#plAsk[hidden]{display:none}#plBox .w{margin:6px 0 2px;color:#ffd23f}#plBox .r{display:flex;flex-wrap:wrap;gap:6px}#plBox .g{margin-top:10px}#plAsk .r{display:flex;gap:8px;margin-top:8px}body.film #plBox,body.film #plAsk{display:none}';
  document.head.appendChild(css);
  const el = (t, id, txt) => { const e = document.createElement(t); if (id) e.id = id; if (txt) e.textContent = txt; return e; };
  const box = el('div', 'plBox'), ask = el('div', 'plAsk'), btn = el('button', 'plBtn', 'PLAY TOGETHER');
  box.hidden = ask.hidden = true; btn.type = 'button'; btn.title = 'Play together (' + (/Mac|iP/.test(navigator.platform || '') ? 'Option' : 'Alt') + '+P)';
  document.body.append(box, ask);
  const row = document.querySelector('#olHud .row'); if (row) row.appendChild(btn); else document.body.appendChild(btn);
  let sig = '';
  function refresh(force) {
    if (box.hidden) return;
    const list = others().map((n) => [n, actions.filter((a) => { try { return !a.when || a.when(n); } catch (_) { return false; } })]);
    const s = JSON.stringify(list.map(([n, a]) => [n, a.map((x) => [x.id, x.label])])) + claimed + globals.length;
    if (s === sig && !force) return; sig = s; box.textContent = '';
    if (!list.length) box.appendChild(el('div', null, 'Nobody else is here yet.'));
    for (const [n, acts] of list) {
      box.appendChild(el('div', null, nice(n))).className = 'w';
      const r = box.appendChild(el('div')); r.className = 'r';
      for (const a of acts) { const b = el('button', null, typeof a.label === 'function' ? a.label(n) : a.label); b.type = 'button'; b.onclick = () => { toggle(false); try { a.fn(n); } catch (e) { console.warn('play action', e); } }; r.appendChild(b); }
    }
    if (globals.length) {
      const r = box.appendChild(el('div')); r.className = 'r g';
      for (const a of globals) { const b = el('button', null, a.label); b.type = 'button'; b.onclick = () => { toggle(false); try { a.fn(); } catch (e) { console.warn('play button', e); } }; r.appendChild(b); }
    }
  }
  function toggle(on) {
    box.hidden = on === undefined ? !box.hidden : !on;
    if (!box.hidden) { try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) {} refresh(true); }
  }
  btn.onclick = () => toggle();
  let pending = null, askT = 0;
  function answer(yes) {
    if (!pending) return; const p = pending; pending = null; ask.hidden = true; clearTimeout(askT);
    const h = invites[p.game];
    if (yes && h && safe() && !claimed) { send('inv_yes', { game: p.game, data: p.data }, p.from); try { h.accept(p.from, p.data); } catch (e) { console.warn('invite', e); } }
    else {
      send('inv_no', { game: p.game, busy: yes ? 1 : 0 }, p.from);
      if (yes) { try { ONL.toast('Finish what you are doing first, then ask ' + nice(p.from) + ' again.'); } catch (_) {} }
    }
  }
  dispatchOn('inv', (d, from) => {
    if (!d || !invites[d.game]) return;
    /* the same friend asking for the same game again: not "busy", the question on screen just takes the newest one */
    if (pending && pending.from === from && pending.game === d.game) { pending.data = d.data; clearTimeout(askT); askT = setTimeout(() => answer(false), 25000); return; }
    if (pending || claimed || !safe()) return void send('inv_no', { game: d.game, busy: 1 }, from);
    pending = { game: d.game, data: d.data, from }; ask.textContent = '';
    ask.appendChild(el('div', null, nice(from) + ': ' + String(d.label || d.game).slice(0, 80) + '?'));
    const r = ask.appendChild(el('div')); r.className = 'r';
    const y = el('button', null, 'YES (Y)'), no = el('button', null, 'NO (N)'); y.type = no.type = 'button'; y.onclick = () => answer(true); no.onclick = () => answer(false); r.append(y, no);
    ask.hidden = false; askT = setTimeout(() => answer(false), 25000);
  });
  dispatchOn('inv_yes', (d, from) => { const h = d && invites[d.game]; if (h) h.start(from, d.data); });
  dispatchOn('inv_no', (d, from) => { N.say(nice(from) + (d && d.busy ? ' is busy right now.' : ' said not now.')); });
  function dispatchOn(k, f) { (handlers[k] = handlers[k] || []).push(f); }
  const typing = () => /INPUT|TEXTAREA|SELECT/.test((document.activeElement && document.activeElement.tagName) || '');
  /* Y / N answer an invite: through the early hook (the game itself uses Y and N, and listens before we can) */
  W.__PLKEY = (e) => {
    if (!pending || e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing() || (e.code !== 'KeyY' && e.code !== 'KeyN')) return false;
    answer(e.code === 'KeyY'); return true;
  };
  /* Option+P opens the panel (every plain letter already means something in the game) */
  addEventListener('keydown', (e) => {
    if (typing() || e.ctrlKey || e.metaKey || e.repeat || !ONL.started()) return;
    if (e.altKey && e.code === 'KeyP' && safe()) { e.stopImmediatePropagation(); e.preventDefault(); toggle(); }
    else if (e.code === 'Escape' && !box.hidden) toggle(false);
  }, true);
  leaves.push((n) => { if (pending && (n === '*' || pending.from === n)) { pending = null; ask.hidden = true; clearTimeout(askT); } });

  const prevFrame = W.__ONF;
  W.__ONF = function (dt, t) { if (prevFrame) prevFrame(dt, t); for (let i = 0; i < frames.length; i++) { try { frames[i](dt, t); } catch (e) { console.warn('play frame', e); frames.splice(i--, 1); } } };

  const N = {
    me: ME, nice, others, avatar, send, safe, cfg,
    on: dispatchOn, onFrame: (f) => frames.push(f), onLeave: (f) => leaves.push(f),
    say: (t) => { const o = O(); if (o && o.say) o.say(null, t); }, toast: (t) => { try { ONL.toast(t); } catch (_) {} },
    action: (id, label, fn, when) => { actions.push({ id, label, fn, when }); },
    invite: (game, label, to, data) => { if (claimed || !safe()) return false; send('inv', { game, label, data }, to); N.say('Asked ' + nice(to) + '...'); return true; },
    button: (id, label, fn) => { globals.push({ id, label, fn }); refresh(true); },
    onInvite: (game, accept, start) => { invites[game] = { accept, start }; },
    claim: (g) => { if (claimed && claimed !== g) return false; claimed = g; return true; }, release: (g) => { if (claimed === g) claimed = null; }, busy: () => claimed,
    dev: { queue, feed: (k, d, from) => dispatch(k, d, from), actions, invites, answer },
  };
  W.__PLAYNET = N;
  for (const name of (Array.isArray(cfg.play) ? cfg.play : [])) {
    if (!/^[a-z]{1,12}$/.test(name)) continue;
    import('./' + name + '.js').then((m) => m.default(N, ONL)).catch((e) => console.warn('play ' + name, e));
  }
  return N;
}
