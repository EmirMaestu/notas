'use client';

import { Bell, Sparkles, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useTransition } from 'react';
import { STATE_LABELS, type TaskState } from '@/core/events';
import { formatAgo } from '@/lib/format';
import { markNoticesReadAction, undoNoticeAction } from '@/app/app/actions';
import { EmojiText } from '../icons';
import { Avatar } from '../avatar';
import { EmptyState } from '../empty-state';
import { useToast } from '../toast';
import { button } from '../ui';
import { SAVE_ERROR } from '../workspace-context';

export interface NoticeItem {
  id: string; kind: string; via: string | null; taskId: string | null; payload: Record<string, unknown>;
  read: boolean; createdAt: string; actor: { name: string; email: string };
}

function text(n: NoticeItem): string {
  const title = `«${String(n.payload.title ?? 'una tarea')}»`;
  switch (n.kind) {
    case 'assigned': return `te asignó ${title}`;
    case 'mention': return `te mencionó en ${title}`;
    case 'unblocked': return `desbloqueó ${title}: ya podés empezar`;
    case 'ai_created': return `creó ${title}`;
    case 'ai_state': return `pasó ${title} a ${STATE_LABELS[n.payload.to as TaskState] ?? n.payload.to}`;
    default: return `${n.kind} ${title}`;
  }
}

export function NoticeList({ notices, now, timezone }: { notices: NoticeItem[]; now: string; timezone: string }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const unread = notices.filter((n) => !n.read).map((n) => n.id);
  const unreadKey = unread.join(',');

  // Al verlas, quedan leídas (la marca se mantiene hasta la próxima visita).
  useEffect(() => {
    if (!unreadKey) return;
    const t = setTimeout(() => void markNoticesReadAction(unreadKey.split(',')), 1500);
    return () => clearTimeout(t);
  }, [unreadKey]);

  if (notices.length === 0) {
    return (
      <EmptyState icon={<Bell />} title="No hay novedades">
        Acá vas a ver lo que te asignen, dónde te mencionen y lo que haga una IA en tus tareas.
      </EmptyState>
    );
  }
  return (
    <ol className="-mx-3">
      {notices.map((n, i) => {
        const ai = n.via?.startsWith('mcp:') ? n.via.slice(4) || 'IA' : null;
        const undone = Boolean(n.payload.undone);
        const canUndo = ai && !undone && (n.kind === 'ai_created' || n.kind === 'ai_state');
        const body = (
          <>
            {ai ? (
              <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-strong text-strong-fg"><Sparkles size={18} /></span>
            ) : <Avatar person={n.actor} size={40} />}
            <span className="min-w-0 flex-1">
              <span className="block text-body-lg [overflow-wrap:anywhere]">
                {!n.read && <span className="sr-only">Sin leer: </span>}
                <b className="font-semibold">{ai ?? (n.actor.name || n.actor.email)}</b> <EmojiText>{text(n)}</EmojiText>
              </span>
              <span className="block text-body text-muted">
                {formatAgo(new Date(n.createdAt), new Date(now), timezone)}{undone && ', deshecho'}
              </span>
            </span>
            {!n.read && <span aria-hidden="true" className="mt-2 size-2.5 shrink-0 rounded-full bg-accent" />}
          </>
        );
        return (
          <li key={n.id} className="row stagger items-start py-3 max-sm:flex-wrap" style={{ '--i': Math.min(i, 12) } as React.CSSProperties}>
            {n.taskId ? <Link href={`/app/t/${n.taskId}`} className="flex min-w-0 flex-1 items-start gap-3 rounded-field max-sm:basis-full">{body}</Link>
              : <div className="flex min-w-0 flex-1 items-start gap-3">{body}</div>}
            {canUndo && (
              <button
                type="button" disabled={pending} aria-label={`Deshacer: ${ai} $<EmojiText>{text(n)}</EmojiText>`}
                onClick={() => start(async () => {
                  const r = await undoNoticeAction(n.id).catch(() => ({ ok: false as const, error: SAVE_ERROR }));
                  toast(r.ok ? { tone: 'ok', message: 'Cambio de la IA deshecho' } : { tone: 'error', message: r.error });
                })}
                className={button('neutral', 'sm', 'shrink-0 max-sm:ml-13')}
              >
                <Undo2 aria-hidden="true" />
                Deshacer
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}
