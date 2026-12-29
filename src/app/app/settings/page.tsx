import { cookies } from 'next/headers';
import Link from 'next/link';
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
import { SettingRow, ShortcutsRow } from '@/components/setting-row';
import { ThemeForm } from '@/components/theme-form';
import { TimezoneForm } from '@/components/timezone-form';
import { mcpResourceUrl } from '@/lib/app-url';
import { requireUser } from '@/lib/auth';
import { formatAgo, formatShortDate } from '@/lib/format';
import { vapidPublicKey } from '@/lib/push';
import { THEME_COOKIE, parseTheme } from '@/lib/theme';

/** Sección de Ajustes: título, una línea que explica y las filas. */
function Section({ title, hint, children, index }: { title: string; hint?: string; children: React.ReactNode; index: number }) {
  return (
    <section aria-labelledby={`ajustes-${index}`} className="stagger" style={{ '--i': index } as React.CSSProperties}>
      <h2 id={`ajustes-${index}`} className="text-title">{title}</h2>
      {hint && <p className="mt-1 text-body-lg text-soft">{hint}</p>}
      <div className="mt-3 divide-y divide-line">{children}</div>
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
    <PageFrame title="Configuración">
      <div className="flex max-w-[640px] flex-col gap-10">
        <Section title="Cuenta" index={0}>
          <div className="flex flex-wrap items-center gap-4 py-3">
            <Avatar person={user} size={48} />
            <div className="min-w-0 flex-1 basis-40">
              <p className="truncate text-body-lg font-semibold">{user.name || user.email}</p>
              {user.name && <p className="truncate text-body text-muted">{user.email}</p>}
            </div>
            <form action={logoutAction} className="max-sm:w-full">
              <LogoutButton />
            </form>
          </div>
        </Section>

        <Section title="Apariencia y zona" index={1}>
          <SettingRow label="Tema" hint="«Sistema» sigue el de tu dispositivo." group>
            <ThemeForm current={theme} />
          </SettingRow>
          <ShortcutsRow />
          <TimezoneForm current={user.timezone} zones={zones} />
        </Section>

        <Section title="Avisos" hint="Elegí qué te avisamos y cuándo." index={2}>
          <PushDevice publicKey={vapidPublicKey()} devices={devices} />
          <NotificationPrefsForm initial={notificationPrefsOf(user)} />
        </Section>

        <Section title="Conexión con IA" hint="Conectá Claude, ChatGPT u otra IA para que lea y ordene tus tareas." index={3}>
          <AiConnection
            mcpUrl={mcpResourceUrl()}
            tokens={tokens.map((t) => ({
              id: t.id, name: t.name, prefix: t.prefix,
              detail: `Creado el ${day(t.createdAt)}, último uso: ${lastUse(t.lastUsedAt)}`,
            }))}
            connections={connections.map((c) => ({
              clientId: c.clientId, clientName: c.clientName,
              detail: `${c.connectedAt ? `Conectada el ${day(c.connectedAt)}, último uso` : 'Último uso'}: ${lastUse(c.lastUsedAt)}`,
            }))}
          />
        </Section>

        <p className="text-body text-muted">
          <Link href="/privacidad" className="pui-link">Política de privacidad</Link>
        </p>
      </div>
    </PageFrame>
  );
}
