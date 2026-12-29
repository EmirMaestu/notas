// Los emojis guardados en nombres y títulos se muestran como iconos. Módulo puro: lo usan el servidor, el cliente y el núcleo.

/** Iconos que se pueden elegir para una lista o carpeta: clave (se guarda en la base), nombre visible y emojis parecidos. */
export const ICON_CATALOG = [
  { key: 'home', label: 'Casa', emojis: '🏠🏡🏘🛖🏚' },
  { key: 'briefcase', label: 'Trabajo', emojis: '💼👔🧳👨‍💼👩‍💼' },
  { key: 'building', label: 'Edificio', emojis: '🏢🏬🏭🏗🏛🏦🏨🏙🏪🏤🏣⛪🕌' },
  { key: 'tower', label: 'Torre', emojis: '🗼📡🗽🏰🏯🛰' },
  { key: 'car', label: 'Auto', emojis: '🚗🚙🚘🚖🚕🏎🚓🛻🅿' },
  { key: 'truck', label: 'Camión', emojis: '🚚🚛🚜🚒🚑🚐' },
  { key: 'bus', label: 'Transporte', emojis: '🚌🚍🚎🚆🚇🚊🚉🚂🚋🚃🚄🚅' },
  { key: 'bike', label: 'Bici', emojis: '🚲🛵🏍🛴🚴' },
  { key: 'plane', label: 'Viajes', emojis: '✈🛫🛬🚁🗺🧭' },
  { key: 'ship', label: 'Barco', emojis: '🚢⛵🛥🚤⚓🛳⛴🛶' },
  { key: 'tent', label: 'Campamento', emojis: '🏕⛺🎒🥾🎪' },
  { key: 'mountain', label: 'Montaña', emojis: '⛰🏔🗻🌋🎿🏂⛷' },
  { key: 'beach', label: 'Playa', emojis: '🏖🏝🌴🥥🌊🏄' },
  { key: 'map-pin', label: 'Lugar', emojis: '📍📌🗾' },
  { key: 'globe', label: 'Mundo', emojis: '🌍🌎🌏🌐🪐' },
  { key: 'shopping-bag', label: 'Compras', emojis: '🛍👜👛👝' },
  { key: 'shopping-cart', label: 'Supermercado', emojis: '🛒🧺' },
  { key: 'utensils', label: 'Comida', emojis: '🍽🍴🥄🍳🥘🍲🍝🍜🍣🥗🍔🍟🌮🌯🥪🍖🍗🥩🔪👨‍🍳👩‍🍳🥖🍞🥐🧀🥚🍚🌭🥟' },
  { key: 'pizza', label: 'Pizza', emojis: '🍕' },
  { key: 'coffee', label: 'Café', emojis: '☕🍵🧉🫖🥛🥤🧃' },
  { key: 'drinks', label: 'Bebidas', emojis: '🍷🍺🍻🥂🍸🍹🍾🥃' },
  { key: 'fruit', label: 'Frutas y verduras', emojis: '🍎🍏🍐🍊🍋🍌🍉🍇🍓🍒🍑🥭🍍🥝🍅🥑🥦🥕🌽🥬🥒🧅🧄🥔' },
  { key: 'cake', label: 'Cumpleaños', emojis: '🎂🍰🧁🍩🍪🍫🍬🍭🍦🍨🍮' },
  { key: 'gift', label: 'Regalos', emojis: '🎁🎀' },
  { key: 'party', label: 'Fiesta', emojis: '🎉🎊🥳🎈🪅🪩🎆🎇🎄' },
  { key: 'settings', label: 'Ajustes', emojis: '⚙🔩🎛🎚' },
  { key: 'wrench', label: 'Arreglos', emojis: '🔧🛠🔨⚒🧰⛏🪛🪚👷🚧🪜🧱' },
  { key: 'paint', label: 'Arte y diseño', emojis: '🎨🖌🖍🖼🪄' },
  { key: 'bot', label: 'Automatización', emojis: '🤖🦾👾' },
  { key: 'laptop', label: 'Computadora', emojis: '💻🖥⌨🖱🖨💾💿📀🧑‍💻👨‍💻👩‍💻' },
  { key: 'phone', label: 'Teléfono', emojis: '📱📞☎📲📳' },
  { key: 'bug', label: 'Errores', emojis: '🐛🐞🪲🦟🕷🐜🪳' },
  { key: 'rocket', label: 'Lanzamiento', emojis: '🚀🛸' },
  { key: 'bulb', label: 'Ideas', emojis: '💡🔦🕯🧠💭' },
  { key: 'book', label: 'Lectura', emojis: '📚📖📕📗📘📙📓📔📒' },
  { key: 'study', label: 'Estudio', emojis: '🎓🏫🧑‍🎓👨‍🎓👩‍🎓📐📏✏' },
  { key: 'science', label: 'Ciencia', emojis: '🧪🔬🧬⚗🔭🧫' },
  { key: 'notes', label: 'Notas', emojis: '📝📄📃📑📋🗒📜✍🖊🖋✒🧾📰' },
  { key: 'folder', label: 'Archivos', emojis: '📁📂🗂🗃🗄📎🖇' },
  { key: 'box', label: 'Paquete', emojis: '📦🏷📮📫📬' },
  { key: 'calendar', label: 'Calendario', emojis: '📅📆🗓' },
  { key: 'clock', label: 'Tiempo', emojis: '⏰⏱⏲⌚⌛⏳🕐🕑🕒🕓🕔🕕🕖🕗🕘🕙🕚🕛🕰' },
  { key: 'chart', label: 'Resultados', emojis: '📊📈📉💹' },
  { key: 'money', label: 'Plata', emojis: '💰💵💴💶💷💸🤑🪙💳🏧' },
  { key: 'target', label: 'Objetivos', emojis: '🎯🏁🥅🚩' },
  { key: 'trophy', label: 'Logros', emojis: '🏆🥇🥈🥉🏅🎖👑' },
  { key: 'users', label: 'Personas', emojis: '👥👤👪👨‍👩‍👧👨‍👩‍👦👨‍👩‍👧‍👦👨‍👩‍👦‍👦👨‍👩‍👧‍👧👫👬👭🧑‍🤝‍🧑🙋👦👧👨👩🧑👴👵🤝🫂🤵👰' },
  { key: 'impersonate', label: 'Incógnito', emojis: '🕵🥷🎭🥸😎🕶' },
  { key: 'message', label: 'Charlas', emojis: '💬🗨🗯📢📣👋📧✉📩📨📥📤💌🗣' },
  { key: 'video', label: 'Películas', emojis: '🎬🎥📽🎞📺📹🍿' },
  { key: 'camera', label: 'Fotos', emojis: '📷📸' },
  { key: 'music', label: 'Música', emojis: '🎵🎶🎸🎹🎤🎧🥁🎺🎷🎻🎼🎙📻' },
  { key: 'game', label: 'Juegos', emojis: '🎮🕹🎲🧩♟🃏🎰🎳' },
  { key: 'gym', label: 'Entrenamiento', emojis: '🏋💪🤸🏃🚶🧘🥊🥋🤾👟' },
  { key: 'ball', label: 'Deportes', emojis: '⚽🏀🏈⚾🎾🏐🏉🎱🏓🏸🏒🏑' },
  { key: 'health', label: 'Salud', emojis: '🏥💊💉🩺🩹🦷🧑‍⚕👨‍⚕👩‍⚕😷🤒⚕' },
  { key: 'heart', label: 'Favoritos', emojis: '❤🧡💛💚💙💜🖤🤍🤎💕💖💗💓💞💘💝😍🥰💑💍❣' },
  { key: 'baby', label: 'Bebé', emojis: '👶🍼🧸🚼🤰👼' },
  { key: 'pet', label: 'Mascotas', emojis: '🐶🐕🐩🐱🐈🐾🦴🐹🐰🐇🐟🐠🐦🦜🐢🐴🐎' },
  { key: 'plant', label: 'Plantas', emojis: '🌱🌿🍀🌳🌲🌵🪴🍃🍂🍁🌾🌷🌸🌹🌻🌼🌺💐☘' },
  { key: 'sun', label: 'Sol', emojis: '☀🌞🌅🌄🌤⛅🌈🌇' },
  { key: 'moon', label: 'Noche', emojis: '🌙🌛🌜🌚🌝🌕🌑😴💤🛌🛏🌃' },
  { key: 'cloud', label: 'Clima', emojis: '☁🌧⛈🌩🌨☔🌂☂❄⛄☃🌬🌪' },
  { key: 'clean', label: 'Limpieza', emojis: '🧹🧼🧽🪣🧴🧻🚿🛁🛀🫧🚽🪥' },
  { key: 'clothes', label: 'Ropa', emojis: '👕👗👖🧥👚🧦👠👞👢🧢👒🎩🧣🧤👙🩳' },
  { key: 'door', label: 'Entrada', emojis: '🚪' },
  { key: 'key', label: 'Llaves', emojis: '🔑🗝' },
  { key: 'lock', label: 'Seguridad', emojis: '🔒🔐🔓🔏🛡👮🚨' },
  { key: 'law', label: 'Trámites', emojis: '⚖🪪🛂🗳' },
  { key: 'search', label: 'Búsqueda', emojis: '🔍🔎👀👁' },
  { key: 'bell', label: 'Avisos', emojis: '🔔🔕🛎' },
  { key: 'alert', label: 'Atención', emojis: '⚠🚫⛔🛑❗❕‼⁉🆘🔴📛' },
  { key: 'help', label: 'Preguntas', emojis: '❓❔🤔ℹ' },
  { key: 'link', label: 'Enlaces', emojis: '🔗⛓' },
  { key: 'plus', label: 'Más', emojis: '➕🆕🔝' },
  { key: 'check', label: 'Hecho', emojis: '✅☑✔👍👌🆗🟢💯' },
  { key: 'cross', label: 'Cancelado', emojis: '❌✖❎👎➖' },
  { key: 'trash', label: 'Basura', emojis: '🗑♻🚮' },
  { key: 'fire', label: 'Urgente', emojis: '🔥🧨💥🧯' },
  { key: 'bolt', label: 'Energía', emojis: '⚡🔋🔌🪫' },
  { key: 'star', label: 'Destacado', emojis: '⭐🌟✨💫🌠💎' },
  { key: 'smile', label: 'Personal', emojis: '😀😃😄😁😆😅😂🤣🙂🙃😉😊😇😋😜🤩🤗😌🥹😺' },
  { key: 'bookmark', label: 'Marcador', emojis: '🔖' },
] as const;

export type IconKey = (typeof ICON_CATALOG)[number]['key'];

/** Para los emojis que no tienen un parecido en el catálogo. */
export const FALLBACK_ICON: IconKey = 'bookmark';

// Un emoji: bandera, tecla, o pictograma con sus modificadores y uniones. Los que por defecto son texto (©, ™, ↔) no cuentan solos.
const PICTO = '(?:\\p{Emoji_Presentation}|(?![©®™ℹ‼⁉\\u2190-\\u21FF\\u2B05-\\u2B07])\\p{Extended_Pictographic}|\\p{Extended_Pictographic}(?=\\uFE0F))(?:\\uFE0F|\\p{Emoji_Modifier})*';
const EMOJI_SOURCE = `(?:\\p{Regional_Indicator}{2}|[#*0-9]\\uFE0F?\\u20E3|${PICTO}(?:\\u200D${PICTO})*)`;
const EMOJI = new RegExp(EMOJI_SOURCE, 'gu');
const LEADING = new RegExp(`^\\s*(${EMOJI_SOURCE})\\s*`, 'u');

const VARIANTS = /[\u{FE0F}\u{1F3FB}-\u{1F3FF}]/gu;
const bare = (emoji: string) => emoji.replace(VARIANTS, '');

const BY_EMOJI = new Map<string, IconKey>();
for (const { key, emojis } of ICON_CATALOG) {
  for (const [emoji] of emojis.matchAll(EMOJI)) if (!BY_EMOJI.has(bare(emoji))) BY_EMOJI.set(bare(emoji), key);
}
const LABELS = new Map<string, string>(ICON_CATALOG.map((i) => [i.key, i.label]));

export function isIconKey(value: unknown): value is IconKey {
  return typeof value === 'string' && LABELS.has(value);
}

export function iconForEmoji(emoji: string): IconKey {
  const clean = bare(emoji);
  return BY_EMOJI.get(clean) ?? BY_EMOJI.get(clean.split('\u200D')[0]) ?? FALLBACK_ICON;
}

/** Un texto partido en trozos de texto y emojis, en orden. */
export function emojiParts(text: string): (string | { emoji: string; icon: IconKey })[] {
  const parts: (string | { emoji: string; icon: IconKey })[] = [];
  let last = 0;
  for (const match of text.matchAll(EMOJI)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push({ emoji: match[0], icon: iconForEmoji(match[0]) });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** El texto sin emojis, para donde solo entra texto (opciones de un select, etiquetas). */
export function withoutEmoji(text: string): string {
  if (!text.match(EMOJI)) return text;
  return text.replace(EMOJI, ' ').replace(/\s+/g, ' ').trim();
}

/** Separa el emoji del principio (con su espacio) del resto: `prefix + rest` es siempre el texto original. */
export function splitLeadingEmoji(text: string): { prefix: string; icon: IconKey | null; rest: string } {
  const match = LEADING.exec(text);
  if (!match) return { prefix: '', icon: null, rest: text };
  return { prefix: match[0], icon: iconForEmoji(match[1]), rest: text.slice(match[0].length) };
}

/**
 * Cómo se ve una lista o carpeta: el nombre sin emojis y su icono, el elegido o el parecido al emoji que tenía.
 * No cambia lo guardado.
 */
export function withIcon<T extends { name: string; icon: string | null }>(item: T): T & { icon: IconKey | null } {
  const emoji = item.name.match(EMOJI)?.[0];
  const icon = isIconKey(item.icon) ? item.icon : emoji ? iconForEmoji(emoji) : null;
  const name = withoutEmoji(item.name) || (icon && LABELS.get(icon)) || item.name;
  return { ...item, name, icon };
}
