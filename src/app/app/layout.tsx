import { addDays, todayIn } from '@/core/dates';
import { sharedListOwners } from '@/core/lists';
import { countUnreadNotices, listSavedViews, toTaskFilter } from '@/core/saved-views';
import { listTags } from '@/core/tags';
import { countTasks } from '@/core/tasks';
import { getDb } from '@/db';
import { AppShell } from '@/components/app-shell';
import { Sidebar } from '@/components/sidebar';
import { requireUser } from '@/lib/auth';
import { getFolders, getLists } from '@/lib/data';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const db = await getDb();
  const today = todayIn(user.timezone);
  const [lists, folders, tags, owners, inbox, todayCount, next7, assigned, notices, views] = await Promise.all([
    getLists(user.id), getFolders(user.id), listTags(db, user.id), sharedListOwners(db, user.id),
    countTasks(db, user.id, { view: 'inbox' }), countTasks(db, user.id, { view: 'today' }),
    countTasks(db, user.id, { view: 'next7' }), countTasks(db, user.id, { view: 'assigned' }),
    countUnreadNotices(db, user.id), listSavedViews(db, user.id),
  ]);
  const pinned = await Promise.all(views.filter((v) => v.pinned).map(async (v) => {
    const { limit: _limit, ...filter } = toTaskFilter(v.filters, today, addDays);
    void _limit;
    const count = await countTasks(db, user.id, filter).catch(() => 0);
    return { id: v.id, name: v.name, count };
  }));
  return (
    <AppShell
      user={user}
      lists={lists.map((l) => ({ id: l.id, name: l.name, key: l.key, color: l.color }))}
      sidebar={(
        <Sidebar
          user={user} lists={lists} folders={folders} tags={tags} owners={owners} pinned={pinned}
          counts={{ inbox, today: todayCount, next7, assigned, notices }}
        />
      )}
    >
      {children}
    </AppShell>
  );
}
