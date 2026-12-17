import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ClipboardPaste, FileUp, Info, ListOrdered, Plus, Save, Send, Trash2, Users } from 'lucide-react';
import { api, ApiError, ReportDetail } from '../../lib/api';
import { useStaff } from '../../lib/staff';
import { useStore } from '../../lib/store';
import { href, navigate } from '../../lib/router';
import { importReportFile, ImportResult } from '../../lib/reportImport';
import {
  FORMATS, GAMES, LEVELS, MODES, PLAYER_ROLES, REGENCIES, SCORING_ROLES, norm, validatePayload,
  type ReportInfo, type ReportPayload, type ReportPlayer, type ReportStanding,
} from '../../../worker/src/rules.js';
import { Card, CheckList, errorText, Loading, PanelTitle, SignInGate, StatusPill, TemplateCard } from './common';

const emptyInfo = (org = '', pic = '', phone = ''): ReportInfo => ({
  name: '', game: '', division: '', format: 'Tim', level: '', mode: '', venue: '', regency: '', start_date: '', end_date: '',
  participant_count: 0, prize_pool: 0, organizer_name: org, pic_name: pic, pic_phone: phone, link_poster: '', link_results: '', link_stream: '', notes: '',
});
const emptyStanding = (rank: number): ReportStanding => ({ rank, team: '', regency: '', points: null, notes: '' });
const emptyPlayer = (team = ''): ReportPlayer => ({ rank: 0, team, ign: '', uid: '', full_name: '', regency: '', role: 'Pemain', birth_year: null, phone: '' });

type Tab = 'info' | 'klasemen' | 'pemain' | 'kirim';
const DRAFT_KEY = 'pamungkas_report_draft_v1';

/** Hapus baris kosong sebelum validasi dan pengiriman. */
function prune(p: ReportPayload): ReportPayload {
  return {
    info: p.info,
    standings: p.standings.filter((s) => s.team.trim() || s.points !== null),
    players: p.players.filter((x) => x.team.trim() || x.ign.trim() || x.uid.trim() || x.full_name.trim()),
  };
}

function errorsFor(errors: string[], prefix: string) {
  return errors.filter((e) => e.startsWith(prefix)).length;
}

export default function ReportEditor({ id }: { id?: string }) {
  const { user, ready } = useStaff();
  const { toast } = useStore();
  const [tab, setTab] = useState<Tab>('info');
  const [payload, setPayload] = useState<ReportPayload | null>(null);
  const [meta, setMeta] = useState<ReportDetail | null>(null);
  const [source, setSource] = useState<'form' | 'xlsx' | 'csv'>('form');
  const [busy, setBusy] = useState<false | 'save' | 'send' | 'import'>(false);
  const [importInfo, setImportInfo] = useState<{ file: string; result: ImportResult } | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  // Muat laporan yang ada, atau draft lokal untuk laporan baru.
  useEffect(() => {
    if (!user) return;
    if (id) {
      api<{ report: ReportDetail }>(`/reports/${id}`)
        .then((r) => {
          setMeta(r.report);
          setSource(r.report.source);
          const p = r.report.payload;
          setPayload({ info: { ...emptyInfo(), ...p.info }, standings: p.standings.length ? p.standings : [1, 2, 3].map(emptyStanding), players: p.players.length ? p.players : [emptyPlayer()] });
        })
        .catch((e) => setLoadErr(errorText(e)));
      return;
    }
    let base: ReportPayload = { info: emptyInfo(user.org_name, user.name, user.phone), standings: [1, 2, 3, 4].map(emptyStanding), players: [emptyPlayer(), emptyPlayer(), emptyPlayer()] };
    try {
      const saved = localStorage.getItem(`${DRAFT_KEY}:${user.id}`);
      if (saved) base = JSON.parse(saved);
    } catch {
      /* ignore */
    }
    setPayload(base);
  }, [id, user]);

  // Simpan otomatis di perangkat untuk laporan baru (belum ada di server).
  useEffect(() => {
    if (!payload || id || !user) return;
    const t = window.setTimeout(() => {
      try {
        localStorage.setItem(`${DRAFT_KEY}:${user.id}`, JSON.stringify(payload));
      } catch {
        /* quota */
      }
    }, 600);
    return () => window.clearTimeout(t);
  }, [payload, id, user]);

  const check = useMemo(() => (payload ? validatePayload(prune(payload)) : { errors: [], warnings: [] }), [payload]);
  const teams = useMemo(() => (payload ? payload.standings.filter((s) => s.team.trim()).map((s) => s.team.trim()) : []), [payload]);

  if (!ready) return <Loading />;
  if (!user) return <SignInGate />;
  if (user.role === 'admin_esi') return <SignInGate roles={['penyelenggara', 'super_admin']} />;
  if (loadErr) return <Card className="max-w-xl mx-auto text-center"><p className="text-white">{loadErr}</p><a className="btn btn-dark mt-4" href={href('/panel/laporan')}>Kembali</a></Card>;
  if (!payload) return <Loading text="Memuat laporan…" />;
  if (meta && user.role === 'penyelenggara' && !['draft', 'revision'].includes(meta.status))
    return (
      <Card className="max-w-xl mx-auto text-center py-10">
        <p className="text-white text-[15px]">Laporan ini berstatus <StatusPill status={meta.status} /> dan tidak bisa diubah.</p>
        <a className="btn btn-gold mt-5" href={href(`/panel/laporan/${meta.id}`)}>Lihat laporan</a>
      </Card>
    );

  const setInfo = <K extends keyof ReportInfo>(k: K, v: ReportInfo[K]) => setPayload({ ...payload, info: { ...payload.info, [k]: v } });
  const setStanding = (i: number, patch: Partial<ReportStanding>) => setPayload({ ...payload, standings: payload.standings.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const setPlayer = (i: number, patch: Partial<ReportPlayer>) => setPayload({ ...payload, players: payload.players.map((s, j) => (j === i ? { ...s, ...patch } : s)) });

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setBusy('import');
    try {
      const r = await importReportFile(f);
      setPayload({
        info: r.info ? { ...payload.info, ...Object.fromEntries(Object.entries(r.info).filter(([, v]) => v !== '' && v !== 0)) } : payload.info,
        standings: r.standings?.length ? r.standings : payload.standings,
        players: r.players?.length ? r.players : payload.players,
      });
      setSource(r.source);
      setImportInfo({ file: f.name, result: r });
      toast(`${f.name} dibaca: ${r.standings?.length ?? 0} baris klasemen, ${r.players?.length ?? 0} pemain.`);
      setTab('kirim');
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const save = async (submit: boolean) => {
    const body = { payload: prune(payload), submit, source };
    setBusy(submit ? 'send' : 'save');
    try {
      const r = id
        ? await api<{ id: string; status: string }>(`/reports/${id}`, { method: 'PUT', body })
        : await api<{ id: string; code: string; status: string }>('/reports', { method: 'POST', body });
      if (!id) {
        try {
          localStorage.removeItem(`${DRAFT_KEY}:${user.id}`);
        } catch {
          /* ignore */
        }
      }
      toast(submit ? 'Laporan dikirim. Pengurus ESI DIY akan memverifikasi.' : 'Draft tersimpan di server.');
      navigate(`/panel/laporan/${r.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.check) setTab('kirim');
      toast(errorText(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const pasteRows = (kind: 'klasemen' | 'pemain') => {
    const raw = window.prompt(kind === 'klasemen' ? 'Tempel baris dari Excel/Sheets dengan urutan kolom: Peringkat, Nama tim, Kab/Kota, Total poin' : 'Tempel baris dari Excel/Sheets dengan urutan kolom: Nama tim, IGN, UID, Nama lengkap, Kab/Kota, Peran, Tahun lahir');
    if (!raw) return;
    const rows = raw.split(/\r?\n/).map((l) => l.split('\t')).filter((r) => r.some((c) => c.trim()));
    if (kind === 'klasemen') {
      const add = rows.map((r) => ({ rank: parseInt(r[0], 10) || 0, team: (r[1] || '').trim(), regency: (r[2] || '').trim(), points: r[3] ? Number(r[3].replace(',', '.')) || 0 : null, notes: '' }));
      setPayload({ ...payload, standings: [...payload.standings.filter((s) => s.team.trim()), ...add] });
    } else {
      const add = rows.map((r) => ({ ...emptyPlayer((r[0] || '').trim()), ign: (r[1] || '').trim(), uid: (r[2] || '').replace(/\s/g, ''), full_name: (r[3] || '').trim(), regency: (r[4] || '').trim(), role: (r[5] || 'Pemain').trim(), birth_year: parseInt(r[6], 10) || null }));
      setPayload({ ...payload, players: [...payload.players.filter((x) => x.team.trim() || x.ign.trim()), ...add] });
    }
    toast(`${rows.length} baris ditempel.`);
  };

  const errInfo = errorsFor(check.errors, 'Info');
  const errKl = errorsFor(check.errors, 'Klasemen');
  const errPm = check.errors.length - errInfo - errKl;
  const tabs: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }>; err: number }[] = [
    { id: 'info', label: '1. Info turnamen', icon: Info, err: errInfo },
    { id: 'klasemen', label: '2. Klasemen', icon: ListOrdered, err: errKl },
    { id: 'pemain', label: '3. Pemain', icon: Users, err: errPm },
    { id: 'kirim', label: '4. Periksa & kirim', icon: Send, err: 0 },
  ];
  const order: Tab[] = ['info', 'klasemen', 'pemain', 'kirim'];
  const next = order[order.indexOf(tab) + 1];
  const prev = order[order.indexOf(tab) - 1];
  const sel = 'input !py-2 appearance-none';
  const cell = 'input !h-9 !py-1.5 !px-2.5 !text-[13px]';

  return (
    <div className="space-y-5 pb-44 md:pb-28">
      <PanelTitle
        eyebrow={meta ? <span className="font-mono">{meta.code}</span> : 'Laporan baru'}
        title={meta ? 'Ubah laporan' : 'Laporkan hasil turnamen'}
        subtitle="Isi langsung di formulir, atau unggah format .xlsx/.csv untuk mengisi formulir otomatis. Yang tersimpan di sistem adalah isi formulir ini."
        right={<a href={href(meta ? `/panel/laporan/${meta.id}` : '/panel')} className="btn btn-ghost"><ArrowLeft className="h-4 w-4" />Batal</a>}
      />

      {meta?.status === 'revision' && meta.review_note && (
        <div className="rounded-xl bg-amber-300/10 border border-amber-300/25 px-4 py-3 text-[13px] text-amber-100">
          <b className="text-amber-200">Catatan revisi dari ESI DIY:</b> {meta.review_note}
        </div>
      )}

      <div className="grid lg:grid-cols-[1fr_360px] gap-4 items-start">
        <Card className="!p-0 overflow-hidden">
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              onFile(e.dataTransfer.files[0]);
            }}
            className="flex flex-col sm:flex-row sm:items-center gap-4 p-5 sm:p-6 cursor-pointer border-2 border-dashed border-white/10 rounded-2xl m-1 hover:border-gold/50 hover:bg-gold/[0.03] transition"
          >
            <span className="h-12 w-12 shrink-0 rounded-xl bg-gold/15 text-gold grid place-items-center"><FileUp className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold text-white">{busy === 'import' ? 'Membaca file…' : 'Unggah file format laporan'}</span>
              <span className="block text-[12.5px] text-muted mt-0.5">Seret file ke sini atau klik. Terima .xlsx (format resmi, semua tab terbaca) atau .csv (satu tabel: Klasemen atau Pemain). Maks 5 MB.</span>
              {importInfo && <span className="block text-[12px] text-emerald-300 mt-1.5">Terakhir dibaca: {importInfo.file}</span>}
            </span>
            <span className="btn btn-dark shrink-0">Pilih file</span>
            <input ref={fileRef} type="file" accept=".xlsx,.csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
          {importInfo && importInfo.result.notes.length > 0 && (
            <ul className="px-6 pb-4 text-[12px] text-amber-200/90 list-disc pl-10 space-y-0.5">{importInfo.result.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          )}
        </Card>
        <TemplateCard compact />
      </div>

      <div className="flex gap-1 rounded-xl bg-ink-800 p-1 overflow-x-auto no-scrollbar sticky top-[76px] z-30 border border-white/[0.04]">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={`top-tab shrink-0 flex-1 justify-center ${tab === t.id ? 'active' : ''}`}>
            <t.icon />
            {t.label}
            {t.err > 0 && <span className="ml-1 rounded-full bg-rose/80 text-white text-[10px] px-1.5 leading-[16px]">{t.err}</span>}
          </button>
        ))}
      </div>

      {tab === 'info' && (
        <Card>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="sm:col-span-2 lg:col-span-3"><span className="label">Nama turnamen *</span><input className="input" value={payload.info.name} onChange={(e) => setInfo('name', e.target.value)} placeholder="Piala Bupati Sleman Free Fire 2026" /></label>
            <label><span className="label">Game *</span><select className={sel} value={payload.info.game} onChange={(e) => setInfo('game', e.target.value)}><option value="">Pilih game</option>{GAMES.map((g) => <option key={g}>{g}</option>)}</select></label>
            <label><span className="label">Divisi / kategori</span><input className="input" value={payload.info.division} onChange={(e) => setInfo('division', e.target.value)} placeholder="Battle Royale, Pelajar, Umum" /></label>
            <label><span className="label">Format peserta *</span><select className={sel} value={payload.info.format} onChange={(e) => setInfo('format', e.target.value)}>{FORMATS.map((g) => <option key={g}>{g}</option>)}</select></label>
            <label><span className="label">Tingkat turnamen *</span><select className={sel} value={payload.info.level} onChange={(e) => setInfo('level', e.target.value)}><option value="">Pilih tingkat</option>{LEVELS.map((g) => <option key={g}>{g}</option>)}</select></label>
            <label><span className="label">Mode pelaksanaan *</span><select className={sel} value={payload.info.mode} onChange={(e) => setInfo('mode', e.target.value)}><option value="">Pilih mode</option>{MODES.map((g) => <option key={g}>{g}</option>)}</select></label>
            <label><span className="label">Kabupaten/Kota *</span><select className={sel} value={payload.info.regency} onChange={(e) => setInfo('regency', e.target.value)}><option value="">Pilih wilayah</option>{REGENCIES.map((g) => <option key={g}>{g}</option>)}</select></label>
            <label className="sm:col-span-2 lg:col-span-1"><span className="label">Lokasi / venue</span><input className="input" value={payload.info.venue} onChange={(e) => setInfo('venue', e.target.value)} placeholder="GOR Pangukan, Sleman" /></label>
            <label><span className="label">Tanggal mulai *</span><input type="date" className="input" value={payload.info.start_date} onChange={(e) => setInfo('start_date', e.target.value)} /></label>
            <label><span className="label">Tanggal selesai (final) *</span><input type="date" className="input" value={payload.info.end_date} onChange={(e) => setInfo('end_date', e.target.value)} /></label>
            <label><span className="label">Jumlah peserta ({payload.info.format === 'Individu' ? 'pemain' : 'tim'})</span><input type="number" min={0} className="input" value={payload.info.participant_count || ''} onChange={(e) => setInfo('participant_count', parseInt(e.target.value, 10) || 0)} /></label>
            <label><span className="label">Total hadiah (Rp)</span><input inputMode="numeric" className="input" value={payload.info.prize_pool ? payload.info.prize_pool.toLocaleString('id-ID') : ''} onChange={(e) => setInfo('prize_pool', parseInt(e.target.value.replace(/\D/g, ''), 10) || 0)} placeholder="5.000.000" /></label>
            <label><span className="label">Nama penyelenggara *</span><input className="input" value={payload.info.organizer_name} onChange={(e) => setInfo('organizer_name', e.target.value)} /></label>
            <label><span className="label">Nama PIC *</span><input className="input" value={payload.info.pic_name} onChange={(e) => setInfo('pic_name', e.target.value)} /></label>
            <label><span className="label">WhatsApp PIC * <span className="text-muted">(tidak publik)</span></span><input className="input" inputMode="tel" value={payload.info.pic_phone} onChange={(e) => setInfo('pic_phone', e.target.value)} placeholder="081234567890" /></label>
            <label className="sm:col-span-2 lg:col-span-3"><span className="label">Link bukti hasil akhir *</span><input className="input" value={payload.info.link_results} onChange={(e) => setInfo('link_results', e.target.value)} placeholder="https://instagram.com/p/... atau link Google Drive screenshot klasemen" /></label>
            <label><span className="label">Link poster / publikasi</span><input className="input" value={payload.info.link_poster} onChange={(e) => setInfo('link_poster', e.target.value)} placeholder="https://" /></label>
            <label><span className="label">Link siaran / rekaman</span><input className="input" value={payload.info.link_stream} onChange={(e) => setInfo('link_stream', e.target.value)} placeholder="https://youtube.com/..." /></label>
            <label className="sm:col-span-2 lg:col-span-3"><span className="label">Catatan untuk verifikator</span><textarea rows={3} className="input" value={payload.info.notes} onChange={(e) => setInfo('notes', e.target.value)} placeholder="Contoh: tim X didiskualifikasi di final." /></label>
          </div>
        </Card>
      )}

      {tab === 'klasemen' && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <p className="text-[13px] text-muted max-w-xl">Satu baris untuk satu {payload.info.format === 'Individu' ? 'pemain' : 'tim'}, urut dari juara 1. Isi semua peserta bila ada datanya; minimal juara 1 sampai 3.</p>
            <div className="flex gap-2">
              <button onClick={() => pasteRows('klasemen')} className="btn btn-ghost"><ClipboardPaste className="h-4 w-4" />Tempel dari Excel</button>
              <button onClick={() => setPayload({ ...payload, standings: [...payload.standings, emptyStanding(payload.standings.length + 1)] })} className="btn btn-dark"><Plus className="h-4 w-4" />Tambah baris</button>
            </div>
          </div>
          <div className="-mx-5 sm:-mx-6 overflow-x-auto">
            <table className="w-full min-w-[720px] text-[13px]">
              <thead><tr className="text-left"><th className="th px-6 py-2 w-24">Peringkat *</th><th className="th py-2">Nama tim / peserta *</th><th className="th py-2 w-48">Kab/Kota asal</th><th className="th py-2 w-32">Total poin</th><th className="th py-2 w-12 pr-6" /></tr></thead>
              <tbody>
                {payload.standings.map((s, i) => (
                  <tr key={i} className={`border-t border-white/[0.05] ${s.rank >= 1 && s.rank <= 3 ? 'bg-gold/[0.03]' : ''}`}>
                    <td className="px-6 py-1.5"><input type="number" min={1} className={cell} value={s.rank || ''} onChange={(e) => setStanding(i, { rank: parseInt(e.target.value, 10) || 0 })} /></td>
                    <td className="py-1.5 pr-2"><input className={cell} value={s.team} onChange={(e) => setStanding(i, { team: e.target.value })} placeholder={i < 3 ? `Juara ${i + 1}` : ''} /></td>
                    <td className="py-1.5 pr-2"><select className={cell + ' appearance-none'} value={s.regency} onChange={(e) => setStanding(i, { regency: e.target.value })}><option value="">-</option>{REGENCIES.map((r) => <option key={r}>{r}</option>)}</select></td>
                    <td className="py-1.5 pr-2"><input type="number" className={cell} value={s.points ?? ''} onChange={(e) => setStanding(i, { points: e.target.value === '' ? null : Number(e.target.value) })} /></td>
                    <td className="py-1.5 pr-6 text-right"><button onClick={() => setPayload({ ...payload, standings: payload.standings.filter((_, j) => j !== i) })} className="p-2 text-muted hover:text-rose" aria-label="Hapus baris"><Trash2 className="h-4 w-4" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'pemain' && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <p className="text-[13px] text-muted max-w-xl">Satu baris untuk satu orang. Wajib untuk semua anggota juara 1-3. UID wajib untuk Kapten, Pemain, Cadangan. Nama lengkap dan WhatsApp hanya terlihat oleh ESI DIY.</p>
            <div className="flex gap-2">
              <button onClick={() => pasteRows('pemain')} className="btn btn-ghost"><ClipboardPaste className="h-4 w-4" />Tempel dari Excel</button>
              <button onClick={() => setPayload({ ...payload, players: [...payload.players, emptyPlayer(payload.players[payload.players.length - 1]?.team || '')] })} className="btn btn-dark"><Plus className="h-4 w-4" />Tambah pemain</button>
            </div>
          </div>
          <datalist id="team-list">{teams.map((t) => <option key={t} value={t} />)}</datalist>
          <div className="-mx-5 sm:-mx-6 overflow-x-auto">
            <table className="w-full min-w-[1080px] text-[13px]">
              <thead>
                <tr className="text-left">
                  <th className="th px-6 py-2 w-14">Rank</th><th className="th py-2">Nama tim *</th><th className="th py-2">IGN *</th><th className="th py-2 w-36">UID / ID game</th><th className="th py-2">Nama lengkap *</th>
                  <th className="th py-2 w-40">Domisili</th><th className="th py-2 w-32">Peran *</th><th className="th py-2 w-24">Thn lahir</th><th className="th py-2 w-36">WhatsApp</th><th className="th py-2 w-12 pr-6" />
                </tr>
              </thead>
              <tbody>
                {payload.players.map((x, i) => {
                  const rank = payload.standings.find((s) => norm(s.team) === norm(x.team))?.rank;
                  const needUid = SCORING_ROLES.has(x.role) && !x.uid.trim() && (x.team || x.ign);
                  return (
                    <tr key={i} className="border-t border-white/[0.05]">
                      <td className="px-6 py-1.5 font-mono text-[12px]">{x.team ? (rank ? <span className={rank <= 3 ? 'text-gold' : 'text-soft'}>#{rank}</span> : <span className="text-rose" title="Tim tidak ada di klasemen">?</span>) : <span className="text-muted">-</span>}</td>
                      <td className="py-1.5 pr-2"><input list="team-list" className={cell} value={x.team} onChange={(e) => setPlayer(i, { team: e.target.value })} /></td>
                      <td className="py-1.5 pr-2"><input className={cell} value={x.ign} onChange={(e) => setPlayer(i, { ign: e.target.value })} /></td>
                      <td className="py-1.5 pr-2"><input className={`${cell} font-mono ${needUid ? '!border-rose/60' : ''}`} value={x.uid} onChange={(e) => setPlayer(i, { uid: e.target.value.replace(/\s/g, '') })} /></td>
                      <td className="py-1.5 pr-2"><input className={cell} value={x.full_name} onChange={(e) => setPlayer(i, { full_name: e.target.value })} /></td>
                      <td className="py-1.5 pr-2"><select className={cell + ' appearance-none'} value={x.regency} onChange={(e) => setPlayer(i, { regency: e.target.value })}><option value="">-</option>{REGENCIES.map((r) => <option key={r}>{r}</option>)}</select></td>
                      <td className="py-1.5 pr-2"><select className={cell + ' appearance-none'} value={x.role} onChange={(e) => setPlayer(i, { role: e.target.value })}>{PLAYER_ROLES.map((r) => <option key={r}>{r}</option>)}</select></td>
                      <td className="py-1.5 pr-2"><input type="number" className={cell} value={x.birth_year ?? ''} onChange={(e) => setPlayer(i, { birth_year: parseInt(e.target.value, 10) || null })} /></td>
                      <td className="py-1.5 pr-2"><input className={cell} value={x.phone} onChange={(e) => setPlayer(i, { phone: e.target.value })} /></td>
                      <td className="py-1.5 pr-6 text-right"><button onClick={() => setPayload({ ...payload, players: payload.players.filter((_, j) => j !== i) })} className="p-2 text-muted hover:text-rose" aria-label="Hapus pemain"><Trash2 className="h-4 w-4" /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'kirim' && (
        <div className="grid lg:grid-cols-[1fr_340px] gap-4 items-start">
          <Card>
            <h2 className="text-[16px] font-semibold text-white mb-3">Hasil pemeriksaan format</h2>
            <CheckList check={check} />
          </Card>
          <Card>
            <h2 className="text-[16px] font-semibold text-white">Ringkasan</h2>
            <dl className="mt-3 space-y-2 text-[13px]">
              {[
                ['Turnamen', payload.info.name || '-'],
                ['Game', payload.info.game || '-'],
                ['Tanggal final', payload.info.end_date || '-'],
                ['Klasemen', `${prune(payload).standings.length} baris`],
                ['Pemain', `${prune(payload).players.length} orang`],
                ['Juara 1', payload.standings.find((s) => s.rank === 1)?.team || '-'],
                ['Sumber', source === 'form' ? 'Formulir' : `Unggah ${source.toUpperCase()}`],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="text-white text-right truncate">{v}</dd></div>
              ))}
            </dl>
            <p className="text-[12px] text-muted mt-4 leading-relaxed">Setelah dikirim, laporan dikunci sampai Pengurus ESI DIY memverifikasi. Bila disetujui, hasil langsung tampil di halaman utama.</p>
          </Card>
        </div>
      )}

      <div className="fixed bottom-16 md:bottom-0 inset-x-0 z-40 glass border-t border-white/[0.06]">
        <div className="max-w-[1500px] mx-auto px-4 sm:px-6 lg:pl-[320px] py-3 flex flex-wrap items-center justify-end gap-2 sm:gap-3">
          <p className="text-[12.5px] mr-auto basis-full sm:basis-auto">
            {check.errors.length ? <span className="text-[#ffb3cb]">{check.errors.length} hal wajib diperbaiki</span> : <span className="text-emerald-300">Siap dikirim</span>}
            {check.warnings.length > 0 && <span className="text-amber-200"> · {check.warnings.length} catatan</span>}
            {!id && <span className="text-muted hidden sm:inline"> · draft juga tersimpan otomatis di perangkat ini</span>}
          </p>
          {prev && <button onClick={() => setTab(prev)} className="btn btn-ghost hidden sm:inline-flex"><ArrowLeft className="h-4 w-4" />Kembali</button>}
          <button onClick={() => save(false)} disabled={!!busy} className="btn btn-dark"><Save className="h-4 w-4" />{busy === 'save' ? 'Menyimpan…' : 'Simpan draft'}</button>
          {next ? (
            <button onClick={() => setTab(next)} className="btn btn-gold">Lanjut<ArrowRight className="h-4 w-4" /></button>
          ) : (
            <button onClick={() => save(true)} disabled={!!busy || check.errors.length > 0} className="btn btn-gold" title={check.errors.length ? 'Perbaiki data yang wajib dulu' : ''}>
              <Send className="h-4 w-4" />{busy === 'send' ? 'Mengirim…' : meta?.status === 'revision' ? 'Kirim ulang' : 'Kirim untuk verifikasi'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
