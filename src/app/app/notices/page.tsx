import { listNotices } from '@/core/saved-views';
import { getDb } from '@/db';
import { requireUser } from '@/lib/auth';
import { PageFrame } from '@/components/pages/page-frame';
import { NoticeList } from '@/components/pages/notice-list';

export default async function NoticesPage() {
  const user = await requireUser();
  const notices = await listNotices(await getDb(), user.id);
  const unread = notices.filter((n) => !n.readAt).length;
  return (
    <PageFrame title="Novedades" meta="Lo que te asignan, te mencionan o hace una IA" stats={unread ? [{ label: `${unread} sin leer` }] : []}>
      <NoticeList
        notices={notices.map((n) => ({
          id: n.id, kind: n.kind, via: n.via, taskId: n.taskId, payload: n.payload as Record<string, unknown>,
          read: Boolean(n.readAt), createdAt: n.createdAt.toISOString(), actor: { name: n.actorName ?? '', email: n.actorEmail ?? '' },
        }))}
        now={new Date().toISOString()} timezone={user.timezone}
      />
    </PageFrame>
  );
}
