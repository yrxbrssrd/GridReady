import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

const ExpandedContext = createContext(false);

/** True inside a dock that is currently expanded to fill the workspace. */
export function useDockExpanded(): boolean {
  return useContext(ExpandedContext);
}

interface DockProps {
  title: string;
  /** Right side of the header bar (counts, small actions). */
  aside?: ReactNode;
  className?: string;
  /** Show the expand button. Default true. */
  expandable?: boolean;
  children: ReactNode;
}

function ExpandIcon({ expanded }: { expanded: boolean }) {
  return (
    <svg width="11" height="11" viewBox="0 0 11 11" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true">
      {expanded ? <path d="M4 1v3H1M7 1v3h3M4 10V7H1M7 10V7h3" /> : <path d="M1 4V1h3M10 4V1H7M1 7v3h3M10 7v3H7" />}
    </svg>
  );
}

/** A fixed panel region with an IDE-style header bar. The expand button fills the workspace; Esc restores it. */
export function Dock({ title, aside, className, expandable = true, children }: DockProps) {
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setExpanded(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  return (
    <section className={`dock ${className ?? ''} ${expanded ? 'dock--expanded' : ''}`}>
      <header className="dock-head">
        <span className="dock-title">{title}</span>
        <span className="dock-aside">
          {aside}
          {expandable && (
            <button
              className="dock-expand"
              onClick={() => setExpanded(!expanded)}
              title={expanded ? 'Restore (Esc)' : 'Expand'}
              aria-label={expanded ? `Restore ${title}` : `Expand ${title}`}
              aria-pressed={expanded}
            >
              <ExpandIcon expanded={expanded} />
            </button>
          )}
        </span>
      </header>
      <ExpandedContext.Provider value={expanded}>
        <div className="dock-body">{children}</div>
      </ExpandedContext.Provider>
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
