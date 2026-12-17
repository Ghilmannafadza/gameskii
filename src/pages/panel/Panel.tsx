import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Building2, ClipboardCheck, FilePlus2, Inbox, KeyRound, Link2, RefreshCw, Save, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { ago, api, DEFAULT_TEMPLATE_XLSX, fmtDate, ReportStatus, ROLE_LABEL, Role, Settings, StaffUser, STATUS_META } from '../../lib/api';
import { useStaff } from '../../lib/staff';
import { useStore } from '../../lib/store';
import { href, navigate, useRoute } from '../../lib/router';
import { REGENCIES } from '../../../worker/src/rules.js';
import { deriveSecret, passwordProblem } from '../../lib/api';
import { EmptyState, GameIcon, Modal } from '../../components/ui';
import { Card, errorText, Loading, PanelTitle, ReportTable, RoleBadge, SignInGate, StatTile, TemplateCard, useReports } from './common';

const STATUS_ORDER: ReportStatus[] = ['submitted', 'revision', 'approved', 'rejected', 'draft'];
const STATUS_ACCENT: Record<ReportStatus, string> = { submitted: '#2cc6ef', revision: '#fcd34d', approved: '#34d399', rejected: '#e8457c', draft: '#7e92b0' };

function StatusFilter({ value, onChange, counts }: { value: string; onChange: (s: string) => void; counts: Record<string, number> }) {
  return (
    <div className="flex gap-1 rounded-xl bg-ink-750 p-1 overflow-x-auto no-scrollbar">
      <button onClick={() => onChange('')} className={`top-tab shrink-0 ${!value ? 'active' : ''}`}>Semua <span className="text-muted">{Object.values(counts).reduce((a, b) => a + b, 0)}</span></button>
      {STATUS_ORDER.filter((s) => counts[s]).map((s) => (
        <button key={s} onClick={() => onChange(s)} className={`top-tab shrink-0 ${value === s ? 'active' : ''}`}>{STATUS_META[s].label} <span className="text-muted">{counts[s]}</span></button>
      ))}
    </div>
  );
}

/* ================= Penyelenggara ================= */

function OrganizerHome() {
  const { user, setTasks } = useStaff();
  const route = useRoute();
  const { reports, error, reload } = useReports();
  const [filter, setFilter] = useState('');
  const counts = useMemo(() => (reports || []).reduce<Record<string, number>>((m, r) => ({ ...m, [r.status]: (m[r.status] || 0) + 1 }), {}), [reports]);
  useEffect(() => setTasks(counts.revision || 0), [counts, setTasks]);
  if (!user) return null;
  const list = (reports || []).filter((r) => !filter || r.status === filter);
  const revision = (reports || []).filter((r) => r.status === 'revision');
  const players = (reports || []).filter((r) => r.status === 'approved').reduce((n, r) => n + r.player_count, 0);
  return (
    <div className="space-y-5">
      <PanelTitle
        eyebrow={<span className="inline-flex items-center gap-2"><RoleBadge role={user.role} /> {user.org_name}</span>}
        title={`Halo, ${user.name.split(' ')[0]}`}
        subtitle="Laporkan hasil turnamen yang sudah selesai. Setelah diverifikasi Pengurus ESI DIY, hasilnya tampil di halaman utama dan kamu bisa mengunduh sertifikat serta paspor pemain."
        right={<a href={href('/panel/laporan/baru')} className="btn btn-gold"><FilePlus2 className="h-4 w-4" />Laporan baru</a>}
      />

      {route.query.get('welcome') && (
        <Card className="border-gold/25">
          <h2 className="text-[16px] font-semibold text-white">Akunmu sudah aktif. Tiga langkah berikutnya:</h2>
          <ol className="mt-3 grid md:grid-cols-3 gap-3 text-[13px]">
            {[
              ['Unduh format', 'Pakai format .xlsx resmi di bawah, atau langsung isi formulir di dashboard.'],
              ['Isi dan kirim', 'Lengkapi info turnamen, klasemen, dan data pemain juara 1-3, lalu kirim.'],
              ['Tunggu verifikasi', 'ESI DIY memeriksa. Kamu dapat kabar di sini bila disetujui atau perlu revisi.'],
            ].map(([t, d], k) => (
              <li key={t} className="rounded-xl bg-ink-750 p-4"><span className="font-display text-gold text-[24px] leading-none">{k + 1}</span><p className="text-white font-medium mt-1">{t}</p><p className="text-muted mt-1">{d}</p></li>
            ))}
          </ol>
        </Card>
      )}

      {revision.length > 0 && (
        <div className="rounded-xl bg-amber-300/10 border border-amber-300/25 px-4 py-3">
          <p className="text-[13.5px] text-amber-100 font-medium">{revision.length} laporan perlu revisi dari ESI DIY</p>
          <ul className="mt-1.5 space-y-1 text-[13px]">
            {revision.map((r) => <li key={r.id}><a className="text-amber-200 underline underline-offset-2 hover:text-white" href={href(`/panel/laporan/${r.id}`)}>{r.name}</a> <span className="text-amber-100/80">: {r.review_note}</span></li>)}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile label="Total laporan" value={(reports || []).filter((r) => r.status !== 'draft').length} hint={counts.draft ? `+${counts.draft} draft` : 'tidak termasuk draft'} accent="#7e92b0" />
        <StatTile label="Menunggu verifikasi" value={counts.submitted || 0} accent={STATUS_ACCENT.submitted} onClick={() => setFilter('submitted')} active={filter === 'submitted'} />
        <StatTile label="Disetujui" value={counts.approved || 0} accent={STATUS_ACCENT.approved} onClick={() => setFilter('approved')} active={filter === 'approved'} />
        <StatTile label="Pemain tercatat" value={players} hint="dari laporan disetujui" accent="#ffd21f" />
      </div>

      <div className="grid xl:grid-cols-[1fr_380px] gap-4 items-start">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="h-section">Laporan saya</h2>
            <StatusFilter value={filter} onChange={setFilter} counts={counts} />
          </div>
          {reports === null ? <Loading /> : (
            <ReportTable
              reports={list}
              empty={<EmptyState icon={Inbox} title={error || 'Belum ada laporan'} text="Mulai dengan laporan turnamen yang sudah selesai." action={<a href={href('/panel/laporan/baru')} className="btn btn-gold">Buat laporan</a>} compact />}
            />
          )}
          {error && reports?.length ? <button onClick={reload} className="btn btn-ghost mt-3"><RefreshCw className="h-4 w-4" />Coba lagi</button> : null}
        </Card>
        <TemplateCard />
      </div>
    </div>
  );
}

/* ================= Admin ESI & Super Admin ================= */

interface Overview {
  reports: { status: ReportStatus; n: number; players: number }[];
  users: { role: Role; status: string; n: number }[];
  games: { game: string; n: number; players: number }[];
  audit: { actor_name: string; action: string; target: string; detail: string; at: string }[];
}

function useOverview() {
  const [ov, setOv] = useState<Overview | null>(null);
  const load = useCallback(() => {
    api<Overview>('/admin/overview').then(setOv).catch(() => setOv({ reports: [], users: [], games: [], audit: [] }));
  }, []);
  useEffect(() => load(), [load]);
  return { ov, reload: load };
}

function ReviewerHome() {
  const { user, setTasks, liveCount } = useStaff();
  const { ov, reload: reloadOv } = useOverview();
  const queue = useReports('submitted');
  const all = useReports();
  const [filter, setFilter] = useState('');
  const counts = useMemo(() => Object.fromEntries((ov?.reports || []).map((r) => [r.status, r.n])) as Record<string, number>, [ov]);
  useEffect(() => setTasks(queue.reports?.length || 0), [queue.reports, setTasks]);
  if (!user) return null;
  const isSuper = user.role === 'super_admin';
  const userCount = (role: Role) => (ov?.users || []).filter((u) => u.role === role).reduce((n, u) => n + u.n, 0);
  const approvedPlayers = (ov?.reports || []).find((r) => r.status === 'approved')?.players || 0;
  const refresh = () => {
    queue.reload();
    all.reload();
    reloadOv();
  };

  return (
    <div className="space-y-5">
      <PanelTitle
        eyebrow={<span className="inline-flex items-center gap-2"><RoleBadge role={user.role} /> {user.org_name || 'Pengurus Provinsi ESI DIY'}</span>}
        title={isSuper ? 'Pantauan Pamungkas' : 'Verifikasi laporan'}
        subtitle={isSuper ? 'Semua data platform: laporan, akun, game, dan aktivitas. Super admin juga bisa memverifikasi laporan.' : 'Periksa laporan dari penyelenggara, cocokkan dengan link bukti, lalu setujui agar hasilnya tampil di halaman utama.'}
        right={
          <>
            <button onClick={refresh} className="btn btn-ghost"><RefreshCw className="h-4 w-4" />Muat ulang</button>
            {isSuper && <a href={href('/panel/akun')} className="btn btn-dark"><Users className="h-4 w-4" />Kelola akun</a>}
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        <StatTile label="Antrian verifikasi" value={counts.submitted || 0} hint="menunggu keputusan" accent={STATUS_ACCENT.submitted} />
        <StatTile label="Perlu revisi" value={counts.revision || 0} hint="di tangan penyelenggara" accent={STATUS_ACCENT.revision} />
        <StatTile label="Disetujui" value={counts.approved || 0} hint={`${liveCount} tampil live`} accent={STATUS_ACCENT.approved} />
        <StatTile label="Ditolak" value={counts.rejected || 0} accent={STATUS_ACCENT.rejected} />
        <StatTile label="Penyelenggara" value={userCount('penyelenggara')} hint="akun terdaftar" accent="#7e92b0" />
        <StatTile label="Atlet dari laporan" value={approvedPlayers} hint="baris pemain disetujui" accent="#ffd21f" />
      </div>

      <Card className="border-cyan/15">
        <div className="flex items-end justify-between gap-3 mb-4">
          <div>
            <h2 className="h-section">Antrian verifikasi</h2>
            <p className="text-[13px] text-muted mt-1.5">Urut dari yang paling lama menunggu.</p>
          </div>
        </div>
        {queue.reports === null ? <Loading /> : (
          <ReportTable reports={queue.reports} showOrganizer sortOldest empty={<EmptyState icon={ClipboardCheck} title="Antrian kosong" text="Semua laporan sudah diperiksa." compact />} />
        )}
      </Card>

      <div className={`grid gap-4 items-start ${isSuper ? 'xl:grid-cols-[1fr_380px]' : ''}`}>
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="h-section">Semua laporan</h2>
            <StatusFilter value={filter} onChange={setFilter} counts={counts} />
          </div>
          {all.reports === null ? <Loading /> : (
            <ReportTable reports={all.reports.filter((r) => !filter || r.status === filter)} showOrganizer empty={<EmptyState icon={Inbox} title="Belum ada laporan" compact />} />
          )}
        </Card>
        {isSuper && (
          <div className="space-y-4">
            <Card>
              <h2 className="text-[16px] font-semibold text-white mb-3">Akun per peran</h2>
              <ul className="space-y-2 text-[13px]">
                {(['super_admin', 'admin_esi', 'penyelenggara'] as Role[]).map((r) => (
                  <li key={r} className="flex items-center justify-between"><RoleBadge role={r} /><span className="font-mono text-white">{userCount(r)}</span></li>
                ))}
              </ul>
            </Card>
            <Card>
              <h2 className="text-[16px] font-semibold text-white mb-3">Turnamen disetujui per game</h2>
              {(ov?.games || []).length === 0 ? <p className="text-[13px] text-muted">Belum ada.</p> : (
                <ul className="space-y-2.5 text-[13px]">
                  {ov!.games.map((g) => (
                    <li key={g.game} className="flex items-center gap-2.5"><GameIcon game={g.game} size={24} rounded="rounded-md" /><span className="text-white flex-1">{g.game}</span><span className="font-mono text-soft">{g.n} · {g.players} pemain</span></li>
                  ))}
                </ul>
              )}
            </Card>
            <Card>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[16px] font-semibold text-white">Aktivitas terbaru</h2>
                <a href={href('/panel/log')} className="text-[12px] text-cyan hover:text-white">Semua</a>
              </div>
              <AuditList items={(ov?.audit || []).slice(0, 10)} />
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

function AuditList({ items }: { items: Overview['audit'] }) {
  if (!items.length) return <p className="text-[13px] text-muted">Belum ada aktivitas.</p>;
  return (
    <ul className="space-y-3">
      {items.map((a, k) => (
        <li key={k} className="text-[12.5px] leading-snug">
          <p className="text-white"><b>{a.actor_name}</b> {a.action} <span className="text-soft">{a.target}</span></p>
          {a.detail && <p className="text-muted truncate">{a.detail}</p>}
          <p className="text-[11px] text-muted font-mono">{ago(a.at)}</p>
        </li>
      ))}
    </ul>
  );
}

/* ================= Halaman panel ================= */

export function PanelHome() {
  const { user, ready } = useStaff();
  if (!ready) return <Loading />;
  if (!user) return <SignInGate />;
  return user.role === 'penyelenggara' ? <OrganizerHome /> : <ReviewerHome />;
}

export function ReportsPage() {
  const { user, ready } = useStaff();
  const { reports } = useReports();
  const [filter, setFilter] = useState('');
  const counts = useMemo(() => (reports || []).reduce<Record<string, number>>((m, r) => ({ ...m, [r.status]: (m[r.status] || 0) + 1 }), {}), [reports]);
  if (!ready) return <Loading />;
  if (!user) return <SignInGate />;
  return (
    <div className="space-y-5">
      <PanelTitle title="Laporan turnamen" subtitle={user.role === 'penyelenggara' ? 'Semua laporan dari akunmu.' : 'Semua laporan yang dikirim penyelenggara (draft tidak terlihat).'} right={user.role !== 'admin_esi' ? <a href={href('/panel/laporan/baru')} className="btn btn-gold"><FilePlus2 className="h-4 w-4" />Laporan baru</a> : undefined} />
      <Card>
        <div className="mb-4"><StatusFilter value={filter} onChange={setFilter} counts={counts} /></div>
        {reports === null ? <Loading /> : <ReportTable reports={reports.filter((r) => !filter || r.status === filter)} showOrganizer={user.role !== 'penyelenggara'} empty={<EmptyState icon={Inbox} title="Belum ada laporan" compact />} />}
      </Card>
    </div>
  );
}

/* ================= Akun (super admin: kelola, admin ESI: lihat penyelenggara) ================= */

function genPassword() {
  const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const n = '23456789';
  const r = (s: string) => s[Math.floor(Math.random() * s.length)];
  return Array.from({ length: 7 }, () => r(a)).join('') + r(n) + r(n) + r(n);
}

export function UsersPage() {
  const { user, ready } = useStaff();
  const { toast } = useStore();
  const [users, setUsers] = useState<StaffUser[] | null>(null);
  const [q, setQ] = useState('');
  const [roleF, setRoleF] = useState<'' | Role>('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ email: '', name: '', role: 'admin_esi' as Role, org_name: '', phone: '', regency: 'Sleman', password: genPassword() });
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    api<{ users: StaffUser[] }>('/admin/users').then((r) => setUsers(r.users)).catch((e) => toast(errorText(e), 'error'));
  }, [toast]);
  useEffect(() => {
    if (user && user.role !== 'penyelenggara') load();
  }, [user, load]);
  if (!ready) return <Loading />;
  if (!user || user.role === 'penyelenggara') return <SignInGate roles={['super_admin', 'admin_esi']} />;
  const isSuper = user.role === 'super_admin';
  const list = (users || []).filter((u) => (!roleF || u.role === roleF) && (!q || `${u.name} ${u.email} ${u.org_name}`.toLowerCase().includes(q.toLowerCase())));

  const patch = async (u: StaffUser, body: Partial<{ role: Role; status: string; secret: string }>, label: string) => {
    try {
      await api(`/admin/users/${u.id}`, { method: 'PATCH', body });
      toast(label);
      load();
    } catch (e) {
      toast(errorText(e), 'error');
    }
  };
  const resetPw = async (u: StaffUser) => {
    const pw = genPassword();
    if (!window.confirm(`Reset password ${u.email}? Password sementara baru akan ditampilkan satu kali.`)) return;
    await patch(u, { secret: await deriveSecret(u.email, pw) }, 'Password direset.');
    setCreated({ email: u.email, password: pw });
  };
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = passwordProblem(form.password);
    if (p) return toast(p, 'error');
    setBusy(true);
    try {
      const { password, ...rest } = form;
      await api('/admin/users', { method: 'POST', body: { ...rest, secret: await deriveSecret(form.email, password) } });
      setCreated({ email: form.email, password });
      setCreating(false);
      setForm({ ...form, email: '', name: '', phone: '', password: genPassword() });
      load();
    } catch (e2) {
      toast(errorText(e2), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PanelTitle
        title={isSuper ? 'Kelola akun' : 'Penyelenggara terdaftar'}
        subtitle={isSuper ? 'Buat akun admin ESI DIY, ubah peran, nonaktifkan akun, atau reset password. Akun penyelenggara mendaftar sendiri dari halaman utama.' : 'Daftar penyelenggara yang pernah mendaftar beserta jumlah laporannya.'}
        right={isSuper ? <button onClick={() => setCreating(true)} className="btn btn-gold"><UserPlus className="h-4 w-4" />Buat akun</button> : undefined}
      />
      <Card>
        <div className="flex flex-wrap gap-3 mb-4">
          <input value={q} onChange={(e) => setQ(e.target.value)} className="input !h-10 !py-0 max-w-xs" placeholder="Cari nama, email, organisasi" />
          {isSuper && (
            <select value={roleF} onChange={(e) => setRoleF(e.target.value as Role | '')} className="input !h-10 !py-0 max-w-[200px] appearance-none">
              <option value="">Semua peran</option>
              {(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
          )}
        </div>
        {users === null ? <Loading /> : (
          <div className="-mx-5 sm:-mx-6 overflow-x-auto">
            <table className="w-full min-w-[860px] text-[13px]">
              <thead><tr className="text-left"><th className="th px-6 py-2">Akun</th><th className="th py-2">Organisasi</th><th className="th py-2">Peran</th><th className="th py-2 text-right">Laporan</th><th className="th py-2">Login terakhir</th>{isSuper && <th className="th py-2 pr-6 text-right">Aksi</th>}</tr></thead>
              <tbody>
                {list.map((u) => (
                  <tr key={u.id} className={`border-t border-white/[0.05] ${u.status === 'suspended' ? 'opacity-55' : ''}`}>
                    <td className="px-6 py-2.5"><p className="text-white">{u.name}{u.id === user.id && <span className="text-muted"> (kamu)</span>}</p><p className="text-[11.5px] text-muted">{u.email}{u.phone ? ` · ${u.phone}` : ''}</p></td>
                    <td className="py-2.5 text-soft"><p>{u.org_name || '-'}</p><p className="text-[11.5px] text-muted">{u.regency}</p></td>
                    <td className="py-2.5">
                      {isSuper && u.id !== user.id ? (
                        <select value={u.role} onChange={(e) => patch(u, { role: e.target.value as Role }, 'Peran diubah.')} className="input !h-8 !py-0 !text-[12px] w-[150px] appearance-none">
                          {(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                        </select>
                      ) : <RoleBadge role={u.role} />}
                      {u.status === 'suspended' && <span className="ml-2 chip-mono bg-rose/15 text-[#ff8db3]">nonaktif</span>}
                    </td>
                    <td className="py-2.5 text-right font-mono text-soft">{u.approved ?? 0}/{u.reports ?? 0}</td>
                    <td className="py-2.5 text-muted text-[12px]">{u.last_login_at ? ago(u.last_login_at) : 'belum pernah'}</td>
                    {isSuper && (
                      <td className="py-2.5 pr-6 text-right whitespace-nowrap">
                        {u.id !== user.id && (
                          <>
                            <button onClick={() => resetPw(u)} className="btn btn-ghost !py-1.5"><KeyRound className="h-4 w-4" />Reset</button>
                            <button onClick={() => patch(u, { status: u.status === 'active' ? 'suspended' : 'active' }, u.status === 'active' ? 'Akun dinonaktifkan.' : 'Akun diaktifkan.')} className={`btn !py-1.5 ${u.status === 'active' ? 'btn-danger' : 'btn-dark'}`}>{u.status === 'active' ? 'Nonaktifkan' : 'Aktifkan'}</button>
                          </>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={creating} onClose={() => !busy && setCreating(false)} title="Buat akun" width="max-w-lg">
        <form onSubmit={create} className="px-6 pb-6 pt-2 space-y-3.5">
          <label className="block"><span className="label">Peran</span>
            <select className="input appearance-none" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role, org_name: e.target.value === 'admin_esi' ? 'Pengurus Provinsi ESI DIY' : form.org_name })}>
              <option value="admin_esi">Admin ESI DIY (verifikator)</option>
              <option value="penyelenggara">Penyelenggara</option>
              <option value="super_admin">Super Admin</option>
            </select>
          </label>
          <div className="grid sm:grid-cols-2 gap-3.5">
            <label className="block"><span className="label">Nama</span><input required minLength={3} className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="block"><span className="label">Email</span><input required type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
            <label className="block"><span className="label">Organisasi / jabatan</span><input className="input" value={form.org_name} onChange={(e) => setForm({ ...form, org_name: e.target.value })} placeholder="Pengurus Provinsi ESI DIY" /></label>
            <label className="block"><span className="label">WhatsApp</span><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
          </div>
          <label className="block"><span className="label">Password sementara</span>
            <span className="flex gap-2"><input required className="input font-mono" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /><button type="button" onClick={() => setForm({ ...form, password: genPassword() })} className="btn btn-dark shrink-0"><RefreshCw className="h-4 w-4" /></button></span>
            <span className="block text-[11.5px] text-muted mt-1">Kirim ke pemilik akun lewat jalur pribadi. Mereka diminta menggantinya saat pertama masuk.</span>
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setCreating(false)} className="btn btn-ghost">Batal</button>
            <button type="submit" disabled={busy} className="btn btn-gold">{busy ? 'Membuat…' : 'Buat akun'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!created} onClose={() => setCreated(null)} title="Simpan password ini" width="max-w-md">
        {created && (
          <div className="px-6 pb-6 pt-2">
            <p className="text-[13px] text-soft">Password sementara hanya tampil sekali. Bagikan ke pemilik akun secara pribadi.</p>
            <div className="mt-3 rounded-xl bg-ink-750 p-4 font-mono text-[13px]"><p className="text-muted">{created.email}</p><p className="text-gold text-[18px] mt-1 select-all">{created.password}</p></div>
            <div className="mt-4 flex justify-end"><button onClick={() => setCreated(null)} className="btn btn-gold">Sudah saya simpan</button></div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ================= Pengaturan platform (super admin) ================= */

export function PlatformSettingsPage() {
  const { user, ready, settings, refreshFeed } = useStaff();
  const { toast } = useStore();
  const [f, setF] = useState<Settings>(settings);
  const [busy, setBusy] = useState(false);
  useEffect(() => setF(settings), [settings]);
  if (!ready) return <Loading />;
  if (!user || user.role !== 'super_admin') return <SignInGate roles={['super_admin']} />;
  const save = async () => {
    setBusy(true);
    try {
      await api('/admin/settings', { method: 'PUT', body: f });
      toast('Pengaturan disimpan.');
      refreshFeed();
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-5 max-w-3xl">
      <PanelTitle title="Pengaturan platform" subtitle="Format laporan yang tampil di dashboard penyelenggara, dan pengumuman untuk semua pengguna panel." />
      <Card className="space-y-4">
        <div className="flex items-center gap-3"><Link2 className="h-5 w-5 text-gold" /><h2 className="text-[16px] font-semibold text-white">Format laporan</h2></div>
        <label className="block"><span className="label">Link Google Sheets format laporan</span><input className="input" value={f.template_sheet_url} onChange={(e) => setF({ ...f, template_sheet_url: e.target.value })} placeholder="https://docs.google.com/spreadsheets/d/.../edit" />
          <span className="block text-[11.5px] text-muted mt-1">Bagikan sheet dengan akses "Siapa saja yang memiliki link: Pelihat". Tombol "Salin ke Google Sheets" di dashboard penyelenggara memakai link ini.</span></label>
        <label className="block"><span className="label">Link unduhan .xlsx</span><input className="input" value={f.template_download_url} onChange={(e) => setF({ ...f, template_download_url: e.target.value })} placeholder={`Kosongkan untuk memakai ${DEFAULT_TEMPLATE_XLSX}`} />
          <span className="block text-[11.5px] text-muted mt-1">Kosongkan untuk memakai file bawaan website. Untuk Google Sheets, pakai format https://docs.google.com/spreadsheets/d/ID/export?format=xlsx</span></label>
        <label className="block"><span className="label">Pengumuman di panel</span><textarea rows={3} className="input" value={f.announcement} onChange={(e) => setF({ ...f, announcement: e.target.value })} placeholder="Contoh: Batas laporan turnamen Desember adalah 5 Januari." /></label>
        <div className="flex justify-end"><button onClick={save} disabled={busy} className="btn btn-gold"><Save className="h-4 w-4" />{busy ? 'Menyimpan…' : 'Simpan'}</button></div>
      </Card>
      <TemplateCard />
    </div>
  );
}

export function AuditPage() {
  const { user, ready } = useStaff();
  const [items, setItems] = useState<Overview['audit'] | null>(null);
  useEffect(() => {
    if (user?.role === 'super_admin') api<{ audit: Overview['audit'] }>('/admin/audit').then((r) => setItems(r.audit)).catch(() => setItems([]));
  }, [user]);
  if (!ready) return <Loading />;
  if (!user || user.role !== 'super_admin') return <SignInGate roles={['super_admin']} />;
  return (
    <div className="space-y-5">
      <PanelTitle title="Log aktivitas" subtitle="300 aktivitas terakhir: pendaftaran, verifikasi, perubahan akun, dan pengaturan." />
      <Card>
        {items === null ? <Loading /> : (
          <div className="-mx-5 sm:-mx-6 overflow-x-auto">
            <table className="w-full min-w-[720px] text-[13px]">
              <thead><tr className="text-left"><th className="th px-6 py-2">Waktu</th><th className="th py-2">Pelaku</th><th className="th py-2">Aksi</th><th className="th py-2">Objek</th><th className="th py-2 pr-6">Detail</th></tr></thead>
              <tbody>
                {items.map((a, k) => (
                  <tr key={k} className="border-t border-white/[0.05]">
                    <td className="px-6 py-2.5 font-mono text-[12px] text-muted whitespace-nowrap">{fmtDate(a.at, true)}</td>
                    <td className="py-2.5 text-white">{a.actor_name}</td>
                    <td className="py-2.5 text-soft">{a.action}</td>
                    <td className="py-2.5 text-soft">{a.target}</td>
                    <td className="py-2.5 pr-6 text-muted max-w-[320px] truncate">{a.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export function AnnouncementBar() {
  const { user, settings } = useStaff();
  if (!user || !settings.announcement) return null;
  return (
    <div className="mb-4 rounded-xl bg-cyan/10 border border-cyan/20 px-4 py-2.5 text-[13px] text-cyan flex items-center gap-2">
      <Activity className="h-4 w-4 shrink-0" />{settings.announcement}
    </div>
  );
}

export function MustChangePassword() {
  const { user, changePassword } = useStaff();
  const { toast } = useStore();
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [busy, setBusy] = useState(false);
  if (!user?.must_change_pw) return null;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const p = passwordProblem(b);
    if (p) return toast(p, 'error');
    setBusy(true);
    try {
      await changePassword(a, b);
      toast('Password diganti.');
    } catch (e2) {
      toast(errorText(e2), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={() => undefined} dismissible={false} title="Ganti password" width="max-w-md">
      <form onSubmit={submit} className="px-6 pb-6 pt-2 space-y-3.5">
        <p className="text-[13px] text-soft">Akunmu dibuat dengan password sementara. Ganti dulu sebelum melanjutkan.</p>
        <label className="block"><span className="label">Password sementara</span><input type="password" required className="input" value={a} onChange={(e) => setA(e.target.value)} autoComplete="current-password" /></label>
        <label className="block"><span className="label">Password baru</span><input type="password" required className="input" value={b} onChange={(e) => setB(e.target.value)} autoComplete="new-password" /></label>
        <button disabled={busy} className="btn btn-gold w-full">{busy ? 'Menyimpan…' : 'Simpan password baru'}</button>
      </form>
    </Modal>
  );
}

export function AccountCard() {
  const { user, updateProfile, changePassword } = useStaff();
  const { toast } = useStore();
  const [p, setP] = useState({ name: user?.name || '', org_name: user?.org_name || '', phone: user?.phone || '', regency: user?.regency || '' });
  const [pw, setPw] = useState({ a: '', b: '' });
  if (!user) return null;
  return (
    <div className="grid lg:grid-cols-2 gap-4">
      <Card className="space-y-3.5">
        <div className="flex items-center gap-3"><Building2 className="h-5 w-5 text-gold" /><h2 className="text-[16px] font-semibold text-white">Profil akun</h2><span className="ml-auto"><RoleBadge role={user.role} /></span></div>
        <p className="text-[12.5px] text-muted">{user.email} · terdaftar {fmtDate(user.created_at)}</p>
        <label className="block"><span className="label">Nama</span><input className="input" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></label>
        <label className="block"><span className="label">Organisasi</span><input className="input" value={p.org_name} onChange={(e) => setP({ ...p, org_name: e.target.value })} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="label">WhatsApp</span><input className="input" value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} /></label>
          <label className="block"><span className="label">Domisili</span><select className="input appearance-none" value={p.regency} onChange={(e) => setP({ ...p, regency: e.target.value })}><option value="">-</option>{REGENCIES.map((r) => <option key={r}>{r}</option>)}</select></label>
        </div>
        <div className="flex justify-end"><button onClick={() => updateProfile(p).then(() => toast('Profil disimpan.')).catch((e) => toast(errorText(e), 'error'))} className="btn btn-gold"><Save className="h-4 w-4" />Simpan profil</button></div>
      </Card>
      <Card className="space-y-3.5">
        <div className="flex items-center gap-3"><ShieldCheck className="h-5 w-5 text-cyan" /><h2 className="text-[16px] font-semibold text-white">Ganti password</h2></div>
        <label className="block"><span className="label">Password lama</span><input type="password" className="input" value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} autoComplete="current-password" /></label>
        <label className="block"><span className="label">Password baru</span><input type="password" className="input" value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} autoComplete="new-password" /></label>
        <p className="text-[11.5px] text-muted">Minimal 8 karakter, berisi huruf dan angka. Semua sesi lain akan keluar.</p>
        <div className="flex justify-end">
          <button
            onClick={() => {
              const e = passwordProblem(pw.b);
              if (e) return toast(e, 'error');
              changePassword(pw.a, pw.b).then(() => { setPw({ a: '', b: '' }); toast('Password diganti.'); }).catch((er) => toast(errorText(er), 'error'));
            }}
            className="btn btn-dark"
          >Ganti password</button>
        </div>
      </Card>
    </div>
  );
}

