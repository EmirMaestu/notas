import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn, boolean, check, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';
import { DEFAULT_TIMEZONE } from '../core/dates';

const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const users = pgTable('users', {
  id: id(),
  email: text('email').notNull().unique(),
  /** NULL = la cuenta se creó con Google y no tiene contraseña. */
  passwordHash: text('password_hash'),
  /** Identificador estable de la cuenta de Google (claim `sub`). NULL = nunca entró con Google. */
  googleSub: text('google_sub').unique(),
  /** Identificador de la cuenta Patio (claim `sub`). NULL = todavía no entró con Patio. */
  patioSub: text('patio_sub').unique(),
  name: text('name').notNull().default(''),
  timezone: text('timezone').notNull().default(DEFAULT_TIMEZONE),
  /** Recordatorio por defecto para tareas con hora (minutos antes: 0, 15 o 60). NULL = ninguno. */
  reminderDefaultMinutes: integer('reminder_default_minutes'),
  /** Hora local (HH:mm) de los recordatorios «el mismo día» / «el día anterior». */
  allDayReminderTime: text('all_day_reminder_time').notNull().default('09:00'),
  /** Resumen diario de Hoy y vencidas, a `digest_time` (hora local). */
  digestEnabled: boolean('digest_enabled').notNull().default(false),
  digestTime: text('digest_time').notNull().default('08:00'),
  /** Avisar cuando otra persona me asigna una tarea. */
  notifyAssigned: boolean('notify_assigned').notNull().default(true),
  createdAt: createdAt(),
});

export const folders = pgTable('folders', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  /** Icono elegido (clave de ICON_CATALOG); null = el parecido al emoji del nombre, si tiene. */
  icon: text('icon'),
  sortOrder: integer('sort_order').notNull().default(0),
  externalId: text('external_id'),
}, (t) => [
  index('folders_user_idx').on(t.userId),
  uniqueIndex('folders_user_external_idx').on(t.userId, t.externalId),
]);

export const lists = pgTable('lists', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  folderId: uuid('folder_id').references(() => folders.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  color: text('color'),
  /** Icono elegido (clave de ICON_CATALOG); null = el parecido al emoji del nombre, si tiene. */
  icon: text('icon'),
  sortOrder: integer('sort_order').notNull().default(0),
  isInbox: boolean('is_inbox').notNull().default(false),
  externalId: text('external_id'),
  /** Clave de los IDs cortos de sus tareas (TRAB → TRAB-42). Mayúsculas, 1 a 6 letras o dígitos. */
  key: text('key').notNull().default('NOTA'),
  /** Próximo número de tarea de la lista (los IDs cortos no se reutilizan). */
  nextNumber: integer('next_number').notNull().default(1),
  /** false = lista simple (Compras): sin estados intermedios, solo el checkbox. */
  statesEnabled: boolean('states_enabled').notNull().default(true),
}, (t) => [
  index('lists_user_idx').on(t.userId),
  uniqueIndex('lists_user_external_idx').on(t.userId, t.externalId),
  uniqueIndex('lists_one_inbox_per_user_idx').on(t.userId).where(sql`${t.isInbox}`),
]);

/** Miembros de una lista compartida (el dueño es `lists.user_id` y no figura acá). */
export const listMembers = pgTable('list_members', {
  listId: uuid('list_id').notNull().references(() => lists.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.listId, t.userId] }),
  index('list_members_user_idx').on(t.userId),
]);

export const tasks = pgTable('tasks', {
  id: id(),
  /** Quién creó la tarea (auditoría e import). El acceso se decide por la lista, no por esta columna. */
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  listId: uuid('list_id').notNull().references(() => lists.id, { onDelete: 'cascade' }),
  assigneeId: uuid('assignee_id').references(() => users.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  dueDate: date('due_date', { mode: 'string' }),
  dueTime: text('due_time'),
  priority: integer('priority').notNull().default(0),
  status: text('status', { enum: ['pending', 'completed'] }).notNull().default('pending'),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  sortOrder: integer('sort_order').notNull().default(0),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  externalId: text('external_id'),
  /** Origen: 'web' (agregado rápido) o 'mcp:<cliente>' (client_name OAuth o nombre del token). NULL = anterior o importada. */
  createdVia: text('created_via'),
  /** Número dentro de la lista: con `lists.key` forma el ID corto (TRAB-42). */
  number: integer('number').notNull().default(0),
  /**
   * Estado del flujo. `status` sigue siendo abierta/cerrada (pending/completed): 'done' y 'canceled' son completed;
   * el resto, pending.
   */
  state: text('state', { enum: ['todo', 'in_progress', 'in_review', 'done', 'canceled'] }).notNull().default('todo'),
  /** Tarea padre (misma lista, hasta 3 niveles). Al borrar el padre de verdad, las hijas se borran con él. */
  parentId: uuid('parent_id').references((): AnyPgColumn => tasks.id, { onDelete: 'cascade' }),
  /** Tamaño estimado (pondera el progreso del padre). */
  estimate: text('estimate', { enum: ['XS', 'S', 'M', 'L', 'XL'] }),
  /** Repetición: 'daily' | 'weekly' | 'monthly' | 'yearly' | 'weekdays', opcionalmente con intervalo ('weekly:2'). */
  recurrence: text('recurrence'),
  /** Plan de hoy: fecha (local) en que se agregó al plan. */
  plannedFor: date('planned_for', { mode: 'string' }),
  /** Hito al que pertenece (opcional). */
  milestoneId: uuid('milestone_id').references((): AnyPgColumn => milestones.id, { onDelete: 'set null' }),
}, (t) => [
  index('tasks_user_idx').on(t.userId),
  index('tasks_list_idx').on(t.listId),
  index('tasks_assignee_idx').on(t.assigneeId),
  uniqueIndex('tasks_user_external_idx').on(t.userId, t.externalId),
  index('tasks_parent_idx').on(t.parentId),
  index('tasks_list_number_idx').on(t.listId, t.number),
]);

/** Vínculo dirigido entre tareas: `from` bloquea / se relaciona con / duplica / se desprende de `to`. */
export const taskLinks = pgTable('task_links', {
  id: id(),
  fromTaskId: uuid('from_task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  toTaskId: uuid('to_task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  kind: text('kind', { enum: ['blocks', 'relates', 'duplicates', 'spawned_from'] }).notNull(),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('task_links_pair_idx').on(t.fromTaskId, t.toTaskId, t.kind),
  index('task_links_to_idx').on(t.toTaskId),
  check('task_links_not_self', sql`"from_task_id" <> "to_task_id"`),
]);

/**
 * Actividad de una tarea: cambios (kind = created, state, completed, reopened, assigned, moved, parent, link, unlink,
 * edited, deleted, restored) y comentarios (kind = comment, payload.text). `via` = 'web' o 'mcp:<cliente>'.
 */
export const taskEvents = pgTable('task_events', {
  id: id(),
  taskId: uuid('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
  via: text('via'),
  kind: text('kind').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [index('task_events_task_idx').on(t.taskId, t.createdAt)]);

/** Hito: objetivo con fecha que agrupa tareas de varias listas del usuario. */
export const milestones = pgTable('milestones', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  dueDate: date('due_date', { mode: 'string' }),
  description: text('description').notNull().default(''),
  createdAt: createdAt(),
}, (t) => [index('milestones_user_idx').on(t.userId)]);

/** Vista guardada: filtros combinables, fijables en la barra lateral. */
export const savedViews = pgTable('saved_views', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  filters: jsonb('filters').$type<Record<string, unknown>>().notNull().default({}),
  pinned: boolean('pinned').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: createdAt(),
}, (t) => [index('saved_views_user_idx').on(t.userId)]);

/** Plantilla: un padre con hijas reutilizable. `items` = [{ title, children?: [...] }]. */
export const taskTemplates = pgTable('task_templates', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  items: jsonb('items').$type<TemplateItem[]>().notNull().default([]),
  createdAt: createdAt(),
}, (t) => [index('task_templates_user_idx').on(t.userId)]);

export interface TemplateItem {
  title: string;
  children?: TemplateItem[];
}

/** Novedades in-app: asignaciones, menciones, desbloqueos, acciones de la IA. */
export const inboxNotices = pgTable('inbox_notices', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  taskId: uuid('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
  actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
  via: text('via'),
  kind: text('kind').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  readAt: timestamp('read_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('inbox_notices_user_idx').on(t.userId, t.createdAt)]);

export const subtasks = pgTable('subtasks', {
  id: id(),
  taskId: uuid('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  done: boolean('done').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
}, (t) => [index('subtasks_task_idx').on(t.taskId)]);

export const tags = pgTable('tags', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  color: text('color'),
}, (t) => [uniqueIndex('tags_user_name_idx').on(t.userId, t.name)]);

export const taskTags = pgTable('task_tags', {
  taskId: uuid('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  tagId: uuid('tag_id').notNull().references(() => tags.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.taskId, t.tagId] })]);

export const sessions = pgTable('sessions', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  /** Sesión de la cuenta Patio que la abrió (claim `sid`): si se cierra allá, se corta acá. */
  patioSid: text('patio_sid'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: createdAt(),
}, (t) => [index('sessions_user_idx').on(t.userId), index('sessions_patio_idx').on(t.patioSid)]);

/** Tokens personales para el MCP (`ntk_…`). Solo se guarda el hash; `prefix` sirve para reconocerlos en la UI. */
export const apiTokens = pgTable('api_tokens', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  prefix: text('prefix').notNull(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  createdAt: createdAt(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
}, (t) => [index('api_tokens_user_idx').on(t.userId)]);

/** Clientes OAuth registrados por registro dinámico (RFC 7591). Todos son públicos (sin secreto). */
export const oauthClients = pgTable('oauth_clients', {
  clientId: text('client_id').primaryKey(),
  clientName: text('client_name').notNull(),
  redirectUris: jsonb('redirect_uris').$type<string[]>().notNull(),
  createdAt: createdAt(),
});

/** Códigos de autorización (hash), de un solo uso. `family_id` = tokens emitidos al canjearlo. */
export const oauthCodes = pgTable('oauth_codes', {
  codeHash: text('code_hash').primaryKey(),
  clientId: text('client_id').notNull().references(() => oauthClients.clientId, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  redirectUri: text('redirect_uri').notNull(),
  codeChallenge: text('code_challenge').notNull(),
  scope: text('scope').notNull(),
  resource: text('resource').notNull(),
  familyId: uuid('family_id'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('oauth_codes_user_idx').on(t.userId)]);

/**
 * Par access/refresh emitido a un cliente (hashes). Cada refresh revoca la fila y crea otra con el mismo
 * `family_id`; reusar un refresh viejo revoca toda la familia.
 */
export const oauthTokens = pgTable('oauth_tokens', {
  id: id(),
  familyId: uuid('family_id').notNull(),
  /** Cuándo se canjeó el código que originó la familia: las rotaciones lo heredan (vida absoluta del refresh). */
  familyCreatedAt: timestamp('family_created_at', { withTimezone: true }).notNull().defaultNow(),
  accessTokenHash: text('access_token_hash').notNull().unique(),
  refreshTokenHash: text('refresh_token_hash').notNull().unique(),
  clientId: text('client_id').notNull().references(() => oauthClients.clientId, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  scope: text('scope').notNull(),
  resource: text('resource').notNull(),
  accessExpiresAt: timestamp('access_expires_at', { withTimezone: true }).notNull(),
  refreshExpiresAt: timestamp('refresh_expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [
  index('oauth_tokens_user_idx').on(t.userId),
  index('oauth_tokens_client_idx').on(t.clientId),
  index('oauth_tokens_family_idx').on(t.familyId),
]);

/**
 * Recordatorio de una persona en una tarea (cada miembro de una lista compartida tiene el suyo).
 * kind 'before' = `offset_minutes` antes de la fecha+hora; 'same_day' / 'day_before' = a `users.all_day_reminder_time`.
 */
export const taskReminders = pgTable('task_reminders', {
  taskId: uuid('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind', { enum: ['before', 'same_day', 'day_before'] }).notNull(),
  offsetMinutes: integer('offset_minutes'),
  /** Cuándo se puso o cambió: un instante anterior a esto no se avisa (sería un aviso atrasado). */
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.taskId, t.userId] }),
  index('task_reminders_user_idx').on(t.userId),
  check(
    'task_reminders_kind_offset_check',
    sql`("kind" = 'before' AND "offset_minutes" IS NOT NULL AND "offset_minutes" IN (0, 5, 15, 30, 60, 1440)) OR ("kind" IN ('same_day', 'day_before') AND "offset_minutes" IS NULL)`,
  ),
]);

/** Suscripciones Web Push (una por navegador/dispositivo). El endpoint identifica al dispositivo. */
export const pushSubscriptions = pgTable('push_subscriptions', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  userAgent: text('user_agent'),
  createdAt: createdAt(),
  lastSuccessAt: timestamp('last_success_at', { withTimezone: true }),
  failureCount: integer('failure_count').notNull().default(0),
}, (t) => [index('push_subscriptions_user_idx').on(t.userId)]);

/**
 * Avisos ya mandados (o reclamados para mandar). La unicidad de (usuario, tipo, clave) hace que un aviso salga
 * a lo sumo una vez aunque el proceso se reinicie. Se purgan a los 30 días.
 */
export const notificationDeliveries = pgTable('notification_deliveries', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  taskId: uuid('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
  kind: text('kind', { enum: ['reminder', 'digest', 'assigned', 'test'] }).notNull(),
  fireKey: text('fire_key').notNull(),
  sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('notification_deliveries_key_idx').on(t.userId, t.kind, t.fireKey),
  index('notification_deliveries_sent_idx').on(t.sentAt),
]);
