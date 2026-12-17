import React, { useEffect, useState } from 'react';
import { Building2, Eye, EyeOff, KeyRound, Mail, MapPin, Phone, User } from 'lucide-react';
import wordmark from '../assets/images/pamungkas-lockup.svg';
import { useStaff } from '../lib/staff';
import { useStore } from '../lib/store';
import { navigate } from '../lib/router';
import { passwordProblem } from '../lib/api';
import { REGENCIES } from '../../worker/src/rules.js';
import { Modal } from './ui';

function Field({ label, icon: Icon, children, hint }: { label: string; icon: React.ComponentType<{ className?: string }>; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <span className="relative block">
        <Icon className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted pointer-events-none" />
        {children}
      </span>
      {hint && <span className="block text-[11px] text-muted mt-1">{hint}</span>}
    </label>
  );
}

export function AuthModal() {
  const { authOpen, closeAuth, openAuth, signIn, signUp } = useStaff();
  const { toast } = useStore();
  const mode = authOpen || 'signin';
  const [f, setF] = useState({ email: '', password: '', name: '', org_name: '', phone: '', regency: 'Sleman' });
  const [agree, setAgree] = useState(false);
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    setErr('');
    setF((x) => ({ ...x, password: '' }));
  }, [authOpen]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (mode === 'signup') {
      const p = passwordProblem(f.password);
      if (p) return setErr(p);
      if (!agree) return setErr('Centang pernyataan di bawah untuk melanjutkan.');
    }
    setBusy(true);
    try {
      const u = mode === 'signup' ? await signUp(f) : await signIn(f.email, f.password);
      closeAuth();
      toast(mode === 'signup' ? `Akun penyelenggara ${u.org_name} dibuat.` : `Selamat datang, ${u.name.split(' ')[0]}.`);
      navigate(mode === 'signup' && u.role === 'penyelenggara' ? '/panel?welcome=1' : '/panel');
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const pwInput = (
    <Field label="Password" icon={KeyRound} hint={mode === 'signup' ? 'Minimal 8 karakter, berisi huruf dan angka.' : undefined}>
      <input type={show ? 'text' : 'password'} required autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={f.password} onChange={set('password')} className="input !pl-10 !pr-10" placeholder={mode === 'signup' ? 'Buat password' : '••••••••'} />
      <button type="button" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-white" aria-label={show ? 'Sembunyikan password' : 'Tampilkan password'}>
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </Field>
  );

  return (
    <Modal open={Boolean(authOpen)} onClose={closeAuth} width={mode === 'signup' ? 'max-w-xl' : 'max-w-md'}>
      <div className="text-center -mt-2">
        <img src={wordmark} alt="Pamungkas E-Sport" className="h-10 w-auto mx-auto" />
        <h2 className="font-display text-[34px] text-white mt-3">{mode === 'signup' ? 'Daftar Penyelenggara' : 'Masuk'}</h2>
        <p className="text-[13px] text-muted max-w-sm mx-auto">
          {mode === 'signup' ? 'Untuk komunitas, EO, sekolah, atau instansi yang melaporkan hasil turnamen esports di D.I. Yogyakarta.' : 'Untuk penyelenggara turnamen, admin Pengurus ESI DIY, dan super admin.'}
        </p>
      </div>

      <div className="mt-5 flex rounded-xl bg-ink-750 p-1">
        <button onClick={() => openAuth('signin')} className={`top-tab flex-1 justify-center ${mode === 'signin' ? 'active' : ''}`}>Masuk</button>
        <button onClick={() => openAuth('signup')} className={`top-tab flex-1 justify-center ${mode === 'signup' ? 'active' : ''}`}>Daftar penyelenggara</button>
      </div>

      <form onSubmit={submit} className="mt-5 space-y-3.5">
        {err && <div className="rounded-lg bg-rose/15 text-[#ffb3cb] text-[13px] px-3 py-2.5" role="alert">{err}</div>}
        {mode === 'signup' ? (
          <>
            <div className="grid sm:grid-cols-2 gap-3.5">
              <Field label="Nama penyelenggara / komunitas" icon={Building2}>
                <input required minLength={3} value={f.org_name} onChange={set('org_name')} className="input !pl-10" placeholder="Jogja Esports Community" />
              </Field>
              <Field label="Nama PIC" icon={User}>
                <input required minLength={3} autoComplete="name" value={f.name} onChange={set('name')} className="input !pl-10" placeholder="Nama lengkap" />
              </Field>
              <Field label="WhatsApp PIC" icon={Phone}>
                <input required inputMode="tel" autoComplete="tel" value={f.phone} onChange={set('phone')} className="input !pl-10" placeholder="081234567890" />
              </Field>
              <Field label="Domisili" icon={MapPin}>
                <select value={f.regency} onChange={set('regency')} className="input !pl-10 appearance-none">
                  {REGENCIES.map((r) => <option key={r}>{r}</option>)}
                </select>
              </Field>
            </div>
            <Field label="Email" icon={Mail}>
              <input type="email" required autoComplete="email" value={f.email} onChange={set('email')} className="input !pl-10" placeholder="panitia@komunitas.id" />
            </Field>
            {pwInput}
            <label className="flex items-start gap-2.5 text-[12.5px] text-soft leading-relaxed cursor-pointer">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 accent-[#ffd21f]" />
              <span>Saya mewakili penyelenggara di atas dan bertanggung jawab atas kebenaran data turnamen yang saya laporkan.</span>
            </label>
          </>
        ) : (
          <>
            <Field label="Email" icon={Mail}>
              <input type="email" required autoComplete="email" value={f.email} onChange={set('email')} className="input !pl-10" placeholder="nama@email.com" />
            </Field>
            {pwInput}
          </>
        )}
        <button type="submit" disabled={busy} className="btn btn-gold w-full !py-3">{busy ? 'Memproses…' : mode === 'signup' ? 'Buat Akun Penyelenggara' : 'Masuk'}</button>
      </form>
      <p className="text-[11.5px] text-muted text-center mt-4 leading-relaxed">
        {mode === 'signup' ? 'Akun admin ESI DIY dibuat oleh super admin, tidak lewat pendaftaran ini.' : 'Lupa password? Hubungi Pengurus ESI DIY untuk reset.'}
      </p>
    </Modal>
  );
}
