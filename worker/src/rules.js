/** Aturan format laporan turnamen. Dipakai bersama oleh Worker (server) dan website (cek di browser). */

export const GAMES = ['Free Fire', 'Mobile Legends', 'PUBG Mobile', 'e-Football Console'];
export const REGENCIES = ['Sleman', 'Bantul', 'Kota Yogyakarta', 'Gunungkidul', 'Kulon Progo', 'Luar DIY'];
export const LEVELS = ['Komunitas', 'Kabupaten/Kota', 'Provinsi', 'Nasional'];
export const MODES = ['Online', 'Offline', 'Hybrid'];
export const FORMATS = ['Tim', 'Individu'];
export const PLAYER_ROLES = ['Kapten', 'Pemain', 'Cadangan', 'Pelatih', 'Manajer'];
export const SCORING_ROLES = new Set(['Kapten', 'Pemain', 'Cadangan']);

const str = (v, max = 200) => (v === undefined || v === null ? '' : String(v)).trim().slice(0, max);
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
const isUrl = (u) => !u || /^https?:\/\/\S+$/i.test(u);

/* ------------------------------------------------------------------ validation */

export function cleanPayload(p) {
  const i = p?.info || {};
  const info = {
    name: str(i.name, 140),
    game: str(i.game, 40),
    division: str(i.division, 60),
    format: str(i.format, 20),
    level: str(i.level, 30),
    mode: str(i.mode, 20),
    venue: str(i.venue, 140),
    regency: str(i.regency, 40),
    start_date: str(i.start_date, 10),
    end_date: str(i.end_date, 10),
    participant_count: Math.max(0, Math.min(10000, parseInt(i.participant_count, 10) || 0)),
    prize_pool: Math.max(0, Math.min(1e12, parseInt(String(i.prize_pool || '').replace(/\D/g, ''), 10) || 0)),
    organizer_name: str(i.organizer_name, 120),
    pic_name: str(i.pic_name, 80),
    pic_phone: str(i.pic_phone, 20),
    link_poster: str(i.link_poster, 400),
    link_results: str(i.link_results, 400),
    link_stream: str(i.link_stream, 400),
    notes: str(i.notes, 1000),
  };
  const standings = (Array.isArray(p?.standings) ? p.standings : []).slice(0, 512).map((s) => ({
    rank: parseInt(s.rank, 10) || 0,
    team: str(s.team, 80),
    regency: str(s.regency, 40),
    points: s.points === '' || s.points === undefined || s.points === null ? null : Number(s.points) || 0,
    notes: str(s.notes, 200),
  }));
  const players = (Array.isArray(p?.players) ? p.players : []).slice(0, 3000).map((x) => ({
    rank: parseInt(x.rank, 10) || 0,
    team: str(x.team, 80),
    ign: str(x.ign, 40),
    uid: str(x.uid, 40).replace(/\s/g, ''),
    full_name: str(x.full_name, 100),
    regency: str(x.regency, 40),
    role: str(x.role, 20),
    birth_year: parseInt(x.birth_year, 10) || null,
    phone: str(x.phone, 20),
  }));
  return { info, standings, players };
}

export const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function validatePayload(p) {
  const errors = [];
  const warnings = [];
  const { info, standings, players } = p;
  const req = [
    ['name', 'Nama turnamen'],
    ['game', 'Game'],
    ['format', 'Format peserta'],
    ['level', 'Tingkat turnamen'],
    ['mode', 'Mode pelaksanaan'],
    ['regency', 'Kabupaten/Kota'],
    ['start_date', 'Tanggal mulai'],
    ['end_date', 'Tanggal selesai'],
    ['organizer_name', 'Nama penyelenggara'],
    ['pic_name', 'Nama PIC'],
    ['pic_phone', 'WhatsApp PIC'],
    ['link_results', 'Link bukti hasil'],
  ];
  for (const [k, label] of req) if (!info[k]) errors.push(`Info: ${label} wajib diisi.`);
  if (info.game && !GAMES.includes(info.game)) errors.push(`Info: Game harus salah satu dari ${GAMES.join(', ')}.`);
  if (info.format && !FORMATS.includes(info.format)) errors.push('Info: Format peserta harus Tim atau Individu.');
  if (info.level && !LEVELS.includes(info.level)) errors.push(`Info: Tingkat harus salah satu dari ${LEVELS.join(', ')}.`);
  if (info.mode && !MODES.includes(info.mode)) errors.push('Info: Mode harus Online, Offline, atau Hybrid.');
  if (info.regency && !REGENCIES.includes(info.regency)) errors.push(`Info: Kabupaten/Kota harus salah satu dari ${REGENCIES.join(', ')}.`);
  if (info.start_date && !isDate(info.start_date)) errors.push('Info: Tanggal mulai harus berformat YYYY-MM-DD.');
  if (info.end_date && !isDate(info.end_date)) errors.push('Info: Tanggal selesai harus berformat YYYY-MM-DD.');
  if (isDate(info.start_date) && isDate(info.end_date) && info.end_date < info.start_date) errors.push('Info: Tanggal selesai lebih awal dari tanggal mulai.');
  if (isDate(info.end_date) && info.end_date > new Date(Date.now() + 864e5).toISOString().slice(0, 10)) errors.push('Info: Laporan hanya untuk turnamen yang sudah selesai.');
  for (const k of ['link_poster', 'link_results', 'link_stream']) if (!isUrl(info[k])) errors.push(`Info: ${k.replace('link_', 'Link ')} harus diawali http:// atau https://.`);

  if (standings.length < 3) errors.push('Klasemen: minimal 3 baris (juara 1, 2, 3).');
  const ranks = new Set();
  const teams = new Map();
  standings.forEach((s, i) => {
    const row = `Klasemen baris ${i + 1}`;
    if (!s.rank || s.rank < 1) errors.push(`${row}: Peringkat harus angka 1 atau lebih.`);
    else if (ranks.has(s.rank)) errors.push(`${row}: Peringkat ${s.rank} dipakai lebih dari sekali.`);
    ranks.add(s.rank);
    if (!s.team) errors.push(`${row}: Nama tim/peserta wajib diisi.`);
    else if (teams.has(norm(s.team))) errors.push(`${row}: Nama "${s.team}" muncul dua kali di klasemen.`);
    teams.set(norm(s.team), s.rank);
    if (s.regency && !REGENCIES.includes(s.regency)) errors.push(`${row}: Kabupaten/Kota "${s.regency}" tidak dikenal.`);
  });
  for (const r of [1, 2, 3]) if (standings.length >= 3 && !ranks.has(r)) errors.push(`Klasemen: peringkat ${r} belum ada.`);
  if (info.participant_count && standings.length > info.participant_count) warnings.push(`Klasemen berisi ${standings.length} baris, lebih banyak dari jumlah peserta (${info.participant_count}).`);

  const uids = new Map();
  const perTeam = new Map();
  players.forEach((x, i) => {
    const row = `Pemain baris ${i + 1}`;
    if (!x.team) errors.push(`${row}: Nama tim wajib diisi.`);
    if (!x.ign) errors.push(`${row}: IGN wajib diisi.`);
    if (!x.full_name) errors.push(`${row}: Nama lengkap wajib diisi.`);
    if (!PLAYER_ROLES.includes(x.role)) errors.push(`${row}: Peran harus salah satu dari ${PLAYER_ROLES.join(', ')}.`);
    if (x.regency && !REGENCIES.includes(x.regency)) errors.push(`${row}: Kabupaten/Kota "${x.regency}" tidak dikenal.`);
    const teamRank = teams.get(norm(x.team));
    if (x.team && teamRank === undefined) errors.push(`${row}: Tim "${x.team}" tidak ada di klasemen. Samakan penulisan nama tim.`);
    if (teamRank !== undefined && x.rank && x.rank !== teamRank) warnings.push(`${row}: peringkat pemain (${x.rank}) beda dengan klasemen (${teamRank}). Dipakai peringkat klasemen.`);
    if (SCORING_ROLES.has(x.role)) {
      if (!x.uid) errors.push(`${row}: UID/ID game wajib untuk ${x.role}.`);
      else if (!/^[A-Za-z0-9._#-]{4,32}$/.test(x.uid)) errors.push(`${row}: UID "${x.uid}" tidak valid (4-32 karakter, tanpa spasi).`);
      else {
        const k = x.uid.toLowerCase();
        if (uids.has(k)) errors.push(`${row}: UID ${x.uid} sudah dipakai di baris ${uids.get(k)}. Satu pemain hanya boleh satu kali.`);
        uids.set(k, i + 1);
      }
      if (x.team) perTeam.set(norm(x.team), (perTeam.get(norm(x.team)) || 0) + 1);
    }
    if (x.birth_year && (x.birth_year < 1950 || x.birth_year > new Date().getFullYear() - 6)) warnings.push(`${row}: tahun lahir ${x.birth_year} terlihat tidak wajar.`);
  });
  for (const s of standings) {
    if (s.rank >= 1 && s.rank <= 3 && !perTeam.get(norm(s.team))) errors.push(`Pemain: juara ${s.rank} (${s.team}) belum punya data pemain dengan UID.`);
  }
  const withPlayers = standings.filter((s) => perTeam.get(norm(s.team))).length;
  if (standings.length > 3 && withPlayers < standings.length) warnings.push(`${standings.length - withPlayers} tim di luar podium belum punya data pemain. Tidak wajib, tapi dianjurkan.`);
  if (info.format === 'Individu') {
    for (const [t, n] of perTeam) if (n > 1) warnings.push(`Format Individu, tapi "${t}" punya ${n} pemain.`);
  }
  return { errors, warnings };
}

