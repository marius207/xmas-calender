/* Shared by host.html (TV) and phone.html: Morse table + the link to the game's online relay.
   The relay (online/worker.js) only passes small JSON messages between named sockets and stores nothing.
   Party messages ride on its generic "game" message: {t:'game', k, d, to?}. Every d carries r = the short party room code,
   so only this party's TV and phones listen to each other.
   Keys: jj join/ping (phone), jk live key element (phone), jm sent Morse (phone), jh host state (TV), jr result (TV), jd drink (TV), jx secret (TV -> one phone). */
(function () {
  const MORSE = { A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--',
    N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
    0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.' };
  const BACK = {}; for (const k in MORSE) BACK[MORSE[k]] = k;
  /* "-. ..." (letters split by space, words by " / ") -> "NS" ; unknown pattern -> "?" */
  const decode = (code) => String(code || '').trim().split(/\s*\/\s*/).map((w) => w.split(/\s+/).filter(Boolean).map((c) => BACK[c] || '?').join('')).join(' ');
  const encode = (txt) => String(txt).toUpperCase().split(' ').map((w) => w.split('').map((c) => MORSE[c] || '').join(' ')).join(' / ');
  const pretty = (code) => code.replace(/\./g, '\u2022').replace(/-/g, '\u2014');   /* • and — */
  const NAMES = ['marius', 'chris', 'martin'];
  const NICE = { marius: 'Marius', chris: 'Chris', martin: 'Martin', julius: 'Julius' };
  const COLOR = { marius: '#e0483c', chris: '#3f8fd8', martin: '#46b05e' };
  const q = new URLSearchParams(location.search);

  /* relay address + key: ?relay=ws://... (&key=...) for local tests, else ../data/online.json like the game */
  async function relayConfig() {
    if (q.get('relay')) return { url: q.get('relay'), room: q.get('key') || (await fetch('../data/online.json').then((r) => r.json()).catch(() => ({}))).room };
    const c = await fetch('../data/online.json', { cache: 'no-store' }).then((r) => r.json());
    return { url: c.url, room: c.room };
  }

  /* connect(name, {onMsg, onStatus, onBad}) -> {send(k,d,to), close(), get open} ; reconnects by itself */
  function connect(name, h) {
    let ws = null, cfg = null, dead = false, tries = 0, ping = null, opened = false;
    const st = (s) => h.onStatus && h.onStatus(s);
    async function go() {
      if (dead) return;
      try { cfg = cfg || await relayConfig(); } catch (e) { st('noconfig'); setTimeout(go, 3000); return; }
      st('connecting');
      try { ws = new WebSocket(cfg.url); } catch (e) { st('down'); setTimeout(go, 2000); return; }
      ws.onopen = () => { tries = 0; ws.send(JSON.stringify({ t: 'hello', name, room: cfg.room, where: 'lobby' })); };
      ws.onmessage = (ev) => {
        if (ev.data === 'q') return;
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m.t === 'hi') { opened = true; st('online'); h.onHi && h.onHi(m.players || []); return; }
        if (m.t === 'bad') { opened = false; h.onBad && h.onBad(m.why); if (m.why === 'name' || m.why === 'room' || m.why === 'other') dead = true; return; }
        if (m.t === 'join' || m.t === 'leave') { h.onPeer && h.onPeer(m.t, m.n); return; }
        if (m.t === 'game' && m.d && typeof m.d === 'object') h.onMsg && h.onMsg(m.k, m.d, m.n);
      };
      ws.onclose = () => { opened = false; clearInterval(ping); if (dead) { st('closed'); return; } st('down'); setTimeout(go, Math.min(4000, 400 * ++tries)); };
      ws.onerror = () => {};
      clearInterval(ping); ping = setInterval(() => { try { ws.readyState === 1 && ws.send('p'); } catch (e) {} }, 20000);
    }
    go();
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !dead && (!ws || ws.readyState > 1)) { tries = 0; go(); } });
    return {
      send(k, d, to) { if (!ws || ws.readyState !== 1 || !opened) return false; const o = { t: 'game', k, d }; if (to) o.to = to; const s = JSON.stringify(o); if (s.length > 1000) return false; ws.send(s); return true; },
      close() { dead = true; try { ws.send(JSON.stringify({ t: 'bye' })); ws.close(); } catch (e) {} },
      get open() { return opened; },
    };
  }

  /* little beeper: a sine tone at freq while a key is held (Web Audio, unlocked by the first tap) */
  let AC = null;
  function audio() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (AC && AC.state === 'suspended') AC.resume(); return AC; }
  function tone(freq, vol) {
    const a = audio(); if (!a) return () => {};
    const o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.value = freq || 640;
    g.gain.setValueAtTime(0, a.currentTime); g.gain.linearRampToValueAtTime(vol || 0.2, a.currentTime + 0.01);
    o.connect(g).connect(a.destination); o.start();
    return () => { try { g.gain.setTargetAtTime(0, a.currentTime, 0.01); o.stop(a.currentTime + 0.06); } catch (e) {} };
  }
  function blip(freq, ms, vol) { const stop = tone(freq, vol); setTimeout(stop, ms || 80); }

  window.JN = { MORSE, BACK, decode, encode, pretty, NAMES, NICE, COLOR, q, connect, audio, tone, blip };
})();
