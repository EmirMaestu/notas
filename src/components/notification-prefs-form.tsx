'use client';

import { useEffect, useState, useTransition } from 'react';
import { updateNotificationPrefsAction } from '@/app/app/actions';
import { isValidTime } from '@/core/dates';
import type { NotificationPrefs } from '@/core/notification-prefs';
import { pill } from './ui';

const DEFAULT_CHOICES = [
  { value: '', label: 'Ninguno' },
  { value: '0', label: 'A la hora' },
  { value: '15', label: '15 minutos antes' },
  { value: '60', label: '1 hora antes' },
];

const ROW = 'flex min-h-[42px] flex-wrap items-center justify-between gap-x-4 gap-y-1';
const LABEL = 'text-[15px]';
const TIME = 'h-full w-[74px] bg-transparent font-mono text-[12px] tabular-nums outline-none [&::-webkit-calendar-picker-indicator]:hidden';

/** Hora que se edita en un input nativo: se guarda solo con un valor completo y distinto; al salir, si quedó a medias, vuelve. */
function useTimeDraft(saved: string) {
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  return [draft, setDraft] as const;
}

/** Preferencias de notificación. Cada cambio se guarda al instante (como la zona horaria). */
export function NotificationPrefsForm({ initial }: { initial: NotificationPrefs }) {
  const [prefs, setPrefs] = useState(initial);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [allDay, setAllDay] = useTimeDraft(prefs.allDayReminderTime);
  const [digest, setDigest] = useTimeDraft(prefs.digestTime);

  function save(patch: Partial<NotificationPrefs>) {
    const previous = prefs;
    setPrefs({ ...prefs, ...patch });
    setMessage(null);
    startTransition(async () => {
      const result = await updateNotificationPrefsAction(patch);
      if (result.ok) {
        setPrefs(result.data);
        setMessage({ ok: true, text: 'Guardado' });
      } else {
        setPrefs(previous);
        setMessage({ ok: false, text: result.error });
      }
    });
  }

  function commitTime(key: 'allDayReminderTime' | 'digestTime', value: string, onBlur: boolean) {
    if (isValidTime(value)) {
      if (value !== prefs[key]) save(key === 'allDayReminderTime' ? { allDayReminderTime: value } : { digestTime: value });
    } else if (onBlur) {
      (key === 'allDayReminderTime' ? setAllDay : setDigest)(prefs[key]);
    }
  }

  const reminder = prefs.reminderDefaultMinutes === null ? '' : String(prefs.reminderDefaultMinutes);
  return (
    <div className="flex flex-col">
      <div className={ROW}>
        <span className={LABEL} title="Se agrega a las tareas nuevas con hora; en cada tarea lo podés cambiar.">Recordatorio por defecto</span>
        <span className={pill}>
          {DEFAULT_CHOICES.find((c) => c.value === reminder)?.label}<span aria-hidden="true" className="text-[10px]">▾</span>
          <select
            aria-label="Recordatorio por defecto" value={reminder}
            onChange={(e) => save({
              reminderDefaultMinutes: e.target.value === '' ? null : (Number(e.target.value) as 0 | 15 | 60),
            })}
            className="absolute inset-0 cursor-pointer appearance-none opacity-0"
          >
            {DEFAULT_CHOICES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </span>
      </div>

      <div className={ROW}>
        <span className={LABEL} title="«El mismo día» y «El día anterior» suenan a esta hora.">Hora de los recordatorios sin hora</span>
        <span className={pill}>
          <input
            type="time" aria-label="Hora de los recordatorios sin hora" value={allDay} className={TIME}
            onChange={(e) => { setAllDay(e.target.value); commitTime('allDayReminderTime', e.target.value, false); }}
            onBlur={(e) => commitTime('allDayReminderTime', e.target.value, true)}
          />
        </span>
      </div>

      <div className={ROW}>
        <span className={LABEL} title="Un aviso por día con cuántas tareas tenés para hoy y cuántas vencidas (solo si hay).">Resumen diario</span>
        <span
          className={`${pill} gap-0 pl-0 pr-0 ${prefs.digestEnabled ? 'border-solid' : 'border-dashed !border-muted text-muted'}`}
        >
          <label className="relative flex h-full cursor-pointer items-center pl-3.5 pr-1.5 font-mono text-[11px] font-medium uppercase tracking-[.08em]">
            <input
              type="checkbox" aria-label="Resumen diario" checked={prefs.digestEnabled}
              onChange={(e) => save({ digestEnabled: e.target.checked })}
              className="absolute inset-0 cursor-pointer appearance-none opacity-0"
            />
            {prefs.digestEnabled ? (
              <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-[7px] w-[7px] rounded-full bg-neon" />Encendido</span>
            ) : 'Apagado'}
            <span aria-hidden="true" className="pl-1.5">·</span>
          </label>
          <input
            type="time" aria-label="Hora del resumen diario" value={digest} disabled={!prefs.digestEnabled} className={`${TIME} pr-3 disabled:cursor-default`}
            onChange={(e) => { setDigest(e.target.value); commitTime('digestTime', e.target.value, false); }}
            onBlur={(e) => commitTime('digestTime', e.target.value, true)}
          />
        </span>
      </div>

      <div className={ROW}>
        <span className={LABEL}>Avisarme cuando me asignan una tarea</span>
        <label className={`${pill} cursor-pointer font-mono text-[11px] uppercase tracking-[.08em] ${prefs.notifyAssigned ? '' : 'border-dashed !border-muted text-muted'}`}>
          <input
            type="checkbox" checked={prefs.notifyAssigned} onChange={(e) => save({ notifyAssigned: e.target.checked })}
            aria-label="Avisarme cuando me asignan una tarea" className="absolute inset-0 cursor-pointer appearance-none opacity-0"
          />
          {prefs.notifyAssigned ? 'Sí' : 'No'}
        </label>
      </div>

      <span role="status" className={`meta-10 min-h-4 pt-1 ${message?.ok === false ? 'text-danger' : 'text-muted'}`}>
        {pending ? 'Guardando…' : message?.text}
      </span>
    </div>
  );
}
