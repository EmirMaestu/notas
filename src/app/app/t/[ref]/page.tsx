import { notFound, redirect } from 'next/navigation';
import { getTask } from '@/core/tasks';
import { getDb } from '@/db';
import { requireUser } from '@/lib/auth';

/** Enlace estable a una tarea por id o ID corto (/app/t/TRAB-42): abre su lista con el detalle. */
export default async function TaskLink({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  const user = await requireUser();
  const task = await getTask(await getDb(), user.id, decodeURIComponent(ref)).catch(() => null);
  if (!task) notFound();
  redirect(`/app/list/${task.listId}?t=${task.id}`);
}
