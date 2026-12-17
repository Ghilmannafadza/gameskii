import React, { useState } from 'react';
import { LogIn, LogOut } from 'lucide-react';
import { PHOTO_CREDITS } from '../lib/assets';
import { useStaff } from '../lib/staff';
import { API_BASE, ROLE_LABEL } from '../lib/api';

type Section = 'akun' | 'data' | 'kredit';
const MENU: { id: Section; label: string }[] = [
  { id: 'akun', label: 'Akun' },
  { id: 'data', label: 'Data & Privasi' },
  { id: 'kredit', label: 'Kredit Aset' },
];

export default function Settings({ account }: { account: React.ReactNode }) {
  const { user, openAuth, signOut, feedStatus, feedAt, liveCount } = useStaff();
  const [section, setSection] = useState<Section>('akun');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-4 xl:col-span-3 rounded-2xl panel p-5">
        <p className="th">Masuk sebagai</p>
        <p className="text-[18px] font-semibold text-white mt-1 truncate">{user ? user.name : 'Tamu'}</p>
        <p className="text-[12.5px] text-muted">{user ? ROLE_LABEL[user.role] : 'Belum masuk'}</p>
        <div className="h-px bg-line my-5" />
        <nav className="flex flex-col gap-1">
          {MENU.map((m) => (
            <button key={m.id} onClick={() => setSection(m.id)} className={`text-left rounded-lg px-4 py-2.5 text-[14px] transition ${section === m.id ? 'bg-ink-600 text-white' : 'text-soft hover:text-white hover:bg-white/[0.03]'}`}>
              {m.label}
            </button>
          ))}
          {user ? (
            <button onClick={signOut} className="text-left rounded-lg px-4 py-2.5 text-[14px] text-rose hover:bg-rose/10 flex items-center gap-2"><LogOut className="h-4 w-4" />Keluar</button>
          ) : (
            <button onClick={() => openAuth('signin')} className="text-left rounded-lg px-4 py-2.5 text-[14px] text-gold hover:bg-gold/10 flex items-center gap-2"><LogIn className="h-4 w-4" />Masuk</button>
          )}
        </nav>
      </div>

      <section className="lg:col-span-8 xl:col-span-9 rounded-2xl panel p-6">
        {section === 'akun' && (user ? account : (
          <div className="text-center py-10">
            <p className="text-white text-[15px]">Masuk untuk mengatur akun penyelenggara atau admin.</p>
            <button onClick={() => openAuth('signin')} className="btn btn-gold mt-4">Masuk</button>
          </div>
        ))}

        {section === 'data' && (
          <div className="space-y-4 max-w-2xl text-[13.5px] text-soft leading-relaxed">
            <h2 className="h-section">Data & Privasi</h2>
            <p>Data turnamen disimpan di database Pamungkas (Cloudflare D1) dan hanya tampil ke publik setelah disetujui Pengurus ESI DIY.</p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>Publik melihat: nama turnamen, klasemen, IGN, tim, domisili, dan 4 digit terakhir UID pemain.</li>
              <li>Hanya penyelenggara pelapor dan admin ESI DIY yang melihat: nama lengkap, UID penuh, tahun lahir, dan WhatsApp.</li>
              <li>Password tidak pernah dikirim mentah. Browser mengacaknya dulu (PBKDF2) sebelum dikirim, lalu server mengacaknya lagi dengan garam acak.</li>
              <li>Permintaan hapus atau koreksi data pemain diajukan ke Pengurus ESI DIY.</li>
            </ul>
            <div className="rounded-xl bg-ink-750 px-4 py-3 text-[12.5px] font-mono">
              <p>API: {API_BASE}</p>
              <p>Status data live: {feedStatus === 'ok' ? `terhubung, ${liveCount} turnamen disetujui` : feedStatus === 'loading' ? 'memuat' : 'tidak terhubung (menampilkan data terakhir)'}</p>
              {feedAt && <p>Diperbarui: {new Date(feedAt).toLocaleString('id-ID')}</p>}
            </div>
          </div>
        )}

        {section === 'kredit' && (
          <div className="space-y-3 max-w-2xl text-[13px] text-soft">
            <h2 className="h-section">Kredit Aset</h2>
            <p>Foto dari Wikimedia Commons:</p>
            <ul className="space-y-1.5">
              {PHOTO_CREDITS.map((p) => (
                <li key={p.page}>
                  <a className="text-cyan hover:underline" href={p.page} target="_blank" rel="noreferrer">{p.title}</a>
                  <span className="text-muted"> oleh {p.author}, {p.license}</span>
                </li>
              ))}
            </ul>
            <p>Foto lain: <a className="text-cyan hover:underline" href="https://unsplash.com/license" target="_blank" rel="noreferrer">Unsplash</a> (Unsplash License).</p>
            <p>Avatar: DiceBear “Adventurer” oleh Lisa Wischofsky (CC BY 4.0), dibuat lokal di browser.</p>
            <p>Ikon brand: Simple Icons (CC0). Logo game adalah merek dagang pemiliknya (Garena, Moonton, Krafton/Tencent, Konami) dan hanya dipakai untuk menandai game.</p>
            <p>Ikon antarmuka: Lucide (ISC). Huruf: Bebas Neue, Space Grotesk, JetBrains Mono, Caveat, Unbounded (SIL OFL). Logo ESI DIY milik Pengurus Provinsi ESI D.I. Yogyakarta.</p>
          </div>
        )}
      </section>
    </div>
  );
}
