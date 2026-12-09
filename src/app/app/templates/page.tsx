import { listTemplates } from '@/core/saved-views';
import { getDb } from '@/db';
import { requireUser } from '@/lib/auth';
import { getLists } from '@/lib/data';
import { PageFrame } from '@/components/pages/page-frame';
import { TemplateBoard } from '@/components/pages/template-board';

export default async function TemplatesPage() {
  const user = await requireUser();
  const [templates, lists] = await Promise.all([listTemplates(await getDb(), user.id), getLists(user.id)]);
  return (
    <PageFrame title="Plantillas" meta="Un padre con sus hijas, listo para repetir" stats={[{ label: `${templates.length} plantillas` }]}>
      <TemplateBoard
        templates={templates.map((t) => ({ id: t.id, name: t.name, items: t.items }))}
        lists={lists.filter((l) => l.role === 'owner' || l.isInbox).map((l) => ({ id: l.id, name: l.name, isInbox: l.isInbox }))}
      />
    </PageFrame>
  );
}
