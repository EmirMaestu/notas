import { describe, expect, it } from 'vitest';
import { parseQuickAdd, quickAddHighlights } from '@/core/quick-add';

describe('agregado rápido: issues', () => {
  it('detecta padre, bloqueos y repetición', () => {
    const r = parseQuickAdd('Revisar textos mañana !alta #web ^TRAB-40 bloquea:TRAB-45 después de trab-41 cada semana', '2026-12-09');
    expect(r).toMatchObject({
      title: 'Revisar textos', dueDate: '2026-12-10', priority: 5, tags: ['web'], parent: 'TRAB-40',
      blocks: ['TRAB-45'], blockedBy: ['TRAB-41'], recurrence: 'weekly',
    });
    expect(parseQuickAdd('Regar cada 2 semanas', '2026-12-09').recurrence).toBe('weekly:2');
    expect(parseQuickAdd('Fichar días hábiles', '2026-12-09')).toMatchObject({ title: 'Fichar', recurrence: 'weekdays' });
    expect(parseQuickAdd('Sin nada raro', '2026-12-09')).toMatchObject({ parent: null, blocks: [], recurrence: null });
  });

  it('resalta los tokens de issues', () => {
    const text = 'Publicar ^TRAB-40 bloquea:TRAB-45';
    expect(quickAddHighlights(text, '2026-12-09').map((r) => text.slice(r.start, r.end))).toEqual(['^TRAB-40', 'bloquea:TRAB-45']);
  });
});
