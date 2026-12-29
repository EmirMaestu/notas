'use client';

import { useId, useState, useTransition } from 'react';
import type { Folder } from '@/core/lists';
import { renameFolderAction } from '@/app/app/actions';
import { IconPicker } from './icon-picker';
import { Modal } from './modal';
import { button, field, fieldLabel } from './ui';
import { SAVE_ERROR } from './workspace-context';

/** Cambiar el nombre y el icono de una carpeta. */
export function FolderDialog({ folder, onClose }: { folder: Folder; onClose: () => void }) {
  const formId = useId();
  const [name, setName] = useState(folder.name);
  const [icon, setIcon] = useState<string | null>(folder.icon);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('Escribí un nombre para la carpeta.');
    if (name.trim() === folder.name && icon === folder.icon) return onClose();
    startTransition(async () => {
      const result = await renameFolderAction(folder.id, name, icon).catch(() => null);
      if (result?.ok) onClose();
      else setError(result?.error ?? SAVE_ERROR);
    });
  }

  return (
    <Modal
      title="Editar carpeta" onClose={onClose} size="sm"
      footer={(
        <>
          <button type="button" onClick={onClose} className={button('outline')}>Cancelar</button>
          <button type="submit" form={formId} disabled={pending} className={button('primary')}>Guardar</button>
        </>
      )}
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-5">
        <label className={fieldLabel}>
          Nombre
          <input
            autoFocus value={name} onChange={(e) => { setName(e.target.value); setError(null); }} onFocus={(e) => e.target.select()}
            aria-invalid={error !== null} className={field}
          />
        </label>
        <IconPicker value={icon} onChange={setIcon} />
        {error && <p role="alert" className="text-caption font-medium text-danger">{error}</p>}
      </form>
    </Modal>
  );
}
