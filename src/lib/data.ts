import 'server-only';
import { cache } from 'react';
import { listFolders, listLists } from '@/core/lists';
import { getDb } from '@/db';
import { withIcon } from './emoji';

// Lo que ve la app: los emojis de los nombres guardados salen como iconos (withIcon). La IA, por MCP, recibe el nombre tal cual.

/** Listas del usuario (propias y compartidas con él, con su rol), memoizadas por request: el layout y la página las piden y solo se consulta una vez. */
export const getLists = cache(async (userId: string) => (await listLists(await getDb(), userId)).map(withIcon));

/** Carpetas del usuario, memoizadas por request (el layout y las páginas las piden y solo se consulta una vez). */
export const getFolders = cache(async (userId: string) => (await listFolders(await getDb(), userId)).map(withIcon));
