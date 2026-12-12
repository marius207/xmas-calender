/* THE GREAT KVINESDAL BAKE OFF together (11 Dec 2026, Marius: "make the bakeoff online so you have the same recipes and you start at the same time").
   Start: at your gold-star bench (G) press BAKE TOGETHER (key 5) and pick the bake for everyone, or PLAY TOGETHER panel (Option+P) -> BAKE OFF TOGETHER.
   The friend says YES and is brought to their own bench in the tent. The host's pick goes to everybody with one shared seed: the same recipe, the same
   twist (batch size, oven quirk), the same order shuffle and needle start. A clock check (ping/pong, half the round trip) puts every "3-2-1 BAKE!" on
   the same moment. While baking a sidebar shows everybody's step n/N and accuracy; at the end a side-by-side results table, a winner, and Brock and
   Tank compare the benches. Leaving (Esc, Backspace-hold is the bake's own key so: Esc) or a lost friend: the others carry on solo.
   Rewards are the normal bake rewards (3 prize bakes a day); the winner gets +25 kr only when that bake was one of their 3 prize bakes. No new save keys.
   Needs the hooks from build/patches/apply_bakeoff_online_01.py (B.netR, B.rnd, B.netBtn/B.netGo, B.goBench). Test: build/tests/bakeoff_online_test.py
   Messages: bo_go/bo_hb/bo_quit/bo_no (session), bo_ping/bo_pong (clock), bo_cd (start time), bo_pr (progress), bo_res (result). */
import { session, hudOff, endScreen, elsewhere } from './mg.js';
export default function init(N, ONL) {
  const W = window, P = ONL.P, ME = N.me, nice = N.nice;
  const B = () => W.__BAKEOFF;
  const cfg = { lead: 3200, bonus: 25, maxWait: 2500 };
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const who = (n) => (n === ME ? 'You' : nice(n));
  let G = null;     /* the together bake: {S, ri, final, seed, phase:'sync'|'count'|'bake'|'done', at, startedAt, prog:{}, res:{}, mine, ended} */
  let NET = null;   /* the shared recipe/random for MY current bake: stays after a friend leaves, until my bake is judged or the UI closes */
  let want = null;  /* host: the bake picked before asking */
  let poll = 0, lastPr = '', lastPrT = 0, lastCmp = 0, sideT = 0;

  /* ---------- shared random ---------- */
  function mul(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const TW_SCALE = [[1, ''], [1, ''], [1.5, 'one and a half batch'], [2, 'a DOUBLE batch'], [.5, 'a half batch']];
  const TW_OVEN = [[1, ''], [1.15, 'the oven runs HOT (bakes faster)'], [.87, 'a sleepy oven (bakes slower)']];
  function twisted(r, i) {
    if (!NET) return null;
    const rnd = mul((NET.seed ^ Math.imul(i + 1, 0x9E3779B9)) >>> 0);
    NET.rng = mul((NET.seed + Math.imul(i + 7, 0x85EBCA6B)) >>> 0);     /* order shuffle + needle start for this bake */
    const sc = TW_SCALE[Math.floor(rnd() * TW_SCALE.length)], ov = TW_OVEN[Math.floor(rnd() * TW_OVEN.length)];
    const q = (k, v, tb) => (k === 'g' ? Math.max(5, Math.round(v / 5) * 5) : k === 'dl' ? Math.max(.5, Math.round(v * 2) / 2) : k === 'tsp' ? (tb ? Math.max(3, Math.round(v / 3) * 3) : Math.max(.25, Math.round(v * 4) / 4)) : Math.max(1, Math.round(v)));
    const o = Object.assign({}, r, { ing: r.ing.map((g) => Object.assign({}, g, { t: q(g.k, g.t * sc[0], g.tb) })), quirk: ov[0] });
    const tw = [sc[1], ov[1]].filter(Boolean);
    o.twist = 'BAKE TOGETHER · TWIST: ' + (tw.length ? tw.join(' + ') : 'none, just bake') + ' · same for everybody';
    NET.recipes[i] = { id: r.id, t: o.ing.map((g) => g.t), quirk: ov[0], twist: o.twist };
    return o;
  }
  function hook() { const b = B(); if (!b || b.netR === twisted) return; b.netR = twisted; b.netBtn = netBtn; b.netGo = netGo; b.netSeed = () => (NET ? NET.seed : null); b.netRng = () => (NET ? NET.rng : null); /* race1 12 Dec: the game block looked for B.net, which nothing set: the shuffle was never shared */ }

  /* ---------- screen: sidebar, countdown, results ---------- */
  const css = document.createElement('style');
  css.textContent = '#boNet{position:fixed;right:10px;top:max(112px,15vh);z-index:12;width:230px;background:#fdf6ec;color:#2a2030;border:4px solid #f4b6c8;box-shadow:0 0 0 3px #00205b;font:12px var(--label,monospace);padding:8px 10px}' +
    '#boNet[hidden]{display:none}#boNet b.h{display:block;color:#c8102e;font:bold 14px Georgia,serif;text-align:center;margin-bottom:4px}#boNet .p{margin:6px 0}#boNet .p i{font-style:normal;font-weight:bold;color:#00205b}' +
    '#boNet .bar{height:10px;background:#eee4d8;border:2px solid #00205b;margin-top:2px;position:relative}#boNet .bar u{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,#f4b6c8,#c8102e)}#boNet small{display:block;opacity:.75;margin-top:4px;text-align:center}' +
    '#boUI.boNetOn .bx{width:min(640px,calc(100vw - 280px));margin-right:250px}' +
    '#boCd{position:fixed;inset:0;z-index:14;display:flex;align-items:center;justify-content:center;pointer-events:none;font:bold 160px Georgia,serif;color:#c8102e;text-shadow:0 0 0 #000,6px 6px 0 #00205b,0 0 30px rgba(255,255,255,.8)}#boCd[hidden]{display:none}' +
    '#boVs{border:3px solid #00205b;background:#fff;margin:4px 0 10px;padding:6px 8px}#boVs h4{margin:0 0 4px;text-align:center;font:bold 18px Georgia,serif;color:#c8102e}#boVs table{width:100%;border-collapse:collapse;font:13px Georgia,serif}' +
    '#boVs td,#boVs th{padding:2px 6px;border-bottom:1px dotted #c8b8c8;text-align:right}#boVs td:first-child,#boVs th:first-child{text-align:left}#boVs th{color:#00205b}#boVs .w{color:#c8102e;font-weight:bold}body.film #boNet,body.film #boCd{display:none}';
  document.head.appendChild(css);
  const side = document.createElement('div'); side.id = 'boNet'; side.hidden = true; document.body.appendChild(side);
  const cd = document.createElement('div'); cd.id = 'boCd'; cd.hidden = true; document.body.appendChild(cd);
  const uiOpen = () => { const u = $('boUI'); return !!(u && !u.hidden); };
  function layout(on) { const u = $('boUI'); if (u) u.classList.toggle('boNetOn', !!on); }

  /* ---------- my progress, from the bake's own state ---------- */
  const stepsIn = (ri) => { const b = B(); const r = b && b.R && b.R[ri]; return r ? r.ing.length + 5 : 12; };
  function mine() {
    const b = B(), S = b && b._S && b._S(); if (!S || !S.r || !G) return null;
    const L = S.r.ing.length, sc = S.scores || {};
    let st = 0;
    if (S.mode === 'weigh') st = S.ii; else if (S.mode === 'order') st = L; else if (S.mode === 'mix') st = L + 1; else if (S.mode === 'shape') st = L + 2;
    else if (S.mode === 'oven') st = L + 3; else if (S.mode === 'bake') st = L + 4; else if (S.mode === 'judge' || sc.bake != null) st = L + 5;
    else if (S.mode === 'wait') st = sc.shape != null ? L + 3 : sc.mix != null ? L + 2 : L + 1;
    let n = L + 5;
    if (G.final) { const fi = S.fi | 0; let before = 0; for (let k = 0; k < fi; k++) before += stepsIn(k); st += before; n = stepsIn(0) + stepsIn(1) + stepsIn(2); }
    const v = (S.wsc || []).concat(['order', 'mix', 'shape', 'oven', 'bake'].map((k) => sc[k]).filter((x) => x != null));
    const acc = v.length ? Math.round(v.reduce((a, c) => a + c, 0) / v.length * 10) : null;
    return { st: Math.min(st, n), n, acc, mode: S.mode, fi: S.fi | 0 };
  }

  /* ---------- the session ---------- */
  const NS = Object.assign(Object.create(N), { action: () => {} });   /* our own panel button (it first takes you to the bench to pick) */
  const ses = session(NS, 'bake', {
    prefix: 'bo', title: 'BAKE OFF TOGETHER', button: 'BAKE OFF TOGETHER', label: 'Bake Off together',
    canStart: () => ((W.__WISHGATE && W.__WISHGATE.on.bakeoff === false) ? 'The Bake Off is not open yet.' : P.driving || P.glide ? 'Get out of the vehicle first.' : elsewhere() ? 'You cannot start a bake from here.' : !B() ? 'The Bake Off needs the newest game. Reload the page.' : ''),
    setup() { const w = want || { ri: 0, final: false }; return { ri: w.ri, final: !!w.final, seed: (Math.random() * 4294967295) >>> 0 }; },
    onStart(S) {
      const x = S.extra || {};
      if (!B() || !B().netR) return ses.quit('The Bake Off needs the newest game. Reload the page.');
      if ((W.__WISHGATE && W.__WISHGATE.on.bakeoff === false)) return ses.quit('The Bake Off is not open for you yet.');   /* wishgate (11 Dec) */
      if (S.host !== ME && (P.driving || P.glide || elsewhere())) return ses.quit('You cannot join the bake from here.');
      try { const bS = B()._S && B()._S(); if (bS && bS.r && S.host !== ME && ['weigh', 'order', 'mix', 'shape', 'oven', 'bake', 'wait'].includes(bS.mode) && !bS.net) return ses.quit('You are in the middle of a bake. Finish it first, then join.'); } catch (e) { console.warn(e); }
      lastDone = null; G = { S, ri: x.ri | 0, final: !!x.final, seed: x.seed >>> 0, phase: 'sync', at: 0, startedAt: 0, prog: {}, res: {}, mine: null, pings: {}, off: {}, ended: false };
      hudOff();
      const order = S.players.slice().sort((a, b) => (a === S.host ? -1 : b === S.host ? 1 : a < b ? -1 : 1)), slot = order.indexOf(ME);
      const benches = [3, 5, 1, 2, 4, 0];   /* the right-hand column first: three benches in a row, front to back */
      try { const isl = B().state().pos; if (slot > 0 || !isl || Math.abs(isl.lx) > 14 || isl.lz < -9 || isl.lz > 22 || Math.abs(isl.ly) > 4) B().goBench(benches[slot] == null ? 2 : benches[slot]); } catch (e) { console.warn('bake bench', e); }
      wait('Get ready! ' + (S.host === ME ? 'You' : nice(S.host)) + ' picked ' + pickName(G) + '.', 'Same recipe and the same start for ' + S.players.map(who).join(' and ') + '.');
      if (S.host === ME) sync();
      startPoll();
    },
    onLate(S, name) { if (G && G.phase !== 'sync' && G.phase !== 'count') N.send('bo_cd', { id: S.id, late: 1 }, name); },
    onDrop(S, name) { if (!G) return; delete G.prog[name]; bye(name); checkDone(); },
    onEnd(why, was) {
      if (!G) return; const g = G; G = null; cd.hidden = true; if (g.ended === false && !lastDone) { try { B().signs && B().signs(null); } catch (_) {} }
      if (!g.ended) {
        const b = B(), S = b && b._S && b._S();
        if (g.phase === 'count' || g.phase === 'sync') { NET = null; if (S && S.mode === 'netwait') b.menu(); }
        if (uiOpen() && g.phase === 'bake' && !g.mine) { say('vs_left', 4); N.toast('Your friend left the bake. Carry on solo: the judges still want your bake!'); }
        side.innerHTML = '<b class="h">BAKE TOGETHER</b><div>' + esc(why || 'The together bake is over.') + '</div><small>You carry on solo.</small>';
        clearTimeout(sideT); sideT = setTimeout(() => { if (!G) { side.hidden = true; layout(false); } }, 6000);
      }
      want = null;
    },
  });
  /* ---------- host: pick, ask ---------- */
  function netBtn() { const b = B(), S = b && b._S && b._S(); if (S && S.tpick) return 'BACK TO SOLO'; return !G && !ses.s && !N.busy() && N.others().length ? '5 · BAKE TOGETHER' : ''; }
  function netGo(choice) {
    const b = B(); if (!b) return false;
    want = { ri: choice === 'final' ? 0 : choice | 0, final: choice === 'final' };
    const to = pickFor || N.others()[0]; pickFor = null;
    if (!to || !ses.ask(to)) { want = null; N.toast('Nobody to bake with right now.'); b.menu(); return false; }
    wait('Asking ' + N.others().map(nice).join(' and ') + '...', 'You picked ' + pickName({ ri: want.ri, final: want.final }) + '. They answer on their screen (Y / N).', true);
    startPoll(); return true;
  }
  let pickFor = null;
  N.action('bake', 'BAKE OFF TOGETHER', (n) => {
    const no = ses.s || N.busy() ? 'Finish what you are doing first.' : P.driving || P.glide ? 'Get out of the vehicle first.' : elsewhere() ? 'You cannot start a bake from here.' : !B() || !B().netR ? 'The Bake Off needs the newest game. Reload the page.' : '';
    if (no) return N.toast(no);
    pickFor = n; const s = B().state(); const p = s && s.pos;
    if (!p || !s.nearBench) B().go('bench');
    setTimeout(() => { B().pickTogether(true); }, 300);
  }, () => !N.busy() && !(W.__WISHGATE && W.__WISHGATE.on.bakeoff === false));   /* wishgate: no Bake Off button before Chris has unwrapped it */
  const pickName = (g) => { const b = B(); return g.final ? 'THE FINAL (all three)' : (b && b.R && b.R[g.ri] ? b.R[g.ri].name : 'a bake'); };
  /* a waiting card inside the bake window (mode 'netwait': the bake's keys do nothing in it) */
  function wait(title, sub, cancel) {
    const b = B(); if (!b) return;
    if (!uiOpen()) b.open();
    const S = b._S && b._S(); if (!S) return;
    S.mode = 'netwait'; S.r = null;
    const body = $('boBody'); if (!body) return;
    body.innerHTML = '<h2>THE GREAT KVINESDAL BAKE OFF</h2><h3 style="color:#c8102e">' + esc(title) + '</h3><div class="sub">' + esc(sub) + '</div>' +
      '<div class="row"><button type="button" id="boNetX">' + (cancel ? 'CANCEL' : 'LEAVE') + '</button></div><div class="keys">ESC leaves</div>';
    const x = $('boNetX'); if (x) x.onclick = (e) => { e.preventDefault(); ses.quit('You left the bake.'); const bb = B(); if (bb) bb.menu(); };
    if (G) { layout(true); drawSide(); }
  }
  /* ---------- clock: ping/pong, then one start time per friend in THEIR clock ---------- */
  function sync() {
    const g = G, S = g.S, fr = S.players.filter((n) => n !== ME); let k = 0;
    const ping = () => { if (G !== g) return; for (const n of fr) N.send('bo_ping', { id: S.id, t0: Date.now() }, n); if (++k < 5) setTimeout(ping, 180); };
    ping();
    const t0 = performance.now();
    const go = () => {
      if (G !== g || g.phase !== 'sync') return;
      const done = fr.every((n) => g.off[n]);
      if (!done && performance.now() - t0 < cfg.maxWait) return void setTimeout(go, 100);
      const at = Date.now() + cfg.lead;
      for (const n of fr) { const o = g.off[n]; N.send('bo_cd', { id: S.id, at: Math.round(at + (o && o.rtt <= 500 ? o.off : 0)), rtt: o ? Math.round(o.rtt) : -1 }, n);   /* race1 12 Dec: a clock estimate from a slow round trip (> 500 ms) is off by up to half of it: worse than trusting the PC clocks */ }
      count(at);
    };
    setTimeout(go, 400);
  }
  N.on('bo_ping', (d, from) => { if (ses.mine(d, from)) N.send('bo_pong', { id: d.id, t0: d.t0, t1: Date.now() }, from); });
  N.on('bo_pong', (d, from) => {
    if (!G || !ses.mine(d, from)) return; const t2 = Date.now(), rtt = t2 - d.t0, off = d.t1 - (d.t0 + t2) / 2;
    const o = G.off[from]; if (!o || rtt < o.rtt) G.off[from] = { rtt, off };
  });
  N.on('bo_cd', (d, from) => {
    if (!G || !ses.mine(d, from) || from !== G.S.host) return;
    if (d.late) { if (G.phase === 'sync') { G.phase = 'count'; go(); } return; }
    if (G.phase === 'sync') count(+d.at || Date.now() + 1500);
  });
  function count(at) {
    const g = G; g.phase = 'count'; g.at = at;
    const step = () => {
      if (G !== g || g.phase !== 'count') { cd.hidden = true; return; }
      const left = at - Date.now();
      if (left <= 0) { cd.textContent = 'BAKE!'; cd.hidden = false; setTimeout(() => { if (cd.textContent === 'BAKE!') cd.hidden = true; }, 900); return go(); }
      cd.textContent = String(Math.min(3, Math.ceil(left / 1000))); cd.hidden = false;
      setTimeout(step, Math.min(50, left));
    };
    step();
  }
  function go() {
    const g = G; if (!g) return;
    g.phase = 'bake'; g.startedAt = Date.now();
    const b = B();
    g.lr0 = b.lastResult || null;
    NET = { seed: g.seed, rng: null, recipes: {}, final: g.final, players: g.S.players.slice(), id: g.S.id, lr0: g.lr0 };
    g.recipes = NET.recipes;
    hook();
    if (!uiOpen()) b.open();
    b.start(g.final ? 'final' : g.ri);
    setTimeout(() => say('vs_start', 5), 700);
    drawSide();
  }
  /* ---------- progress out / in ---------- */
  function startPoll() { if (!poll) poll = setInterval(tick, 250); }
  function tick() {
    try {
      hook();
      const b = B(), S = b && b._S && b._S();
      /* closing the bake window = leaving the together bake; my shared recipe ends with it */
      if (!uiOpen()) {
        if (G && !G.ended) { const g = G; ses.quit(g.phase === 'bake' && !g.mine ? 'You left the bake.' : ''); }
        NET = null; cd.hidden = true; side.hidden = true; layout(false); if (!G) { clearInterval(poll); poll = 0; } return;
      }
      if (!ses.s && !G && S && S.mode === 'netwait') { b.menu(); if (!lastDone) layout(false); }   /* nobody said yes / asking was cancelled */
      if (!G) {
        if (NET && S && S.mode === 'judge' && b.lastResult && b.lastResult !== NET.lr0 && (!NET.final || S.fi >= 2)) NET = null;
        if (lastDone && S && S.mode === 'judge' && b.lastResult === lastDone.lr && !$('boVs')) drawVs();
        return;
      }
      if (G.phase !== 'bake') return;
      const m = mine();
      if (m) {
        G.prog[ME] = m;
        const k = m.st + '|' + m.acc, t = performance.now();
        if (k !== lastPr && t - lastPrT > 600) { lastPr = k; lastPrT = t; N.send('bo_pr', { id: G.S.id, st: m.st, n: m.n, acc: m.acc, fi: m.fi, lab: lab(), bi: myBi() }); compare(); }
        else if (t - lastPrT > 1200) { lastPrT = t; N.send('bo_pr', { id: G.S.id, st: m.st, n: m.n, acc: m.acc, fi: m.fi, lab: lab(), bi: myBi() }); }
      }
      /* my result: when the (last) bake is judged */
      if (!G.mine && S && S.mode === 'judge' && b.lastResult && b.lastResult !== G.lr0 && (!G.final || S.fi >= 2)) {
        const L = b.lastResult; G.lr = L; const fin = G.final && S.finalAvg && S.finalAvg.length ? Math.round(S.finalAvg.reduce((a, c) => a + c, 0) / S.finalAvg.length * 10) / 10 : L.overall;
        G.mine = { ov: fin, verdict: L.verdict, bake: L.bake, sc: L.scores, recipe: L.recipe, prize: !!(L.reward && L.reward.prize) };
        G.res[ME] = G.mine; NET = null;
        N.send('bo_res', { id: G.S.id, ov: fin, verdict: L.verdict, bake: L.bake, sc: L.scores, recipe: L.recipe });
        if (!allIn()) say('vs_first', 4);
        checkDone();
      }
      if (G && G.mine && S && S.mode === 'judge' && b.lastResult === G.lr && !$('boVs')) drawVs();
      drawSide();
    } catch (e) { console.warn('bake tick', e); }
  }
  N.on('bo_pr', (d, from) => { if (!G || !ses.mine(d, from)) return; G.prog[from] = { st: d.st | 0, n: d.n | 0, acc: d.acc == null ? null : +d.acc, fi: d.fi | 0, lab: String(d.lab || '').slice(0, 60), bi: d.bi == null ? null : d.bi | 0 }; drawSide(); signs(); });
  N.on('bo_res', (d, from) => {
    if (!G || !ses.mine(d, from)) return;
    G.res[from] = { ov: +d.ov || 0, verdict: String(d.verdict || '').slice(0, 60), bake: String(d.bake || ''), sc: d.sc && typeof d.sc === 'object' ? d.sc : {}, recipe: d.recipe };
    const p = G.prog[from]; if (p) p.st = p.n;
    if (!G.mine) say('vs_their_done', 4);
    checkDone(); drawSide(); if ($('boVs')) drawVs();
  });
  function compare() {
    if (!G || G.mine) return; const t = performance.now(); if (t - lastCmp < 20000) return;
    const me = G.prog[ME]; if (!me) return;
    let best = -1; for (const n of G.S.players) if (n !== ME && G.prog[n] && !G.res[n]) best = Math.max(best, G.prog[n].st);
    if (best < 0) return;
    if (me.st - best >= 3) { lastCmp = t; say('vs_ahead', 3, .8); } else if (best - me.st >= 3) { lastCmp = t; say('vs_behind', 3, .8); }
  }
  const allIn = () => !!G && G.S.players.every((n) => G.res[n]);
  function checkDone() {
    if (!G || !G.mine || !allIn() || G.ended) return;
    const g = G; g.ended = true; g.phase = 'done';
    const rows = g.S.players.slice().sort((a, b) => g.res[b].ov - g.res[a].ov), top = g.res[rows[0]].ov;
    const tie = rows.length > 1 && Math.abs(g.res[rows[1]].ov - top) < .05;
    g.winner = tie ? '' : rows[0];
    if (rows.length > 1) {
      if (tie) say('vs_draw', 5); else say(g.winner === ME ? 'vs_win' : 'vs_lose', 5);
      if (g.winner === ME && g.mine.prize) {   /* a little extra, only when this bake was one of today's 3 prize bakes */
        try { const M = W.__MONEY; if (M) { M.cash += cfg.bonus; if (M.save) M.save(); if (M.draw) M.draw(); g.bonus = cfg.bonus; } } catch (e) { console.warn('bake bonus', e); }
      }
    }
    api.last = { winner: g.winner, tie, res: JSON.parse(JSON.stringify(g.res)), bonus: g.bonus || 0, players: g.S.players.slice() };
    drawVs(); drawSide();
    if (!uiOpen()) endScreen(tie ? 'IT IS A DRAW' : g.winner === ME ? 'YOU WIN THE BAKE OFF' : nice(g.winner).toUpperCase() + ' WINS THE BAKE OFF', rows.map((n) => who(n) + '  ' + g.res[n].ov + ' / 10  ' + g.res[n].verdict.replace(/★/g, '').trim()));
    lastDone = g;
    ses.end('', true);   /* G becomes null; the results stay on screen through lastDone */
    clearTimeout(sideT); sideT = setTimeout(() => { if (!G && !ses.s) { side.hidden = true; layout(false); lastDone = null; try { B().signs && B().signs(null); } catch (_) {} } }, 45000);
  }
  let lastDone = null;
  const lab = () => { try { const b = B(); return (b && b.handsLabel && b.handsLabel()) || ''; } catch (_) { return ''; } };
  const myBi = () => { try { const b = B(); return b && b.benchNow ? b.benchNow() : null; } catch (_) { return null; } };
  /* name signs + what each baker is doing, over their bench */
  function signs() {
    try {
      const b = B(); if (!b || !b.signs) return; const g = G || lastDone; if (!g) return b.signs(null);
      const m = {}; for (const n of g.S.players) { const p = n === ME ? Object.assign({}, g.prog[n] || {}, { bi: myBi(), lab: lab() }) : g.prog[n]; if (p && p.bi != null) m[p.bi] = { n: who(n), t: g.res[n] ? 'DONE ' + g.res[n].ov + ' / 10' : (p.lab || (g.phase === 'bake' ? 'baking' : 'getting ready')) }; }
      b.signs(m);
    } catch (e) { console.warn('bake signs', e); }
  }
  setInterval(() => { if (G || lastDone) signs(); }, 500);
  function bye(name) { if (G && G.S.players.length >= 2) N.toast(nice(name) + ' left the bake.'); }
  function say(cat, pri, prob) { try { const b = B(); if (!b || !b.say) return; if (prob != null && Math.random() > prob) return; b.say(cat, pri); } catch (_) {} }
  /* ---------- drawing ---------- */
  function drawSide() {
    const g = G || lastDone; if (!g || !uiOpen()) { if (!G) side.hidden = true; return; }
    let h = '<b class="h">BAKE TOGETHER</b><div style="text-align:center">' + esc(pickName(g)) + '</div>';
    for (const n of g.S.players) {
      const r = g.res[n], p = g.prog[n];
      const pct = r ? 100 : p && p.n ? Math.round(p.st / p.n * 100) : 0;
      const line = r ? 'DONE · ' + r.ov + ' / 10' + (g.winner === n ? ' · WINNER' : '') : p ? 'step ' + Math.min(p.n, p.st + 1) + ' / ' + p.n + (p.acc != null ? ' · ' + p.acc + '%' : '') : g.phase === 'bake' ? 'baking...' : 'ready';
      h += '<div class="p"><i>' + esc(who(n)) + '</i> ' + esc(line) + '<div class="bar"><u style="width:' + pct + '%"></u></div></div>';
    }
    h += '<small>' + (g.phase === 'done' ? (g.winner ? (g.winner === ME ? 'You win!' : esc(nice(g.winner)) + ' wins!') : 'A draw!') + (g.bonus ? ' +' + g.bonus + ' kr' : '') : 'accuracy = your scores so far · Esc leaves') + '</small>';
    if (side.innerHTML !== h) side.innerHTML = h;
    side.hidden = false; layout(true);
  }
  function drawVs() {
    const g = G || lastDone; if (!g || !g.mine) return;
    const body = $('boBody'); if (!body) return;
    let box = $('boVs'); if (!box) { box = document.createElement('div'); box.id = 'boVs'; const bunt = body.querySelector('h2'); if (bunt && bunt.nextSibling) body.insertBefore(box, bunt.nextSibling); else body.prepend(box); }
    const ps = g.S.players, done = ps.every((n) => g.res[n]);
    const rowsDef = [['Weighing', 'weigh'], ['Into the bowl', 'order'], ['Mix', 'mix'], ['Shape', 'shape'], ['Oven', 'oven'], ['The bake', 'bake']];
    const head = done ? (g.winner ? (g.winner === ME ? 'YOU WIN THE BAKE OFF!' : nice(g.winner).toUpperCase() + ' WINS THE BAKE OFF!') : 'IT IS A DRAW!') : 'HEAD TO HEAD';
    let h = '<h4>' + esc(head) + '</h4><table><tr><th></th>' + ps.map((n) => '<th' + (g.winner === n ? ' class="w"' : '') + '>' + esc(who(n)) + '</th>').join('') + '</tr>';
    if (!g.final) for (const [lbl, k] of rowsDef) h += '<tr><td>' + lbl + '</td>' + ps.map((n) => { const r = g.res[n]; const v = r && r.sc ? r.sc[k] : null; return '<td>' + (r ? (v == null ? '5' : Math.round(v * 10) / 10) : '…') + '</td>'; }).join('') + '</tr>';
    h += '<tr><td><b>' + (g.final ? 'THE FINAL' : 'OVERALL') + '</b></td>' + ps.map((n) => { const r = g.res[n]; return '<td' + (g.winner === n ? ' class="w"' : '') + '><b>' + (r ? r.ov + ' / 10' : (g.prog[n] ? 'step ' + Math.min(g.prog[n].n, g.prog[n].st + 1) + '/' + g.prog[n].n : 'baking…')) + '</b></td>'; }).join('') + '</tr>';
    h += '<tr><td>Verdict</td>' + ps.map((n) => '<td style="font-size:11px">' + esc(g.res[n] ? g.res[n].verdict.replace(/★/g, '').trim() : 'still baking') + '</td>').join('') + '</tr></table>';
    if (done && g.bonus) h += '<div class="sub">Winner bonus: <b>+' + g.bonus + ' kr</b></div>';
    else if (done && g.winner === ME) h += '<div class="sub">No winner bonus: this was not one of today\'s 3 prize bakes.</div>';
    if (box.innerHTML !== h) box.innerHTML = h;
  }
  const api = W.__PLAY_BAKE = {
    cfg, last: null,
    ask: (n, choice) => { pickFor = n; return netGo(choice == null ? 0 : choice); },
    quit: () => ses.quit(),
    state: () => {
      const g = G || lastDone;
      return {
        on: !!G && !G.ended, phase: g ? g.phase : null, host: g ? g.S.host : null, players: g ? g.S.players.slice() : [], ri: g ? g.ri : null, final: g ? g.final : null, seed: g ? g.seed : null,
        at: g ? g.at : 0, startedAt: g ? g.startedAt : 0, prog: g ? JSON.parse(JSON.stringify(g.prog)) : {}, res: g ? JSON.parse(JSON.stringify(g.res)) : {}, winner: g ? g.winner : null, bonus: g ? g.bonus || 0 : 0,
        net: NET ? { seed: NET.seed } : null, recipes: g && g.recipes ? JSON.parse(JSON.stringify(g.recipes)) : {}, off: g ? g.off : {}, session: ses.s ? ses.s.state : null, side: !side.hidden,
      };
    },
  };
  hook(); setTimeout(hook, 3000);
}
