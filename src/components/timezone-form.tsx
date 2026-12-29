'use client';

import { useState, useTransition } from 'react';
import { updateTimezoneAction } from '@/app/app/actions';
import { SaveStatus, SettingRow } from './setting-row';
import { selectField } from './ui';

/** `zones` se calcula en el servidor para evitar diferencias de hidratación entre ICU del servidor y del navegador. */
export function TimezoneForm({ current, zones }: { current: string; zones: string[] }) {
  const [value, setValue] = useState(current);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function change(next: string) {
    const previous = value;
    setValue(next);
    setMessage(null);
    startTransition(async () => {
      const result = await updateTimezoneAction(next);
      if (result.ok) {
        setMessage({ ok: true, text: 'Guardado' });
      } else {
        setValue(previous);
        setMessage({ ok: false, text: result.error });
      }
    });
  }

  return (
    <div>
      <SettingRow label="Zona horaria" hint="Define cuándo empieza y termina tu día.">
        <select value={value} onChange={(e) => change(e.target.value)} aria-label="Zona horaria" className={`${selectField} sm:w-72`}>
          {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
        </select>
      </SettingRow>
      <SaveStatus pending={pending} message={message} />
    </div>
  );
}
