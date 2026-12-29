import { notFound } from 'next/navigation';
import { getList } from '@/core/lists';
import { getDb } from '@/db';
import { TaskPage } from '@/components/task-page';
import { requireUser } from '@/lib/auth';
import { withIcon } from '@/lib/emoji';

export default async function ListPage({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string; m?: string }> }) {
  const { id } = await params;
  const { t, m } = await searchParams;
  const user = await requireUser();
  const list = await getList(await getDb(), user.id, id).then(withIcon, () => null);
  if (!list) notFound();
  return <TaskPage title={list.name} filter={{ listId: list.id }} context={{ listId: list.id }} selectedTaskId={t} mode={m} />;
}
