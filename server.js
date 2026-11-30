#!/usr/bin/env node
/* Aetherfall shared-world server — zero dependencies (Node 18+).
   Serves index.html and runs one persistent world over WebSockets:
   player presence & movement, chat (say/shout/party/whisper), friends,
   parties (incl. public parties), item & gold mail, inspection, shared
   world-monster health/kill credit/respawns, and a shared day/night clock.
   Usage:  node server.js            (PORT env var, default 8080)
           Open http://<this-computer's-LAN-IP>:8080 on every device. */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os');
const PORT = +process.env.PORT || 8080;
const ROOT = __dirname;
const DATA_FILE = process.env.DATA_FILE || path.join(ROOT, 'world-data.json');
const VERSION = 1;

/* ---------------- persistence ---------------- */
let DB = { users: {}, friends: {}, reqs: {}, mail: {} }; // users: id -> {name, token, last}
try { DB = Object.assign(DB, JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))); } catch (e) { }
let dirty = false; const markDirty = () => { dirty = true; };
setInterval(() => { if (!dirty) return; dirty = false; fs.writeFile(DATA_FILE + '.tmp', JSON.stringify(DB), e => { if (!e) fs.rename(DATA_FILE + '.tmp', DATA_FILE, () => { }); }); }, 5000);

/* ---------------- HTTP ---------------- */
const server = http.createServer((req, res) => {
  const u = decodeURIComponent((req.url || '/').split('?')[0]);
  if (u === '/health') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: true, players: clients.size, version: VERSION })); }
  const file = u === '/' ? 'index.html' : u.replace(/^\/+/, '');
  if (file.includes('..') || !/^[\w.-]+$/.test(file) || !/\.(html|png|ico|txt|json)$/.test(file) || file === path.basename(DATA_FILE)) { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(path.join(ROOT, file), (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'content-type': file.endsWith('.html') ? 'text/html; charset=utf-8' : file.endsWith('.png') ? 'image/png' : 'text/plain', 'cache-control': 'no-cache' }); res.end(buf);
  });
});

/* ---------------- minimal WebSocket (RFC 6455) ---------------- */
server.on('upgrade', (req, sock) => {
  if (!/websocket/i.test(req.headers.upgrade || '') || !req.headers['sec-websocket-key']) return sock.destroy();
  const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  sock.setNoDelay(true);
  const c = { sock, buf: Buffer.alloc(0), frag: [], alive: true, id: null, ip: req.socket.remoteAddress };
  sock.on('data', d => { c.buf = Buffer.concat([c.buf, d]); if (c.buf.length > 1 << 20) return sock.destroy(); parseFrames(c); });
  sock.on('close', () => drop(c)); sock.on('error', () => drop(c));
});
function parseFrames(c) {
  for (;;) {
    const b = c.buf; if (b.length < 2) return;
    const fin = b[0] & 0x80, op = b[0] & 0x0f, masked = b[1] & 0x80; let len = b[1] & 0x7f, off = 2;
    if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; } else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
    if (len > 1 << 20) return c.sock.destroy();
    const mOff = off; if (masked) off += 4; if (b.length < off + len) return;
    let payload = b.subarray(off, off + len); if (masked) { const m = b.subarray(mOff, mOff + 4); payload = Buffer.from(payload); for (let i = 0; i < payload.length; i++) payload[i] ^= m[i & 3]; }
    c.buf = b.subarray(off + len);
    if (op === 8) { try { c.sock.end(Buffer.from([0x88, 0])); } catch (e) { } return drop(c); }
    if (op === 9) { sendRaw(c, payload, 10); continue; }
    if (op === 10) { c.alive = true; continue; }
    if (op === 1 || op === 0) { c.frag.push(payload); if (fin) { const txt = Buffer.concat(c.frag).toString('utf8'); c.frag = []; let m; try { m = JSON.parse(txt); } catch (e) { continue; } try { onMsg(c, m); } catch (e) { console.error('msg error', e); } } }
  }
}
function sendRaw(c, payload, op = 1) {
  if (c.sock.destroyed) return; const len = payload.length; let h;
  if (len < 126) h = Buffer.from([0x80 | op, len]); else if (len < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(len, 2); } else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(len), 2); }
  try { c.sock.write(Buffer.concat([h, payload])); } catch (e) { }
}
const send = (c, m) => c && sendRaw(c, Buffer.from(JSON.stringify(m)));
setInterval(() => { for (const c of clients.values()) { if (!c.alive) { c.sock.destroy(); continue; } c.alive = false; sendRaw(c, Buffer.alloc(0), 9); } }, 20000);

/* ---------------- world state ---------------- */
const clients = new Map(); // id -> client
const byName = () => { const m = new Map(); for (const c of clients.values()) m.set(c.p.name.toLowerCase(), c); return m; };
const parties = new Map(); let partySeq = 1;
const enemies = new Map(); // index -> {hp, mhp, dead, last, credit:Set}
let hour = 9; const T0 = Date.now();
setInterval(() => { hour = (hour + 1 / 60) % 24; }, 1000); // 1 real minute = 1 game hour
const clean = (s, n = 160) => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, '').slice(0, n);
const pub = c => ({ id: c.id, name: c.p.name, look: c.p.look, job: c.p.job, lvl: c.p.lvl, title: c.p.title || '' });
const userName = id => (clients.get(id) && clients.get(id).p.name) || (DB.users[id] && DB.users[id].name) || 'Someone';
function broadcast(m, except) { const s = Buffer.from(JSON.stringify(m)); for (const c of clients.values()) if (c !== except && c.ready) sendRaw(c, s); }
function sys(c, text) { send(c, { t: 'sys', text }); }

/* friends */
function friendList(id) { return (DB.friends[id] || []).map(f => { const c = clients.get(f); return { id: f, name: userName(f), online: !!c, lvl: c ? c.p.lvl : null, job: c ? c.p.job : null, zone: c ? c.s.zone : null, realm: c ? c.s.realm : null }; }); }
function pushFriends(id) { const c = clients.get(id); if (c) send(c, { t: 'friends', list: friendList(id), reqs: DB.reqs[id] || [] }); }
function pushFriendsOf(id) { for (const f of (DB.friends[id] || [])) pushFriends(f); }

/* parties */
function partyOf(id) { for (const p of parties.values()) if (p.members.includes(id)) return p; return null; }
function partyView(p) { return p && { pid: p.pid, leader: p.leader, pub: p.pub, label: p.label, members: p.members.map(id => { const c = clients.get(id); return { id, name: userName(id), online: !!c, job: c && c.p.job, lvl: c && c.p.lvl, hp: c && c.s.hp, mhp: c && c.s.mhp, zone: c && c.s.zone }; }) }; }
function pushParty(p) { const v = partyView(p); for (const id of p.members) send(clients.get(id), { t: 'party', party: v }); }
function leaveParty(id, why) {
  const p = partyOf(id); if (!p) return; p.members = p.members.filter(m => m !== id); send(clients.get(id), { t: 'party', party: null });
  for (const m of p.members) sys(clients.get(m), `${userName(id)} ${why || 'left the party'}.`);
  if (p.members.length <= 1 && !p.pub) { for (const m of p.members) send(clients.get(m), { t: 'party', party: null }); parties.delete(p.pid); return; }
  if (!p.members.length) { parties.delete(p.pid); return; }
  if (p.leader === id) p.leader = p.members.find(m => clients.has(m)) || p.members[0];
  pushParty(p); pushPublicParties();
}
function joinParty(p, id) {
  const old = partyOf(id); if (old && old !== p) leaveParty(id);
  if (p.members.length >= 8) return sys(clients.get(id), 'That party is full (8 players).');
  if (!p.members.includes(id)) p.members.push(id);
  for (const m of p.members) if (m !== id) sys(clients.get(m), `${userName(id)} joined the party.`);
  pushParty(p); pushPublicParties();
}
function publicParties() { return [...parties.values()].filter(p => p.pub).map(p => ({ pid: p.pid, label: p.label, leader: userName(p.leader), size: p.members.length, lvl: (clients.get(p.leader) || { p: {} }).p.lvl, zone: (clients.get(p.leader) || { s: {} }).s.zone })); }
function pushPublicParties() { broadcast({ t: 'pubparties', list: publicParties() }); }

/* mail (items & gold) */
function deliver(toId, mail) { const c = clients.get(toId); if (c) send(c, { t: 'mail', mail: [mail] }); else { (DB.mail[toId] = DB.mail[toId] || []).push(mail); markDirty(); } }

/* shared world enemies */
function enemyHit(c, m) {
  const k = m.e | 0; if (k < 0 || k > 5000) return; let e = enemies.get(k);
  if (!e) { e = { hp: Math.max(1, m.mhp | 0), mhp: Math.max(1, m.mhp | 0), dead: false, last: 0, credit: new Set() }; enemies.set(k, e); }
  if (e.dead) return;
  if (m.mhp && Math.abs(m.mhp - e.mhp) > 1 && e.hp === e.mhp) { e.mhp = e.hp = m.mhp | 0; }
  const dmg = Math.max(0, Math.min(1e7, +m.d || 0)); e.hp = Math.max(0, e.hp - dmg); e.last = Date.now(); e.credit.add(c.id);
  if (e.hp <= 0) {
    e.dead = true; const credit = new Set(e.credit);
    // party members near any contributor share the kill
    for (const id of e.credit) { const p = partyOf(id); const src = clients.get(id); if (!p || !src) continue; for (const mId of p.members) { const mc = clients.get(mId); if (mc && mc.s.realm === 'world' && Math.hypot(mc.s.x - src.s.x, mc.s.z - src.s.z) < 70) credit.add(mId); } }
    broadcast({ t: 'edead', e: k, credit: [...credit], by: c.id });
    const delay = 25000 + Math.random() * 10000; setTimeout(() => { e.dead = false; e.hp = e.mhp; e.credit.clear(); broadcast({ t: 'eres', e: k, seed: (Math.random() * 2 ** 31) | 0 }); }, delay);
  } else broadcast({ t: 'ehp', e: k, hp: e.hp, mhp: e.mhp, by: c.id });
}
setInterval(() => { const now = Date.now(); for (const [k, e] of enemies) if (!e.dead && e.hp < e.mhp && now - e.last > 15000) { e.hp = e.mhp; e.credit.clear(); broadcast({ t: 'ehp', e: k, hp: e.hp, mhp: e.mhp, full: 1 }); } }, 3000);

/* snapshots: 10 Hz batched positions */
setInterval(() => {
  const list = []; for (const c of clients.values()) if (c.ready && c.s.realm) list.push([c.id, +c.s.x.toFixed(2), +c.s.y.toFixed(2), +c.s.z.toFixed(2), +c.s.r.toFixed(2), c.s.a || 'idle', c.s.m ? 1 : 0, c.s.hp | 0, c.s.mhp | 0, c.s.realm, c.s.tg || 0]);
  if (list.length) broadcast({ t: 'snap', list, hour: +hour.toFixed(3) });
}, 100);

/* ---------------- messages ---------------- */
function onMsg(c, m) {
  if (m.t === 'hello') return hello(c, m);
  if (!c.ready) return;
  const P = c.p, S = c.s;
  switch (m.t) {
    case 'st': Object.assign(S, { x: +m.x || 0, y: +m.y || 0, z: +m.z || 0, r: +m.r || 0, a: clean(m.a, 12), m: !!m.m, hp: m.hp | 0, mhp: m.mhp | 0, realm: m.realm === 'inst' ? 'inst' : 'world', zone: clean(m.zone, 40), tg: m.tg | 0 }); break;
    case 'profile': P.look = m.look || P.look; P.job = clean(m.job, 20); P.lvl = m.lvl | 0; P.gear = m.gear || P.gear; P.ilvl = m.ilvl | 0; P.jobs = m.jobs || P.jobs; P.title = clean(m.title, 40); P.spire = m.spire | 0; broadcast({ t: 'pj', p: pub(c) }, c); { const p = partyOf(c.id); if (p) pushParty(p); } pushFriendsOf(c.id); break;
    case 'chat': {
      const text = clean(m.text, 200).trim(); if (!text) return; const msg = { t: 'chat', ch: m.ch, from: P.name, fromId: c.id, text };
      if (m.ch === 'say') { for (const o of clients.values()) if (o.ready && o.s.realm === S.realm && Math.hypot(o.s.x - S.x, o.s.z - S.z) < 60) send(o, msg); }
      else if (m.ch === 'shout') broadcast(msg);
      else if (m.ch === 'party') { const p = partyOf(c.id); if (!p) return sys(c, 'You are not in a party. Open Social (O) to create one.'); for (const id of p.members) send(clients.get(id), msg); }
      else if (m.ch === 'whisper') { const to = byName().get(clean(m.to, 40).toLowerCase()) || clients.get(m.toId); if (!to) return sys(c, `${clean(m.to, 40) || 'That player'} is not online.`); msg.to = to.p.name; send(to, msg); send(c, msg); }
      break;
    }
    case 'emote': broadcast({ t: 'emote', id: c.id, name: P.name, e: clean(m.e, 12), target: clean(m.target, 40) }, c); break;
    case 'heal': { const to = clients.get(m.to); if (to) send(to, { t: 'healed', from: P.name, amt: Math.max(0, Math.min(1e6, m.amt | 0)) }); break; }
    case 'hit': enemyHit(c, m); break;
    case 'who': send(c, { t: 'who', list: [...clients.values()].filter(o => o.ready).map(o => ({ id: o.id, name: o.p.name, lvl: o.p.lvl, job: o.p.job, zone: o.s.zone })) }); break;
    case 'inspect': { const o = clients.get(m.id); if (o) send(c, { t: 'inspectR', id: o.id, name: o.p.name, look: o.p.look, job: o.p.job, lvl: o.p.lvl, gear: o.p.gear, ilvl: o.p.ilvl, jobs: o.p.jobs }); break; }
    /* friends */
    case 'fr_req': {
      const name = clean(m.name, 40).toLowerCase(); let tid = m.id && DB.users[m.id] ? m.id : null;
      if (!tid) { const o = byName().get(name); if (o) tid = o.id; else for (const [id, u] of Object.entries(DB.users)) if (u.name.toLowerCase() === name) tid = id; }
      if (!tid) return sys(c, `No adventurer named "${clean(m.name, 40)}" has visited this world.`);
      if (tid === c.id) return sys(c, 'You cannot befriend yourself… though it is a fine sentiment.');
      if ((DB.friends[c.id] || []).includes(tid)) return sys(c, `${userName(tid)} is already your friend.`);
      const theirs = DB.reqs[c.id] || []; if (theirs.some(r => r.id === tid)) return onMsg(c, { t: 'fr_ans', id: tid, ok: true });
      DB.reqs[tid] = (DB.reqs[tid] || []).filter(r => r.id !== c.id); DB.reqs[tid].push({ id: c.id, name: P.name }); markDirty();
      sys(c, `Friend request sent to ${userName(tid)}.`); const o = clients.get(tid); if (o) send(o, { t: 'fr_in', from: { id: c.id, name: P.name } }); pushFriends(tid); break;
    }
    case 'fr_ans': {
      const reqs = DB.reqs[c.id] || []; const r = reqs.find(x => x.id === m.id); if (!r) return; DB.reqs[c.id] = reqs.filter(x => x.id !== m.id);
      if (m.ok) { for (const [a, b] of [[c.id, m.id], [m.id, c.id]]) { DB.friends[a] = DB.friends[a] || []; if (!DB.friends[a].includes(b)) DB.friends[a].push(b); } sys(c, `You and ${userName(m.id)} are now friends.`); sys(clients.get(m.id), `${P.name} accepted your friend request.`); }
      markDirty(); pushFriends(c.id); pushFriends(m.id); break;
    }
    case 'fr_rm': { DB.friends[c.id] = (DB.friends[c.id] || []).filter(x => x !== m.id); DB.friends[m.id] = (DB.friends[m.id] || []).filter(x => x !== c.id); markDirty(); pushFriends(c.id); pushFriends(m.id); break; }
    /* parties */
    case 'p_create': { if (partyOf(c.id)) return sys(c, 'You are already in a party.'); const p = { pid: partySeq++, leader: c.id, members: [c.id], pub: !!m.pub, label: clean(m.label, 60) || `${P.name}'s party` }; parties.set(p.pid, p); pushParty(p); pushPublicParties(); sys(c, p.pub ? 'Public party created — others can join from Social → Parties.' : 'Party created. Invite friends or nearby players.'); break; }
    case 'p_inv': {
      const o = clients.get(m.id) || byName().get(clean(m.name, 40).toLowerCase()); if (!o || o === c) return sys(c, 'That player is not online.');
      let p = partyOf(c.id); if (!p) { p = { pid: partySeq++, leader: c.id, members: [c.id], pub: false, label: `${P.name}'s party` }; parties.set(p.pid, p); pushParty(p); }
      if (p.members.includes(o.id)) return sys(c, `${o.p.name} is already in your party.`);
      if (partyOf(o.id)) return sys(c, `${o.p.name} is already in another party.`);
      p.invites = p.invites || {}; p.invites[o.id] = Date.now(); send(o, { t: 'p_invite', pid: p.pid, from: P.name, label: p.label }); sys(c, `Party invitation sent to ${o.p.name}.`); break;
    }
    case 'p_ans': { const p = parties.get(m.pid); if (!p || !(p.invites && p.invites[c.id])) return sys(c, 'That invitation has expired.'); delete p.invites[c.id]; if (m.ok) joinParty(p, c.id); else sys(clients.get(p.leader), `${P.name} declined the party invitation.`); break; }
    case 'p_join': { const p = parties.get(m.pid); if (!p || !p.pub) return sys(c, 'That party is no longer open.'); joinParty(p, c.id); break; }
    case 'p_leave': leaveParty(c.id); break;
    case 'p_kick': { const p = partyOf(c.id); if (p && p.leader === c.id && m.id !== c.id) { sys(clients.get(m.id), 'You were removed from the party.'); leaveParty(m.id, 'was removed from the party'); } break; }
    case 'p_lead': { const p = partyOf(c.id); if (p && p.leader === c.id && p.members.includes(m.id)) { p.leader = m.id; pushParty(p); pushPublicParties(); } break; }
    case 'p_pub': { const p = partyOf(c.id); if (p && p.leader === c.id) { p.pub = !!m.pub; if (m.label) p.label = clean(m.label, 60); pushParty(p); pushPublicParties(); } break; }
    case 'p_summon': { const p = partyOf(c.id); if (!p) return; for (const id of p.members) if (id !== c.id) send(clients.get(id), { t: 'p_summon', from: P.name, x: S.x, z: S.z, zone: S.zone }); break; }
    /* mail */
    case 'send': {
      const to = (m.toId && DB.users[m.toId]) ? m.toId : (() => { const o = byName().get(clean(m.to, 40).toLowerCase()); if (o) return o.id; for (const [id, u] of Object.entries(DB.users)) if (u.name.toLowerCase() === clean(m.to, 40).toLowerCase()) return id; return null; })();
      if (!to) { send(c, { t: 'send_fail', item: m.item, gold: m.gold }); return sys(c, `No adventurer named "${clean(m.to, 40)}" was found — your items were returned.`); }
      const mail = { from: P.name, fromId: c.id, item: m.item ? { id: clean(m.item.id, 40), n: Math.max(1, Math.min(999, m.item.n | 0)), hq: !!m.item.hq } : null, gold: Math.max(0, Math.min(1e9, m.gold | 0)), note: clean(m.note, 120), at: Date.now() };
      deliver(to, mail); sys(c, `Sent to ${userName(to)}${clients.has(to) ? '' : ' (they will receive it next time they log in)'}.`); break;
    }
  }
}
function hello(c, m) {
  const id = clean(m.id, 64), token = clean(m.token, 64); if (!/^[\w-]{8,64}$/.test(id) || !token) return c.sock.destroy();
  const u = DB.users[id]; if (u && u.token !== token) { send(c, { t: 'denied', why: 'This character is registered from another browser.' }); return c.sock.destroy(); }
  const old = clients.get(id); if (old && old !== c) { send(old, { t: 'denied', why: 'Logged in from another window.' }); old.ready = false; old.sock.destroy(); clients.delete(id); }
  let name = clean(m.name, 24).trim() || 'Adventurer'; const taken = byName(); const base = name; let k = 2; while (taken.has(name.toLowerCase()) && taken.get(name.toLowerCase()).id !== id) name = `${base} ${k++}`;
  DB.users[id] = { name, token, last: Date.now() }; markDirty();
  c.id = id; c.p = { name, look: m.look || {}, job: clean(m.job, 20), lvl: m.lvl | 0, gear: m.gear || {}, ilvl: m.ilvl | 0, jobs: m.jobs || {} }; c.s = { x: 0, y: 0, z: 0, r: 0, a: 'idle', hp: 1, mhp: 1, realm: 'world', zone: '' };
  clients.set(id, c); c.ready = true;
  const mail = DB.mail[id] || []; delete DB.mail[id];
  send(c, { t: 'welcome', you: { id, name }, version: VERSION, hour, players: [...clients.values()].filter(o => o !== c && o.ready).map(pub), friends: friendList(id), reqs: DB.reqs[id] || [], party: partyView(partyOf(id)), pubparties: publicParties(), mail, enemies: [...enemies].map(([k, e]) => [k, e.hp, e.mhp, e.dead ? 1 : 0]) });
  broadcast({ t: 'pj', p: pub(c), joined: 1 }, c); pushFriendsOf(id); { const p = partyOf(id); if (p) pushParty(p); }
  console.log(`+ ${name} (${clients.size} online)`);
}
function drop(c) {
  if (!c.id || clients.get(c.id) !== c) return; clients.delete(c.id); c.ready = false;
  broadcast({ t: 'pl', id: c.id }); pushFriendsOf(c.id); const p = partyOf(c.id); if (p) { pushParty(p); setTimeout(() => { if (!clients.has(c.id) && partyOf(c.id) === p) leaveParty(c.id, 'went offline'); }, 120000); }
  console.log(`- ${c.p.name} (${clients.size} online)`);
}

server.listen(PORT, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log(`Aetherfall world server running on port ${PORT}`);
  console.log(`  This computer:  http://localhost:${PORT}`);
  for (const ip of ips) console.log(`  On your LAN:    http://${ip}:${PORT}`);
  if (!fs.existsSync(path.join(ROOT, 'index.html'))) console.log('  (index.html not found next to server.js — the game page will not be served)');
});
