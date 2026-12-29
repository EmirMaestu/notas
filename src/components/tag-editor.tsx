'use client';

import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { normalizeTagName } from '@/core/tag-name';

/**
 * Lista optimista: los cambios se arman siempre sobre la lista local (no sobre la prop),
 * así que agregar o quitar varias etiquetas seguidas no pisa los cambios anteriores.
 * `onFail` revierte la lista local al valor del servidor si el guardado falla.
 */
export function TagEditor({
  tags, otherTags, onChange, autoFocus,
}: { tags: string[]; otherTags: string[]; onChange: (tags: string[], onFail: () => void) => void; autoFocus?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (autoFocus) input.current?.focus(); }, [autoFocus]);
  const [local, setLocal] = useState(tags);
  const current = useRef(tags);
  const serverTags = useRef(tags);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    serverTags.current = tags;
    current.current = tags;
    setLocal(tags);
  }, [tags]);

  function commit(next: string[]) {
    current.current = next;
    setLocal(next);
    onChange(next, () => {
      current.current = serverTags.current;
      setLocal(serverTags.current);
    });
  }

  function add() {
    if (!draft.trim()) { setError(null); setDraft(''); return; }
    let names: string[];
    try {
      names = draft.split(/[\s,]+/).filter(Boolean).map(normalizeTagName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Etiqueta inválida');
      return; // se conserva el borrador para corregirlo
    }
    setError(null);
    setDraft('');
    const next = [...new Set([...current.current, ...names])];
    if (next.length !== current.current.length) commit(next);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {local.map((t) => (
          <span key={t} className="pui-chip pui-chip--soft animate-fade-in">
            #{t}
            <button
              type="button" onClick={() => commit(current.current.filter((x) => x !== t))} aria-label={`Quitar etiqueta ${t}`}
              className="pui-chip__x"
            >
              <X aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          ref={input} value={draft} onChange={(e) => { setDraft(e.target.value); setError(null); }}
          placeholder={local.length ? 'Agregar' : 'Agregar etiqueta'} aria-label="Agregar etiqueta" aria-invalid={error !== null}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} onBlur={add}
          className="h-9 w-24 flex-1 rounded-full bg-transparent px-2 outline-none transition-colors hover:bg-hover focus:bg-hover focus-visible:outline-none aria-[invalid=true]:bg-danger-bg"
        />
      </div>
      {otherTags.length > 0 && (
        <p className="flex flex-wrap items-center gap-1.5 text-caption text-muted">
          De otras personas:
          {otherTags.map((t) => <span key={t} className="pui-badge">#{t}</span>)}
        </p>
      )}
      {error && <p role="alert" className="text-caption font-medium text-danger">{error}</p>}
    </div>
  );
}
