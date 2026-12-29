import { describe, expect, it } from 'vitest';
import { ICON_CATALOG, FALLBACK_ICON, emojiParts, iconForEmoji, splitLeadingEmoji, withIcon, withoutEmoji } from '@/lib/emoji';

const list = (name: string, icon: string | null = null) => ({ name, icon });

describe('emojis como iconos', () => {
  it('muestra el icono parecido y el nombre sin el emoji, esté donde esté', () => {
    expect(withIcon(list('🏡Hogar'))).toEqual({ name: 'Hogar', icon: 'home' });
    expect(withIcon(list('Taller 🚗'))).toEqual({ name: 'Taller', icon: 'car' });
    expect(withIcon(list('⚙️Varios'))).toEqual({ name: 'Varios', icon: 'settings' });
    expect(withIcon(list('Sin nada'))).toEqual({ name: 'Sin nada', icon: null });
  });

  it('entiende tonos de piel, uniones, banderas y teclas', () => {
    expect(iconForEmoji('🕵🏿')).toBe('impersonate');
    expect(iconForEmoji('👨🏽‍👩🏽‍👧🏽')).toBe('users');
    expect(iconForEmoji('❤️')).toBe('heart');
    expect(iconForEmoji('🏋🏽‍♀️')).toBe('gym');
    expect(withoutEmoji('🇦🇷 Viaje 1️⃣ 👩🏽‍💻')).toBe('Viaje');
  });

  it('el icono elegido gana; uno que no existe se ignora', () => {
    expect(withIcon(list('🏡Hogar', 'star'))).toEqual({ name: 'Hogar', icon: 'star' });
    expect(withIcon(list('Hogar', 'nada'))).toEqual({ name: 'Hogar', icon: null });
  });

  it('un emoji sin parecido usa el marcador, y un nombre que es solo emoji muestra qué es', () => {
    expect(iconForEmoji('🫠')).toBe(FALLBACK_ICON);
    expect(withIcon(list('🚗'))).toEqual({ name: 'Auto', icon: 'car' });
  });

  it('no toca números, símbolos ni flechas', () => {
    for (const text of ['Plan 2027 #1 * 3', '© Patio™', 'a → b ↔ c', 'niño, ¿qué?', '¡Ya!']) {
      expect(withoutEmoji(text)).toBe(text);
      expect(emojiParts(text)).toEqual([text]);
    }
  });

  it('separa el emoji del principio sin perder nada', () => {
    for (const text of ['📚 Leer', '🏕️Acampar', 'Leer 📚', '', '🎉']) {
      const { prefix, rest } = splitLeadingEmoji(text);
      expect(prefix + rest).toBe(text);
    }
    expect(splitLeadingEmoji('📚 Leer')).toEqual({ prefix: '📚 ', icon: 'book', rest: 'Leer' });
  });

  it('las claves del catálogo no se repiten', () => {
    expect(new Set(ICON_CATALOG.map((i) => i.key)).size).toBe(ICON_CATALOG.length);
  });
});
