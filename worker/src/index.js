/**
 * Pamungkas E-Sport API (Cloudflare Worker + D1).
 *
 * Peran:
 *   super_admin   : memantau semua data, mengelola akun dan pengaturan.
 *   admin_esi     : anggota Pengurus ESI DIY, memverifikasi laporan turnamen.
 *   penyelenggara : mengisi atau mengunggah hasil turnamen.
 *
 * Binding yang dibutuhkan:
 *   DB                 D1 database
 * Variabel (opsional):
 *   SUPERADMIN_EMAILS  daftar email dipisah koma. Akun yang mendaftar dengan email ini menjadi super admin.
 *
 * Password tidak pernah dikirim mentah. Browser menghitung PBKDF2 (100.000 iterasi) lalu mengirim hasilnya
 * sebagai `secret`; server menyimpan SHA-256(salt acak + secret). Ini menjaga CPU Worker gratis di bawah 10 ms.
 */

import { cleanPayload, validatePayload, norm, SCORING_ROLES } from './rules.js';

const SCHEMA_VERSION = '3';
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)`,
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    org_name TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    regency TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL CHECK (role IN ('super_admin','admin_esi','penyelenggara')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
    pass_salt TEXT NOT NULL,
    pass_hash TEXT NOT NULL,
    must_change_pw INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    last_login_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    organizer_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('draft','submitted','revision','approved','rejected')),
    game TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL DEFAULT '',
    start_date TEXT NOT NULL DEFAULT '',
    regency TEXT NOT NULL DEFAULT '',
    team_count INTEGER NOT NULL DEFAULT 0,
    player_count INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'form',
    payload TEXT NOT NULL,
    public_json TEXT,
    review_note TEXT NOT NULL DEFAULT '',
    reviewer_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    submitted_at TEXT,
    reviewed_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status)`,
  `CREATE INDEX IF NOT EXISTS idx_reports_org ON reports(organizer_id)`,
  `CREATE TABLE IF NOT EXISTS report_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_id TEXT NOT NULL,
    actor_id TEXT,
    actor_name TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_events_report ON report_events(report_id)`,
  `CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id TEXT,
    actor_name TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL,
    target TEXT NOT NULL DEFAULT '',
    detail TEXT NOT NULL DEFAULT '',
    at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS attempts (key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)`,
];

const ROLES = ['super_admin', 'admin_esi', 'penyelenggara'];
const SESSION_DAYS = 30;

/* ------------------------------------------------------------------ helpers */

const now = () => new Date().toISOString();
const enc = new TextEncoder();

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...CORS,
      ...extra,
    },
  });
}
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization',
  'access-control-max-age': '86400',
};
class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}
const bad = (msg, extra) => new HttpError(400, msg, extra);

function hex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function randomHex(bytes) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return hex(a);
}
function randomToken() {
  const a = new Uint8Array(32);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function sha256(text) {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
const id = (p) => `${p}_${Date.now().toString(36)}${randomHex(5)}`;
const str = (v, max = 200) => (v === undefined || v === null ? '' : String(v)).trim().slice(0, max);
const isEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
const isUrl = (u) => !u || /^https?:\/\/\S+$/i.test(u);

async function body(req) {
  try {
    const t = await req.text();
    if (t.length > 900_000) throw bad('Data terlalu besar (maks 900 KB).');
    return t ? JSON.parse(t) : {};
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw bad('Format data tidak valid.');
  }
}

/* ------------------------------------------------------------------ schema */

let schemaReady = false;
async function ensureSchema(db) {
  if (schemaReady) return;
  try {
    const row = await db.prepare(`SELECT value FROM meta WHERE key='schema'`).first();
    if (row && row.value === SCHEMA_VERSION) {
      schemaReady = true;
      return;
    }
  } catch {
    /* tabel meta belum ada */
  }
  await db.batch(SCHEMA.map((s) => db.prepare(s)));
  await db.prepare(`INSERT INTO meta(key,value) VALUES('schema',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`).bind(SCHEMA_VERSION).run();
  schemaReady = true;
}

/* ------------------------------------------------------------------ auth */

function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    org_name: u.org_name,
    phone: u.phone,
    regency: u.regency,
    role: u.role,
    status: u.status,
    must_change_pw: !!u.must_change_pw,
    created_at: u.created_at,
    last_login_at: u.last_login_at,
  };
}

async function hashSecret(secret, salt) {
  return sha256(`${salt}:${secret}`);
}
function checkSecret(secret) {
  if (!/^[a-f0-9]{64}$/.test(secret || '')) throw bad('Password tidak valid.');
}

async function createSession(env, userId) {
  const token = randomToken();
  const t = now();
  const exp = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  await env.DB.prepare(`INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)`).bind(await sha256(token), userId, t, exp).run();
  return token;
}

async function currentUser(req, env) {
  const h = req.headers.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token) return null;
  const row = await env.DB.prepare(
    `SELECT u.*, s.expires_at AS s_exp FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`
  ).bind(await sha256(token)).first();
  if (!row) return null;
  if (row.s_exp < now()) return null;
  if (row.status !== 'active') return null;
  return row;
}

function need(user, ...roles) {
  if (!user) throw new HttpError(401, 'Sesi berakhir. Silakan masuk lagi.');
  if (roles.length && !roles.includes(user.role)) throw new HttpError(403, 'Akun ini tidak punya akses ke fitur tersebut.');
  return user;
}

async function limit(env, key, max, windowSec) {
  const t = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(`SELECT count, reset_at FROM attempts WHERE key=?`).bind(key).first();
  if (row && row.reset_at > t && row.count >= max) {
    const mins = Math.ceil((row.reset_at - t) / 60);
    throw new HttpError(429, `Terlalu banyak percobaan. Coba lagi dalam ${mins} menit.`);
  }
  if (!row || row.reset_at <= t) {
    await env.DB.prepare(`INSERT INTO attempts(key,count,reset_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=1, reset_at=excluded.reset_at`).bind(key, t + windowSec).run();
  } else {
    await env.DB.prepare(`UPDATE attempts SET count=count+1 WHERE key=?`).bind(key).run();
  }
}

async function audit(env, actor, action, target = '', detail = '') {
  await env.DB.prepare(`INSERT INTO audit(actor_id,actor_name,action,target,detail,at) VALUES(?,?,?,?,?,?)`)
    .bind(actor?.id || null, actor?.name || 'Sistem', action, target, String(detail).slice(0, 500), now())
    .run();
}

function superEmails(env) {
  return (env.SUPERADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

async function register(req, env) {
  const b = await body(req);
  const email = str(b.email, 120).toLowerCase();
  const name = str(b.name, 80);
  const org = str(b.org_name, 120);
  const phone = str(b.phone, 20);
  const regency = str(b.regency, 40);
  if (!isEmail(email)) throw bad('Email tidak valid.');
  if (name.length < 3) throw bad('Nama PIC minimal 3 huruf.');
  checkSecret(b.secret);
  await limit(env, `reg:${req.headers.get('cf-connecting-ip') || 'x'}`, 10, 3600);
  const exists = await env.DB.prepare(`SELECT id FROM users WHERE email=?`).bind(email).first();
  if (exists) throw bad('Email ini sudah terdaftar. Silakan masuk.');
  const isSuper = superEmails(env).includes(email);
  if (!isSuper) {
    if (org.length < 3) throw bad('Nama penyelenggara/komunitas minimal 3 huruf.');
    if (!/^(\+62|62|0)8\d{7,12}$/.test(phone.replace(/[\s-]/g, ''))) throw bad('Nomor WhatsApp tidak valid. Contoh: 081234567890');
  }
  const salt = randomHex(16);
  const user = {
    id: id('usr'),
    email,
    name,
    org_name: isSuper ? org || 'Pamungkas E-Sport' : org,
    phone,
    regency,
    role: isSuper ? 'super_admin' : 'penyelenggara',
    status: 'active',
    pass_salt: salt,
    pass_hash: await hashSecret(b.secret, salt),
    must_change_pw: 0,
    created_at: now(),
    last_login_at: now(),
  };
  await env.DB.prepare(
    `INSERT INTO users(id,email,name,org_name,phone,regency,role,status,pass_salt,pass_hash,must_change_pw,created_at,last_login_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).bind(user.id, user.email, user.name, user.org_name, user.phone, user.regency, user.role, user.status, user.pass_salt, user.pass_hash, 0, user.created_at, user.last_login_at).run();
  await audit(env, user, 'daftar', user.email, user.role);
  return json({ token: await createSession(env, user.id), user: publicUser(user) }, 201);
}

async function login(req, env) {
  const b = await body(req);
  const email = str(b.email, 120).toLowerCase();
  checkSecret(b.secret);
  await limit(env, `login:${email}`, 8, 900);
  const u = await env.DB.prepare(`SELECT * FROM users WHERE email=?`).bind(email).first();
  if (!u || !safeEqual(await hashSecret(b.secret, u.pass_salt), u.pass_hash)) throw bad('Email atau password salah.');
  if (u.status !== 'active') throw new HttpError(403, 'Akun ini dinonaktifkan. Hubungi Pengurus ESI DIY.');
  await env.DB.batch([
    env.DB.prepare(`UPDATE users SET last_login_at=? WHERE id=?`).bind(now(), u.id),
    env.DB.prepare(`DELETE FROM attempts WHERE key=?`).bind(`login:${email}`),
    env.DB.prepare(`DELETE FROM sessions WHERE user_id=? AND expires_at < ?`).bind(u.id, now()),
  ]);
  return json({ token: await createSession(env, u.id), user: publicUser(u) });
}

async function logout(req, env) {
  const h = req.headers.get('authorization') || '';
  if (h.startsWith('Bearer ')) await env.DB.prepare(`DELETE FROM sessions WHERE token_hash=?`).bind(await sha256(h.slice(7))).run();
  return json({ ok: true });
}

async function changePassword(req, env, user) {
  need(user);
  const b = await body(req);
  checkSecret(b.secret_old);
  checkSecret(b.secret_new);
  if (!safeEqual(await hashSecret(b.secret_old, user.pass_salt), user.pass_hash)) throw bad('Password lama salah.');
  const salt = randomHex(16);
  await env.DB.batch([
    env.DB.prepare(`UPDATE users SET pass_salt=?, pass_hash=?, must_change_pw=0 WHERE id=?`).bind(salt, await hashSecret(b.secret_new, salt), user.id),
    env.DB.prepare(`DELETE FROM sessions WHERE user_id=?`).bind(user.id),
  ]);
  await audit(env, user, 'ganti password', user.email);
  return json({ token: await createSession(env, user.id) });
}

async function updateProfile(req, env, user) {
  need(user);
  const b = await body(req);
  const name = str(b.name, 80) || user.name;
  const org = str(b.org_name, 120) || user.org_name;
  const phone = str(b.phone, 20) || user.phone;
  const regency = str(b.regency, 40) || user.regency;
  await env.DB.prepare(`UPDATE users SET name=?, org_name=?, phone=?, regency=? WHERE id=?`).bind(name, org, phone, regency, user.id).run();
  return json({ user: publicUser({ ...user, name, org_name: org, phone, regency }) });
}

/* ------------------------------------------------------------------ reports */

function reportRow(r, withPayload = false) {
  const out = {
    id: r.id,
    code: r.code,
    organizer_id: r.organizer_id,
    organizer_name: r.organizer_name,
    organizer_org: r.organizer_org,
    status: r.status,
    game: r.game,
    name: r.name,
    start_date: r.start_date,
    regency: r.regency,
    team_count: r.team_count,
    player_count: r.player_count,
    source: r.source,
    review_note: r.review_note,
    created_at: r.created_at,
    updated_at: r.updated_at,
    submitted_at: r.submitted_at,
    reviewed_at: r.reviewed_at,
  };
  if (withPayload) out.payload = JSON.parse(r.payload);
  return out;
}

const REPORT_SELECT = `SELECT r.*, u.name AS organizer_name, u.org_name AS organizer_org FROM reports r LEFT JOIN users u ON u.id = r.organizer_id`;

async function event(env, reportId, actor, action, note = '') {
  return env.DB.prepare(`INSERT INTO report_events(report_id,actor_id,actor_name,action,note,at) VALUES(?,?,?,?,?,?)`).bind(reportId, actor?.id || null, actor?.name || 'Sistem', action, note, now());
}

async function listReports(req, env, user) {
  need(user);
  const url = new URL(req.url);
  const status = url.searchParams.get('status');
  const binds = [];
  let where = [];
  if (user.role === 'penyelenggara') {
    where.push('r.organizer_id = ?');
    binds.push(user.id);
  } else {
    where.push(`r.status != 'draft'`);
  }
  if (status) {
    where.push('r.status = ?');
    binds.push(status);
  }
  const sql = `${REPORT_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY COALESCE(r.submitted_at, r.updated_at) DESC LIMIT 500`;
  const { results } = await env.DB.prepare(sql).bind(...binds).all();
  return json({ reports: results.map((r) => reportRow(r)) });
}

async function getReport(env, user, reportId) {
  const r = await env.DB.prepare(`${REPORT_SELECT} WHERE r.id = ?`).bind(reportId).first();
  if (!r) throw new HttpError(404, 'Laporan tidak ditemukan.');
  if (user.role === 'penyelenggara' && r.organizer_id !== user.id) throw new HttpError(404, 'Laporan tidak ditemukan.');
  if (user.role !== 'penyelenggara' && r.status === 'draft') throw new HttpError(404, 'Laporan masih draft penyelenggara.');
  return r;
}

async function readReport(env, user, reportId) {
  need(user);
  const r = await getReport(env, user, reportId);
  const { results } = await env.DB.prepare(`SELECT actor_name, action, note, at FROM report_events WHERE report_id=? ORDER BY id`).bind(reportId).all();
  const payload = JSON.parse(r.payload);
  return json({ report: { ...reportRow(r, true), check: validatePayload(payload) }, events: results });
}

async function nextCode(env, year) {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM reports WHERE code LIKE ?`).bind(`PMK-${year}-%`).first();
  let n = (row?.n || 0) + 1;
  for (;;) {
    const code = `PMK-${year}-${String(n).padStart(4, '0')}`;
    const ex = await env.DB.prepare(`SELECT 1 FROM reports WHERE code=?`).bind(code).first();
    if (!ex) return code;
    n++;
  }
}

function summaryCols(p) {
  return {
    game: p.info.game,
    name: p.info.name,
    start_date: p.info.start_date,
    regency: p.info.regency,
    team_count: p.standings.length,
    player_count: p.players.length,
  };
}

async function saveReport(req, env, user, reportId) {
  need(user, 'penyelenggara', 'super_admin');
  const b = await body(req);
  const payload = cleanPayload(b.payload);
  const submit = !!b.submit;
  const source = ['form', 'xlsx', 'csv'].includes(b.source) ? b.source : 'form';
  const check = validatePayload(payload);
  if (submit && check.errors.length) throw bad('Masih ada data yang perlu diperbaiki.', { check });
  const cols = summaryCols(payload);
  const t = now();
  if (!reportId) {
    const rid = id('rpt');
    const code = await nextCode(env, new Date().getFullYear());
    const status = submit ? 'submitted' : 'draft';
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO reports(id,code,organizer_id,status,game,name,start_date,regency,team_count,player_count,source,payload,created_at,updated_at,submitted_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(rid, code, user.id, status, cols.game, cols.name, cols.start_date, cols.regency, cols.team_count, cols.player_count, source, JSON.stringify(payload), t, t, submit ? t : null),
      await event(env, rid, user, submit ? 'dikirim' : 'draft dibuat', source !== 'form' ? `Sumber: unggah ${source.toUpperCase()}` : ''),
    ]);
    return json({ id: rid, code, status, check }, 201);
  }
  const r = await getReport(env, user, reportId);
  if (user.role === 'penyelenggara' && !['draft', 'revision'].includes(r.status)) throw bad('Laporan ini sedang diverifikasi atau sudah final, jadi tidak bisa diubah.');
  const status = submit ? 'submitted' : r.status;
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE reports SET status=?, game=?, name=?, start_date=?, regency=?, team_count=?, player_count=?, source=?, payload=?, updated_at=?, submitted_at=COALESCE(?, submitted_at) WHERE id=?`
    ).bind(status, cols.game, cols.name, cols.start_date, cols.regency, cols.team_count, cols.player_count, source, JSON.stringify(payload), t, submit ? t : null, reportId),
    await event(env, reportId, user, submit ? (r.status === 'revision' ? 'dikirim ulang' : 'dikirim') : 'draft disimpan'),
  ]);
  return json({ id: reportId, code: r.code, status, check });
}

async function deleteReport(env, user, reportId) {
  need(user, 'penyelenggara');
  const r = await getReport(env, user, reportId);
  if (r.status !== 'draft') throw bad('Hanya draft yang bisa dihapus.');
  await env.DB.batch([env.DB.prepare(`DELETE FROM reports WHERE id=?`).bind(reportId), env.DB.prepare(`DELETE FROM report_events WHERE report_id=?`).bind(reportId)]);
  return json({ ok: true });
}

/** Fingerprint UID. Free Fire memakai garam yang sama dengan data arsip FFYK agar atlet lama tergabung. */
async function fingerprint(game, uid) {
  const u = uid.trim();
  if (game === 'Free Fire') return sha256('gameskii:ff:uid:v1:' + u);
  return sha256(`pamungkas:${norm(game)}:uid:v1:${u.toLowerCase()}`);
}

async function buildPublic(r, payload, reviewer) {
  const rankOf = new Map(payload.standings.map((s) => [norm(s.team), s.rank]));
  const players = [];
  for (const x of payload.players) {
    if (!x.uid || !SCORING_ROLES.has(x.role)) continue;
    players.push({
      rank: rankOf.get(norm(x.team)) || x.rank || 0,
      team: x.team,
      ign: x.ign,
      regency: x.regency || '',
      role: x.role,
      uid_last4: x.uid.slice(-4),
      fp: await fingerprint(payload.info.game, x.uid),
    });
  }
  const i = payload.info;
  return {
    id: r.id,
    code: r.code,
    info: {
      name: i.name,
      game: i.game,
      division: i.division,
      format: i.format,
      level: i.level,
      mode: i.mode,
      venue: i.venue,
      regency: i.regency,
      start_date: i.start_date,
      end_date: i.end_date,
      participant_count: i.participant_count,
      prize_pool: i.prize_pool,
      organizer_name: i.organizer_name,
      link_poster: i.link_poster,
      link_results: i.link_results,
      link_stream: i.link_stream,
    },
    standings: payload.standings.map((s) => ({ rank: s.rank, team: s.team, regency: s.regency, points: s.points })),
    players,
    approved_at: now(),
    approved_by: reviewer.name,
  };
}

async function reviewReport(req, env, user, reportId) {
  need(user, 'admin_esi', 'super_admin');
  const b = await body(req);
  const action = b.action;
  const note = str(b.note, 1000);
  const r = await getReport(env, user, reportId);
  const t = now();
  if (action === 'approve') {
    if (r.status !== 'submitted') throw bad('Hanya laporan berstatus "Menunggu verifikasi" yang bisa disetujui.');
    const payload = JSON.parse(r.payload);
    const check = validatePayload(payload);
    if (check.errors.length) throw bad('Laporan masih punya kesalahan data. Minta revisi ke penyelenggara.', { check });
    const pub = await buildPublic(r, payload, user);
    await env.DB.batch([
      env.DB.prepare(`UPDATE reports SET status='approved', public_json=?, review_note=?, reviewer_id=?, reviewed_at=?, updated_at=? WHERE id=?`).bind(JSON.stringify(pub), note, user.id, t, t, reportId),
      await event(env, reportId, user, 'disetujui dan dipublikasikan', note),
    ]);
    await audit(env, user, 'setujui laporan', r.code, r.name);
    return json({ ok: true, status: 'approved' });
  }
  if (action === 'revise' || action === 'reject') {
    if (note.length < 5) throw bad('Tulis catatan untuk penyelenggara (minimal 5 huruf).');
    if (action === 'revise' && !['submitted', 'approved'].includes(r.status)) throw bad('Status laporan tidak bisa diminta revisi.');
    if (action === 'reject' && r.status !== 'submitted') throw bad('Hanya laporan yang menunggu verifikasi yang bisa ditolak.');
    const status = action === 'revise' ? 'revision' : 'rejected';
    const label = action === 'revise' ? (r.status === 'approved' ? 'publikasi ditarik, perlu revisi' : 'perlu revisi') : 'ditolak';
    await env.DB.batch([
      env.DB.prepare(`UPDATE reports SET status=?, public_json=NULL, review_note=?, reviewer_id=?, reviewed_at=?, updated_at=? WHERE id=?`).bind(status, note, user.id, t, t, reportId),
      await event(env, reportId, user, label, note),
    ]);
    await audit(env, user, label, r.code, note);
    return json({ ok: true, status });
  }
  throw bad('Aksi tidak dikenal.');
}

/* ------------------------------------------------------------------ users & admin */

async function listUsers(env, user) {
  need(user, 'admin_esi', 'super_admin');
  const where = user.role === 'admin_esi' ? `WHERE u.role = 'penyelenggara'` : '';
  const { results } = await env.DB.prepare(
    `SELECT u.*, (SELECT COUNT(*) FROM reports r WHERE r.organizer_id=u.id AND r.status!='draft') AS reports,
            (SELECT COUNT(*) FROM reports r WHERE r.organizer_id=u.id AND r.status='approved') AS approved
     FROM users u ${where} ORDER BY u.created_at DESC LIMIT 1000`
  ).all();
  return json({ users: results.map((u) => ({ ...publicUser(u), reports: u.reports, approved: u.approved })) });
}

async function createUser(req, env, user) {
  need(user, 'super_admin');
  const b = await body(req);
  const email = str(b.email, 120).toLowerCase();
  const role = b.role;
  if (!isEmail(email)) throw bad('Email tidak valid.');
  if (!ROLES.includes(role)) throw bad('Peran tidak valid.');
  checkSecret(b.secret);
  const name = str(b.name, 80);
  if (name.length < 3) throw bad('Nama minimal 3 huruf.');
  const exists = await env.DB.prepare(`SELECT id FROM users WHERE email=?`).bind(email).first();
  if (exists) throw bad('Email ini sudah terdaftar.');
  const salt = randomHex(16);
  const u = {
    id: id('usr'),
    email,
    name,
    org_name: str(b.org_name, 120) || (role === 'admin_esi' ? 'Pengurus Provinsi ESI DIY' : ''),
    phone: str(b.phone, 20),
    regency: str(b.regency, 40),
    role,
  };
  await env.DB.prepare(
    `INSERT INTO users(id,email,name,org_name,phone,regency,role,status,pass_salt,pass_hash,must_change_pw,created_at) VALUES(?,?,?,?,?,?,?,'active',?,?,1,?)`
  ).bind(u.id, u.email, u.name, u.org_name, u.phone, u.regency, u.role, salt, await hashSecret(b.secret, salt), now()).run();
  await audit(env, user, 'buat akun', email, role);
  return json({ user: publicUser({ ...u, status: 'active', must_change_pw: 1, created_at: now() }) }, 201);
}

async function patchUser(req, env, user, userId) {
  need(user, 'super_admin');
  const b = await body(req);
  if (userId === user.id) throw bad('Kamu tidak bisa mengubah peran atau status akunmu sendiri.');
  const u = await env.DB.prepare(`SELECT * FROM users WHERE id=?`).bind(userId).first();
  if (!u) throw new HttpError(404, 'Akun tidak ditemukan.');
  const role = b.role && ROLES.includes(b.role) ? b.role : u.role;
  const status = b.status && ['active', 'suspended'].includes(b.status) ? b.status : u.status;
  const stmts = [env.DB.prepare(`UPDATE users SET role=?, status=? WHERE id=?`).bind(role, status, userId)];
  if (status === 'suspended') stmts.push(env.DB.prepare(`DELETE FROM sessions WHERE user_id=?`).bind(userId));
  if (b.secret) {
    checkSecret(b.secret);
    const salt = randomHex(16);
    stmts.push(env.DB.prepare(`UPDATE users SET pass_salt=?, pass_hash=?, must_change_pw=1 WHERE id=?`).bind(salt, await hashSecret(b.secret, salt), userId));
    stmts.push(env.DB.prepare(`DELETE FROM sessions WHERE user_id=?`).bind(userId));
  }
  await env.DB.batch(stmts);
  await audit(env, user, 'ubah akun', u.email, `peran ${role}, status ${status}${b.secret ? ', reset password' : ''}`);
  return json({ user: publicUser({ ...u, role, status }) });
}

async function overview(env, user) {
  need(user, 'admin_esi', 'super_admin');
  const [byStatus, byRole, byGame, recent] = await env.DB.batch([
    env.DB.prepare(`SELECT status, COUNT(*) AS n, COALESCE(SUM(player_count),0) AS players FROM reports GROUP BY status`),
    env.DB.prepare(`SELECT role, status, COUNT(*) AS n FROM users GROUP BY role, status`),
    env.DB.prepare(`SELECT game, COUNT(*) AS n, COALESCE(SUM(player_count),0) AS players FROM reports WHERE status='approved' GROUP BY game`),
    env.DB.prepare(`SELECT actor_name, action, target, detail, at FROM audit ORDER BY id DESC LIMIT 30`),
  ]);
  return json({
    reports: byStatus.results,
    users: byRole.results,
    games: byGame.results,
    audit: user.role === 'super_admin' ? recent.results : [],
  });
}

async function auditLog(req, env, user) {
  need(user, 'super_admin');
  const { results } = await env.DB.prepare(`SELECT actor_name, action, target, detail, at FROM audit ORDER BY id DESC LIMIT 300`).all();
  return json({ audit: results });
}

/* ------------------------------------------------------------------ settings & public */

const SETTING_KEYS = ['template_sheet_url', 'template_download_url', 'announcement'];

async function readSettings(env) {
  const { results } = await env.DB.prepare(`SELECT key, value FROM settings`).all();
  const out = {};
  for (const k of SETTING_KEYS) out[k] = '';
  for (const r of results) if (SETTING_KEYS.includes(r.key)) out[r.key] = r.value;
  return out;
}

async function putSettings(req, env, user) {
  need(user, 'super_admin');
  const b = await body(req);
  const stmts = [];
  for (const k of SETTING_KEYS) {
    if (b[k] === undefined) continue;
    const v = str(b[k], 600);
    if (k !== 'announcement' && !isUrl(v)) throw bad(`${k} harus berupa link https://`);
    stmts.push(env.DB.prepare(`INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`).bind(k, v));
  }
  if (stmts.length) await env.DB.batch(stmts);
  await audit(env, user, 'ubah pengaturan', Object.keys(b).join(', '));
  return json({ settings: await readSettings(env) });
}

async function feed(env) {
  const [{ results }, settings] = await Promise.all([
    env.DB.prepare(`SELECT public_json FROM reports WHERE status='approved' AND public_json IS NOT NULL ORDER BY start_date DESC LIMIT 400`).all(),
    readSettings(env),
  ]);
  return json(
    { tournaments: results.map((r) => JSON.parse(r.public_json)), settings, generated_at: now() },
    200,
    { 'cache-control': 'public, max-age=15' }
  );
}

/* ------------------------------------------------------------------ router */

async function route(req, env) {
  const url = new URL(req.url);
  const p = url.pathname.replace(/\/+$/, '') || '/';
  const m = req.method;
  if (m === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (p === '/' || p === '/health') return json({ ok: true, service: 'pamungkas-api', db: !!env.DB, time: now() });
  if (!env.DB) throw new HttpError(500, 'Database D1 belum terhubung (binding DB).');
  await ensureSchema(env.DB);

  if (p === '/public/feed' && m === 'GET') return feed(env);
  if (p === '/auth/register' && m === 'POST') return register(req, env);
  if (p === '/auth/login' && m === 'POST') return login(req, env);
  if (p === '/auth/logout' && m === 'POST') return logout(req, env);

  const user = await currentUser(req, env);
  if (p === '/auth/me' && m === 'GET') return json({ user: publicUser(need(user)), settings: await readSettings(env) });
  if (p === '/auth/password' && m === 'POST') return changePassword(req, env, user);
  if (p === '/auth/profile' && m === 'PUT') return updateProfile(req, env, user);

  if (p === '/reports' && m === 'GET') return listReports(req, env, user);
  if (p === '/reports' && m === 'POST') return saveReport(req, env, user);
  const rm = p.match(/^\/reports\/([\w-]+)(\/review)?$/);
  if (rm) {
    if (rm[2] && m === 'POST') return reviewReport(req, env, user, rm[1]);
    if (!rm[2] && m === 'GET') return readReport(env, user, rm[1]);
    if (!rm[2] && m === 'PUT') return saveReport(req, env, user, rm[1]);
    if (!rm[2] && m === 'DELETE') return deleteReport(env, need(user), rm[1]);
  }
  if (p === '/admin/overview' && m === 'GET') return overview(env, user);
  if (p === '/admin/users' && m === 'GET') return listUsers(env, user);
  if (p === '/admin/users' && m === 'POST') return createUser(req, env, user);
  const um = p.match(/^\/admin\/users\/([\w-]+)$/);
  if (um && m === 'PATCH') return patchUser(req, env, user, um[1]);
  if (p === '/admin/audit' && m === 'GET') return auditLog(req, env, user);
  if (p === '/admin/settings' && m === 'PUT') return putSettings(req, env, user);
  throw new HttpError(404, 'Alamat API tidak ditemukan.');
}

export default {
  async fetch(req, env) {
    try {
      return await route(req, env);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, ...(e.extra || {}) }, e.status);
      console.error(e);
      return json({ error: 'Terjadi kesalahan di server. Coba lagi sebentar.' }, 500);
    }
  },
};
