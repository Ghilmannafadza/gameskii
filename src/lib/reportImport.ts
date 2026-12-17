/** Membaca file format laporan (.xlsx dari Google Sheets/Excel, atau .csv) menjadi isian formulir. */
import readExcelFile from 'read-excel-file/universal';
import type { ReportInfo, ReportPlayer, ReportStanding } from '../../worker/src/rules.js';

type Cell = string | number | boolean | Date | null | undefined;
type Row = Cell[];

export interface ImportResult {
  info?: Partial<ReportInfo>;
  standings?: ReportStanding[];
  players?: ReportPlayer[];
  notes: string[];
  source: 'xlsx' | 'csv';
}

const key = (s: Cell) => String(s ?? '').toLowerCase().replace(/\*/g, '').replace(/[^a-z0-9]/g, '');

function text(v: Cell): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return isoDate(v);
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v);
  return String(v).trim();
}
function isoDate(d: Date) {
  // Tanggal di Excel tidak punya zona waktu; pakai komponen UTC agar tidak bergeser sehari.
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function dateText(v: Cell): string {
  if (v instanceof Date) return isoDate(v);
  if (typeof v === 'number' && v > 20000 && v < 80000) return isoDate(new Date(Math.round((v - 25569) * 864e5)));
  const s = text(v);
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return s;
}
const num = (v: Cell) => {
  if (typeof v === 'number') return v;
  const s = text(v).replace(/[^\d.,-]/g, '').replace(/\./g, '').replace(',', '.');
  return s ? Number(s) : 0;
};

const INFO_KEYS: (keyof ReportInfo)[] = [
  'name', 'game', 'division', 'format', 'level', 'mode', 'venue', 'regency', 'start_date', 'end_date', 'participant_count',
  'prize_pool', 'organizer_name', 'pic_name', 'pic_phone', 'link_results', 'link_poster', 'link_stream', 'notes',
];

const STANDING_COLS: Record<string, keyof ReportStanding> = {
  peringkat: 'rank', rank: 'rank', namatimpeserta: 'team', namatim: 'team', tim: 'team', team: 'team',
  kabupatenkotaasal: 'regency', kabupatenkota: 'regency', asal: 'regency', totalpoinakhir: 'points', totalpoin: 'points', poin: 'points', catatan: 'notes',
};
const PLAYER_COLS: Record<string, keyof ReportPlayer> = {
  peringkattimotomatis: 'rank', peringkattim: 'rank', peringkat: 'rank', namatimpeserta: 'team', namatim: 'team', tim: 'team',
  ignnickname: 'ign', ign: 'ign', nickname: 'ign', uididgame: 'uid', uid: 'uid', idgame: 'uid', namalengkap: 'full_name',
  kabupatenkotadomisili: 'regency', kabupatenkota: 'regency', domisili: 'regency', peran: 'role', role: 'role', tahunlahir: 'birth_year',
  whatsapppemain: 'phone', whatsapp: 'phone', nowhatsapp: 'phone',
};

function findHeader(rows: Row[], must: string[]): number {
  for (let i = 0; i < Math.min(rows.length, 12); i++) {
    const ks = rows[i].map(key);
    if (must.every((m) => ks.some((k) => k.startsWith(m)))) return i;
  }
  return -1;
}

function table<T>(rows: Row[], headerIdx: number, cols: Record<string, keyof T>) {
  const map = rows[headerIdx].map((h) => cols[key(h)]);
  const out: Partial<Record<keyof T, Cell>>[] = [];
  for (const r of rows.slice(headerIdx + 1)) {
    const o: Partial<Record<keyof T, Cell>> = {};
    let filled = false;
    map.forEach((k, i) => {
      if (!k) return;
      const v = r[i];
      if (v !== null && v !== undefined && String(v).trim() !== '') filled = true;
      if (o[k] === undefined) o[k] = v;
    });
    if (filled) out.push(o);
  }
  return out;
}

function toStandings(rows: Row[], h: number): ReportStanding[] {
  return table<ReportStanding>(rows, h, STANDING_COLS)
    .filter((o) => text(o.team) || text(o.rank))
    .map((o) => ({
      rank: Math.round(num(o.rank)),
      team: text(o.team),
      regency: text(o.regency),
      points: text(o.points) === '' ? null : num(o.points),
      notes: text(o.notes),
    }));
}
function toPlayers(rows: Row[], h: number): ReportPlayer[] {
  return table<ReportPlayer>(rows, h, PLAYER_COLS)
    .filter((o) => text(o.team) || text(o.ign) || text(o.uid))
    .map((o) => ({
      rank: typeof o.rank === 'number' ? o.rank : 0,
      team: text(o.team),
      ign: text(o.ign),
      uid: text(o.uid).replace(/\s/g, ''),
      full_name: text(o.full_name),
      regency: text(o.regency),
      role: text(o.role),
      birth_year: text(o.birth_year) ? Math.round(num(o.birth_year)) : null,
      phone: text(o.phone),
    }));
}

export async function importXlsx(file: File): Promise<ImportResult> {
  const sheets = (await readExcelFile(file)) as { sheet: string; data: Row[] }[];
  const by = (name: string) => sheets.find((s) => key(s.sheet) === key(name));
  const notes: string[] = [];
  const res: ImportResult = { notes, source: 'xlsx' };

  const info = by('Info Turnamen');
  if (info) {
    const out: Partial<ReportInfo> = {};
    for (const r of info.data) {
      const k = text(r[0]) as keyof ReportInfo;
      if (!INFO_KEYS.includes(k)) continue;
      const v = r[2];
      if (k === 'start_date' || k === 'end_date') out[k] = dateText(v);
      else if (k === 'participant_count' || k === 'prize_pool') out[k] = Math.max(0, Math.round(num(v)));
      else (out as Record<string, string>)[k] = text(v);
    }
    res.info = out;
  } else notes.push('Tab "Info Turnamen" tidak ditemukan. Isi info turnamen di formulir.');

  const kl = by('Klasemen');
  const kh = kl ? findHeader(kl.data, ['peringkat', 'namatim']) : -1;
  if (kl && kh >= 0) res.standings = toStandings(kl.data, kh);
  else notes.push('Tab "Klasemen" tidak ditemukan atau baris judulnya diubah.');

  const pm = by('Pemain');
  const ph = pm ? findHeader(pm.data, ['namatim', 'ign']) : -1;
  if (pm && ph >= 0) res.players = toPlayers(pm.data, ph);
  else notes.push('Tab "Pemain" tidak ditemukan atau baris judulnya diubah.');

  if (!info && !kl && !pm) throw new Error('File ini bukan format laporan Pamungkas. Unduh format resmi dari dashboard lalu isi ulang.');
  return res;
}

function parseCsv(textIn: string): Row[] {
  const src = textIn.replace(/^\uFEFF/, '');
  const firstLine = src.split(/\r?\n/)[0] || '';
  const delim = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows: Row[] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** CSV berisi satu tabel: Klasemen atau Pemain (dikenali dari judul kolom). */
export async function importCsv(file: File): Promise<ImportResult> {
  const rows = parseCsv(await file.text());
  const ph = findHeader(rows, ['namatim', 'ign']);
  if (ph >= 0) return { players: toPlayers(rows, ph), notes: ['CSV dibaca sebagai tabel Pemain. Klasemen dan info turnamen diisi di formulir.'], source: 'csv' };
  const kh = findHeader(rows, ['peringkat', 'namatim']);
  if (kh >= 0) return { standings: toStandings(rows, kh), notes: ['CSV dibaca sebagai tabel Klasemen. Pemain dan info turnamen diisi di formulir.'], source: 'csv' };
  throw new Error('Judul kolom CSV tidak dikenali. Gunakan judul kolom yang sama dengan tab Klasemen atau Pemain di format resmi.');
}

export async function importReportFile(file: File): Promise<ImportResult> {
  if (file.size > 5 * 1024 * 1024) throw new Error('Ukuran file maksimal 5 MB.');
  const name = file.name.toLowerCase();
  if (name.endsWith('.xlsx')) return importXlsx(file);
  if (name.endsWith('.csv')) return importCsv(file);
  throw new Error('Format file harus .xlsx atau .csv. File .xls lama: buka di Excel lalu simpan ulang sebagai .xlsx.');
}
