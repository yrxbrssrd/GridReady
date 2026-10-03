import type { ReactNode } from 'react';
import type { RecommendationKind } from '../types/grid';

interface IconProps {
  size?: number;
  className?: string;
}

function svg(children: ReactNode, { size = 16, className }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const IconCheck = (p: IconProps) => svg(<path d="M5 12.5l4.5 4.5L19 7.5" />, p);
export const IconX = (p: IconProps) => svg(<path d="M6 6l12 12M18 6L6 18" />, p);
export const IconAlert = (p: IconProps) =>
  svg(<><path d="M12 3.5L2.5 20h19L12 3.5z" /><path d="M12 10v4.5M12 17.5v.01" /></>, p);
export const IconPlay = (p: IconProps) => svg(<path d="M8 5.5v13l10.5-6.5L8 5.5z" fill="currentColor" stroke="none" />, p);
export const IconPause = (p: IconProps) =>
  svg(<><rect x="6.5" y="5" width="3.8" height="14" rx="1" fill="currentColor" stroke="none" /><rect x="13.7" y="5" width="3.8" height="14" rx="1" fill="currentColor" stroke="none" /></>, p);
export const IconTrash = (p: IconProps) =>
  svg(<><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9L17.5 7" /></>, p);
export const IconPin = (p: IconProps) =>
  svg(<><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0113 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></>, p);
export const IconArrowRight = (p: IconProps) => svg(<path d="M5 12h13M13 6.5l5.5 5.5-5.5 5.5" />, p);
export const IconReset = (p: IconProps) => svg(<><path d="M4.5 12a7.5 7.5 0 102.2-5.3" /><path d="M4.5 4.5v4h4" /></>, p);
export const IconBolt = (p: IconProps) => svg(<path d="M13 2.5L4.5 13.5H11l-1 8 8.5-11H12l1-8z" />, p);

const KIND_ICONS: Record<RecommendationKind, (p: IconProps) => ReactNode> = {
  // Load moving from one substation to its neighbour.
  transfer_load: (p) => svg(<><rect x="2.5" y="8" width="6" height="8" rx="1" /><rect x="15.5" y="8" width="6" height="8" rx="1" /><path d="M9.5 12h5M12.5 9.5l2.5 2.5-2.5 2.5" /></>, p),
  // Transformer: two coupled coils.
  upgrade_substation: (p) => svg(<><circle cx="9" cy="12" r="5" /><circle cx="15" cy="12" r="5" /></>, p),
  // Thicker conductor between two towers.
  reinforce_line: (p) =>
    svg(<><path d="M3 17l3-11 3 11M15 17l3-11 3 11" /><path d="M5 10.5h16M4.5 12.5c5 2.5 10 2.5 15 0" /></>, p),
  new_line: (p) => svg(<><circle cx="5" cy="17" r="2.2" /><circle cx="19" cy="7" r="2.2" /><path d="M7 15.5l10-7" strokeDasharray="2.5 2.5" /></>, p),
  connect_elsewhere: (p) => svg(<><path d="M4 7h11l-3-3M20 17H9l3 3" /></>, p),
  phase_load: (p) => svg(<><rect x="3.5" y="14" width="4" height="6" rx="1" /><rect x="10" y="10" width="4" height="10" rx="1" /><rect x="16.5" y="5" width="4" height="15" rx="1" /></>, p),
  onsite_storage: (p) => svg(<><rect x="3" y="7" width="16" height="10" rx="2" /><path d="M21.5 10.5v3M7 12h4M9 10v4" /></>, p),
};

export function KindIcon({ kind, ...p }: IconProps & { kind: RecommendationKind }) {
  return <>{KIND_ICONS[kind](p)}</>;
}
