'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';
import { saveMilestoneAction } from '@/app/app/actions';
import { Modal } from '../modal';
import { useToast } from '../toast';
import { button, field, fieldLabel } from '../ui';
import { SAVE_ERROR } from '../workspace-context';

/** Crear o editar un hito (desde Hitos y desde Plan). */
export function MilestoneDialog({ milestone, onClose }: {
  milestone?: { id: string; name: string; dueDate: string | null }; onClose: () => void;
}) {
  const toast = useToast();
  const router = useRouter();
  const formId = useId();
  const [pending, start] = useTransition();
  const [name, setName] = useState(milestone?.name ?? '');
  const [dueDate, setDueDate] = useState(milestone?.dueDate ?? '');
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('Escribí un nombre para el hito.');
    start(async () => {
      const r = await saveMilestoneAction({ id: milestone?.id, name, dueDate: dueDate || null }).catch(() => null);
      if (!r?.ok) return setError(r?.error ?? SAVE_ERROR);
      toast({ tone: 'ok', message: milestone ? 'Hito guardado' : `Hito «${name.trim()}» creado` });
      onClose();
      router.refresh();
    });
  }

  return (
    <Modal
      title={milestone ? 'Editar hito' : 'Nuevo hito'} onClose={onClose}
      footer={(
        <>
          <button type="button" onClick={onClose} className={button('outline')}>Cancelar</button>
          <button type="submit" form={formId} disabled={pending} className={button('primary')}>{milestone ? 'Guardar' : 'Crear hito'}</button>
        </>
      )}
    >
      <form id={formId} onSubmit={submit} noValidate className="pui-form">
        <label className={fieldLabel}>
          Nombre
          <input
            autoFocus value={name} onChange={(e) => { setName(e.target.value); setError(null); }} placeholder="Por ejemplo, Lanzamiento de la web"
            aria-invalid={error !== null} className={field}
          />
        </label>
        <label className={fieldLabel}>
          <span>Fecha <span className="font-normal text-muted">(opcional)</span></span>
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={field} />
        </label>
        {error && <p role="alert" className="pui-field__error">{error}</p>}
      </form>
    </Modal>
  );
}
