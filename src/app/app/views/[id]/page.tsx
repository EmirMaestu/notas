import { notFound } from 'next/navigation';
import { addDays, todayIn } from '@/core/dates';
import { getSavedView, toTaskFilter, type SavedFilters } from '@/core/saved-views';
import { getDb } from '@/db';
import { requireUser } from '@/lib/auth';
import { getLists } from '@/lib/data';
import { TaskPage } from '@/components/task-page';
import { ViewFilterBar } from '@/components/pages/view-filter-bar';

function parseFilters(raw?: string): SavedFilters | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as unknown;
    return value && typeof value === 'object' ? (value as SavedFilters) : null;
  } catch {
    return null;
  }
}

/** Vista guardada (o una nueva, con /app/views/new): filtros combinables sobre todas las tareas. */
export default async function SavedViewPage({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string; f?: string }> }) {
  const { id } = await params;
  const { t, f } = await searchParams;
  const user = await requireUser();
  const db = await getDb();
  const view = id === 'new' ? null : await getSavedView(db, user.id, id).catch(() => null);
  if (id !== 'new' && !view) notFound();
  const draft = parseFilters(f);
  const filters: SavedFilters = draft ?? view?.filters ?? { states: ['todo', 'in_progress', 'in_review'] };
  const lists = (await getLists(user.id)).map((l) => ({ id: l.id, name: l.name }));
  const today = todayIn(user.timezone);
  return (
    <TaskPage
      title={view?.name ?? 'Vista nueva'} filter={toTaskFilter(filters, today, addDays)} context={{}} selectedTaskId={t}
      toolbar={
        <ViewFilterBar
          id={view?.id} name={view?.name ?? ''} pinned={view?.pinned ?? true} filters={filters} dirty={Boolean(draft) || !view} lists={lists}
        />
      }
    />
  );
}
