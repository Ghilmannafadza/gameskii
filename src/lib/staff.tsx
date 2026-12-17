/**
 * Akun pengelola (super admin, admin ESI DIY, penyelenggara) dan data live dari API.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { applyLiveTournaments } from '../data/pilot';
import { api, ApiError, deriveSecret, Feed, Role, session, Settings, StaffUser } from './api';

export type AuthMode = 'signin' | 'signup';

interface StaffValue {
  user: StaffUser | null;
  ready: boolean;
  settings: Settings;
  /** Bertambah setiap data live berubah; dipakai untuk menghitung ulang leaderboard. */
  dataVersion: number;
  feedStatus: 'loading' | 'ok' | 'offline';
  feedAt: string | null;
  liveCount: number;
  refreshFeed: () => Promise<void>;
  authOpen: false | AuthMode;
  openAuth: (m?: AuthMode) => void;
  closeAuth: () => void;
  signIn: (email: string, password: string) => Promise<StaffUser>;
  signUp: (input: { email: string; password: string; name: string; org_name: string; phone: string; regency: string }) => Promise<StaffUser>;
  signOut: () => Promise<void>;
  changePassword: (oldPw: string, newPw: string) => Promise<void>;
  updateProfile: (p: Partial<Pick<StaffUser, 'name' | 'org_name' | 'phone' | 'regency'>>) => Promise<void>;
  hasRole: (...roles: Role[]) => boolean;
  /** Hitungan tugas untuk lencana menu: antrian verifikasi (admin) atau laporan perlu revisi (penyelenggara). */
  tasks: number;
  setTasks: (n: number) => void;
}

const EMPTY_SETTINGS: Settings = { template_sheet_url: '', template_download_url: '', announcement: '' };
const StaffContext = createContext<StaffValue | null>(null);
const FEED_CACHE = 'pamungkas_feed_v1';

export function StaffProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<StaffUser | null>(null);
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<Settings>(EMPTY_SETTINGS);
  const [dataVersion, setDataVersion] = useState(0);
  const [feedStatus, setFeedStatus] = useState<'loading' | 'ok' | 'offline'>('loading');
  const [feedAt, setFeedAt] = useState<string | null>(null);
  const [liveCount, setLiveCount] = useState(0);
  const [authOpen, setAuthOpen] = useState<false | AuthMode>(false);
  const [tasks, setTasks] = useState(0);
  const lastSig = useRef('');

  const applyFeed = useCallback((feed: Feed) => {
    const sig = feed.tournaments.map((t) => t.id + t.approved_at).join('|');
    setSettings((s) => ({ ...s, ...feed.settings }));
    setLiveCount(feed.tournaments.length);
    setFeedAt(feed.generated_at);
    if (sig !== lastSig.current) {
      lastSig.current = sig;
      applyLiveTournaments(feed.tournaments);
      setDataVersion((v) => v + 1);
    }
  }, []);

  const refreshFeed = useCallback(async () => {
    try {
      const feed = await api<Feed>('/public/feed', { auth: false });
      applyFeed(feed);
      setFeedStatus('ok');
      try {
        localStorage.setItem(FEED_CACHE, JSON.stringify(feed));
      } catch {
        /* quota */
      }
    } catch {
      setFeedStatus('offline');
    }
  }, [applyFeed]);

  // Data live: tampilkan cache dulu, lalu ambil terbaru dan cek ulang tiap 60 detik saat tab terlihat.
  useEffect(() => {
    try {
      const cached = localStorage.getItem(FEED_CACHE);
      if (cached) applyFeed(JSON.parse(cached));
    } catch {
      /* ignore */
    }
    refreshFeed();
    const tick = () => document.visibilityState === 'visible' && refreshFeed();
    const iv = window.setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(iv);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [applyFeed, refreshFeed]);

  // Sesi
  useEffect(() => {
    if (!session.get()) {
      setReady(true);
      return;
    }
    api<{ user: StaffUser; settings: Settings }>('/auth/me')
      .then((r) => {
        setUser(r.user);
        setSettings((s) => ({ ...s, ...r.settings }));
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) session.set(null);
      })
      .finally(() => setReady(true));
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const secret = await deriveSecret(email, password);
    const r = await api<{ token: string; user: StaffUser }>('/auth/login', { method: 'POST', body: { email, secret }, auth: false });
    session.set(r.token);
    setUser(r.user);
    return r.user;
  }, []);

  const signUp = useCallback(async (input: { email: string; password: string; name: string; org_name: string; phone: string; regency: string }) => {
    const secret = await deriveSecret(input.email, input.password);
    const { password: _pw, ...rest } = input;
    const r = await api<{ token: string; user: StaffUser }>('/auth/register', { method: 'POST', body: { ...rest, secret }, auth: false });
    session.set(r.token);
    setUser(r.user);
    return r.user;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      /* tetap keluar di perangkat ini */
    }
    session.set(null);
    setUser(null);
    setTasks(0);
  }, []);

  const changePassword = useCallback(
    async (oldPw: string, newPw: string) => {
      if (!user) return;
      const [secret_old, secret_new] = await Promise.all([deriveSecret(user.email, oldPw), deriveSecret(user.email, newPw)]);
      const r = await api<{ token: string }>('/auth/password', { method: 'POST', body: { secret_old, secret_new } });
      session.set(r.token);
      setUser({ ...user, must_change_pw: false });
    },
    [user],
  );

  const updateProfile = useCallback(async (p: Partial<Pick<StaffUser, 'name' | 'org_name' | 'phone' | 'regency'>>) => {
    const r = await api<{ user: StaffUser }>('/auth/profile', { method: 'PUT', body: p });
    setUser(r.user);
  }, []);

  const value = useMemo<StaffValue>(
    () => ({
      user,
      ready,
      settings,
      dataVersion,
      feedStatus,
      feedAt,
      liveCount,
      refreshFeed,
      authOpen,
      openAuth: (m: AuthMode = 'signin') => setAuthOpen(m),
      closeAuth: () => setAuthOpen(false),
      signIn,
      signUp,
      signOut,
      changePassword,
      updateProfile,
      hasRole: (...roles: Role[]) => !!user && roles.includes(user.role),
      tasks,
      setTasks,
    }),
    [user, ready, settings, dataVersion, feedStatus, feedAt, liveCount, refreshFeed, authOpen, signIn, signUp, signOut, changePassword, updateProfile, tasks],
  );
  return <StaffContext.Provider value={value}>{children}</StaffContext.Provider>;
}

export function useStaff() {
  const v = useContext(StaffContext);
  if (!v) throw new Error('useStaff harus dipakai di dalam StaffProvider');
  return v;
}
