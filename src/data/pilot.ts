/**
 * Dataset leaderboard.
 *
 * Isinya dua sumber:
 * 1. Arsip FFYK (10 kompetisi Free Fire yang sudah diaudit, file JSON).
 * 2. Laporan turnamen yang disetujui Pengurus ESI DIY, diambil live dari API Pamungkas.
 *
 * Semua array diekspor sebagai referensi tetap lalu diisi ulang di tempat oleh `applyLiveTournaments`,
 * sehingga halaman yang sudah mengimpor array tetap membaca data terbaru.
 */
import pilot from './pilot-free-fire.json';
import type { AthleteProfile, GameName, Regency, RegencyCode } from '../types';
import { BASE_POINTS, getRankEloDelta, getTier } from './constants';

export const PILOT_FREE_FIRE_DATABASE = pilot;

type BaseCompetition = (typeof pilot.competitions)[number];
export interface LiveMeta {
  code: string;
  level: string;
  mode: string;
  venue: string;
  regency: string;
  start_date: string;
  end_date: string;
  organizer_name: string;
  participant_count: number;
  prize_pool: number;
  link_poster: string;
  link_stream: string;
  approved_at: string;
  approved_by: string;
}
export type PilotCompetition = BaseCompetition & { live?: LiveMeta };
export type PilotStanding = Omit<(typeof pilot.standings)[number], 'booyah' | 'final_points'> & { booyah: number | null; final_points: number | null };
export type PilotPodium = Omit<(typeof pilot.podiums)[number], 'final_points'> & { final_points: number | null };
export type PilotMembership = (typeof pilot.team_memberships)[number] & { role?: string };
export type PilotAttribution = (typeof pilot.achievement_attributions)[number];

/** Bentuk data publik dari API (`/public/feed`). */
export interface LiveTournament {
  id: string;
  code: string;
  info: {
    name: string;
    game: string;
    division: string;
    format: string;
    level: string;
    mode: string;
    venue: string;
    regency: string;
    start_date: string;
    end_date: string;
    participant_count: number;
    prize_pool: number;
    organizer_name: string;
    link_poster: string;
    link_results: string;
    link_stream: string;
  };
  standings: { rank: number; team: string; regency: string; points: number | null }[];
  players: { rank: number; team: string; ign: string; regency: string; role: string; uid_last4: string; fp: string }[];
  approved_at: string;
  approved_by: string;
}

const ARCHIVE = {
  competitions: pilot.competitions as PilotCompetition[],
  standings: pilot.standings as PilotStanding[],
  podiums: pilot.podiums as PilotPodium[],
  memberships: pilot.team_memberships as PilotMembership[],
  attributions: pilot.achievement_attributions as PilotAttribution[],
};

export const COMPETITIONS: PilotCompetition[] = [];
const STANDINGS: PilotStanding[] = [];
const PODIUMS: PilotPodium[] = [];
const MEMBERSHIPS: PilotMembership[] = [];
const ATTRIBUTIONS: PilotAttribution[] = [];
export const COUNTED_ATTRIBUTIONS: PilotAttribution[] = [];
/** Semua atlet (nama lama dipertahankan agar import lama tetap jalan). */
export const PILOT_FREE_FIRE_ATHLETES: AthleteProfile[] = [];
export const PILOT_STATS = { competitions: 0, standings: 0, podiums: 0, athletes: 0, attributions: 0, live: 0 };

const COUNTED_STATUS = new Set(['PROVISIONAL_ROSTER_MATCH', 'VERIFIED_ESI']);
const SCORING_ROLES = new Set(['Kapten', 'Pemain', 'Cadangan']);

function regencyOf(r: string): { name: Regency; code: RegencyCode } {
  switch (r) {
    case 'Sleman': return { name: 'Sleman', code: 'SLM' };
    case 'Bantul': return { name: 'Bantul', code: 'BTL' };
    case 'Kota Yogyakarta':
    case 'Yogyakarta': return { name: 'Yogyakarta', code: 'YOG' };
    case 'Gunungkidul': return { name: 'Gunungkidul', code: 'GKD' };
    case 'Kulon Progo': return { name: 'Kulon Progo', code: 'KLP' };
    default: return { name: 'Belum Terverifikasi', code: 'UNK' };
  }
}

const slug = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '') || 'UMUM';

function replace<T>(target: T[], items: T[]) {
  target.length = 0;
  target.push(...items);
}

function rebuild(live: LiveTournament[]) {
  const comps: PilotCompetition[] = [];
  const standings: PilotStanding[] = [];
  const podiums: PilotPodium[] = [];
  const members: PilotMembership[] = [];
  const attrs: PilotAttribution[] = [];
  /** Identitas atlet baru dari laporan live, per fingerprint. */
  const liveIdentity = new Map<string, { ign: string; regency: string; team: string; game: string; last4: string; at: string }>();

  const sorted = [...live].sort((a, b) => (b.info.end_date || '').localeCompare(a.info.end_date || ''));
  for (const t of sorted) {
    const i = t.info;
    const division = i.division || (i.format === 'Individu' ? 'Individu' : 'Utama');
    const url = i.link_results || '';
    comps.push({
      id: t.code,
      name: i.name,
      year: (i.end_date || i.start_date || '').slice(0, 4),
      game: i.game,
      divisions: division,
      source_url: url,
      source_registration_tab: 'Laporan penyelenggara',
      source_final_tab: 'Klasemen laporan',
      source_rows: `1-${t.standings.length}`,
      audit_status: 'VERIFIED_ESI',
      live: {
        code: t.code,
        level: i.level,
        mode: i.mode,
        venue: i.venue,
        regency: i.regency,
        start_date: i.start_date,
        end_date: i.end_date,
        organizer_name: i.organizer_name,
        participant_count: i.participant_count,
        prize_pool: i.prize_pool,
        link_poster: i.link_poster,
        link_stream: i.link_stream,
        approved_at: t.approved_at,
        approved_by: t.approved_by,
      },
    });
    const resultId = (rank: number) => `${t.code}:${slug(division)}:${rank}`;
    for (const s of t.standings) {
      standings.push({
        id: resultId(s.rank),
        competition_id: t.code,
        division,
        rank: s.rank,
        team_name: s.team,
        final_points: s.points,
        booyah: null,
        registration_match: 'ESI',
        source_tab: 'Klasemen',
        source_row: s.rank,
        source_url: url,
      });
      if (s.rank <= 3) {
        podiums.push({
          id: resultId(s.rank),
          competition_id: t.code,
          division,
          team_name: s.team,
          rank: s.rank,
          final_points: s.points,
          achievement_delta: getRankEloDelta(s.rank),
          registration_match: 'ESI',
          roster_status: 'VERIFIED_ESI',
          registration_rows: [],
          roster_flags: [],
          source_url: url,
        });
      }
    }
    const slots = new Map<string, number>();
    for (const p of t.players) {
      const slot = (slots.get(p.team) || 0) + 1;
      slots.set(p.team, slot);
      const awarded = p.rank >= 1 && p.rank <= 3 && SCORING_ROLES.has(p.role);
      members.push({
        competition_id: t.code,
        division,
        team_name: p.team,
        rank: p.rank,
        result_id: resultId(p.rank),
        nickname: p.ign,
        uid_fingerprint: p.fp,
        uid_masked: `••••${p.uid_last4}`,
        registration_row: 0,
        slot,
        potential_active: true,
        tag_status: 'VERIFIED_ESI',
        awarded,
        role: p.role,
      });
      if (!liveIdentity.has(p.fp)) liveIdentity.set(p.fp, { ign: p.ign, regency: p.regency, team: p.team, game: i.game, last4: p.uid_last4, at: t.approved_at });
      if (awarded) {
        attrs.push({
          athlete_id: '',
          uid_fingerprint: p.fp,
          result_id: resultId(p.rank),
          competition_id: t.code,
          division,
          team_at_event: p.team,
          rank: p.rank,
          achievement_delta: getRankEloDelta(p.rank),
          status: 'VERIFIED_ESI',
          source_url: url,
        });
      }
    }
  }

  replace(COMPETITIONS, [...comps, ...ARCHIVE.competitions]);
  replace(STANDINGS, [...standings, ...ARCHIVE.standings]);
  replace(PODIUMS, [...podiums, ...ARCHIVE.podiums]);
  replace(MEMBERSHIPS, [...members, ...ARCHIVE.memberships]);
  replace(ATTRIBUTIONS, [...attrs, ...ARCHIVE.attributions]);

  // Aggregation keyed by stable UID fingerprint, never by team name.
  const totals = new Map<string, { points: number; podiums: number; titles: number; events: Set<string> }>();
  const seen = new Set<string>();
  const counted: PilotAttribution[] = [];
  for (const award of ATTRIBUTIONS) {
    const dedup = `${award.uid_fingerprint}:${award.competition_id}:${award.division}`;
    if (seen.has(dedup) || !COUNTED_STATUS.has(award.status)) continue;
    seen.add(dedup);
    counted.push(award);
    const prior = totals.get(award.uid_fingerprint) || { points: 0, podiums: 0, titles: 0, events: new Set<string>() };
    prior.points += getRankEloDelta(award.rank);
    prior.podiums += 1;
    prior.titles += award.rank === 1 ? 1 : 0;
    prior.events.add(award.competition_id);
    totals.set(award.uid_fingerprint, prior);
  }
  // Every live participant counts as an event even without a podium.
  for (const m of members) {
    if (!m.uid_fingerprint) continue;
    const prior = totals.get(m.uid_fingerprint) || { points: 0, podiums: 0, titles: 0, events: new Set<string>() };
    prior.events.add(m.competition_id);
    totals.set(m.uid_fingerprint, prior);
  }
  replace(COUNTED_ATTRIBUTIONS, counted);

  const athletes: AthleteProfile[] = pilot.athletes.map((p): AthleteProfile => {
    const t = totals.get(p.uid_fingerprint);
    const points = BASE_POINTS + (t?.points || 0);
    const idn = liveIdentity.get(p.uid_fingerprint);
    const reg = idn ? regencyOf(idn.regency) : regencyOf('');
    return {
      ...p,
      full_name: '',
      whatsapp: '',
      regency: reg.name,
      regency_code: reg.code,
      role: 'Belum Ditentukan',
      primary_game: 'Free Fire',
      elo_points: points,
      matches_played: t?.podiums || 0,
      wins: t?.titles || 0,
      rank_tier: getTier(points).name,
      source_event_ids: [...(t?.events || [])],
      seed_status: 'PROVISIONAL_ROSTER_MATCH',
      is_imported: true,
    };
  });
  const known = new Set(pilot.athletes.map((a) => a.uid_fingerprint));
  for (const [fp, idn] of liveIdentity) {
    if (known.has(fp)) continue;
    const t = totals.get(fp);
    const points = BASE_POINTS + (t?.points || 0);
    const reg = regencyOf(idn.regency);
    const short = fp.slice(0, 16);
    athletes.push({
      id: `pmk-${short}`,
      user_id: `pmk-${short}`,
      full_name: '',
      ign: idn.ign,
      game_id: `••••${idn.last4}`,
      regency: reg.name,
      regency_code: reg.code,
      role: 'Belum Ditentukan',
      primary_game: idn.game as GameName,
      whatsapp: '',
      gameskii_id: `DIY-${reg.code}-${(parseInt(fp.slice(0, 6), 16) % 9000) + 1000}`,
      elo_points: points,
      matches_played: t?.podiums || 0,
      wins: t?.titles || 0,
      rank_tier: getTier(points).name,
      team_name: idn.team,
      created_at: idn.at,
      uid_fingerprint: fp,
      source_event_ids: [...(t?.events || [])],
      is_imported: true,
    });
  }
  athletes.sort((a, b) => b.elo_points - a.elo_points);
  replace(PILOT_FREE_FIRE_ATHLETES, athletes);

  PILOT_STATS.competitions = COMPETITIONS.length;
  PILOT_STATS.standings = STANDINGS.length;
  PILOT_STATS.podiums = PODIUMS.length;
  PILOT_STATS.athletes = athletes.length;
  PILOT_STATS.attributions = counted.length;
  PILOT_STATS.live = live.length;
}

rebuild([]);

/** Gabungkan turnamen yang disetujui ESI DIY ke dataset. */
export function applyLiveTournaments(live: LiveTournament[]) {
  rebuild(live);
}

export function getCompetition(id: string | null | undefined) {
  return COMPETITIONS.find((c) => c.id === id);
}

export function getStandings(competitionId: string) {
  return STANDINGS.filter((s) => s.competition_id === competitionId);
}

export function getDivisions(competitionId: string): string[] {
  return [...new Set(getStandings(competitionId).map((s) => s.division))];
}

export function getPodiums(competitionId: string) {
  return PODIUMS.filter((p) => p.competition_id === competitionId).sort((a, b) => a.rank - b.rank);
}

export function getRosterForResult(resultId: string) {
  return MEMBERSHIPS.filter((m) => m.result_id === resultId);
}

export function getMembershipsForCompetition(competitionId: string) {
  return MEMBERSHIPS.filter((m) => m.competition_id === competitionId);
}

export function getAttributionsForAthlete(fingerprint: string | undefined) {
  if (!fingerprint) return [];
  return COUNTED_ATTRIBUTIONS.filter((a) => a.uid_fingerprint === fingerprint).sort((a, b) => {
    const ca = getCompetition(a.competition_id);
    const cb = getCompetition(b.competition_id);
    return Number(cb?.year || 0) - Number(ca?.year || 0) || a.competition_id.localeCompare(b.competition_id);
  });
}

export function getAthletesForCompetition(competitionId: string) {
  const fps = new Set(MEMBERSHIPS.filter((m) => m.competition_id === competitionId && m.awarded).map((m) => m.uid_fingerprint));
  for (const a of COUNTED_ATTRIBUTIONS) if (a.competition_id === competitionId) fps.add(a.uid_fingerprint);
  return PILOT_FREE_FIRE_ATHLETES.filter((a) => a.uid_fingerprint && fps.has(a.uid_fingerprint));
}

export const AUDIT_LABEL: Record<string, { label: string; tone: 'ok' | 'warn' }> = {
  MATCHED: { label: 'Data cocok', tone: 'ok' },
  'REVIEW PARTIAL': { label: 'Sebagian ditinjau', tone: 'warn' },
  'REVIEW NAMA': { label: 'Nama ditinjau', tone: 'warn' },
  VERIFIED_ESI: { label: 'Terverifikasi ESI DIY', tone: 'ok' },
};

export const ROSTER_FLAG_LABEL: Record<string, string> = {
  PLAYER_UID_MISSING: 'Sebagian UID pemain kosong',
  INCOMPLETE_PRIMARY_ROSTER: 'Roster utama tidak lengkap',
  UNCONFIRMED_TEAM_MATCH: 'Nama tim belum terkonfirmasi',
  DUPLICATE_REGISTRATION: 'Pendaftaran ganda',
};
