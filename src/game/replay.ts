import { CharacterId, CoverType } from './rules';

export interface ReplayCoverSnapshot {
  id: string;
  type: CoverType;
  x: number;
  z: number;
  width: number;
  depth: number;
}

export interface ReplayOpponentSample {
  id: string;
  name: string;
  x: number;
  z: number;
  yaw: number;
  alive: boolean;
  isBot: boolean;
  burning: boolean;
  characterId: CharacterId;
}

export interface ReplayFrame {
  /** Match elapsed time in seconds */
  t: number;
  player: {
    x: number;
    z: number;
    yaw: number;
    hp: number;
    maxHp: number;
    alive: boolean;
    ultActive: boolean;
    burning: boolean;
  };
  opponents: ReplayOpponentSample[];
}

export type ReplayEventKind =
  | 'fire'
  | 'flame'
  | 'bot_fire'
  | 'elim'
  | 'dash'
  | 'ultimate'
  | 'cover_break'
  | 'burn_ignite'
  | 'player_down';

export interface ReplayActionEvent {
  t: number;
  kind: ReplayEventKind;
  x: number;
  z: number;
  tx?: number;
  tz?: number;
  coverId?: string;
  label?: string;
}

export interface MatchReplayData {
  durationSec: number;
  arenaHalfSize: number;
  initialCovers: ReplayCoverSnapshot[];
  frames: ReplayFrame[];
  events: ReplayActionEvent[];
}

export const LAST_REPLAY_STORAGE_KEY = 'vectra_last_replay_v1';

export function saveLastReplay(replay: MatchReplayData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_REPLAY_STORAGE_KEY, JSON.stringify(replay));
  } catch {
    // Ignore quota limits on long matches
  }
}

export function loadLastReplay(): MatchReplayData | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LAST_REPLAY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.frames)) return null;
    return parsed as MatchReplayData;
  } catch {
    return null;
  }
}

function lerpAngle(a: number, b: number, alpha: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * alpha;
}

/**
 * Smoothly interpolates player and opponent positions at any playback timestamp `t`
 * from the stored 10Hz telemetry frames.
 */
export function sampleReplayFrameAtTime(
  replay: MatchReplayData,
  t: number
): ReplayFrame | null {
  const frames = replay.frames;
  if (frames.length === 0) return null;
  if (frames.length === 1 || t <= frames[0].t) return frames[0];
  const last = frames[frames.length - 1];
  if (t >= last.t) return last;

  // Binary search for bracketing frames
  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= t) lo = mid;
    else hi = mid;
  }

  const fA = frames[lo];
  const fB = frames[hi];
  const span = Math.max(0.0001, fB.t - fA.t);
  const alpha = Math.max(0, Math.min(1, (t - fA.t) / span));

  const mapB = new Map(fB.opponents.map((o) => [o.id, o]));
  const interpolatedOpponents: ReplayOpponentSample[] = fA.opponents.map((oA) => {
    const oB = mapB.get(oA.id);
    if (!oB || !oA.alive || !oB.alive) {
      return alpha < 0.5 ? oA : (oB || oA);
    }
    const dist = Math.hypot(oB.x - oA.x, oB.z - oA.z);
    // Avoid interpolating across a respawn teleport
    if (dist > 8) return alpha < 0.5 ? oA : oB;
    return {
      ...oA,
      x: oA.x + (oB.x - oA.x) * alpha,
      z: oA.z + (oB.z - oA.z) * alpha,
      yaw: lerpAngle(oA.yaw, oB.yaw, alpha),
      burning: alpha < 0.5 ? oA.burning : oB.burning,
    };
  });

  const pDist = Math.hypot(fB.player.x - fA.player.x, fB.player.z - fA.player.z);
  const player =
    pDist > 8
      ? alpha < 0.5
        ? fA.player
        : fB.player
      : {
          ...fA.player,
          x: fA.player.x + (fB.player.x - fA.player.x) * alpha,
          z: fA.player.z + (fB.player.z - fA.player.z) * alpha,
          yaw: lerpAngle(fA.player.yaw, fB.player.yaw, alpha),
          hp: Math.round(fA.player.hp + (fB.player.hp - fA.player.hp) * alpha),
          alive: alpha < 0.5 ? fA.player.alive : fB.player.alive,
          ultActive: alpha < 0.5 ? fA.player.ultActive : fB.player.ultActive,
          burning: alpha < 0.5 ? fA.player.burning : fB.player.burning,
        };

  return {
    t,
    player,
    opponents: interpolatedOpponents,
  };
}
