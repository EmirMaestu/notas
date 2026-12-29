'use client';

import { Ellipsis, LayoutTemplate, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';
import type { TemplateItem } from '@/db/schema';
import { parseOutline } from '@/lib/outline';
import { applyTemplateAction, deleteTemplateAction, saveTemplateAction } from '@/app/app/actions';
import { EmojiText } from '../icons';
import { ConfirmDialog } from '../confirm-dialog';
import { EmptyState } from '../empty-state';
import { Menu } from '../menu';
import { Modal } from '../modal';
import { useToast } from '../toast';
import { button, field, fieldLabel, hintText, iconButton, selectField } from '../ui';
import { SAVE_ERROR } from '../workspace-context';

interface Template { id: string; name: string; items: TemplateItem[] }
interface TemplateList { id: string; name: string; isInbox: boolean }

const steps = (n: number) => `${n} ${n === 1 ? 'paso' : 'pasos'}`;

function NewTemplateDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const router = useRouter();
  const formId = useId();
  const [pending, start] = useTransition();
  const [name, setName] = useState('');
  const [outline, setOutline] = useState('');
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('Escribí un nombre para la plantilla.');
    if (!outline.trim()) return setError('Escribí al menos un paso.');
    start(async () => {
      const r = await saveTemplateAction({ name, items: parseOutline(outline) }).catch(() => null);
      if (!r?.ok) return setError(r?.error ?? SAVE_ERROR);
      toast({ tone: 'ok', message: 'Plantilla creada' });
      onClose();
      router.refresh();
    });
  }

  return (
    <Modal
      title="Nueva plantilla" onClose={onClose}
      footer={(
        <>
          <button type="button" onClick={onClose} className={button('outline')}>Cancelar</button>
          <button type="submit" form={formId} disabled={pending} className={button('primary')}>Guardar plantilla</button>
        </>
      )}
    >
      <form id={formId} onSubmit={submit} className="pui-form">
        <label className={fieldLabel}>
          Nombre
          <input
            autoFocus value={name} onChange={(e) => { setName(e.target.value); setError(null); }} placeholder="Por ejemplo, Lanzar una landing"
            aria-label="Nombre de la plantilla" className={field}
          />
        </label>
        <label className={fieldLabel}>
          Pasos
          <textarea
            value={outline} onChange={(e) => { setOutline(e.target.value); setError(null); }} rows={6} aria-label="Pasos de la plantilla"
            placeholder={'Escribir los textos\nDiseñar\n  Portada\n  Precios\nPublicar'} className={field}
          />
          <span className={`${hintText} font-normal`}>Uno por línea. Con dos espacios adelante, queda adentro del anterior.</span>
        </label>
        {error && <p role="alert" className="pui-field__error">{error}</p>}
      </form>
    </Modal>
  );
}

function UseTemplateDialog({ template, lists, onClose }: { template: Template; lists: TemplateList[]; onClose: () => void }) {
  const router = useRouter();
  const formId = useId();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState(template.name);
  const [listId, setListId] = useState('');
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError('Escribí un título para la tarea.');
    start(async () => {
      const r = await applyTemplateAction(template.id, { title, listId: listId || undefined }).catch(() => null);
      if (!r?.ok) return setError(r?.error ?? SAVE_ERROR);
      router.push(`/app/t/${r.data.id}`);
    });
  }

  return (
    <Modal
      title="Usar plantilla" description={`Se crea una tarea con ${steps(template.items.length)}.`} onClose={onClose}
      footer={(
        <>
          <button type="button" onClick={onClose} className={button('outline')}>Cancelar</button>
          <button type="submit" form={formId} disabled={pending} className={button('primary')}>Crear tarea</button>
        </>
      )}
    >
      <form id={formId} onSubmit={submit} className="pui-form">
        <label className={fieldLabel}>
          Título
          <input
            autoFocus value={title} onChange={(e) => { setTitle(e.target.value); setError(null); }} aria-label="Título de la tarea"
            onFocus={(e) => e.target.select()} className={field}
          />
        </label>
        <label className={fieldLabel}>
          Lista
          <select value={listId} onChange={(e) => setListId(e.target.value)} aria-label="Lista" className={selectField}>
            {lists.map((l) => <option key={l.id} value={l.isInbox ? '' : l.id}>{l.isInbox ? 'Bandeja' : l.name}</option>)}
          </select>
        </label>
        {error && <p role="alert" className="pui-field__error">{error}</p>}
      </form>
    </Modal>
  );
}

/** «Nueva plantilla» del encabezado. */
export function NewTemplateButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={button('primary')}>
        <Plus aria-hidden="true" />
        Nueva plantilla
      </button>
      {open && <NewTemplateDialog onClose={() => setOpen(false)} />}
    </>
  );
}

export function TemplateBoard({ templates, lists }: { templates: Template[]; lists: TemplateList[] }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [using, setUsing] = useState<Template | null>(null);
  const [deleting, setDeleting] = useState<Template | null>(null);

  function remove() {
    if (!deleting) return;
    start(async () => {
      const r = await deleteTemplateAction(deleting.id).catch(() => null);
      setDeleting(null);
      toast(r?.ok ? { tone: 'ok', message: 'Plantilla borrada' } : { tone: 'error', message: r?.error ?? SAVE_ERROR });
    });
  }

  if (templates.length === 0) {
    return (
      <EmptyState icon={<LayoutTemplate />} title="Todavía no hay plantillas">
        Sirven para lo que repetís siempre con los mismos pasos. Creá una acá, o guardá una tarea como plantilla desde su menú.
      </EmptyState>
    );
  }
  return (
    <>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        {templates.map((t) => (
          <article key={t.id} className="pui-card">
            <header className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-heading [overflow-wrap:anywhere]"><EmojiText>{t.name}</EmojiText></h2>
                <p className="mt-0.5 text-body text-muted">{steps(t.items.length)}</p>
              </div>
              <Menu
                label={`Opciones de ${t.name}`} title={t.name} align="end"
                items={() => [{ key: 'delete', label: 'Borrar plantilla', icon: <Trash2 size={18} />, danger: true, onSelect: () => setDeleting(t) }]}
                trigger={(props) => (
                  <button {...props} type="button" aria-label={`Opciones de ${t.name}`} className={iconButton('sm', '-mr-1.5 -mt-0.5')}><Ellipsis aria-hidden="true" /></button>
                )}
              />
            </header>
            <ol className="mt-3 flex list-decimal flex-col gap-1 pl-5 text-body-lg marker:text-muted">
              {t.items.map((it, i) => (
                <li key={`${it.title}-${i}`} className="pl-1">
                  <EmojiText>{it.title}</EmojiText>
                  {it.children?.length ? (
                    <ul className="mt-1 flex list-disc flex-col gap-1 pl-4 text-body text-soft">
                      {it.children.map((c, j) => <li key={`${c.title}-${j}`}><EmojiText>{c.title}</EmojiText></li>)}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ol>
            <button type="button" onClick={() => setUsing(t)} className={button('secondary', 'md', 'mt-5')}>Usar plantilla</button>
          </article>
        ))}
      </div>
      {using && <UseTemplateDialog template={using} lists={lists} onClose={() => setUsing(null)} />}
      {deleting && (
        <ConfirmDialog
          title={`¿Borrar «${deleting.name}»?`} body="Las tareas que creaste con ella no cambian." confirmLabel="Borrar plantilla"
          pending={pending} onCancel={() => setDeleting(null)} onConfirm={remove}
        />
      )}
    </>
  );
}
