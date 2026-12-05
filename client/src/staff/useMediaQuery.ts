import { useSyncExternalStore } from 'react';

/** True while the media query matches; follows window resizes. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** List and task side by side: wide enough for both columns next to the sidebar. */
export const SPLIT_QUERY = '(min-width: 1100px)';
export const PHONE_QUERY = '(max-width: 760px)';
