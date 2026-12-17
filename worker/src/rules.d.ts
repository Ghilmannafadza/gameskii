export interface ReportInfo {
  name: string; game: string; division: string; format: string; level: string; mode: string; venue: string; regency: string;
  start_date: string; end_date: string; participant_count: number; prize_pool: number; organizer_name: string; pic_name: string;
  pic_phone: string; link_poster: string; link_results: string; link_stream: string; notes: string;
}
export interface ReportStanding { rank: number; team: string; regency: string; points: number | null; notes: string }
export interface ReportPlayer { rank: number; team: string; ign: string; uid: string; full_name: string; regency: string; role: string; birth_year: number | null; phone: string }
export interface ReportPayload { info: ReportInfo; standings: ReportStanding[]; players: ReportPlayer[] }
export interface ReportCheck { errors: string[]; warnings: string[] }
export const GAMES: string[];
export const REGENCIES: string[];
export const LEVELS: string[];
export const MODES: string[];
export const FORMATS: string[];
export const PLAYER_ROLES: string[];
export const SCORING_ROLES: Set<string>;
export function cleanPayload(p: unknown): ReportPayload;
export function validatePayload(p: ReportPayload): ReportCheck;
export function norm(s: string): string;
