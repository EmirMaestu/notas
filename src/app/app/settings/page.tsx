import { cookies } from 'next/headers';
import { logoutAction } from '@/app/(auth)/actions';
import { listApiTokens } from '@/core/api-tokens';
import { DEFAULT_TIMEZONE } from '@/core/dates';
import { notificationPrefsOf } from '@/core/notification-prefs';
import { listOAuthConnections } from '@/core/oauth';
import { countPushSubscriptions } from '@/core/push-subscriptions';
import { getDb } from '@/db';
import { AiConnection } from '@/components/ai-connection';
import { Avatar } from '@/components/avatar';
import { LogoutButton } from '@/components/logout-button';
import { NotificationPrefsForm } from '@/components/notification-prefs-form';
import { PageFrame } from '@/components/pages/page-frame';
import { PushDevice } from '@/components/push-device';
import { ThemeForm } from '@/components/theme-form';
import { TimezoneForm } from '@/components/timezone-form';
import { mcpResourceUrl } from '@/lib/app-url';
import { requireUser } from '@/lib/auth';
import { formatAgo, formatShortDate } from '@/lib/format';
import { vapidPublicKey } from '@/lib/push';
import { THEME_COOKIE, parseTheme } from '@/lib/theme';

/** Fila de Ajustes: etiqueta Phudu a la izquierda (200 px) y el control a la derecha, separadas por una línea. */
function Row({ title, children, top = false, index }: { title: string; children: React.ReactNode; top?: boolean; index: number }) {
  return (
    <section
      aria-labelledby={`ajustes-${index}`}
      className={`stagger grid min-h-[60px] grid-cols-1 gap-x-6 gap-y-2 border-b border-line py-3.5 md:grid-cols-[200px_minmax(0,1fr)] ${top ? 'items-start' : 'items-center'}`}
      style={{ '--i': index } as React.CSSProperties}
    >
      <h2 id={`ajustes-${index}`} className={`font-display text-[16px] font-bold uppercase leading-none ${top ? 'md:pt-1.5' : ''}`}>{title}</h2>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

export default async function SettingsPage() {
  const user = await requireUser();
  const db = await getDb();
  const [tokens, connections, devices] = await Promise.all([
    listApiTokens(db, user.id), listOAuthConnections(db, user.id), countPushSubscriptions(db, user.id),
  ]);
  // ICU no siempre lista el nombre actual de Buenos Aires; se agregan el default y el valor actual.
  const zones = [...new Set([...Intl.supportedValuesOf('timeZone'), DEFAULT_TIMEZONE, user.timezone])].sort();
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  // Fechas armadas acá, en la zona del usuario: el cliente las recibe como texto.
  const now = new Date();
  const day = (d: Date) => formatShortDate(d, user.timezone);
  const lastUse = (d: Date | null) => (d ? formatAgo(d, now, user.timezone) : 'nunca');

  return (
    <PageFrame title="Ajustes">
      <div className="-mt-1 border-t border-fg">
        <Row title="Cuenta" index={0}>
          <div className="flex flex-wrap items-center gap-3">
            <Avatar person={user} size={24} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px]">{user.name || user.email}</p>
              {user.name && <p className="meta-10 truncate normal-case tracking-normal text-muted">{user.email}</p>}
            </div>
            <form action={logoutAction}>
              <LogoutButton />
            </form>
          </div>
        </Row>

        <Row title="Tema" index={1}>
          <ThemeForm current={theme} />
        </Row>

        <Row title="Zona horaria" index={2}>
          <TimezoneForm current={user.timezone} zones={zones} />
        </Row>

        <Row title="Avisos" index={3} top>
          <div className="flex flex-col">
            <PushDevice publicKey={vapidPublicKey()} devices={devices} />
            <NotificationPrefsForm initial={notificationPrefsOf(user)} />
          </div>
        </Row>

        <Row title="Conexión con IA" index={4} top>
          <AiConnection
            mcpUrl={mcpResourceUrl()}
            tokens={tokens.map((t) => ({
              id: t.id, name: t.name, prefix: t.prefix,
              detail: `Creado el ${day(t.createdAt)} · último uso ${lastUse(t.lastUsedAt)}`,
            }))}
            connections={connections.map((c) => ({
              clientId: c.clientId, clientName: c.clientName,
              detail: `${c.connectedAt ? `Conectada el ${day(c.connectedAt)} · último uso` : 'Último uso'} ${lastUse(c.lastUsedAt)}`,
            }))}
          />
        </Row>
      </div>
    </PageFrame>
  );
}
