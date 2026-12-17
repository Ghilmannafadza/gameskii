/** Klien API Pamungkas (Cloudflare Worker + D1). */
import type { ReportCheck, ReportPayload } from '../../worker/src/rules.js';
import type { LiveTournament } from '../data/pilot';

export type Role = 'super_admin' | 'admin_esi' | 'penyelenggara';
export type ReportStatus = 'draft' | 'submitted' | 'revision' | 'approved' | 'rejected';

export interface StaffUser {
  id: string;
  email: string;
  name: string;
  org_name: string;
  phone: string;
  regency: string;
  role: Role;
  status: 'active' | 'suspended';
  must_change_pw: boolean;
  created_at: string;
  last_login_at?: string;
  reports?: number;
  approved?: number;
}

export interface Settings {
  template_sheet_url: string;
  template_download_url: string;
  announcement: string;
}

export interface ReportSummary {
  id: string;
  code: string;
  organizer_id: string;
  organizer_name: string;
  organizer_org: string;
  status: ReportStatus;
  game: string;
  name: string;
  start_date: string;
  regency: string;
  team_count: number;
  player_count: number;
  source: 'form' | 'xlsx' | 'csv';
  review_note: string;
  created_at: string;
  updated_at: string;
  submitted_at: string | null;
  reviewed_at: string | null;
}
export interface ReportDetail extends ReportSummary {
  payload: ReportPayload;
  check: ReportCheck;
}
export interface ReportEvent {
  actor_name: string;
  action: string;
  note: string;
  at: string;
}

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: 'Super Admin',
  admin_esi: 'Admin ESI DIY',
  penyelenggara: 'Penyelenggara',
};

export const STATUS_META: Record<ReportStatus, { label: string; tone: string; dot: string }> = {
  draft: { label: 'Draft', tone: 'bg-white/[0.06] text-soft', dot: 'bg-soft' },
  submitted: { label: 'Menunggu verifikasi', tone: 'bg-cyan/12 text-cyan', dot: 'bg-cyan' },
  revision: { label: 'Perlu revisi', tone: 'bg-amber-300/12 text-amber-200', dot: 'bg-amber-300' },
  approved: { label: 'Disetujui', tone: 'bg-emerald-400/12 text-emerald-300', dot: 'bg-emerald-300' },
  rejected: { label: 'Ditolak', tone: 'bg-rose/15 text-[#ff8db3]', dot: 'bg-rose' },
};

/** Alamat API. Bisa diganti lewat env VITE_API_URL saat build. */
export const API_BASE = (import.meta.env.VITE_API_URL || 'https://api-pamungkas.zieads.com').replace(/\/$/, '');
export const DEFAULT_TEMPLATE_XLSX = '/format-laporan-pamungkas.xlsx';

const TOKEN_KEY = 'pamungkas_session_v1';
export const session = {
  get: () => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (t: string | null) => {
    try {
      if (t) localStorage.setItem(TOKEN_KEY, t);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* private mode */
    }
  },
};

export class ApiError extends Error {
  status: number;
  check?: ReportCheck;
  constructor(status: number, message: string, check?: ReportCheck) {
    super(message);
    this.status = status;
    this.check = check;
  }
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const token = session.get();
  if (opts.auth !== false && token) headers.authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(API_BASE + path, { method: opts.method || 'GET', headers, cache: 'no-store', body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  } catch {
    throw new ApiError(0, 'Tidak bisa terhubung ke server Pamungkas. Periksa koneksi internet lalu coba lagi.');
  }
  let data: { error?: string; check?: ReportCheck } & Record<string, unknown> = {};
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }
  if (!res.ok) throw new ApiError(res.status, data.error || `Server error (${res.status})`, data.check);
  return data as T;
}

/**
 * Password tidak pernah dikirim mentah. Browser menurunkan kunci PBKDF2-SHA256 (100.000 iterasi)
 * dengan garam dari email; server menyimpan hash dari hasil ini dengan garam acak.
 */
export async function deriveSecret(email: string, password: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('pamungkas-esport:' + email.trim().toLowerCase()), iterations: 100_000 },
    key,
    256,
  );
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return 'Password minimal 8 karakter.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Password harus berisi huruf dan angka.';
  return null;
}

export type Feed = { tournaments: LiveTournament[]; settings: Settings; generated_at: string };

export const fmtDate = (d?: string | null, withTime = false) =>
  d ? new Date(d.length === 10 ? d + 'T00:00:00' : d).toLocaleString('id-ID', withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }) : '-';

export function ago(d?: string | null) {
  if (!d) return '-';
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'baru saja';
  if (s < 3600) return `${Math.floor(s / 60)} menit lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} hari lalu`;
  return fmtDate(d);
}
