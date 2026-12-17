import React, { forwardRef } from 'react';
import lockup from '../assets/images/pamungkas-lockup.svg';
import esiLogo from '../assets/images/esi-diy.png';
import { QRCode } from './PassportCard';

export interface CertificateData {
  serial: string;
  full_name: string;
  ign: string;
  team: string;
  role: string;
  rank: number;
  tournament: string;
  game: string;
  division: string;
  level: string;
  place: string;
  date: string;
  organizer: string;
  verify_url: string;
}

const RANK_TITLE: Record<number, string> = { 1: 'Juara 1', 2: 'Juara 2', 3: 'Juara 3' };
const RANK_TONE: Record<number, string> = { 1: '#FFD21F', 2: '#C9D6E6', 3: '#E3A06A' };

export function certificateTitle(rank: number) {
  return RANK_TITLE[rank] || 'Peserta';
}

/**
 * Sertifikat ukuran A4 landscape (1123 x 794 px pada 96 dpi). Diunduh sebagai PNG resolusi 2x.
 * Semua aset lokal, jadi html-to-image tidak tersandung CORS.
 */
export const Certificate = forwardRef<HTMLDivElement, { d: CertificateData }>(function Certificate({ d }, ref) {
  const podium = d.rank >= 1 && d.rank <= 3;
  const tone = RANK_TONE[d.rank] || '#2CC6EF';
  return (
    <div ref={ref} style={{ width: 1123, height: 794, fontFamily: "'Space Grotesk', system-ui, sans-serif" }} className="relative overflow-hidden text-white bg-[#0A1526]">
      <div className="absolute inset-0" style={{ background: 'radial-gradient(900px 520px at 90% -10%, rgba(64,120,210,.35), transparent 60%), radial-gradient(700px 500px at -10% 110%, rgba(44,198,239,.14), transparent 60%)' }} />
      <div className="absolute inset-0 opacity-[0.06]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,1) 1px, transparent 1px)', backgroundSize: '44px 44px' }} />
      <div className="absolute inset-[22px] rounded-[18px] border" style={{ borderColor: `${tone}55` }} />
      <div className="absolute inset-[30px] rounded-[14px] border border-white/[0.08]" />
      <svg className="absolute -right-24 -bottom-24 opacity-[0.07]" width="520" height="520" viewBox="0 0 256 256" aria-hidden="true">
        <path fill={tone} fillRule="evenodd" d="M40 22H160A60 60 0 0 1 160 142H112V170L80 225.43L64 197.71V50H40Z M112 62H160A20 20 0 0 1 160 102H112Z" />
      </svg>

      <div className="relative h-full px-[76px] py-[62px] flex flex-col">
        <div className="flex items-center justify-between">
          <img src={lockup} alt="Pamungkas E-Sport" style={{ height: 46 }} />
          <div className="flex items-center gap-3 text-right">
            <div className="leading-tight">
              <p className="text-[11px] tracking-[0.14em] uppercase text-white/55">Diverifikasi oleh</p>
              <p className="text-[14px] font-semibold">Pengurus Provinsi ESI D.I. Yogyakarta</p>
            </div>
            <img src={esiLogo} alt="ESI DIY" style={{ height: 52, width: 52 }} className="rounded-full bg-white" />
          </div>
        </div>

        <div className="mt-[54px]">
          <p className="text-[13px] tracking-[0.32em] uppercase text-white/60">Sertifikat {podium ? 'Prestasi' : 'Partisipasi'}</p>
          <p className="mt-3 text-[15px] text-white/70">Diberikan kepada</p>
          <p className="mt-1 leading-[1.02]" style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: d.full_name.length > 26 ? 66 : 82, letterSpacing: '0.01em' }}>{d.full_name}</p>
          <p className="mt-1 text-[18px] text-white/80">
            <span style={{ color: tone }} className="font-semibold">{d.ign}</span>
            <span className="text-white/40"> · </span>
            {d.team}
            <span className="text-white/40"> · </span>
            {d.role}
          </p>
        </div>

        <div className="mt-8 flex items-end gap-8">
          <div className="shrink-0 rounded-2xl px-7 py-5" style={{ background: `${tone}1f`, border: `1px solid ${tone}66` }}>
            <p className="text-[11px] tracking-[0.18em] uppercase text-white/60">Pencapaian</p>
            <p style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: 56, color: tone, lineHeight: 1 }}>{podium ? RANK_TITLE[d.rank] : `Peringkat ${d.rank || '-'}`}</p>
          </div>
          <div className="min-w-0 pb-1">
            <p className="text-[24px] font-semibold leading-snug">{d.tournament}</p>
            <p className="text-[15px] text-white/70 mt-1">
              {d.game}
              {d.division ? ` · ${d.division}` : ''}
              {d.level ? ` · Tingkat ${d.level}` : ''}
            </p>
            <p className="text-[15px] text-white/70">{d.place} · {d.date}</p>
          </div>
        </div>

        <div className="mt-auto flex items-end justify-between gap-6">
          <div className="text-[12.5px] text-white/60 leading-relaxed max-w-[560px]">
            Diselenggarakan oleh <span className="text-white">{d.organizer}</span>. Hasil turnamen ini telah diperiksa dan disetujui Pengurus Provinsi ESI D.I. Yogyakarta, lalu dicatat di leaderboard Pamungkas E-Sport.
            <p className="font-mono text-[12px] text-white/45 mt-2">No. {d.serial}</p>
          </div>
          <div className="flex items-end gap-3">
            <div className="text-right text-[11px] text-white/55 leading-tight">
              <p>Pindai untuk</p>
              <p>verifikasi</p>
            </div>
            <div className="rounded-lg bg-white p-1.5"><QRCode value={d.verify_url} size={92} /></div>
          </div>
        </div>
      </div>
    </div>
  );
});
