'use client';

import { useEffect, useState, useTransition } from 'react';
import { updateNotificationPrefsAction } from '@/app/app/actions';
import { isValidTime } from '@/core/dates';
import type { NotificationPrefs } from '@/core/notification-prefs';
import { SaveStatus, SettingRow, type SaveMessage } from './setting-row';
import { Switch } from './switch';
import { field, selectField } from './ui';

const DEFAULT_CHOICES = [
  { value: '', label: 'Ninguno' },
  { value: '0', label: 'A la hora' },
  { value: '15', label: '15 minutos antes' },
  { value: '60', label: '1 hora antes' },
];

/** Hora que se edita en un input nativo: se guarda solo con un valor completo y distinto; al salir, si quedó a medias, vuelve. */
function useTimeDraft(saved: string) {
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  return [draft, setDraft] as const;
}

/** Preferencias de notificación. Cada cambio se guarda al instante (como la zona horaria). */
export function NotificationPrefsForm({ initial }: { initial: NotificationPrefs }) {
  const [prefs, setPrefs] = useState(initial);
  const [message, setMessage] = useState<SaveMessage>(null);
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
    <div>
    <div className="divide-y divide-line">
      <SettingRow label="Recordatorio por defecto" hint="Para las tareas nuevas que tengan hora. Lo podés cambiar en cada una.">
        <select
          aria-label="Recordatorio por defecto" value={reminder} className={`${selectField} sm:w-56`}
          onChange={(e) => save({ reminderDefaultMinutes: e.target.value === '' ? null : (Number(e.target.value) as 0 | 15 | 60) })}
        >
          {DEFAULT_CHOICES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </SettingRow>
      <SettingRow label="Hora para las tareas sin hora" hint="«El mismo día» y «El día anterior» te avisan a esta hora.">
        <input
          type="time" aria-label="Hora de los recordatorios sin hora" value={allDay} className={`${field} sm:w-36`}
          onChange={(e) => { setAllDay(e.target.value); commitTime('allDayReminderTime', e.target.value, false); }}
          onBlur={(e) => commitTime('allDayReminderTime', e.target.value, true)}
        />
      </SettingRow>
      <div>
        <SettingRow label="Resumen diario" hint="Un aviso por día con lo que tenés para hoy y lo vencido, si hay algo." stack={false}>
          <Switch label="Resumen diario" checked={prefs.digestEnabled} onChange={(on) => save({ digestEnabled: on })} />
        </SettingRow>
        <div className={`pb-3 ${prefs.digestEnabled ? '' : 'hidden'}`}>
          <label className="flex items-center justify-between gap-6 text-body-lg text-soft max-sm:flex-col max-sm:items-stretch max-sm:gap-2">
            Hora del resumen
            <input
              type="time" aria-label="Hora del resumen diario" value={digest} disabled={!prefs.digestEnabled} className={`${field} sm:w-36`}
              onChange={(e) => { setDigest(e.target.value); commitTime('digestTime', e.target.value, false); }}
              onBlur={(e) => commitTime('digestTime', e.target.value, true)}
            />
          </label>
        </div>
      </div>
      <SettingRow label="Cuando me asignan una tarea" hint="Te avisamos apenas pasa." stack={false}>
        <Switch label="Avisarme cuando me asignan una tarea" checked={prefs.notifyAssigned} onChange={(on) => save({ notifyAssigned: on })} />
      </SettingRow>
    </div>
      <SaveStatus pending={pending} message={message} />
    </div>
  );
}
