import { todayIn, addDays } from '@/core/dates';
import { sharedListOwners } from '@/core/lists';
import { countUnreadNotices, listSavedViews } from '@/core/saved-views';
import { listTags } from '@/core/tags';
import { countOpenByList, countTasks } from '@/core/tasks';
import { getDb } from '@/db';
import { AppShell } from '@/components/app-shell';
import { Sidebar } from '@/components/sidebar';
import { requireUser } from '@/lib/auth';
import { getFolders, getLists } from '@/lib/data';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const db = await getDb();
  const today = todayIn(user.timezone);
  const yesterday = addDays(today, -1);
  // Todo en paralelo: la barra y la paleta se arman con una tanda de consultas cortas.
  const [lists, folders, tags, owners, inbox, todayCount, assigned, notices, views, listCounts, overdue, blocked, undated] = await Promise.all([
    getLists(user.id), getFolders(user.id), listTags(db, user.id), sharedListOwners(db, user.id),
    countTasks(db, user.id, { view: 'inbox' }), countTasks(db, user.id, { view: 'today' }),
    countTasks(db, user.id, { view: 'assigned' }), countUnreadNotices(db, user.id), listSavedViews(db, user.id),
    countOpenByList(db, user.id),
    // Revisión: lo vencido, lo bloqueado y lo importante sin fecha.
    countTasks(db, user.id, { dueBefore: yesterday }), countTasks(db, user.id, { blocked: true }),
    countTasks(db, user.id, { noDue: true, minPriority: 3 }),
  ]);
  return (
    <AppShell
      user={user} today={today} unread={notices}
      lists={lists.map((l) => ({ id: l.id, name: l.name, key: l.key, color: l.color, icon: l.icon, isInbox: l.isInbox }))}
      extras={{ tags: tags.map((t) => t.name), views: views.map((v) => ({ id: v.id, name: v.name })), assigned, notices }}
      sidebar={(
        <Sidebar
          user={user} lists={lists} folders={folders} owners={owners} listCounts={listCounts}
          counts={{ inbox, today: todayCount, review: overdue + blocked + undated, notices, assigned }}
          views={views.filter((v) => v.pinned).map((v) => ({ id: v.id, name: v.name }))}
        />
      )}
    >
      {children}
    </AppShell>
  );
}
