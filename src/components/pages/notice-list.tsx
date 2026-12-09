'use client';

import { Bell, Sparkles, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useTransition } from 'react';
import { STATE_LABELS, type TaskState } from '@/core/events';
import { formatAgo } from '@/lib/format';
import { markNoticesReadAction, undoNoticeAction } from '@/app/app/actions';
import { Avatar } from '../avatar';
import { EmptyState } from '../empty-state';
import { useToast } from '../toast';

export interface NoticeItem {
  id: string; kind: string; via: string | null; taskId: string | null; payload: Record<string, unknown>;
  read: boolean; createdAt: string; actor: { name: string; email: string };
}

function text(n: NoticeItem): string {
  const title = `«${String(n.payload.title ?? 'una tarea')}»`;
  switch (n.kind) {
    case 'assigned': return `te asignó ${title}`;
    case 'mention': return `te mencionó en ${title}`;
    case 'unblocked': return `desbloqueó ${title}: ya podés arrancar`;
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

  // Al verlas, quedan leídas (el resaltado se mantiene hasta la próxima visita).
  useEffect(() => {
    if (!unreadKey) return;
    const t = setTimeout(() => void markNoticesReadAction(unreadKey.split(',')), 1500);
    return () => clearTimeout(t);
  }, [unreadKey]);

  if (notices.length === 0) {
    return <EmptyState icon={Bell} title="Sin novedades" body="Cuando te asignen algo, te mencionen o una IA toque tus tareas, aparece acá." />;
  }
  return (
    <ol className="flex flex-col border-t border-fg">
      {notices.map((n) => {
        const ai = n.via?.startsWith('mcp:') ? n.via.slice(4) || 'IA' : null;
        const undone = Boolean(n.payload.undone);
        const canUndo = ai && !undone && (n.kind === 'ai_created' || n.kind === 'ai_state');
        return (
          <li key={n.id} className={`flex items-start gap-3 border-b border-line px-2 py-3 ${n.read ? '' : 'bg-selected/60'}`}>
            {ai ? (
              <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center bg-neon text-ink"><Sparkles size={14} /></span>
            ) : <Avatar person={n.actor} size={28} />}
            <div className="min-w-0 flex-1">
              <p className="text-[14px]">
                {!n.read && <span className="sr-only">Sin leer: </span>}
                <b className="font-semibold">{ai ?? (n.actor.name || n.actor.email)}</b> {text(n)}
                {undone && <span className="patio-meta ml-2 text-muted">[ deshecho ]</span>}
              </p>
              <p className="patio-meta mt-1 flex gap-3 text-muted">
                <span>{formatAgo(new Date(n.createdAt), new Date(now), timezone)}</span>
                {n.taskId && <Link href={`/app/t/${n.taskId}`} className="text-fg hover:underline">Abrir</Link>}
              </p>
            </div>
            {canUndo && (
              <button
                type="button" disabled={pending}
                onClick={() => start(async () => {
                  const r = await undoNoticeAction(n.id);
                  toast(r.ok ? { tone: 'ai', message: 'Cambio de la IA deshecho' } : { tone: 'error', message: r.error });
                })}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-fg px-3 font-mono text-[10px] font-bold uppercase tracking-[.12em] hover:bg-hover"
              >
                <Undo2 size={12} aria-hidden="true" />Deshacer
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}
