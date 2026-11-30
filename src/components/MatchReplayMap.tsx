import React, { useEffect, useRef, useState } from 'react';
import { MatchReplayData, sampleReplayFrameAtTime } from '../game/replay';

interface MatchReplayMapProps {
  replay: MatchReplayData;
}

const SPEEDS = [0.5, 1, 2, 4] as const;

export const MatchReplayMap: React.FC<MatchReplayMapProps> = ({ replay }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<number>(1);
  const [showFullTrail, setShowFullTrail] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);

  const duration = Math.max(0.5, replay.durationSec || 0.5);

  // Playback timer loop
  useEffect(() => {
    if (!playing) return;
    let rafId = 0;
    let last = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) * 0.001);
      last = now;
      setCurrentTime((prev) => {
        const next = prev + dt * speed;
        if (next >= duration) {
          return 0; // loop smoothly for study
        }
        return next;
      });
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [playing, speed, duration]);

  // Draw top-down minimap visualization
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssSize = 276;
    if (canvas.width !== cssSize * dpr || canvas.height !== cssSize * dpr) {
      canvas.width = cssSize * dpr;
      canvas.height = cssSize * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    const pad = 16;
    const mapSize = cssSize - pad * 2;
    const half = replay.arenaHalfSize || 26;
    const toX = (wx: number) => pad + ((wx + half) / (half * 2)) * mapSize;
    const toY = (wz: number) => pad + ((wz + half) / (half * 2)) * mapSize;
    const scaleLen = (w: number) => (w / (half * 2)) * mapSize;

    // 1. Dark tactical slate floor & arena border
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, cssSize, cssSize);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.11)';
    ctx.lineWidth = 1;
    const gridSteps = 8;
    for (let i = 0; i <= gridSteps; i++) {
      const p = pad + (i / gridSteps) * mapSize;
      ctx.beginPath();
      ctx.moveTo(p, pad);
      ctx.lineTo(p, pad + mapSize);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pad, p);
      ctx.lineTo(pad + mapSize, p);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pad, pad, mapSize, mapSize);

    // 2. Destructible Cover (hide covers shattered before currentTime)
    const brokenCoverIds = new Set<string>();
    for (const ev of replay.events) {
      if (ev.kind === 'cover_break' && ev.coverId && ev.t <= currentTime) {
        brokenCoverIds.add(ev.coverId);
      }
    }

    for (const cov of replay.initialCovers) {
      const cx = toX(cov.x);
      const cy = toY(cov.z);
      const cw = Math.max(4, scaleLen(cov.width));
      const ch = Math.max(4, scaleLen(cov.depth));
      const destroyed = brokenCoverIds.has(cov.id);

      if (destroyed) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
        ctx.setLineDash([2, 2]);
        ctx.strokeRect(cx - cw / 2, cy - ch / 2, cw, ch);
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle =
          cov.type === 'crate'
            ? 'rgba(245, 158, 11, 0.55)'
            : cov.type === 'pillar'
              ? 'rgba(56, 189, 248, 0.5)'
              : 'rgba(100, 116, 139, 0.65)';
        ctx.fillRect(cx - cw / 2, cy - ch / 2, cw, ch);
      }
    }

    // 3. Movement Flow Trails (Player & Opponents)
    const frames = replay.frames;
    if (frames.length > 1) {
      // Opponent faint movement trails
      const opPaths = new Map<string, Array<{ x: number; z: number; isBot: boolean }>>();
      for (const f of frames) {
        if (!showFullTrail && f.t < currentTime - 3.5) continue;
        if (f.t > currentTime) break;
        for (const op of f.opponents) {
          if (!op.alive) continue;
          let arr = opPaths.get(op.id);
          if (!arr) {
            arr = [];
            opPaths.set(op.id, arr);
          }
          arr.push({ x: op.x, z: op.z, isBot: op.isBot });
        }
      }

      for (const pts of opPaths.values()) {
        if (pts.length < 2) continue;
        ctx.beginPath();
        ctx.strokeStyle = pts[0].isBot
          ? 'rgba(244, 63, 94, 0.3)'
          : 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = 1.4;
        for (let i = 0; i < pts.length; i++) {
          const px = toX(pts[i].x);
          const py = toY(pts[i].z);
          if (i === 0) ctx.moveTo(px, py);
          else {
            const dist = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
            if (dist > 8) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
        }
        ctx.stroke();
      }

      // Player bright movement flow ribbon
      ctx.beginPath();
      let started = false;
      let prevX = 0;
      let prevZ = 0;
      for (const f of frames) {
        if (!showFullTrail && f.t < currentTime - 4.5) continue;
        if (f.t > currentTime) break;
        const px = toX(f.player.x);
        const py = toY(f.player.z);
        if (!started || Math.hypot(f.player.x - prevX, f.player.z - prevZ) > 8) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
        prevX = f.player.x;
        prevZ = f.player.z;
      }
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.82)';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }

    // 4. Action Flow Events (Shots, Flame Cones, Dashes, Ultimates, Cover Breaks, Eliminations)
    for (const ev of replay.events) {
      const age = currentTime - ev.t;
      if (age < 0) continue;

      const sx = toX(ev.x);
      const sy = toY(ev.z);

      if ((ev.kind === 'fire' || ev.kind === 'flame' || ev.kind === 'bot_fire') && age <= 0.32) {
        const alpha = 1 - age / 0.32;
        if (typeof ev.tx === 'number' && typeof ev.tz === 'number') {
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(toX(ev.tx), toY(ev.tz));
          if (ev.kind === 'flame') {
            ctx.strokeStyle = `rgba(249, 115, 22, ${alpha * 0.95})`;
            ctx.lineWidth = 4.5;
          } else if (ev.kind === 'fire') {
            ctx.strokeStyle = `rgba(251, 191, 36, ${alpha * 0.9})`;
            ctx.lineWidth = 1.6;
          } else {
            ctx.strokeStyle = `rgba(244, 63, 94, ${alpha * 0.75})`;
            ctx.lineWidth = 1.3;
          }
          ctx.stroke();
        }
      } else if (ev.kind === 'dash' && age <= 0.6) {
        const alpha = 1 - age / 0.6;
        ctx.beginPath();
        ctx.arc(sx, sy, 4 + age * 14, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(56, 189, 248, ${alpha * 0.75})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (ev.kind === 'ultimate' && age <= 1.1) {
        const alpha = 1 - age / 1.1;
        ctx.beginPath();
        ctx.arc(sx, sy, 6 + age * 46, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(245, 158, 11, ${alpha * 0.9})`;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      } else if (ev.kind === 'cover_break' && age <= 0.9) {
        const alpha = 1 - age / 0.9;
        ctx.beginPath();
        ctx.arc(sx, sy, 3 + age * 18, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(251, 146, 60, ${alpha * 0.85})`;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      } else if (ev.kind === 'elim' && age <= 2.4) {
        const alpha = Math.max(0.35, 1 - age / 2.4);
        ctx.strokeStyle = `rgba(245, 158, 11, ${alpha})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx - 5, sy - 5);
        ctx.lineTo(sx + 5, sy + 5);
        ctx.moveTo(sx + 5, sy - 5);
        ctx.lineTo(sx - 5, sy + 5);
        ctx.stroke();
      } else if (ev.kind === 'player_down' && age <= 3.0) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(sx, sy, 8, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 5. Current Interpolated Frame: Player + Vision Cone + Opponents
    const frame = sampleReplayFrameAtTime(replay, currentTime);
    if (frame) {
      // Opponents
      for (const op of frame.opponents) {
        if (!op.alive) continue;
        const ox = toX(op.x);
        const oy = toY(op.z);

        // Burning ring around ignited enemy
        if (op.burning) {
          ctx.beginPath();
          ctx.arc(ox, oy, 7.5, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(249, 115, 22, 0.95)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        ctx.fillStyle = op.isBot ? '#f43f5e' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(ox, oy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Local player vision cone + directional chevron
      const px = toX(frame.player.x);
      const py = toY(frame.player.z);
      // Forward vector in world XZ is (-sin(yaw), -cos(yaw))
      const fx = -Math.sin(frame.player.yaw);
      const fz = -Math.cos(frame.player.yaw);
      const angle = Math.atan2(fz, fx);

      // FOV cone
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.arc(px, py, 24, angle - 0.42, angle + 0.42);
      ctx.closePath();
      ctx.fillStyle = frame.player.ultActive
        ? 'rgba(56, 189, 248, 0.28)'
        : 'rgba(245, 158, 11, 0.2)';
      ctx.fill();

      // Player triangle marker
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);
      ctx.fillStyle = frame.player.alive ? '#fbbf24' : '#ef4444';
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(7, 0);
      ctx.lineTo(-5, -5);
      ctx.lineTo(-2.5, 0);
      ctx.lineTo(-5, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }, [replay, currentTime, showFullTrail]);

  // Recent event caption at playback cursor
  const activeEvent = [...replay.events]
    .reverse()
    .find(
      (ev) =>
        ev.t <= currentTime &&
        currentTime - ev.t <= 2.2 &&
        ev.kind !== 'fire' &&
        ev.kind !== 'bot_fire' &&
        ev.kind !== 'flame'
    );

  const elimCount = replay.events.filter((e) => e.kind === 'elim').length;
  const shotCount = replay.events.filter(
    (e) => e.kind === 'fire' || e.kind === 'flame'
  ).length;

  return (
    <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-display font-bold uppercase tracking-wider text-slate-100">
            Tactical Match Replay
          </div>
          <div className="text-[11px] text-slate-400">
            {replay.frames.length} samples · {shotCount} bursts · {elimCount} elims
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowFullTrail((v) => !v)}
          className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
            showFullTrail
              ? 'bg-amber-500/20 border-amber-400 text-amber-300'
              : 'bg-slate-950 border-slate-700 text-slate-400'
          }`}
        >
          {showFullTrail ? 'Full Path' : 'Live Trail'}
        </button>
      </div>

      {/* Top-Down Canvas + Legend */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative shrink-0 rounded-lg overflow-hidden border border-slate-700/80 shadow-inner">
          <canvas
            ref={canvasRef}
            width={276}
            height={276}
            className="w-[244px] h-[244px] sm:w-[276px] sm:h-[276px] block"
          />
          {activeEvent?.label && (
            <div className="absolute bottom-1.5 left-1.5 right-1.5 px-2 py-1 rounded bg-slate-950/90 border border-slate-700/80 text-[10px] font-mono-tabular text-amber-300 truncate text-center">
              {activeEvent.label}
            </div>
          )}
        </div>

        {/* Playback Controls & Legend */}
        <div className="flex-1 w-full space-y-2.5">
          {/* Play / Pause & Speed */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="btn-replay-toggle"
              onClick={() => setPlaying((p) => !p)}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs uppercase tracking-wider cursor-pointer whitespace-nowrap"
            >
              {playing ? 'Pause' : 'Play'}
            </button>

            <div className="flex items-center gap-1 ml-auto">
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSpeed(s)}
                  className={`px-2 py-1 rounded-md text-[11px] font-mono-tabular font-semibold border cursor-pointer ${
                    speed === s
                      ? 'bg-sky-400 text-slate-950 border-sky-300'
                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Scrubber with Event Tick Markers */}
          <div className="space-y-1">
            <div className="relative h-5 flex items-center">
              <div className="absolute inset-x-0 h-1.5 rounded-full bg-slate-950 border border-slate-800 overflow-hidden pointer-events-none">
                <div
                  className="h-full bg-amber-400/80"
                  style={{ width: `${Math.min(100, (currentTime / duration) * 100)}%` }}
                />
              </div>

              {/* Event Ticks */}
              {replay.events.map((ev, idx) => {
                if (
                  ev.kind !== 'elim' &&
                  ev.kind !== 'ultimate' &&
                  ev.kind !== 'cover_break' &&
                  ev.kind !== 'player_down'
                ) {
                  return null;
                }
                const pct = Math.min(100, Math.max(0, (ev.t / duration) * 100));
                const tickColor =
                  ev.kind === 'elim'
                    ? 'bg-amber-400'
                    : ev.kind === 'ultimate'
                      ? 'bg-sky-400'
                      : ev.kind === 'player_down'
                        ? 'bg-rose-500'
                        : 'bg-orange-400';
                return (
                  <span
                    key={`${ev.kind}-${idx}`}
                    aria-hidden="true"
                    className={`absolute w-1 h-2.5 rounded-xs pointer-events-none ${tickColor}`}
                    style={{ left: `calc(${pct}% - 2px)` }}
                  />
                );
              })}

              <input
                type="range"
                aria-label="Replay timeline scrubber"
                min={0}
                max={duration}
                step={0.05}
                value={Math.min(duration, currentTime)}
                onChange={(e) => {
                  setPlaying(false);
                  setCurrentTime(Number(e.target.value));
                }}
                className="relative z-10 w-full accent-amber-400 opacity-90 cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-400">
              <span>{currentTime.toFixed(1)}s</span>
              <span>{duration.toFixed(1)}s</span>
            </div>
          </div>

          {/* Clean Unboxed Color Key */}
          <div className="grid grid-cols-2 gap-y-1 gap-x-2 text-[11px] text-slate-300 pt-1 border-t border-slate-800/80">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-400 shrink-0" />
              <span>You &amp; Path</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
              <span>Opponents</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-orange-500 shrink-0" />
              <span>Flame / Burn</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-sky-400 shrink-0" />
              <span>Dash / Pillar</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
