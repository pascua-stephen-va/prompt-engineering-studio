import type { Timestamp } from 'firebase/firestore';

export type StudioTabId = 'lesson' | 'tasks-1-3' | 'tasks-4-7';

export interface StudioSessionPayload {
  version: number;
  activeTab: StudioTabId;
  anatomy: {
    persona: string;
    task: string;
    limits: string;
    format: string;
  };
  task1: {
    subject: string;
    setting: string;
    subjectGender: 'male' | 'female' | 'neutral';
    style: string;
    palette: string;
    paletteOverride: boolean;
    lighting: string;
    lens: string;
    accent: string;
  };
  task2: {
    mandatoryDisabled: string[];
    autoMirrorDisabled: string[];
    manualExtras: string[];
  };
  task3: {
    hookStyle: string;
    tone: string;
    storyDirection: string;
    isCustomPrompt: boolean;
    sceneDurations?: number[];
  };
  task7: {
    activeVoice: string;
    activeSpeed: string;
  };
  taskChecks: Record<string, boolean>;
  subChecks: Record<string, boolean>;
  resetVersion?: number;
  clientUpdatedAtMs?: number;
}

export interface ClassCodeDoc {
  code: string;
  batchNumber: string;
  startsAt: Timestamp;
  expiresAt: Timestamp;
  revoked: boolean;
  archived: boolean;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface EnrollmentDoc {
  uid: string;
  email: string;
  firstName: string;
  middleName: string;
  noMiddleName: boolean;
  lastName: string;
  fullName: string;
  identityKey: string;
  batchNumber: string;
  classCode: string;
  startsAt: Timestamp;
  expiresAt: Timestamp;
  blocked: boolean;
  revoked: boolean;
  flagged: boolean;
  flagReason: string;
  completedTasks: number;
  totalTasks: number;
  task1Strength: number;
  task5Frames: number;
  task6Clips: number;
  taskCheckMap: Record<string, boolean>;
  completedAllAt: Timestamp | null;
  activeSeconds: number;
  tabSwitches: number;
  largePastes: number;
  resetVersion: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface StudentProgressDoc {
  uid: string;
  activeTab: StudioTabId;
  anatomy: StudioSessionPayload['anatomy'];
  task1: StudioSessionPayload['task1'];
  task2: StudioSessionPayload['task2'];
  task3: StudioSessionPayload['task3'];
  task7: StudioSessionPayload['task7'];
  taskChecks: Record<string, boolean>;
  subChecks: Record<string, boolean>;
  resetVersion: number;
  updatedAt: Timestamp;
}

export interface ClassAnnouncementDoc {
  message: string;
  targetBatch: string;
  active: boolean;
  updatedBy: string;
  updatedAt: Timestamp;
}

export type StudentStatusKind =
  | 'completed'
  | 'active'
  | 'upcoming'
  | 'expired'
  | 'blocked'
  | 'revoked';

export function normalizeSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function buildIdentityKey(
  batchNumber: string,
  firstName: string,
  middleName: string,
  lastName: string
): string {
  const b = normalizeSlug(batchNumber) || 'batch';
  const f = normalizeSlug(firstName) || 'f';
  const m = normalizeSlug(middleName) || 'none';
  const l = normalizeSlug(lastName) || 'l';
  const raw = `${b}__${f}__${m}__${l}`;
  return raw.slice(0, 128);
}

export function buildFullName(
  firstName: string,
  middleName: string,
  noMiddleName: boolean,
  lastName: string
): string {
  const parts = [firstName.trim()];
  if (!noMiddleName && middleName.trim()) {
    parts.push(middleName.trim());
  }
  parts.push(lastName.trim());
  return parts.filter(Boolean).join(' ').slice(0, 240);
}

export function formatBatchLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'Batch 1';
  if (/^batch\b/i.test(trimmed)) {
    return trimmed.replace(/^batch\s*/i, 'Batch ').slice(0, 40);
  }
  if (/^\d+[a-zA-Z]?$/.test(trimmed)) {
    return `Batch ${trimmed}`.slice(0, 40);
  }
  return trimmed.slice(0, 40);
}

export function generateClassCode(batchNumber: string): string {
  const cleaned = batchNumber.trim().replace(/^batch\s*/i, '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 10) || '1';
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 4; i++) {
    rand += chars[Math.floor(Math.random() * chars.length)];
  }
  return `BATCH${cleaned}-${rand}`.slice(0, 32);
}

export function formatHumanRemaining(ms: number): string {
  if (ms <= 0) return 'Expired';
  const totalMins = Math.floor(ms / 60_000);
  const days = Math.floor(totalMins / 1440);
  const hours = Math.floor((totalMins % 1440) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${mins}m left`;
  if (mins > 0) return `${mins}m left`;
  return '<1m left';
}

export function formatRemainingTime(ms: number): string {
  if (ms <= 0) return '00:00';
  const totalSec = Math.ceil(ms / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatDurationShort(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function computeEnrollmentStatus(enr: EnrollmentDoc, nowMs = Date.now()): StudentStatusKind {
  if (enr.blocked) return 'blocked';
  if (enr.revoked) return 'revoked';
  const startsMs = enr.startsAt?.toMillis?.() ?? 0;
  const expiresMs = enr.expiresAt?.toMillis?.() ?? 0;
  if (nowMs > expiresMs) return 'expired';
  if (nowMs < startsMs) return 'upcoming';
  if (enr.completedTasks >= enr.totalTasks) return 'completed';
  return 'active';
}

export function computeTask1StrengthScore(task1?: StudioSessionPayload['task1']): number {
  if (!task1) return 0;
  const subject = (task1.subject || '').trim();
  const setting = (task1.setting || '').trim();
  const styleLayers = [task1.style, task1.palette, task1.lighting, task1.lens, task1.accent].filter(Boolean);
  const c1 = subject ? subject.split(/\s+/).length >= 4 : false;
  const c2 = /\b(\w+ing|stands|sits|holds|looks|gazes|walks|runs|pours|sketches|rests|leans|plays|smiles|watches)\b/i.test(subject);
  const c3 = setting ? setting.split(/\s+/).length >= 3 : false;
  const c4 = /\b(dawn|dusk|sunset|sunrise|twilight|midnight|night|morning|afternoon|midday|fog|mist|rain|storm|sunlit|snow|neon|calm|moody|quiet|studio)\b/i.test(setting);
  const c5 = styleLayers.length >= 5;
  return [c1, c2, c3, c4, c5].filter(Boolean).length;
}

export function sanitizeCsvCell(value: unknown): string {
  const raw = value == null ? '' : String(value);
  const trimmed = raw.replace(/\r?\n/g, ' ');
  // Guard against Excel/Sheets CSV formula injection (=, +, -, @, tab, CR)
  const safe = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  if (/[",]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function toDatetimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
