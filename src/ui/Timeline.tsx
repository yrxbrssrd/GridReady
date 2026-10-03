import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { STEPS_PER_DAY } from '../types/grid';
import { stepToTime } from './format';
import { IconPause, IconPlay } from './icons';
import { MiniDemandChart } from './UtilizationChart';

export interface TimelineProps {
  step: number;
  playing: boolean;
  onStepChange(step: number): void;
  onTogglePlay(): void;
  /** Total demand per step, drawn as a sparkline behind the scrubber. */
  demand?: number[];
  /** Violation count per step. Steps with a count above 0 get a red tick. */
  violationsByStep?: number[];
  /** Label above the clock, e.g. "Summer peak day". */
  dayLabel?: string;
  /** Listen for space and arrow keys on the window. Default true. */
  keyboard?: boolean;
  className?: string;
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

export function Timeline({
  step,
  playing,
  onStepChange,
  onTogglePlay,
  demand,
  violationsByStep,
  dayLabel,
  keyboard = true,
  className,
}: TimelineProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const handlers = useRef({ step, onStepChange, onTogglePlay });
  handlers.current = { step, onStepChange, onTogglePlay };

  useEffect(() => {
    if (!keyboard) return;
    const onKey = (e: KeyboardEvent) => {
      if (isEditable(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const h = handlers.current;
      if (e.key === ' ') {
        e.preventDefault();
        h.onTogglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        h.onStepChange(Math.max(0, h.step - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        h.onStepChange(Math.min(STEPS_PER_DAY - 1, h.step + 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [keyboard]);

  const stepAt = (clientX: number) => {
    const rect = trackRef.current!.getBoundingClientRect();
    const t = (clientX - rect.left) / rect.width;
    return Math.max(0, Math.min(STEPS_PER_DAY - 1, Math.floor(t * STEPS_PER_DAY)));
  };
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    onStepChange(stepAt(e.clientX));
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      const s = stepAt(e.clientX);
      if (s !== step) onStepChange(s);
    }
  };

  const pos = ((step + 0.5) / STEPS_PER_DAY) * 100;

  return (
    <div className={`gr-timeline ${className ?? ''}`}>
      <button
        type="button"
        className="gr-timeline__play"
        onClick={onTogglePlay}
        aria-label={playing ? 'Pause' : 'Play'}
        title={keyboard ? 'Space' : undefined}
      >
        {playing ? <IconPause size={20} /> : <IconPlay size={20} />}
      </button>
      <div className="gr-timeline__clock">
        {dayLabel && <div className="gr-timeline__day">{dayLabel}</div>}
        <div className="gr-timeline__time">{stepToTime(step)}</div>
      </div>
      <div className="gr-timeline__scrub">
        <div
          ref={trackRef}
          className="gr-timeline__track"
          role="slider"
          tabIndex={-1}
          aria-label="Time of day"
          aria-valuemin={0}
          aria-valuemax={STEPS_PER_DAY - 1}
          aria-valuenow={step}
          aria-valuetext={stepToTime(step)}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
        >
          {demand && <MiniDemandChart demand={demand} height={44} className="gr-timeline__spark" />}
          {violationsByStep?.map((n, i) =>
            n > 0 ? (
              <span
                key={i}
                className="gr-timeline__tick"
                style={{ left: `${(i / STEPS_PER_DAY) * 100}%`, width: `${100 / STEPS_PER_DAY}%` }}
              />
            ) : null,
          )}
          <div className="gr-timeline__progress" style={{ width: `${pos}%` }} />
          <div className="gr-timeline__thumb" style={{ left: `${pos}%` }} />
        </div>
        <div className="gr-timeline__hours">
          {[0, 6, 12, 18, 24].map((h) => (
            <span key={h}>{stepToTime(h * 2)}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
