import React, { useRef, useState } from 'react';

interface VirtualJoystickProps {
  label: string;
  sublabel?: string;
  accent: 'amber' | 'sky';
  size?: number;
  knobSize?: number;
  onChange: (x: number, y: number) => void;
  ariaLabel: string;
  testId?: string;
}

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({
  label,
  sublabel,
  accent,
  size = 116,
  knobSize = 48,
  onChange,
  ariaLabel,
  testId,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  const maxRadius = (size - knobSize) * 0.5;
  const deadzone = 0.08;

  const updateFromClientPos = (clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const centerX = rect.left + rect.width * 0.5;
    const centerY = rect.top + rect.height * 0.5;

    let dx = clientX - centerX;
    let dy = clientY - centerY;
    const dist = Math.hypot(dx, dy);

    if (dist > maxRadius && dist > 0) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }

    setKnobOffset({ x: dx, y: dy });

    const normX = maxRadius > 0 ? dx / maxRadius : 0;
    const normY = maxRadius > 0 ? -dy / maxRadius : 0; // +1 = UP, -1 = DOWN
    const mag = Math.hypot(normX, normY);

    if (mag < deadzone) {
      onChange(0, 0);
    } else {
      const scaledMag = Math.min(1, (mag - deadzone) / (1 - deadzone));
      onChange((normX / mag) * scaledMag, (normY / mag) * scaledMag);
    }
  };

  const resetStick = () => {
    activePointerId.current = null;
    setActive(false);
    setKnobOffset({ x: 0, y: 0 });
    onChange(0, 0);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (activePointerId.current !== null) return;
    activePointerId.current = e.pointerId;
    setActive(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture is unsupported
    }
    updateFromClientPos(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (activePointerId.current !== e.pointerId) return;
    updateFromClientPos(e.clientX, e.clientY);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (activePointerId.current !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    resetStick();
  };

  const ringBorder =
    accent === 'amber'
      ? active
        ? 'border-amber-400'
        : 'border-slate-500/80'
      : active
        ? 'border-sky-400'
        : 'border-slate-500/80';

  const knobColors =
    accent === 'amber'
      ? 'bg-amber-500/90 border-amber-200 text-slate-950'
      : 'bg-sky-400/90 border-sky-100 text-slate-950';

  const chevronColor = accent === 'amber' ? 'text-amber-300/70' : 'text-sky-300/70';

  return (
    <div
      ref={containerRef}
      role="slider"
      aria-label={ariaLabel}
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={Math.round(Math.hypot(knobOffset.x, knobOffset.y))}
      data-testid={testId}
      className={`relative rounded-full border-2 flex items-center justify-center pointer-events-auto touch-none select-none shadow-2xl transition-colors ${ringBorder}`}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        backgroundColor: active ? 'rgba(15, 23, 42, 0.84)' : 'rgba(9, 13, 22, 0.72)',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={handlePointerEnd}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Inner Guide Crosshair Ring */}
      <div
        className="absolute rounded-full border border-slate-600/50 pointer-events-none"
        style={{ width: `${size * 0.56}px`, height: `${size * 0.56}px` }}
      />

      {/* Directional Micro-Chevrons (Up / Down / Left / Right) */}
      <span
        aria-hidden="true"
        className={`absolute top-1.5 left-1/2 -translate-x-1/2 text-[9px] leading-none pointer-events-none ${chevronColor}`}
      >
        ▲
      </span>
      <span
        aria-hidden="true"
        className={`absolute bottom-1.5 left-1/2 -translate-x-1/2 text-[9px] leading-none pointer-events-none ${chevronColor}`}
      >
        ▼
      </span>
      <span
        aria-hidden="true"
        className={`absolute left-1.5 top-1/2 -translate-y-1/2 text-[9px] leading-none pointer-events-none ${chevronColor}`}
      >
        ◄
      </span>
      <span
        aria-hidden="true"
        className={`absolute right-1.5 top-1/2 -translate-y-1/2 text-[9px] leading-none pointer-events-none ${chevronColor}`}
      >
        ►
      </span>

      {/* Movable Analog Thumb Puck */}
      <div
        className={`rounded-full border-2 flex flex-col items-center justify-center shadow-lg pointer-events-none ${knobColors}`}
        style={{
          width: `${knobSize}px`,
          height: `${knobSize}px`,
          transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
        }}
      >
        <span className="text-[10px] font-display font-bold uppercase tracking-wider leading-none">
          {label}
        </span>
        {sublabel && (
          <span className="text-[8px] font-mono-tabular font-bold uppercase leading-none mt-0.5 opacity-80">
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
};
