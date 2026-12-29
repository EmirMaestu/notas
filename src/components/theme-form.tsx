'use client';

import { useState, useTransition } from 'react';
import { setThemeAction } from '@/app/theme-actions';
import type { ThemePreference } from '@/lib/theme';
import { Segmented } from './segmented';

/** Sistema / Claro / Oscuro. Se aplica al instante y se guarda en una cookie para el próximo render del servidor. */
export function ThemeForm({ current }: { current: ThemePreference }) {
  const [value, setValue] = useState(current);
  const [, startTransition] = useTransition();

  function choose(next: ThemePreference) {
    setValue(next);
    document.documentElement.dataset.theme = next === 'system' ? 'auto' : next;
    startTransition(async () => { await setThemeAction(next); });
  }

  return (
    <Segmented
      label="Tema" value={value} onChange={(k) => choose(k as ThemePreference)}
      items={[{ key: 'system', label: 'Sistema' }, { key: 'light', label: 'Claro' }, { key: 'dark', label: 'Oscuro' }]}
    />
  );
}
