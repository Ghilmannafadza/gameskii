import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import JSZip from 'jszip';
import { ArrowLeft, Award, Check, Download, ExternalLink, FileText, IdCard, Pencil, RotateCcw, Send, Trash2, X } from 'lucide-react';
import { api, fmtDate, ReportDetail, ReportEvent } from '../../lib/api';
import { useStaff } from '../../lib/staff';
import { useStore } from '../../lib/store';
import { href, navigate } from '../../lib/router';
import { SCORING_ROLES, norm, type ReportPlayer } from '../../../worker/src/rules.js';
import { Certificate, CertificateData, certificateTitle } from '../../components/Certificate';
import { PassportCard } from '../../components/PassportCard';
import { GameIcon, Modal } from '../../components/ui';
import { Card, CheckList, errorText, Loading, PanelTitle, SignInGate, StatusPill } from './common';

async function sha256(t: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
/** Sama dengan fingerprint di server: Free Fire memakai garam arsip FFYK. */
export function uidFingerprint(game: string, uid: string) {
  const u = uid.trim();
  return game === 'Free Fire' ? sha256('gameskii:ff:uid:v1:' + u) : sha256(`pamungkas:${norm(game)}:uid:v1:${u.toLowerCase()}`);
}

const siteBase = () => `${window.location.origin}${window.location.pathname}`;

function certData(r: ReportDetail, p: ReportPlayer, index: number): CertificateData {
  const i = r.payload.info;
  const rank = r.payload.standings.find((s) => norm(s.team) === norm(p.team))?.rank || p.rank || 0;
  const date = i.start_date === i.end_date || !i.start_date ? fmtDate(i.end_date) : `${fmtDate(i.start_date)} s.d. ${fmtDate(i.end_date)}`;
  return {
    serial: `${r.code}-${String(index + 1).padStart(3, '0')}`,
    full_name: p.full_name || p.ign,
    ign: p.ign,
    team: p.team,
    role: p.role,
    rank,
    tournament: i.name,
    game: i.game,
    division: i.division,
    level: i.level,
    place: [i.venue, i.regency].filter(Boolean).join(', ') || i.mode,
    date,
    organizer: i.organizer_name,
    verify_url: `${siteBase()}#/kompetisi/${r.code}`,
  };
}

function CertificateModal({ data, onClose }: { data: CertificateData | null; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { toast } = useStore();
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const download = async () => {
    if (!ref.current) return;
    setBusy(true);
    try {
      const url = await toPng(ref.current, { pixelRatio: 2, cacheBust: true });
      const a = document.createElement('a');
      a.download = `sertifikat-${data.serial}-${data.ign.replace(/[^\w-]+/g, '_')}.png`;
      a.href = url;
      a.click();
    } catch {
      toast('Gagal membuat gambar sertifikat.', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Sertifikat" width="max-w-5xl">
      <div className="px-6 pb-6 pt-3">
        <div className="rounded-xl overflow-hidden border border-white/10 w-full" style={{ aspectRatio: '1123 / 794' }}>
          <div className="origin-top-left" style={{ transform: 'scale(var(--s))', width: 1123 }} ref={(el) => {
            if (el?.parentElement) el.style.setProperty('--s', String(el.parentElement.clientWidth / 1123));
          }}>
            <Certificate ref={ref} d={data} />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button onClick={onClose} className="btn btn-ghost">Tutup</button>
          <button onClick={download} disabled={busy} className="btn btn-gold"><Download className="h-4 w-4" />{busy ? 'Membuat PNG…' : 'Unduh PNG'}</button>
        </div>
      </div>
    </Modal>
  );
}

function Recipients({ r }: { r: ReportDetail }) {
  const { leaderboard, toast } = useStore();
  const [cert, setCert] = useState<CertificateData | null>(null);
  const [passport, setPassport] = useState<string | null>(null);
  const [fps, setFps] = useState<Record<number, string>>({});
  const [zipBusy, setZipBusy] = useState<string>('');
  const hidden = useRef<HTMLDivElement>(null);
  const [batch, setBatch] = useState<CertificateData | null>(null);

  const people = useMemo(() => r.payload.players.map((p, i) => ({ p, i, d: certData(r, p, i) })).sort((a, b) => (a.d.rank || 999) - (b.d.rank || 999)), [r]);

  useEffect(() => {
    let live = true;
    Promise.all(r.payload.players.map((p) => (p.uid ? uidFingerprint(r.payload.info.game, p.uid) : Promise.resolve('')))).then((list) => {
      if (live) setFps(Object.fromEntries(list.map((f, i) => [i, f])));
    });
    return () => {
      live = false;
    };
  }, [r]);

  const athlete = (i: number) => (fps[i] ? leaderboard.find((a) => a.uid_fingerprint === fps[i]) : undefined);

  const downloadAll = async (podiumOnly: boolean) => {
    const list = people.filter((x) => !podiumOnly || (x.d.rank >= 1 && x.d.rank <= 3));
    if (!list.length) return toast('Tidak ada penerima.', 'error');
    const zip = new JSZip();
    try {
      for (let k = 0; k < list.length; k++) {
        setZipBusy(`${k + 1}/${list.length}`);
        setBatch(list[k].d);
        await new Promise((res) => setTimeout(res, 120));
        const el = hidden.current?.firstElementChild as HTMLElement | null;
        if (!el) continue;
        const url = await toPng(el, { pixelRatio: 2, cacheBust: true });
        zip.file(`${list[k].d.serial}-${list[k].d.ign.replace(/[^\w-]+/g, '_')}.png`, url.split(',')[1], { base64: true });
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `sertifikat-${r.code}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch {
      toast('Gagal membuat file ZIP.', 'error');
    } finally {
      setZipBusy('');
      setBatch(null);
    }
  };

  const pAthlete = passport !== null ? athlete(Number(passport)) : undefined;

  return (
    <Card>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h2 className="h-section">Sertifikat & Paspor Pemain</h2>
          <p className="text-[13px] text-muted mt-1.5">Unduh untuk dibagikan ke pemain. Sertifikat memuat nama lengkap dan QR verifikasi ke halaman turnamen.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => downloadAll(true)} disabled={!!zipBusy} className="btn btn-dark"><Download className="h-4 w-4" />{zipBusy ? `Membuat ${zipBusy}` : 'Semua juara (.zip)'}</button>
          <button onClick={() => downloadAll(false)} disabled={!!zipBusy} className="btn btn-ghost">Semua peserta (.zip)</button>
        </div>
      </div>
      <div className="-mx-5 sm:-mx-6 overflow-x-auto">
        <table className="w-full min-w-[720px] text-[13px]">
          <thead><tr className="text-left"><th className="th px-6 py-2">Pemain</th><th className="th py-2">Tim</th><th className="th py-2">Hasil</th><th className="th py-2 pr-6 text-right">Unduh</th></tr></thead>
          <tbody>
            {people.map(({ p, i, d }) => {
              const a = athlete(i);
              return (
                <tr key={i} className="border-t border-white/[0.05]">
                  <td className="px-6 py-2.5"><p className="text-white">{p.ign}</p><p className="text-[11.5px] text-muted">{p.full_name} · {p.role}</p></td>
                  <td className="py-2.5 text-soft">{p.team}</td>
                  <td className="py-2.5"><span className={`chip-mono ${d.rank <= 3 ? 'bg-gold/15 text-gold' : 'bg-white/[0.06] text-soft'}`}>{certificateTitle(d.rank)}</span></td>
                  <td className="py-2.5 pr-6 text-right whitespace-nowrap">
                    <button onClick={() => setCert(d)} className="btn btn-ghost !py-1.5"><Award className="h-4 w-4" />Sertifikat</button>
                    <button onClick={() => setPassport(String(i))} disabled={!a || !SCORING_ROLES.has(p.role)} title={a ? '' : 'Paspor tersedia untuk pemain ber-UID setelah data live termuat'} className="btn btn-ghost !py-1.5"><IdCard className="h-4 w-4" />Paspor</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <CertificateModal data={cert} onClose={() => setCert(null)} />
      <Modal open={!!pAthlete} onClose={() => setPassport(null)} title="Paspor atlet" width="max-w-2xl">
        <div className="px-6 pb-6 pt-3">{pAthlete && <PassportCard athlete={pAthlete} />}</div>
      </Modal>
      <div ref={hidden} aria-hidden="true" style={{ position: 'fixed', left: -12000, top: 0 }}>{batch && <Certificate d={batch} />}</div>
    </Card>
  );
}

export default function ReportView({ id }: { id: string }) {
  const { user, ready, refreshFeed, tasks, setTasks } = useStaff();
  const { toast } = useStore();
  const [data, setData] = useState<{ report: ReportDetail; events: ReportEvent[] } | null>(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<'klasemen' | 'pemain'>('klasemen');
  const [action, setAction] = useState<null | 'approve' | 'revise' | 'reject' | 'unpublish'>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api<{ report: ReportDetail; events: ReportEvent[] }>(`/reports/${id}`).then(setData).catch((e) => setErr(errorText(e)));
  }, [id]);
  useEffect(() => {
    if (user) load();
  }, [user, load]);

  if (!ready) return <Loading />;
  if (!user) return <SignInGate />;
  if (err) return <Card className="max-w-xl mx-auto text-center"><p className="text-white">{err}</p><a className="btn btn-dark mt-4" href={href('/panel')}>Kembali ke panel</a></Card>;
  if (!data) return <Loading text="Memuat laporan…" />;

  const r = data.report;
  const i = r.payload.info;
  const isOwner = user.role === 'penyelenggara';
  const isReviewer = user.role === 'admin_esi' || user.role === 'super_admin';
  const canEdit = (isOwner && ['draft', 'revision'].includes(r.status)) || (user.role === 'super_admin' && r.status !== 'approved');

  const doReview = async () => {
    if (!action) return;
    setBusy(true);
    try {
      await api(`/reports/${r.id}/review`, { method: 'POST', body: { action: action === 'unpublish' ? 'revise' : action, note } });
      toast(action === 'approve' ? 'Disetujui. Hasil sudah tampil di halaman utama.' : action === 'reject' ? 'Laporan ditolak.' : 'Revisi diminta ke penyelenggara.');
      if (r.status === 'submitted') setTasks(Math.max(0, tasks - 1));
      setAction(null);
      setNote('');
      load();
      refreshFeed();
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const submitDraft = async () => {
    setBusy(true);
    try {
      await api(`/reports/${r.id}`, { method: 'PUT', body: { payload: r.payload, submit: true, source: r.source } });
      toast('Laporan dikirim untuk verifikasi.');
      load();
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const removeDraft = async () => {
    if (!window.confirm('Hapus draft ini? Tindakan ini tidak bisa dibatalkan.')) return;
    try {
      await api(`/reports/${r.id}`, { method: 'DELETE' });
      toast('Draft dihapus.');
      navigate('/panel');
    } catch (e) {
      toast(errorText(e), 'error');
    }
  };

  const ACTION_META = {
    approve: { title: 'Setujui & publikasikan', text: 'Hasil turnamen langsung tampil di halaman utama dan poin atlet bertambah.', cta: 'Setujui', cls: 'btn-gold', needNote: false },
    revise: { title: 'Minta revisi', text: 'Laporan dikembalikan ke penyelenggara untuk diperbaiki. Tulis apa yang perlu diubah.', cta: 'Kirim permintaan revisi', cls: 'btn-dark', needNote: true },
    reject: { title: 'Tolak laporan', text: 'Gunakan bila turnamen tidak valid atau data tidak bisa dipertanggungjawabkan.', cta: 'Tolak', cls: 'btn-danger', needNote: true },
    unpublish: { title: 'Tarik publikasi', text: 'Hasil turnamen dihapus dari halaman utama dan laporan kembali ke penyelenggara untuk revisi.', cta: 'Tarik publikasi', cls: 'btn-danger', needNote: true },
  } as const;
  const am = action ? ACTION_META[action] : null;

  const players = r.payload.players;
  const facts: [string, React.ReactNode][] = [
    ['Game', <span className="inline-flex items-center gap-2"><GameIcon game={i.game} size={18} rounded="rounded" />{i.game}</span>],
    ['Divisi', i.division || '-'],
    ['Format', i.format],
    ['Tingkat', i.level],
    ['Mode', i.mode],
    ['Lokasi', [i.venue, i.regency].filter(Boolean).join(', ')],
    ['Tanggal', `${fmtDate(i.start_date)} s.d. ${fmtDate(i.end_date)}`],
    ['Peserta', `${i.participant_count || r.payload.standings.length} ${i.format === 'Individu' ? 'pemain' : 'tim'}`],
    ['Total hadiah', i.prize_pool ? `Rp ${i.prize_pool.toLocaleString('id-ID')}` : '-'],
    ['Penyelenggara', i.organizer_name],
    ['PIC', isReviewer || isOwner ? `${i.pic_name} · ${i.pic_phone}` : i.pic_name],
  ];

  return (
    <div className="space-y-5">
      <PanelTitle
        eyebrow={<span className="font-mono">{r.code} · dikirim {fmtDate(r.submitted_at, true)}</span>}
        title={r.name || 'Laporan tanpa nama'}
        subtitle={<span className="inline-flex flex-wrap items-center gap-2"><StatusPill status={r.status} /> oleh {r.organizer_org} ({r.organizer_name}) · sumber {r.source === 'form' ? 'formulir' : `unggah ${r.source.toUpperCase()}`}</span>}
        right={
          <>
            <a href={href('/panel/laporan')} className="btn btn-ghost"><ArrowLeft className="h-4 w-4" />Semua laporan</a>
            {r.status === 'approved' && <a href={href(`/kompetisi/${r.code}`)} className="btn btn-dark"><ExternalLink className="h-4 w-4" />Lihat halaman publik</a>}
            {canEdit && <a href={href(`/panel/laporan/${r.id}/ubah`)} className="btn btn-dark"><Pencil className="h-4 w-4" />Ubah</a>}
            {isOwner && r.status === 'draft' && <button onClick={removeDraft} className="btn btn-danger"><Trash2 className="h-4 w-4" />Hapus draft</button>}
            {isOwner && ['draft', 'revision'].includes(r.status) && (
              <button onClick={submitDraft} disabled={busy || r.check.errors.length > 0} className="btn btn-gold"><Send className="h-4 w-4" />{r.status === 'revision' ? 'Kirim ulang' : 'Kirim untuk verifikasi'}</button>
            )}
          </>
        }
      />

      {r.review_note && r.status !== 'submitted' && (
        <div className={`rounded-xl px-4 py-3 text-[13px] border ${r.status === 'approved' ? 'bg-emerald-400/10 border-emerald-400/25 text-emerald-100' : r.status === 'rejected' ? 'bg-rose/10 border-rose/25 text-[#ffd1df]' : 'bg-amber-300/10 border-amber-300/25 text-amber-100'}`}>
          <b>Catatan ESI DIY:</b> {r.review_note}
        </div>
      )}

      {isReviewer && (r.status === 'submitted' || r.status === 'approved') && (
        <Card className="!py-4 flex flex-wrap items-center gap-3 border-gold/20">
          <FileText className="h-5 w-5 text-gold" />
          <p className="text-[13.5px] text-white mr-auto">{r.status === 'submitted' ? 'Periksa data di bawah, cocokkan dengan link bukti, lalu putuskan.' : 'Laporan ini sudah tampil di halaman utama.'}</p>
          {r.status === 'submitted' ? (
            <>
              <button onClick={() => setAction('reject')} className="btn btn-danger"><X className="h-4 w-4" />Tolak</button>
              <button onClick={() => setAction('revise')} className="btn btn-dark"><RotateCcw className="h-4 w-4" />Minta revisi</button>
              <button onClick={() => setAction('approve')} disabled={r.check.errors.length > 0} className="btn btn-gold"><Check className="h-4 w-4" />Setujui & publikasikan</button>
            </>
          ) : (
            <button onClick={() => setAction('unpublish')} className="btn btn-danger"><RotateCcw className="h-4 w-4" />Tarik publikasi</button>
          )}
        </Card>
      )}

      <div className="grid xl:grid-cols-[1fr_360px] gap-4 items-start">
        <div className="space-y-4 min-w-0">
          <Card>
            <h2 className="h-section mb-4">Info turnamen</h2>
            <dl className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 text-[13px]">
              {facts.map(([k, v]) => (
                <div key={k} className="min-w-0"><dt className="th">{k}</dt><dd className="text-white mt-1 truncate">{v}</dd></div>
              ))}
            </dl>
            <div className="mt-4 flex flex-wrap gap-2 text-[12.5px]">
              {[['Bukti hasil', i.link_results], ['Poster', i.link_poster], ['Siaran', i.link_stream]].filter(([, u]) => u).map(([k, u]) => (
                <a key={k} href={u} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-ink-750 px-3 py-1.5 text-cyan hover:text-white"><ExternalLink className="h-3.5 w-3.5" />{k}</a>
              ))}
            </div>
            {i.notes && <p className="mt-4 rounded-lg bg-ink-750 px-3 py-2.5 text-[13px] text-soft"><b className="text-white">Catatan penyelenggara:</b> {i.notes}</p>}
          </Card>

          <Card>
            <div className="flex gap-1 rounded-xl bg-ink-750 p-1 w-fit mb-4">
              <button onClick={() => setTab('klasemen')} className={`top-tab ${tab === 'klasemen' ? 'active' : ''}`}>Klasemen ({r.payload.standings.length})</button>
              <button onClick={() => setTab('pemain')} className={`top-tab ${tab === 'pemain' ? 'active' : ''}`}>Pemain ({players.length})</button>
            </div>
            <div className="-mx-5 sm:-mx-6 overflow-x-auto">
              {tab === 'klasemen' ? (
                <table className="w-full min-w-[560px] text-[13px]">
                  <thead><tr className="text-left"><th className="th px-6 py-2 w-20">Rank</th><th className="th py-2">Tim / peserta</th><th className="th py-2">Asal</th><th className="th py-2 text-right">Poin</th><th className="th py-2 pr-6 text-right">Pemain</th></tr></thead>
                  <tbody>
                    {[...r.payload.standings].sort((a, b) => a.rank - b.rank).map((s) => (
                      <tr key={s.rank + s.team} className={`border-t border-white/[0.05] ${s.rank <= 3 ? 'bg-gold/[0.03]' : ''}`}>
                        <td className="px-6 py-2.5 font-mono text-white">#{s.rank}</td>
                        <td className="py-2.5 text-white">{s.team}</td>
                        <td className="py-2.5 text-soft">{s.regency || '-'}</td>
                        <td className="py-2.5 text-right font-mono text-soft">{s.points ?? '-'}</td>
                        <td className="py-2.5 pr-6 text-right font-mono text-soft">{players.filter((p) => norm(p.team) === norm(s.team)).length}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full min-w-[880px] text-[13px]">
                  <thead><tr className="text-left"><th className="th px-6 py-2">Tim</th><th className="th py-2">IGN</th><th className="th py-2">UID</th><th className="th py-2">Nama lengkap</th><th className="th py-2">Domisili</th><th className="th py-2">Peran</th><th className="th py-2 pr-6">Lahir</th></tr></thead>
                  <tbody>
                    {players.map((p, k) => (
                      <tr key={k} className="border-t border-white/[0.05]">
                        <td className="px-6 py-2.5 text-soft">{p.team}</td>
                        <td className="py-2.5 text-white">{p.ign}</td>
                        <td className="py-2.5 font-mono text-soft">{p.uid || '-'}</td>
                        <td className="py-2.5 text-white">{p.full_name}</td>
                        <td className="py-2.5 text-soft">{p.regency || '-'}</td>
                        <td className="py-2.5 text-soft">{p.role}</td>
                        <td className="py-2.5 pr-6 text-soft">{p.birth_year || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Card>

          {r.status === 'approved' && <Recipients r={r} />}
        </div>

        <div className="space-y-4">
          <Card>
            <h2 className="text-[16px] font-semibold text-white mb-3">Pemeriksaan format</h2>
            <CheckList check={r.check} compact />
          </Card>
          <Card>
            <h2 className="text-[16px] font-semibold text-white mb-3">Riwayat</h2>
            <ol className="relative border-l border-white/10 ml-1.5 space-y-4">
              {data.events.map((e, k) => (
                <li key={k} className="pl-4 relative">
                  <span className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-cyan ring-4 ring-ink-800" />
                  <p className="text-[13px] text-white"><b>{e.actor_name}</b> {e.action}</p>
                  {e.note && <p className="text-[12.5px] text-soft mt-0.5">“{e.note}”</p>}
                  <p className="text-[11px] text-muted font-mono mt-0.5">{fmtDate(e.at, true)}</p>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>

      <Modal open={!!action} onClose={() => !busy && setAction(null)} title={am?.title} width="max-w-lg">
        {am && (
          <div className="px-6 pb-6 pt-2">
            <p className="text-[13.5px] text-soft">{am.text}</p>
            <label className="block mt-4">
              <span className="label">Catatan untuk penyelenggara {am.needNote ? '*' : '(opsional)'}</span>
              <textarea rows={4} className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={am.needNote ? 'Contoh: UID pemain juara 2 tidak cocok dengan screenshot. Mohon periksa lagi.' : 'Contoh: Data sesuai dengan pengumuman resmi.'} />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setAction(null)} disabled={busy} className="btn btn-ghost">Batal</button>
              <button onClick={doReview} disabled={busy || (am.needNote && note.trim().length < 5)} className={`btn ${am.cls}`}>{busy ? 'Memproses…' : am.cta}</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
