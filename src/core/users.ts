import bcrypt from 'bcryptjs';
import { type SQL, and, eq, isNull } from 'drizzle-orm';
import { lists, users } from '@/db/schema';
import type { DB } from '@/db/types';
import { DEFAULT_TIMEZONE, canonicalTimezone } from './dates';
import { NotFoundError, ValidationError, isUniqueViolation, isUuid } from './errors';

export type User = typeof users.$inferSelect;
/** Usuario sin sus credenciales: es lo único que sale de este módulo. */
export type PublicUser = Omit<User, 'passwordHash' | 'googleSub' | 'patioSub'>;

// Hash bcrypt (costo 10) de un valor aleatorio; permite igualar el tiempo de respuesta cuando el email no existe o no tiene contraseña.
const DUMMY_HASH = '$2a$10$A/29KOVn48snZfqFFkYgMOBFGZXsbN0X563XghEa8ae7Z363xWSka';

function toPublic(user: User): PublicUser {
  const publicUser: Partial<User> = { ...user };
  delete publicUser.passwordHash;
  delete publicUser.googleSub;
  delete publicUser.patioSub;
  return publicUser as PublicUser;
}

export { DEFAULT_TIMEZONE };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface CreateUserInput {
  email: string;
  password: string;
  name?: string;
  timezone?: string;
}

function checkTimezone(timezone: string): string {
  const canonical = canonicalTimezone(timezone);
  if (!canonical) throw new ValidationError(`Zona horaria inválida: ${timezone}`);
  return canonical;
}

async function insertUser(db: DB, values: typeof users.$inferInsert): Promise<PublicUser> {
  return db.transaction(async (tx) => {
    const [user] = await tx.insert(users).values(values).returning();
    await tx.insert(lists).values({ userId: user.id, name: 'Bandeja', isInbox: true, key: 'BAND' });
    return toPublic(user);
  });
}

/** Crea un usuario con contraseña y su lista Bandeja. La web ya no lo usa (las altas son con Google): scripts y tests. */
export async function createUser(db: DB, input: CreateUserInput): Promise<PublicUser> {
  if (typeof input.email !== 'string') throw new ValidationError('Email inválido');
  if (typeof input.password !== 'string') throw new ValidationError('La contraseña debe ser texto');
  if (input.name !== undefined && typeof input.name !== 'string') throw new ValidationError('El nombre debe ser texto');
  const name = input.name?.trim() ?? '';
  if (name.length > 100) throw new ValidationError('El nombre no puede superar los 100 caracteres');
  const email = input.email.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new ValidationError('Email inválido');
  if (input.password.trim().length < 8) throw new ValidationError('La contraseña debe tener al menos 8 caracteres');
  if (Buffer.byteLength(input.password, 'utf8') > 72) throw new ValidationError('La contraseña no puede superar los 72 bytes');
  const timezone = checkTimezone(input.timezone ?? DEFAULT_TIMEZONE);

  const existing = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (existing) throw new ValidationError('Ya existe un usuario con ese email');

  const passwordHash = await bcrypt.hash(input.password, 10);
  try {
    return await insertUser(db, { email, passwordHash, name, timezone });
  } catch (err) {
    if (isUniqueViolation(err)) throw new ValidationError('Ya existe un usuario con ese email');
    throw err;
  }
}

/** Identidad que Google ya verificó (ver src/lib/google-oauth.ts). */
export interface GoogleIdentity {
  sub: string;
  email: string;
  name: string;
  /** Google garantiza que quien entra controla HOY ese email (Gmail o Google Workspace). */
  emailAuthoritative: boolean;
}

/**
 * Devuelve el usuario de esa cuenta de Google. La primera vez vincula la cuenta existente con el mismo email
 * o, si no hay, crea una nueva.
 */
export async function findOrCreateGoogleUser(db: DB, identity: GoogleIdentity): Promise<PublicUser> {
  const bySub = () => db.query.users.findFirst({ where: eq(users.googleSub, identity.sub) });
  const known = await bySub();
  if (known) return toPublic(known);

  const email = identity.email.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new ValidationError('Email inválido');
  const existing = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (existing) {
    // Sin esa garantía, el email pudo cambiar de dueño después de verificarse en Google: no alcanza para vincular.
    if (existing.googleSub || !identity.emailAuthoritative) {
      throw new ValidationError('Ya existe un usuario con ese email');
    }
    const [linked] = await db.update(users).set({ googleSub: identity.sub })
      .where(and(eq(users.id, existing.id), isNull(users.googleSub))).returning();
    if (linked) return toPublic(linked);
  } else {
    try {
      return await insertUser(db, {
        email, googleSub: identity.sub, name: identity.name.trim().slice(0, 100), timezone: DEFAULT_TIMEZONE,
      });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
  }
  // Otro ingreso simultáneo ganó la carrera: si fue el de esta misma cuenta de Google, sirve igual.
  const winner = await bySub();
  if (!winner) throw new ValidationError('Ya existe un usuario con ese email');
  return toPublic(winner);
}

/** Identidad que la cuenta Patio ya verificó (ver src/lib/patio.ts). */
export interface PatioIdentity {
  sub: string;
  email: string;
  /** Patio garantiza que la persona controla hoy ese correo. */
  emailVerified: boolean;
  name: string;
  /** Cuenta de Google unida a esa cuenta Patio. */
  googleSub: string | null;
}

/**
 * Usuario de esa cuenta Patio. La primera vez une la cuenta que ya existe (por la cuenta de Google con la que entraba o
 * por el correo) o, si no hay, crea una nueva.
 */
export async function enterWithPatio(db: DB, identity: PatioIdentity): Promise<PublicUser> {
  const bySub = () => db.query.users.findFirst({ where: eq(users.patioSub, identity.sub) });
  const known = await bySub();
  if (known) return toPublic(known);
  if (!identity.emailVerified) throw new ValidationError('El correo no está verificado');

  const email = identity.email.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new ValidationError('Email inválido');
  const link = async (owner: SQL) => (await db.update(users).set({ patioSub: identity.sub }).where(and(owner, isNull(users.patioSub))).returning())[0];
  const linked = (identity.googleSub ? await link(eq(users.googleSub, identity.googleSub)) : undefined) ?? await link(eq(users.email, email));
  if (linked) return toPublic(linked);
  try {
    return await insertUser(db, {
      email, patioSub: identity.sub, googleSub: identity.googleSub, name: identity.name.trim().slice(0, 100), timezone: DEFAULT_TIMEZONE,
    });
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    // Otro ingreso simultáneo ganó la carrera, o esa cuenta de Notas ya es de otra cuenta Patio.
    const winner = await bySub();
    if (!winner) throw new ValidationError('Ya existe un usuario con ese email');
    return toPublic(winner);
  }
}

export async function verifyCredentials(db: DB, email: string, password: string): Promise<PublicUser | null> {
  const user = await db.query.users.findFirst({ where: eq(users.email, email.trim().toLowerCase()) });
  if (!user?.passwordHash) {
    await bcrypt.compare(password, DUMMY_HASH);
    return null;
  }
  return (await bcrypt.compare(password, user.passwordHash)) ? toPublic(user) : null;
}

export async function getUser(db: DB, userId: string): Promise<PublicUser> {
  if (!isUuid(userId)) throw new NotFoundError('El usuario');
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!user) throw new NotFoundError('El usuario');
  return toPublic(user);
}

export async function updateUserTimezone(db: DB, userId: string, timezone: string): Promise<PublicUser> {
  const canonical = checkTimezone(timezone);
  await getUser(db, userId);
  const [user] = await db.update(users).set({ timezone: canonical }).where(eq(users.id, userId)).returning();
  return toPublic(user);
}
