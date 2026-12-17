import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight, Download, FileSpreadsheet, LogIn, ShieldCheck, Sheet } from 'lucide-react';
import { api, ApiError, ago, DEFAULT_TEMPLATE_XLSX, fmtDate, ReportStatus, ReportSummary, ROLE_LABEL, Role, STATUS_META } from '../../lib/api';
import { useStaff } from '../../lib/staff';
import { href, navigate } from '../../lib/router';
import { GameIcon } from '../../components/ui';
import type { ReportCheck } from '../../../worker/src/rules.js';

export function StatusPill({ status, className = '' }: { status: ReportStatus; className?: string }) {
  const m = STATUS_META[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-[3px] text-[11.5px] font-medium whitespace-nowrap ${m.tone} ${className}`}>
      <span className={`status-dot ${m.dot} ${status === 'submitted' ? 'animate-pulse' : ''}`} />
      {m.label}
    </span>
  );
}

export function RoleBadge({ role }: { role: Role }) {
  const tone = role === 'super_admin' ? 'bg-gold/15 text-gold' : role === 'admin_esi' ? 'bg-cyan/12 text-cyan' : 'bg-white/[0.07] text-soft';
  return <span className={`chip-mono ${tone}`}>{ROLE_LABEL[role]}</span>;
}

export function PanelTitle({ eyebrow, title, subtitle, right }: { eyebrow?: React.ReactNode; title: React.ReactNode; subtitle?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="th text-cyan/80 mb-1.5">{eyebrow}</div>}
        <h1 className="font-display text-[40px] sm:text-[48px] text-white leading-[0.95]">{title}</h1>
        {subtitle && <p className="text-[13.5px] text-muted mt-2 max-w-2xl leading-relaxed">{subtitle}</p>}
      </div>
      {right && <div className="flex flex-wrap gap-2">{right}</div>}
    </div>
  );
}

export function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-2xl panel p-5 sm:p-6 min-w-0 ${className}`}>{children}</section>;
}

export function StatTile({ label, value, hint, accent = '#2cc6ef', onClick, active }: { label: string; value: React.ReactNode; hint?: React.ReactNode; accent?: string; onClick?: () => void; active?: boolean }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} className={`relative overflow-hidden text-left rounded-xl bg-ink-750 px-4 py-3.5 border transition ${active ? 'border-gold/50' : 'border-white/[0.04]'} ${onClick ? 'hover:border-white/15' : ''}`}>
      <span className="absolute left-0 top-3 bottom-3 w-[3px] rounded-r-full" style={{ background: accent }} />
      <p className="th">{label}</p>
      <p className="text-[26px] font-semibold text-white leading-none mt-2 num">{value}</p>
      {hint && <p className="text-[11.5px] text-muted mt-1.5">{hint}</p>}
    </Tag>
  );
}

export function useReports(status?: string) {
  const [reports, setReports] = useState<ReportSummary[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const r = await api<{ reports: ReportSummary[] }>(`/reports${status ? `?status=${status}` : ''}`);
      setReports(r.reports);
      setError('');
    } catch (e) {
      setError((e as Error).message);
      setReports((x) => x || []);
    }
  }, [status]);
  useEffect(() => {
    load();
  }, [load]);
  return { reports, error, reload: load };
}

export function ReportTable({ reports, showOrganizer = false, empty, sortOldest = false }: { reports: ReportSummary[]; showOrganizer?: boolean; empty: React.ReactNode; sortOldest?: boolean }) {
  if (!reports.length) return <>{empty}</>;
  const list = sortOldest ? [...reports].sort((a, b) => (a.submitted_at || '').localeCompare(b.submitted_at || '')) : reports;
  return (
    <div className="-mx-5 sm:-mx-6 overflow-x-auto">
      <table className="w-full min-w-[760px] text-[13px]">
        <thead>
          <tr className="text-left">
            <th className="th px-6 py-2">Laporan</th>
            {showOrganizer && <th className="th py-2">Penyelenggara</th>}
            <th className="th py-2">Tanggal final</th>
            <th className="th py-2 text-right">Tim / Pemain</th>
            <th className="th py-2">Status</th>
            <th className="th py-2 pr-6 text-right">Diperbarui</th>
          </tr>
        </thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.id} className="table-row row-accent cursor-pointer" onClick={() => navigate(`/panel/laporan/${r.id}`)}>
              <td className="px-6 py-3">
                <a href={href(`/panel/laporan/${r.id}`)} className="flex items-center gap-3 min-w-0" onClick={(e) => e.stopPropagation()}>
                  {r.game ? <GameIcon game={r.game} size={30} rounded="rounded-lg" /> : <span className="h-[30px] w-[30px] rounded-lg bg-ink-600" />}
                  <span className="min-w-0">
                    <span className="block text-white font-medium truncate max-w-[300px]">{r.name || 'Tanpa nama'}</span>
                    <span className="block font-mono text-[11px] text-muted">{r.code} · {r.game || 'game belum dipilih'}</span>
                  </span>
                </a>
              </td>
              {showOrganizer && (
                <td className="py-3">
                  <span className="block text-white truncate max-w-[200px]">{r.organizer_org}</span>
                  <span className="block text-[11px] text-muted">{r.organizer_name}</span>
                </td>
              )}
              <td className="py-3 text-soft">{fmtDate(r.start_date)}</td>
              <td className="py-3 text-right font-mono text-soft">{r.team_count} / {r.player_count}</td>
              <td className="py-3"><StatusPill status={r.status} /></td>
              <td className="py-3 pr-6 text-right text-[12px] text-muted whitespace-nowrap">
                {ago(r.status === 'submitted' ? r.submitted_at : r.updated_at)}
                <ChevronRight className="inline h-4 w-4 ml-1 -mt-0.5" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CheckList({ check, compact = false }: { check: ReportCheck; compact?: boolean }) {
  if (!check.errors.length && !check.warnings.length)
    return (
      <div className="flex items-center gap-2.5 rounded-xl bg-emerald-400/10 text-emerald-300 px-4 py-3 text-[13px]">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        Semua aturan format terpenuhi.
      </div>
    );
  const max = compact ? 6 : 200;
  return (
    <div className="space-y-3">
      {check.errors.length > 0 && (
        <div className="rounded-xl bg-rose/10 border border-rose/20 px-4 py-3">
          <p className="text-[13px] font-semibold text-[#ffb3cb] flex items-center gap-2"><AlertTriangle className="h-4 w-4" />{check.errors.length} hal wajib diperbaiki</p>
          <ul className="mt-2 space-y-1 text-[12.5px] text-[#ffd1df] list-disc pl-5">
            {check.errors.slice(0, max).map((e, i) => <li key={i}>{e}</li>)}
            {check.errors.length > max && <li>dan {check.errors.length - max} lainnya</li>}
          </ul>
        </div>
      )}
      {check.warnings.length > 0 && (
        <div className="rounded-xl bg-amber-300/10 border border-amber-300/20 px-4 py-3">
          <p className="text-[13px] font-semibold text-amber-200">{check.warnings.length} catatan (tidak menghalangi pengiriman)</p>
          <ul className="mt-2 space-y-1 text-[12.5px] text-amber-100/90 list-disc pl-5">
            {check.warnings.slice(0, max).map((e, i) => <li key={i}>{e}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Kartu unduh format laporan (Google Sheets dan .xlsx). */
export function TemplateCard({ compact = false }: { compact?: boolean }) {
  const { settings } = useStaff();
  const xlsx = settings.template_download_url || DEFAULT_TEMPLATE_XLSX;
  const sheet = settings.template_sheet_url;
  const copyUrl = sheet ? sheet.replace(/\/edit.*$/, '/copy') : '';
  return (
    <Card className="relative overflow-hidden">
      <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-emerald-400/10 blur-2xl" />
      <div className="relative flex items-start gap-4">
        <span className="h-11 w-11 shrink-0 rounded-xl bg-emerald-500/15 text-emerald-300 grid place-items-center"><FileSpreadsheet className="h-5 w-5" /></span>
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold text-white">Format laporan resmi</h2>
          <p className="text-[12.5px] text-muted mt-1 leading-relaxed">Wajib dipakai bila mengunggah file. Berisi tab Petunjuk, Info Turnamen, Klasemen, dan Pemain, lengkap dengan dropdown dan cek otomatis.</p>
        </div>
      </div>
      <div className="relative mt-4 flex flex-wrap gap-2">
        <a href={xlsx} download className="btn btn-gold"><Download className="h-4 w-4" />Unduh format .xlsx</a>
        {copyUrl && <a href={copyUrl} target="_blank" rel="noreferrer" className="btn btn-dark"><Sheet className="h-4 w-4" />Salin ke Google Sheets</a>}
      </div>
      {!compact && (
        <ul className="relative mt-4 grid gap-y-1.5 text-[12.5px] text-soft">
          {[
            'Satu file untuk satu turnamen dan satu game.',
            'Jangan ganti nama tab atau judul kolom.',
            'Juara 1, 2, 3 wajib lengkap dengan data pemain.',
            'UID wajib untuk Kapten, Pemain, dan Cadangan.',
            'Nama tim di Pemain sama persis dengan Klasemen.',
            'Tanggal ditulis YYYY-MM-DD, contoh 2026-11-02.',
          ].map((t) => (
            <li key={t} className="flex gap-2"><ShieldCheck className="h-3.5 w-3.5 mt-0.5 text-emerald-300 shrink-0" />{t}</li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function SignInGate({ roles }: { roles?: Role[] }) {
  const { user, openAuth, ready } = useStaff();
  if (!ready) return <div className="py-24 text-center text-muted text-sm">Memuat akun…</div>;
  if (user && roles && !roles.includes(user.role))
    return (
      <Card className="max-w-xl mx-auto text-center py-12">
        <p className="font-display text-[34px] text-white">Tidak punya akses</p>
        <p className="text-[13px] text-muted mt-2">Halaman ini khusus {roles.map((r) => ROLE_LABEL[r]).join(' atau ')}.</p>
        <a href={href('/panel')} className="btn btn-gold mt-5">Ke panel saya</a>
      </Card>
    );
  return (
    <Card className="max-w-xl mx-auto text-center py-12">
      <span className="mx-auto h-12 w-12 rounded-2xl bg-gold/15 text-gold grid place-items-center"><LogIn className="h-5 w-5" /></span>
      <p className="font-display text-[34px] text-white mt-4">Masuk ke panel</p>
      <p className="text-[13px] text-muted mt-2 max-w-sm mx-auto">Panel ini untuk penyelenggara turnamen dan Pengurus ESI DIY. Penyelenggara baru bisa mendaftar gratis.</p>
      <div className="mt-5 flex justify-center gap-2">
        <button onClick={() => openAuth('signin')} className="btn btn-gold">Masuk</button>
        <button onClick={() => openAuth('signup')} className="btn btn-dark">Daftar penyelenggara</button>
      </div>
    </Card>
  );
}

export function errorText(e: unknown) {
  return e instanceof ApiError || e instanceof Error ? e.message : 'Terjadi kesalahan.';
}

export function Loading({ text = 'Memuat…' }: { text?: string }) {
  return (
    <div className="py-16 flex items-center justify-center gap-3 text-muted text-[13px]">
      <span className="h-4 w-4 rounded-full border-2 border-white/15 border-t-gold animate-spin" />
      {text}
    </div>
  );
}
