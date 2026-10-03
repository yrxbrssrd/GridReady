export type Step = 1 | 2 | 3;

interface StepperProps {
  step: Step;
  canReview: boolean;
  canFix: boolean;
  onStep(step: Step): void;
}

const STEPS: { n: Step; label: string }[] = [
  { n: 1, label: 'Place' },
  { n: 2, label: 'Review' },
  { n: 3, label: 'Fix' },
];

/** Progress through the task, not a gate: every reachable step stays clickable. */
export function Stepper({ step, canReview, canFix, onStep }: StepperProps) {
  return (
    <ol className="stepper" aria-label="Progress">
      {STEPS.map((s) => {
        const enabled = s.n === 1 || (s.n === 2 && canReview) || (s.n === 3 && canFix);
        const state = s.n < step ? 'is-done' : s.n === step ? 'is-current' : '';
        return (
          <li key={s.n}>
            <button className={`stepper-step ${state}`} disabled={!enabled} onClick={() => onStep(s.n)} aria-current={s.n === step ? 'step' : undefined}>
              <span className="stepper-n mono">{s.n}</span>
              {s.label}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
