import type { TemplateItem } from '@/db/schema';

/** «Hija» y «  Nieta» (dos espacios o un tab de sangría) → árbol de ítems. */
export function parseOutline(text: string): TemplateItem[] {
  const out: TemplateItem[] = [];
  for (const raw of text.split('\n')) {
    if (!raw.trim()) continue;
    const nested = /^(\s{2,}|\t)/.test(raw);
    const title = raw.trim().replace(/^[-*•]\s*/, '');
    if (nested && out.length) (out[out.length - 1].children ??= []).push({ title });
    else out.push({ title });
  }
  return out;
}
