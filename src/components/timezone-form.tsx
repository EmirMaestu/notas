'use client';

import { useState, useTransition } from 'react';
import { updateTimezoneAction } from '@/app/app/actions';
import { pill } from './ui';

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
    <div className="flex flex-wrap items-center gap-3">
      <span className={pill}>
        <span className="truncate">{value}</span><span aria-hidden="true" className="text-[10px]">▾</span>
        <select
          value={value} onChange={(e) => change(e.target.value)} aria-label="Zona horaria"
          className="absolute inset-0 cursor-pointer appearance-none opacity-0"
        >
          {zones.map((z) => <option key={z} value={z}>{z}</option>)}
        </select>
      </span>
      <span role="status" className={`meta-10 ${message?.ok === false ? 'text-danger' : 'text-muted'}`}>
        {pending ? 'Guardando…' : message?.text}
      </span>
    </div>
  );
}
