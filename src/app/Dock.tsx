import type { ReactNode } from 'react';

interface DockProps {
  title: string;
  /** Right side of the header bar (counts, small actions). */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** A fixed panel region with an IDE-style header bar. */
export function Dock({ title, aside, className, children }: DockProps) {
  return (
    <section className={`dock ${className ?? ''}`}>
      <header className="dock-head">
        <span className="dock-title">{title}</span>
        {aside && <span className="dock-aside">{aside}</span>}
      </header>
      <div className="dock-body">{children}</div>
    </section>
  );
}

/** A titled group inside a dock. */
export function DockSection({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="dock-section">
      <div className="dock-section-head">
        <span>{title}</span>
        {aside}
      </div>
      {children}
    </div>
  );
}

interface TabsProps<T extends string> {
  tabs: { id: T; label: string; badge?: number }[];
  active: T;
  onChange(id: T): void;
  right?: ReactNode;
}

export function Tabs<T extends string>({ tabs, active, onChange, right }: TabsProps<T>) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={t.id === active} className={t.id === active ? 'is-on' : ''} onClick={() => onChange(t.id)}>
          {t.label}
          {t.badge ? <span className="tabs-badge">{t.badge}</span> : null}
        </button>
      ))}
      {right && <span className="tabs-right">{right}</span>}
    </div>
  );
}
