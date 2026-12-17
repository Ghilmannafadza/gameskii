import React from 'react';
import { ChevronDown } from 'lucide-react';
import { PageHero } from '../components/layout';
import { IMG } from '../lib/assets';
import { href } from '../lib/router';

const FAQ: { q: string; a: React.ReactNode }[] = [
  { q: 'Siapa saja pengguna panel Pamungkas?', a: <>Ada tiga peran. <b>Penyelenggara</b> (komunitas, EO, sekolah, instansi) melaporkan hasil turnamen. <b>Admin ESI DIY</b> (anggota Pengurus ESI DIY) memverifikasi laporan. <b>Super admin</b> memantau seluruh data, mengelola akun, dan mengatur format laporan.</> },
  { q: 'Bagaimana cara melaporkan hasil turnamen?', a: <>Daftar sebagai penyelenggara, lalu buka <a className="text-cyan hover:underline" href={href('/panel/laporan/baru')}>Laporan baru</a>. Kamu bisa mengisi formulir langsung, atau mengunggah format laporan .xlsx resmi (atau .csv) agar formulir terisi otomatis. Periksa hasilnya, lalu kirim untuk verifikasi.</> },
  { q: 'Apa saja yang wajib diisi?', a: <>Info turnamen (nama, game, format, tingkat, mode, wilayah, tanggal, penyelenggara, PIC, link bukti hasil), klasemen minimal juara 1 sampai 3, dan data pemain tim juara 1 sampai 3 lengkap dengan UID untuk Kapten, Pemain, dan Cadangan. Aturan lengkap ada di tab Petunjuk pada format laporan.</> },
  { q: 'Berapa lama verifikasi?', a: <>Tergantung antrian Pengurus ESI DIY. Status laporan bisa dipantau di panel: Menunggu verifikasi, Perlu revisi, Disetujui, atau Ditolak. Bila perlu revisi, catatan dari ESI DIY tampil di laporan dan kamu bisa memperbaiki lalu mengirim ulang.</> },
  { q: 'Bagaimana poin dihitung?', a: <>Setiap atlet mulai dari 1.200 poin. Juara 1 +50, Juara 2 +35, Juara 3 +25 untuk Kapten, Pemain, dan Cadangan. Peringkat lain tercatat sebagai riwayat tanpa poin. Poin dicatat ke UID pemain, jadi pindah tim tidak menghapus prestasi.</> },
  { q: 'Di mana mengunduh sertifikat dan paspor pemain?', a: <>Setelah laporan disetujui, buka laporannya di panel penyelenggara. Di bagian Sertifikat & Paspor Pemain, unduh per pemain (PNG) atau semua sekaligus (.zip). Sertifikat memuat QR untuk verifikasi.</> },
  { q: 'Siapa yang bisa melihat data pribadi pemain?', a: <>Nama lengkap, UID penuh, tahun lahir, dan WhatsApp hanya terlihat oleh penyelenggara pelapor dan admin ESI DIY. Publik hanya melihat IGN, tim, domisili, dan 4 digit terakhir UID.</> },
  { q: 'Data arsip Free Fire berasal dari mana?', a: <>Sepuluh kompetisi Free Fire Yogyakarta yang diaudit dari Google Drive komunitas FFYK. Poin arsip diturunkan dari roster pendaftaran, sehingga masih bisa dikoreksi lewat laporan resmi.</> },
];

export default function Help() {
  return (
    <div className="space-y-6">
      <PageHero image={IMG.help} title="Bantuan" subtitle="Peran akun, alur laporan turnamen, poin, sertifikat, dan privasi." />
      <div className="grid gap-3 max-w-3xl">
        {FAQ.map((f) => (
          <details key={f.q} className="group rounded-xl panel px-5 py-4 open:bg-ink-750">
            <summary className="flex items-center justify-between gap-4 cursor-pointer list-none text-white text-[15px] font-medium">
              {f.q}
              <ChevronDown className="h-4 w-4 text-muted transition group-open:rotate-180" />
            </summary>
            <p className="text-[13.5px] text-soft mt-3 leading-relaxed">{f.a}</p>
          </details>
        ))}
      </div>
      <div className="rounded-xl bg-ink-800/70 px-5 py-4 text-[13px] text-soft max-w-3xl">
        Butuh bantuan lain? Hubungi Pengurus Provinsi ESI D.I. Yogyakarta lewat Instagram @esi_diy dan sebutkan kode laporan (contoh PMK-2026-0001).
      </div>
    </div>
  );
}
