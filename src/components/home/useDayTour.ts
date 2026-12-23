'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const BACK_MS = 420;
const PLAY_MS = 620; // per hour

/**
 * Moving through the next hours on the weather banner: `pos` is hours from
 * now. Dragging follows the pointer and glides back to now when let go (or
 * when the slider loses the keyboard focus); an hour picked from the list
 * stays until "Agora"; playing goes through them all and comes back.
 */
export function useDayTour(max: number) {
  const [pos, setPos] = useState(0);
  const [playing, setPlaying] = useState(false);
  const cur = useRef(0);
  const timer = useRef<number>(0);
  const back = useRef(false);
  const off = useRef<(() => void) | null>(null);

  const put = useCallback((v: number) => {
    cur.current = v;
    setPos(v);
  }, []);
  const halt = useCallback(() => {
    cancelAnimationFrame(timer.current);
    back.current = false;
    setPlaying(false);
  }, []);
  const home = useCallback(() => {
    halt();
    const from = cur.current;
    if (from < 0.02 || matchMedia('(prefers-reduced-motion: reduce)').matches) return put(0);
    back.current = true;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / BACK_MS);
      put(k >= 1 ? 0 : from * Math.pow(1 - k, 3));
      if (k < 1) timer.current = requestAnimationFrame(step);
      else back.current = false;
    };
    timer.current = requestAnimationFrame(step);
  }, [halt, put]);
  useEffect(
    () => () => {
      cancelAnimationFrame(timer.current);
      off.current?.();
    },
    [],
  );

  const toggle = () => {
    if (playing) return home();
    halt();
    setPlaying(true);
    const from = cur.current > max - 0.5 ? 0 : cur.current;
    const t0 = performance.now();
    const step = (now: number) => {
      const v = from + (now - t0) / PLAY_MS;
      if (v >= max) return home();
      put(v);
      timer.current = requestAnimationFrame(step);
    };
    timer.current = requestAnimationFrame(step);
  };

  return {
    pos,
    playing,
    toggle,
    go: (i: number) => {
      halt();
      put(i);
    },
    range: {
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        if (back.current) return;
        if (playing) halt();
        put(Number(e.target.value));
      },
      onPointerDown: () => {
        halt();
        off.current?.();
        const up = () => {
          off.current?.();
          home();
        };
        const evs = ['pointerup', 'pointercancel', 'touchend'];
        evs.forEach((n) => window.addEventListener(n, up));
        off.current = () => {
          evs.forEach((n) => window.removeEventListener(n, up));
          off.current = null;
        };
      },
      onBlur: () => {
        if (!playing && cur.current > 0) home();
      },
    },
  };
}
