/* SAVE JULIUS - TV page core: room code + QR, relay link, players, lobby + name race, sound and voice.
   The map, Julius, drones and the run script live in game.js (it uses window.H from here). */
(() => {
  const $ = (id) => document.getElementById(id);
  const { MORSE, BACK, pretty, NAMES, NICE, COLOR, q } = JN;
  const ROOM_LETTERS = 'ETIANMSODKRU';
  const DRINK_ICON = { B: '\u{1F37A}', G: '\u{1F377}', S: '\u{1F964}', W: '\u{1F4A7}' };

  /* ---------- room code (kept for 8 h so a reload keeps the phones) ---------- */
  let room = q.get('room') || '';
  try { const o = JSON.parse(localStorage.getItem('jh_room') || 'null'); if (!room && o && Date.now() - o.t < 8 * 3600e3) room = o.r; } catch (e) {}
  if (!/^[A-Z]{4}$/.test(room)) room = Array.from({ length: 4 }, () => ROOM_LETTERS[Math.floor(Math.random() * ROOM_LETTERS.length)]).join('');
  try { localStorage.setItem('jh_room', JSON.stringify({ r: room, t: Date.now() })); } catch (e) {}
  const pu = new URL('phone.html', location.href); pu.search = ''; pu.searchParams.set('r', room);
  for (const k of ['relay', 'key']) if (q.get(k)) pu.searchParams.set(k, q.get(k));
  $('roomcode').textContent = room; $('roommorse').textContent = room.split('').map((c) => pretty(MORSE[c])).join('   ');
  $('url').textContent = pu.href; QR.draw($('qr'), pu.href, 6);

  /* ---------- players ---------- */
  const P = {}; for (const n of NAMES) P[n] = { n, on: false, last: 0, dr: '', away: false, live: '', pend: '', tap: 0 };
  const H = window.H = { room, P, NAMES, phase: 'title', ask: null, onVote: null, onRace: null, onTap: null, drinkingOn: true, mercyOn: true };
  H.active = () => NAMES.filter((n) => P[n].on && !P[n].away);
  H.online = () => NAMES.filter((n) => P[n].on);

  /* ---------- relay ---------- */
  let net = null, myName = q.get('as') || 'julius';
  function link(name) {
    myName = name;
    net = JN.connect(name, {
      onStatus: (s) => { H.relay = s; if (s === 'online') push(); drawLobby(); },
      onBad: (why) => {
        if (why === 'name' && name === 'julius') {   /* relay not patched yet: borrow a player slot (see RELAY_PATCH.diff) */
          const fb = q.get('fallback') || 'chris';
          warn(`Relay does not know the TV yet (RELAY_PATCH.diff not deployed): the TV uses ${NICE[fb]}'s slot, so only 2 phones can join.`);
          P[fb].away = true; P[fb].blocked = true; setTimeout(() => link(fb), 300);
        } else if (why === 'other') warn('A newer TV page took over the radio. This one is switched off: close it, or reload it to take over again.');
      },
      onPeer: (t, n) => { if (t === 'leave' && P[n]) { P[n].on = false; drawLobby(); H.onPeerChange && H.onPeerChange(); } },
      onMsg,
    });
  }
  function warn(t) { const w = $('warn'); w.textContent = t; w.classList.remove('hide'); }
  H.send = (k, d, to) => net && net.send(k, Object.assign({ r: room }, d), to);
  /* host state for the phones: ph lobby|race|ask|wait|end, id = current question id, w = seconds left */
  H.state = { ph: 'wait', id: 'title' };
  function push() {
    const s = H.state, d = { ph: s.ph };
    if (s.id) d.id = s.id; if (s.deadline) d.w = Math.max(1, Math.round((s.deadline - Date.now()) / 1000)); if (s.nc) d.nc = 1; if (s.gap) d.gap = s.gap; if (s.o) d.o = s.o;
    if (s.ph === 'race') d.fin = H.race ? H.race.fin.map((f) => f.n) : [];
    H.send('jh', d);
  }
  H.setState = (s) => { H.state = s; push(); };
  setInterval(push, 2500);
  H.drinkMsg = (list, why) => H.send('jd', { n: list, w: why || '' });

  function onMsg(k, d, from) {
    if (!d || d.r !== room || !P[from]) return;
    const p = P[from], was = p.on; p.last = Date.now(); p.on = true;
    if (k === 'jj') { if (d.dr && DRINK_ICON[d.dr]) p.dr = d.dr; push(); if (!was) { H.sfx('join'); H.onJoin && H.onJoin(from); } }
    else if (k === 'jk') { p.tap = Date.now(); if (H.state.ph === 'lobby' || H.state.ph === 'race') { p.pend += d.e === '-' ? '-' : '.'; } H.onTap && H.onTap(from); if (!H.state.nc) H.tapBeep(from, d.e); }
    else if (k === 'jl') { p.live = String(d.t || '').toUpperCase().replace(/[^A-Z0-9?]/g, '').slice(0, 12); p.pend = ''; if (H.state.ph === 'race') H.raceInput(from, p.live); }
    else if (k === 'jm') { if (H.onVote) H.onVote(from, String(d.t || '').toUpperCase().replace(/[^A-Z0-9?]/g, '').slice(0, 8), d.id, d.ms); }
    if (!was) { drawLobby(); H.onPeerChange && H.onPeerChange(); }
    drawLobby();
  }
  setInterval(() => { let ch = false; for (const n of NAMES) if (P[n].on && Date.now() - P[n].last > 16000) { P[n].on = false; ch = true; } if (ch) { drawLobby(); H.onPeerChange && H.onPeerChange(); } }, 2000);

  /* ---------- lobby ---------- */
  const slots = $('slots');
  for (const n of NAMES) { const s = document.createElement('div'); s.className = 'slot'; s.id = 'slot_' + n; s.innerHTML = `<div class="place"></div><div class="dr"></div><img src="img/${n}-head.png" style="background:${COLOR[n]}"><div class="nm">${NICE[n].toUpperCase()}</div><div class="st">waiting...</div><div class="live"></div><div class="pend"></div>`; slots.append(s); }
  function drawLobby() {
    for (const n of NAMES) {
      const p = P[n], s = $('slot_' + n);
      s.classList.toggle('on', p.on);
      s.querySelector('.st').textContent = p.blocked ? 'TV uses this slot' : p.on ? 'ONLINE' : 'waiting...';
      s.querySelector('.dr').textContent = p.on && p.dr ? DRINK_ICON[p.dr] : '';
      const W = n.toUpperCase(); let g = 0; while (g < p.live.length && p.live[g] === W[g]) g++;
      s.querySelector('.live').innerHTML = H.phase === 'race' ? p.live.slice(0, g) + (g < p.live.length ? `<span style="color:#ff4a3a">${p.live.slice(g)}</span>` : '') : p.live.replace(/</g, '');
      s.querySelector('.pend').textContent = pretty(p.pend);
    }
    const on = H.online().length;
    $('enter').classList.toggle('hide', H.phase !== 'title'); $('lobby').classList.toggle('title', H.phase === 'title'); $('lobby').classList.toggle('login', H.phase === 'lobby');
    $('lobbyhint').innerHTML = H.phase === 'title' ? '<b>PRESS ENTER</b> (or click) TO PLAY' + (H.soloMode ? ' &middot; SOLO TEST' : '') : H.soloMode && H.phase === 'lobby' ? `SOLO TEST: join with one phone and the game starts by itself. ${on}/3 online` : H.phase === 'race' ? '<b>NAME RACE!</b> Spell your name in Morse. Fastest thumb wins.'
      : (H.relay !== 'online' ? 'Connecting to the radio relay...' : on === 3 ? 'All three operators online! <b>ENTER</b> = start the name race.'
      : `Scan the code with your phone. Everything is typed in Morse. ${on}/3 online` + (on ? ' &middot; <b>ENTER</b> = start anyway' : ''));
    H.drawCards && H.drawCards();
  }
  H.drawLobby = drawLobby;
  setInterval(() => { for (const n of NAMES) if (P[n].pend && Date.now() - P[n].tap > 1400) { P[n].pend = ''; } drawLobby(); }, 500);

  /* ---------- name race ---------- */
  H.startRace = () => {
    H.phase = 'race'; H.race = { t0: Date.now(), fin: [] };
    for (const n of NAMES) { P[n].live = ''; P[n].pend = ''; $('slot_' + n).querySelector('.place').textContent = ''; $('slot_' + n).classList.remove('won'); }
    H.setState({ ph: 'race', id: 'race' + Date.now() }); drawLobby();
  };
  H.raceInput = (n, t) => {
    const R = H.race; if (!R || R.done || R.fin.find((f) => f.n === n)) return;
    if (t === n.toUpperCase()) {
      const ms = Date.now() - R.t0; R.fin.push({ n, ms }); const place = R.fin.length;
      $('slot_' + n).querySelector('.place').textContent = ['1ST!', '2ND', '3RD'][place - 1] + ' ' + (ms / 1000).toFixed(1) + 's';
      if (place === 1) { $('slot_' + n).classList.add('won'); H.sfx('cheer'); H.confetti(); }
      else H.sfx('ding');
      push(); H.onRace && H.onRace(n, place, ms);
    }
  };

  /* ---------- sound ---------- */
  let AC = null;
  const ac = () => { if (!AC) AC = JN.audio(); return AC; };
  /* volume panel values (V key or the gear): master, music, voice (Julius + radio static), sfx (beeps, drones, stings) */
  const VOL = Object.assign({ master: 0.9, music: 0.5, voice: 1, sfx: 0.8 }, (() => { try { return JSON.parse(localStorage.getItem('jh_vol') || '{}'); } catch (e) { return {}; } })());
  H.VOL = VOL; const vM = () => VOL.master * VOL.music, vV = () => VOL.master * VOL.voice, vS = () => VOL.master * VOL.sfx;
  /* music: Spy Glass (Christmas layer) for the lobby, the hack and sneaking; Investigations when it gets tense; Frost Waltz for the finale */
  const MUSIC = { lobby: 'music/new/hidden_agenda.m4a', sneak: 'music/new/spy_glass_xmas.m4a', tense: 'music/new/investigations.m4a', victory: 'music/victory.m4a', cozy: 'music/cozy.m4a' };
  const mus = {}; let musNow = null, duck = 1, duckTarget = 1, musVol = 0.9;
  for (const k in MUSIC) { const f = MUSIC[k]; if (!mus[f]) { const a = new Audio(f); a.loop = k !== 'victory'; a.preload = 'auto'; a.volume = 0; mus[f] = a; } }
  H.music = (k) => { const f = k && MUSIC[k]; if (musNow === f) return; musNow = f; for (const m in mus) if (m !== f) mus[m].fadeOut = true; if (f) { const a = mus[f]; a.fadeOut = false; if (a.paused) { a.currentTime = 0; a.play().catch(() => {}); } } };
  const stat = new Audio('sfx/static.m4a'); stat.loop = true; stat.volume = 0;
  let statTarget = 0;
  H.staticLevel = (v) => { statTarget = v; if (v > 0 && stat.paused) stat.play().catch(() => {}); };
  const drone = new Audio('sfx/drone.m4a'); drone.loop = true; drone.volume = 0; let droneTarget = 0;
  H.droneLevel = (v) => { droneTarget = v; if (v > 0 && drone.paused) drone.play().catch(() => {}); };
  H.duck = (v) => { duckTarget = v; }; H.duckNow = () => duck;
  setInterval(() => {
    duck += (duckTarget - duck) * 0.2;
    for (const k in mus) { const a = mus[k], tgt = a.fadeOut ? 0 : musVol * duck * vM(); a.volume = Math.max(0, Math.min(1, a.volume + (tgt - a.volume) * 0.15)); if (a.fadeOut && a.volume < 0.01 && !a.paused) a.pause(); }
    stat.volume = Math.max(0, Math.min(1, stat.volume + (statTarget * vV() - stat.volume) * 0.3)); if (statTarget === 0 && stat.volume < 0.005 && !stat.paused) stat.pause();
    drone.volume = Math.max(0, Math.min(1, drone.volume + (droneTarget * vS() - drone.volume) * 0.1)); if (droneTarget === 0 && drone.volume < 0.005 && !drone.paused) drone.pause();
  }, 50);
  const FILES = { cheer: 'sfx/cheer.m4a', trombone: 'sfx/trombone.m4a', drumroll: 'sfx/drumroll.m4a' };
  let bus = null; const out = () => { const a = ac(); if (!a) return null; if (!bus) { bus = a.createGain(); bus.connect(a.destination); } bus.gain.value = vS(); return bus; };
  function note(f, t0, dur, type, vol) { const a = ac(); if (!a) return; const o = a.createOscillator(), g = a.createGain(); o.type = type || 'square'; o.frequency.setValueAtTime(f, a.currentTime + t0); g.gain.setValueAtTime(0, a.currentTime + t0); g.gain.linearRampToValueAtTime(vol || 0.08, a.currentTime + t0 + 0.005); g.gain.setTargetAtTime(0, a.currentTime + t0 + dur * 0.7, dur * 0.15); o.connect(g).connect(out()); o.start(a.currentTime + t0); o.stop(a.currentTime + t0 + dur + 0.2); }
  function noise(t0, dur, vol, hp) { const a = ac(); if (!a) return; const b = a.createBuffer(1, a.sampleRate * dur, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length); const s = a.createBufferSource(), g = a.createGain(), f = a.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp || 800; s.buffer = b; g.gain.value = vol || 0.2; s.connect(f).connect(g).connect(out()); s.start(a.currentTime + t0); }
  H.playFile = (f, v) => { const a = new Audio(f); a.volume = Math.min(1, (v || 1) * vS()); a.play().catch(() => {}); return a; };
  H.sfx = (k) => {
    if (FILES[k]) return H.playFile(FILES[k], k === 'cheer' ? 0.7 : 0.6);
    if (k === 'join') { note(660, 0, .08); note(990, .09, .12); }
    else if (k === 'ding') { note(1320, 0, .15, 'triangle', .12); }
    else if (k === 'spotted') { [880, 830, 784, 740, 330].forEach((f, i) => note(f, i * .09, .12, 'square', .12)); noise(0, .4, .15); }
    else if (k === 'alarm') { for (let i = 0; i < 6; i++) note(i % 2 ? 660 : 880, i * .16, .14, 'square', .07); }
    else if (k === 'jingle') { [523, 659, 784, 1047, 988].forEach((f, i) => note(f, i * .14, .14, 'square', .07)); noise(.72, .25, .25, 300); }
    else if (k === 'tick') { note(1800, 0, .03, 'square', .05); }
    else if (k === 'reveal') { note(392, 0, .06); note(523, .07, .06); }
    else if (k === 'glug') { for (let i = 0; i < 5; i++) note(180 + Math.random() * 80, i * .13, .1, 'sine', .25); }
    else if (k === 'pins') { noise(0, .6, .5, 200); for (let i = 0; i < 8; i++) note(900 + Math.random() * 900, .02 + i * .04, .05, 'triangle', .08); }
    else if (k === 'plough') { noise(0, 2.5, .3, 60); }
    else if (k === 'squeal') { const a = ac(); if (!a) return; const o = a.createOscillator(), g = a.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(2400, a.currentTime); o.frequency.linearRampToValueAtTime(3800, a.currentTime + 1.5); g.gain.value = .05; o.connect(g).connect(out()); o.start(); o.stop(a.currentTime + 1.6); }
  };
  const PITCH = { marius: 600, chris: 700, martin: 800 };
  H.tapBeep = (n, e) => { if (!AC) return; note(PITCH[n] || 700, 0, e === '-' ? .22 : .07, 'sine', .06); H.duck(Math.min(duckTarget, 0.6)); clearTimeout(H._tb); H._tb = setTimeout(() => H.duck(H.talking ? (H.quiet ? 0.08 : 0.4) : 1), 400); };

  /* ---------- Julius speaks: real recording if voice/<id>.m4a exists, else subtitle + radio static and beeps (no computer voices) ---------- */
  const have = {}; let haveList = null;
  fetch('voice/list.json', { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).then((l) => { haveList = Array.isArray(l) ? new Set(l) : null; }).catch(() => {});
  H.say = (id, opt) => new Promise((res) => {
    opt = opt || {};
    const text = opt.text || window.LINES[id] || id;
    const sub = $('sub'); $('subt').textContent = text; sub.classList.remove('hide'); sub.classList.toggle('fake', !!opt.fake);
    sub.querySelector('b').textContent = opt.who || (opt.fake ? '???:' : 'JULIUS:');
    H.talking = true; H.duck(H.quiet ? 0.08 : 0.4); H.waveOn = true;
    let done = false; const fin = () => { if (done) return; done = true; H.talking = false; H.waveOn = false; H.staticLevel(0); H.duck(1); if (!opt.keep) setTimeout(() => { if (!H.talking) sub.classList.add('hide'); }, 600); res(); };
    H.skipLine = fin;
    const fallback = () => { H.staticLevel(0.16); const a = ac(); if (a) { note(1200, 0, .05, 'square', .04); note(1500, .08, .05, 'square', .04); } const w = text.split(/\s+/).length; setTimeout(fin, Math.max(2200, 900 + w * 330) * (opt.slow || 1) / (Number(q.get('fast')) || 1)); };
    if (!id || (haveList && !haveList.has(id))) return fallback();
    const a = new Audio('voice/' + id + '.m4a'); H.voice = a; a.volume = Math.min(1, vV());
    a.onerror = fallback; a.onended = fin;
    a.play().then(() => H.staticLevel(0.04)).catch(fallback);
  });
  H.replay = null;

  /* ---------- volume panel ---------- */
  (function () {
    const g = document.createElement('div'); g.id = 'gear'; g.textContent = '\u2699'; g.title = 'Sound (V)'; document.body.append(g);
    const pn = document.createElement('div'); pn.id = 'volpanel'; pn.className = 'hide';
    pn.innerHTML = '<b>SOUND</b>' + [['master', 'MASTER'], ['music', 'MUSIC'], ['voice', 'JULIUS VOICE'], ['sfx', 'EFFECTS + BEEPS']].map(([k, l]) => `<label>${l}<input type="range" min="0" max="100" data-k="${k}" value="${Math.round(VOL[k] * 100)}"><span>${Math.round(VOL[k] * 100)}</span></label>`).join('') + '<div class="row"><button id="vtest">TEST JULIUS</button><button id="vbeep">TEST BEEP</button><button id="vclose">CLOSE (V)</button></div>';
    document.body.append(pn);
    pn.addEventListener('input', (e) => { const k = e.target.dataset.k; if (!k) return; VOL[k] = e.target.value / 100; e.target.nextSibling.textContent = e.target.value; try { localStorage.setItem('jh_vol', JSON.stringify(VOL)); } catch (x) {} if (H.voice) H.voice.volume = Math.min(1, vV()); });
    const tog = () => pn.classList.toggle('hide'); H.toggleVol = tog;
    g.onclick = tog; pn.querySelector('#vclose').onclick = tog;
    pn.querySelector('#vtest').onclick = () => { ac(); H.say('jj_rule2'); };
    pn.querySelector('#vbeep').onclick = () => { ac(); H.tapBeep('chris', '.'); setTimeout(() => H.tapBeep('chris', '-'), 250); H.sfx('ding'); };
    window.addEventListener('keydown', (e) => { if ((e.key === 'v' || e.key === 'V') && !(H.isTyping && H.isTyping())) { e.stopImmediatePropagation(); tog(); } }, true);
  })();

  /* ---------- confetti (pixel) ---------- */
  H.confettiList = [];
  H.confetti = () => { for (let i = 0; i < 120; i++) H.confettiList.push({ x: 240 + (Math.random() - .5) * 60, y: 120, vx: (Math.random() - .5) * 6, vy: -Math.random() * 6 - 2, c: ['#ffe27a', '#ff5a3c', '#7dff7a', '#3f8fd8', '#fff'][i % 5], t: 0 }); };

  /* ---------- big text overlays ---------- */
  H.showDrink = (names, why, dbl) => new Promise((res) => {
    const d = $('drinkfx'); $('drinkname').innerHTML = names.map((n) => NICE[n].toUpperCase()).join(' + ') + (dbl ? ',<br>DOUBLE SIP!' : ',<br>DRINK!');
    $('drinkwhy').textContent = why || ''; d.querySelector('.mug').textContent = names.length === 1 && P[names[0]].dr ? DRINK_ICON[P[names[0]].dr] : '\u{1F37A}';
    d.classList.remove('hide'); setTimeout(() => { d.classList.add('hide'); res(); }, 2600);
  });
  H.showCheer = (text) => { const c = $('cheer'); $('cheername').textContent = text; c.classList.remove('hide'); setTimeout(() => c.classList.add('hide'), 3000); };
  H.flash = () => { const f = $('flash'); f.style.transition = 'none'; f.style.opacity = .6; requestAnimationFrame(() => { f.style.transition = 'opacity .6s'; f.style.opacity = 0; }); };
  H.DRINK_ICON = DRINK_ICON;

  /* ---------- tune in (browsers only play sound after a click or key) ---------- */
  const tune = $('tune');
  /* the title screen itself is the 'tune in' click: Enter or a click unlocks sound and starts the satellite hack (game.js) */
  function unlock() { ac(); tune.classList.add('hide'); }
  window.addEventListener('pointerdown', unlock); window.addEventListener('keydown', unlock);
  H.unlock = unlock;

  drawLobby();
  link(myName);
  window.__HOST = H;
})();
