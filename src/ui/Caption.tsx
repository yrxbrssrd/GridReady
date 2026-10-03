import { useEffect, useState } from 'react';

export interface CaptionProps {
  /** Empty string hides the caption. */
  text: string;
  className?: string;
}

/** Burned-in style caption for the muted demo video. Keeps the last text on screen while it fades out. */
export function Caption({ text, className }: CaptionProps) {
  const [shown, setShown] = useState(text);
  useEffect(() => {
    if (text) setShown(text);
  }, [text]);
  return (
    <div className={`gr-caption ${text ? 'is-visible' : ''} ${className ?? ''}`} aria-live="polite" aria-hidden={!text}>
      <span key={shown} className="gr-caption__text">{shown}</span>
    </div>
  );
}
