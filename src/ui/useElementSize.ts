import { useLayoutEffect, useRef, useState } from 'react';

/** Tracks an element's content box size with ResizeObserver. */
export function useElementSize<T extends HTMLElement>(fallbackWidth = 600, fallbackHeight = 200) {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: fallbackWidth, height: fallbackHeight });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setSize({ width: el.clientWidth, height: el.clientHeight });
    const ro = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}
