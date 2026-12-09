'use client';

import { LayoutTemplate, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { TemplateItem } from '@/db/schema';
import { parseOutline } from '@/lib/outline';
import { applyTemplateAction, deleteTemplateAction, saveTemplateAction } from '@/app/app/actions';
import { EmptyState } from '../empty-state';
import { useToast } from '../toast';
import { field } from '../ui';

const PILL = 'inline-flex h-8 items-center rounded-full px-3.5 font-mono text-[10px] font-bold uppercase tracking-[.12em] disabled:opacity-40';

export function TemplateBoard({
  templates, lists,
}: { templates: { id: string; name: string; items: TemplateItem[] }[]; lists: { id: string; name: string; isInbox: boolean }[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [name, setName] = useState('');
  const [outline, setOutline] = useState('');
  const [using, setUsing] = useState<{ id: string; title: string; listId: string } | null>(null);

  return (
    <div className="flex flex-col gap-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await saveTemplateAction({ name, items: parseOutline(outline) });
            if (r.ok) { setName(''); setOutline(''); toast({ tone: 'ai', message: 'Plantilla creada' }); } else toast({ tone: 'error', message: r.error });
          });
        }}
        className="patio-ficha flex flex-col gap-2 p-4"
      >
        <span className="patio-meta text-muted">Nueva plantilla · una hija por línea, sangría para nietas</span>
        <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Nombre de la plantilla" placeholder="Lanzar una landing" className={`${field} h-9 bg-surface`} />
        <textarea
          value={outline} onChange={(e) => setOutline(e.target.value)} rows={5} aria-label="Hijas de la plantilla"
          placeholder={'Escribir copy\nDiseñar\n  Hero\n  Sección precios\nPublicar'}
          className={`${field} bg-surface py-2 font-mono text-[13px]`}
        />
        <button type="submit" disabled={pending || !name.trim() || !outline.trim()} className={`${PILL} self-end bg-fg text-bg hover:bg-neon hover:text-ink`}>Guardar plantilla</button>
      </form>
      {templates.length === 0 && <EmptyState icon={LayoutTemplate} title="Sin plantillas" body="También podés guardar una desde la ficha de cualquier tarea con hijas." />}
      <div className="grid gap-4 sm:grid-cols-2">
        {templates.map((t) => (
          <article key={t.id} className="patio-card flex flex-col gap-3 p-4">
            <header className="flex items-start gap-2">
              <h2 className="min-w-0 flex-1 font-display text-[20px] font-bold uppercase leading-none">{t.name}</h2>
              <button
                type="button" aria-label={`Borrar plantilla ${t.name}`}
                onClick={() => start(async () => { const r = await deleteTemplateAction(t.id); if (!r.ok) toast({ tone: 'error', message: r.error }); })}
                className="grid h-7 w-7 place-items-center text-muted hover:text-danger"
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </header>
            <ol className="flex flex-col gap-0.5 text-[13px]">
              {t.items.map((it, i) => (
                <li key={`${it.title}-${i}`}>
                  <span className="patio-id mr-2 text-muted">{String(i + 1).padStart(2, '0')}</span>{it.title}
                  {it.children?.length ? <ul className="ml-7 text-muted">{it.children.map((c, j) => <li key={`${c.title}-${j}`}>· {c.title}</li>)}</ul> : null}
                </li>
              ))}
            </ol>
            {using?.id === t.id ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  start(async () => {
                    const r = await applyTemplateAction(t.id, { title: using.title, listId: using.listId || undefined });
                    if (!r.ok) { toast({ tone: 'error', message: r.error }); return; }
                    router.push(`/app/t/${r.data.id}`);
                  });
                }}
                className="flex flex-col gap-2 border-t border-line pt-3"
              >
                <input value={using.title} onChange={(e) => setUsing({ ...using, title: e.target.value })} aria-label="Título de la tarea" className={`${field} h-9 bg-surface`} />
                <select value={using.listId} onChange={(e) => setUsing({ ...using, listId: e.target.value })} aria-label="Lista" className={`${field} h-9 bg-surface`}>
                  {lists.map((l) => <option key={l.id} value={l.isInbox ? '' : l.id}>{l.name}</option>)}
                </select>
                <div className="flex gap-2">
                  <button type="submit" disabled={pending} className={`${PILL} bg-fg text-bg hover:bg-neon hover:text-ink`}>Crear tareas</button>
                  <button type="button" onClick={() => setUsing(null)} className={`${PILL} border border-fg`}>Cancelar</button>
                </div>
              </form>
            ) : (
              <button type="button" onClick={() => setUsing({ id: t.id, title: t.name, listId: '' })} className={`${PILL} self-start bg-neon text-ink`}>Usar plantilla</button>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
