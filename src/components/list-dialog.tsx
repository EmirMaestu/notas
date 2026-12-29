'use client';

import { Check, LogOut, Trash2 } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';
import type { Folder, ListOwner, ListWithRole } from '@/core/lists';
import {
  createFolderAction, createListAction, deleteListAction, leaveListAction, updateListAction,
} from '@/app/app/actions';
import { ListMark } from './icons';
import { ConfirmDialog } from './confirm-dialog';
import { IconPicker } from './icon-picker';
import { ListMembers } from './list-members';
import { Modal } from './modal';
import { Switch } from './switch';
import { button, field, fieldLabel, hintText, selectField } from './ui';

/** Los 9 colores de lista (se guardan en la base; iguales en los dos temas). */
export const LIST_COLORS = [
  { value: '#40CE00', name: 'Verde' },
  { value: '#6FA8FF', name: 'Azul' },
  { value: '#FAB700', name: 'Ámbar' },
  { value: '#B79CFF', name: 'Violeta' },
  { value: '#F65500', name: 'Naranja' },
  { value: '#245535', name: 'Bosque' },
  { value: '#2BC4A8', name: 'Turquesa' },
  { value: '#FF8FB1', name: 'Rosa' },
  { value: '#E5484D', name: 'Rojo' },
];
const NEW_FOLDER = '__new';

/** Igual que suggestListKey del núcleo (no se importa: arrastraría la base al cliente). */
function suggestKey(name: string): string {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase();
}

export function ListDialog({
  list, folders, owner, currentUserId, onClose,
}: {
  list?: ListWithRole; folders: Folder[];
  /** Dueño de la lista (para el aviso que ve un miembro). */
  owner?: ListOwner;
  currentUserId: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const formId = useId();
  const colorLabelId = useId();
  const [name, setName] = useState(list?.name ?? '');
  const [color, setColor] = useState<string | null>(list ? list.color : LIST_COLORS[0].value);
  const [icon, setIcon] = useState<string | null>(list?.icon ?? null);
  const [folderId, setFolderId] = useState(list?.folderId ?? '');
  const [key, setKey] = useState(list?.key ?? '');
  const [keyTouched, setKeyTouched] = useState(Boolean(list));
  const [statesEnabled, setStatesEnabled] = useState(list?.statesEnabled ?? true);
  const shownKey = keyTouched ? key : suggestKey(name);
  const [newFolder, setNewFolder] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'delete' | 'leave' | null>(null);
  const [pending, startTransition] = useTransition();

  /** Tras borrar la lista o salir de ella: si se la estaba mirando, a la Bandeja. */
  function afterLosingList(listId: string) {
    onClose();
    if (pathname === `/app/list/${listId}`) router.push('/app/inbox');
    else router.refresh();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('El nombre de la lista no puede estar vacío');
    if (folderId === NEW_FOLDER && !newFolder.trim()) return setError('El nombre de la carpeta no puede estar vacío');
    setError(null);
    startTransition(async () => {
      let targetFolder: string | null = folderId || null;
      if (folderId === NEW_FOLDER) {
        const created = await createFolderAction(newFolder);
        if (!created.ok) return setError(created.error);
        targetFolder = created.data.id;
        // Si el guardado de la lista falla, un reintento reutiliza la carpeta ya creada.
        setFolderId(created.data.id);
      }
      if (list) {
        const result = await updateListAction(list.id, { name, color, icon, folderId: targetFolder, key: shownKey, statesEnabled });
        if (!result.ok) return setError(result.error);
        onClose();
      } else {
        const result = await createListAction({ name, color, icon, folderId: targetFolder, key: shownKey || undefined, statesEnabled });
        if (!result.ok) return setError(result.error);
        onClose();
        router.push(`/app/list/${result.data.id}`);
      }
    });
  }

  function remove() {
    if (!list) return;
    startTransition(async () => {
      const result = await deleteListAction(list.id);
      if (!result.ok) {
        setConfirm(null);
        return setError(result.error);
      }
      afterLosingList(list.id);
    });
  }

  function leave() {
    if (!list) return;
    startTransition(async () => {
      const result = await leaveListAction(list.id);
      if (!result.ok) {
        setConfirm(null);
        return setError(result.error);
      }
      afterLosingList(list.id);
    });
  }

  const errorBox = error && <p role="alert" className="text-body font-medium text-danger">{error}</p>;

  // Miembro: solo lectura, ver miembros y salir.
  if (list && list.role === 'member') {
    return (
      <Modal
        title={list.name} titleAdornment={<ListMark icon={list.icon} color={list.color} size={20} />} onClose={onClose}
        description={`${owner ? `${owner.name || owner.email} compartió esta lista con vos.` : 'Esta lista está compartida con vos.'} Solo quien la creó puede cambiarla o borrarla.`}
        footer={(
          <button type="button" onClick={() => setConfirm('leave')} disabled={pending} className={button('danger-soft')}>
            <LogOut size={18} aria-hidden="true" />
            Salir de la lista
          </button>
        )}
      >
        <div className="flex flex-col gap-4">
          <ListMembers listId={list.id} isOwner={false} currentUserId={currentUserId} />
          {errorBox}
        </div>
        {confirm === 'leave' && (
          <ConfirmDialog
            title={`¿Salir de «${list.name}»?`} body="Vas a dejar de ver sus tareas. Para volver, te tienen que invitar de nuevo."
            confirmLabel="Salir de la lista" pending={pending} onCancel={() => setConfirm(null)} onConfirm={leave}
          />
        )}
      </Modal>
    );
  }

  return (
    <Modal
      title={list ? 'Editar lista' : 'Nueva lista'} onClose={onClose}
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
            autoFocus value={name} onChange={(e) => { setName(e.target.value); setError(null); }} placeholder="Por ejemplo, Casa"
            aria-label="Nombre de la lista" className={field}
          />
        </label>
        <div className="flex flex-col gap-2.5">
          <span id={colorLabelId} className="text-label">Color</span>
          <div role="radiogroup" aria-labelledby={colorLabelId} className="flex flex-wrap gap-2.5">
            {LIST_COLORS.map(({ value, name: colorName }) => {
              const checked = color?.toLowerCase() === value.toLowerCase();
              return (
                <button
                  key={value} type="button" role="radio" aria-checked={checked} aria-label={colorName} title={colorName}
                  onClick={() => setColor(value)} style={{ backgroundColor: value }}
                  className={`grid h-9 w-9 place-items-center rounded-full text-white transition-shadow duration-150 ${checked ? 'shadow-[0_0_0_2px_var(--pui-surface),0_0_0_4px_var(--accent)]' : 'hover:shadow-[0_0_0_2px_var(--pui-surface),0_0_0_4px_var(--pui-line-strong)]'}`}
                >
                  {checked && <Check size={18} strokeWidth={3} aria-hidden="true" className="drop-shadow-[0_0_1px_rgb(0_0_0/.55)]" />}
                </button>
              );
            })}
          </div>
        </div>
        <IconPicker value={icon} onChange={setIcon} color={color} />
        <label className={fieldLabel}>
          Carpeta
          <select value={folderId} onChange={(e) => setFolderId(e.target.value)} aria-label="Carpeta" className={selectField}>
            <option value="">Sin carpeta</option>
            {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            <option value={NEW_FOLDER}>Nueva carpeta…</option>
          </select>
        </label>
        {folderId === NEW_FOLDER && (
          <input
            value={newFolder} onChange={(e) => { setNewFolder(e.target.value); setError(null); }} placeholder="Nombre de la carpeta"
            aria-label="Nombre de la carpeta" autoFocus className={`${field} -mt-2`}
          />
        )}
        <label className={fieldLabel}>
          Clave
          <input
            value={shownKey} maxLength={6} placeholder="CASA"
            onChange={(e) => { setKeyTouched(true); setKey(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')); }}
            aria-label="Clave del ID" className={`${field} uppercase`}
          />
          <span className={`${hintText} font-normal`}>El código de sus tareas: {shownKey || 'NOTA'}-42.</span>
        </label>
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-label">Usar estados</p>
            <p className={hintText}>En curso, en revisión o cancelada, además de hecha.</p>
          </div>
          <Switch label="Usar estados" checked={statesEnabled} onChange={setStatesEnabled} />
        </div>
        {errorBox}
      </form>
      {/* Fuera del <form>: ListMembers tiene su propio formulario (no se pueden anidar). */}
      {list && (
        <>
          <div className="mt-6 border-t border-line pt-5"><ListMembers listId={list.id} isOwner currentUserId={currentUserId} /></div>
          <div className="mt-4 border-t border-line pt-4">
            <button type="button" onClick={() => setConfirm('delete')} disabled={pending} className={button('danger-soft', 'md', '-ml-4')}>
              <Trash2 size={18} aria-hidden="true" />
              Borrar lista
            </button>
          </div>
        </>
      )}
      {confirm === 'delete' && list && (
        <ConfirmDialog
          title={`¿Borrar «${list.name}»?`} body="Sus tareas van a la papelera: podés restaurarlas durante 30 días."
          confirmLabel="Borrar lista" pending={pending} onCancel={() => setConfirm(null)} onConfirm={remove}
        />
      )}
    </Modal>
  );
}
