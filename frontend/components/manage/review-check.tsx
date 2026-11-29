'use client';

import { useSyncExternalStore } from 'react';

const CHANGE_EVENT = 'cs361:review-checked';

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/**
 * The reviewer's own "checked" tick on one line of a sheet, to keep track of which lines they
 * have gone through. It is a note for this browser only (localStorage): nothing is sent, nobody
 * else sees it, and clearing the browser data clears it.
 */
export function ReviewCheck({ sheetId, entryId }: { sheetId: string; entryId: string }) {
  const key = `cs361:review-checked:${sheetId}:${entryId}`;
  const checked = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(key) === '1',
    () => false,
  );

  function toggle(next: boolean) {
    if (next) window.localStorage.setItem(key, '1');
    else window.localStorage.removeItem(key);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }

  return (
    <label className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 text-sm text-ink-muted select-none has-[:checked]:text-ink">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => toggle(event.target.checked)}
        className="h-4 w-4 accent-brand"
      />
      ตรวจแล้ว
    </label>
  );
}
