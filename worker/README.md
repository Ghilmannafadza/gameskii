# Pamungkas API (Cloudflare Worker + D1)

API untuk akun (super admin, admin ESI DIY, penyelenggara), laporan turnamen, verifikasi, dan data publik leaderboard.

- Alamat produksi: https://api-pamungkas.zieads.com
- Database: D1 `pamungkas-db` (binding `DB`). Tabel dibuat otomatis saat request pertama.
- Variabel: `SUPERADMIN_EMAILS` (email yang otomatis jadi super admin saat mendaftar, pisahkan dengan koma).

## Kode
- `src/index.js`: router, auth, laporan, verifikasi, akun, pengaturan.
- `src/rules.js`: aturan format laporan. Dipakai juga oleh website untuk cek di browser.

## Deploy ulang
```
cd worker
npm install
npx wrangler login
npx wrangler deploy
```
Atau tempel hasil `npx wrangler deploy --dry-run --outdir dist` (file `dist/index.js`) ke editor Worker di dashboard Cloudflare.

## Uji lokal
```
npx wrangler dev --local
```
Lalu jalankan website dengan `VITE_API_URL=http://localhost:8787 npm run dev`.
