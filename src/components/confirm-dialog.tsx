'use client';

import { Modal } from './modal';
import { button } from './ui';

/** Confirmación de una acción sin vuelta atrás: diálogo chico con botón de peligro. */
export function ConfirmDialog({
  title, body, confirmLabel, onConfirm, onCancel, pending = false,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  pending?: boolean;
}) {
  return (
    <Modal
      title={title} description={body} onClose={onCancel} size="sm" role="alertdialog"
      footer={(
        <>
          <button type="button" onClick={onCancel} className={button('outline')}>Cancelar</button>
          <button type="button" onClick={onConfirm} disabled={pending} aria-busy={pending} className={button('danger', 'md', pending ? 'pui-btn--busy' : '')}>
            {confirmLabel}
          </button>
        </>
      )}
    />
  );
}
