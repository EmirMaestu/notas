import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import type { TaskWithDetails } from './tasks';

export interface BreakdownProposal {
  /** 'ia' si la armó Claude; 'texto' si salió de la descripción y el checklist. */
  source: 'ia' | 'texto';
  titles: string[];
}

const MAX = 8;

/** Propuesta sin IA: viñetas o líneas numeradas de la descripción y pasos pendientes del checklist. */
export function breakdownFromText(task: Pick<TaskWithDetails, 'description' | 'subtasks'>): string[] {
  const out: string[] = [];
  for (const line of task.description.split('\n')) {
    const m = /^\s*(?:[-*•]|\d+[.)]|\[ \])\s+(?:\[ \]\s+)?(.+?)\s*$/.exec(line);
    if (m && m[1].length > 2) out.push(m[1].replace(/\*\*/g, ''));
  }
  for (const s of task.subtasks) if (!s.done) out.push(s.title);
  return [...new Set(out.map((t) => t.slice(0, 200)))].slice(0, MAX);
}

const Proposal = z.object({ hijas: z.array(z.string()).max(MAX) });

/**
 * Pide a Claude que divida la tarea en hijas concretas. Solo si el servidor tiene credenciales
 * (ANTHROPIC_API_KEY); si no, o si falla, se usa la propuesta por texto.
 */
export async function proposeBreakdown(task: TaskWithDetails, siblings: string[]): Promise<BreakdownProposal> {
  const fallback: BreakdownProposal = { source: 'texto', titles: breakdownFromText(task) };
  if (!process.env.ANTHROPIC_API_KEY) return fallback;
  try {
    const client = new Anthropic({ timeout: 30_000, maxRetries: 1 });
    const message = await client.messages.parse({
      model: 'claude-opus-5-5',
      max_tokens: 2000,
      output_config: { effort: 'low', format: zodOutputFormat(Proposal) },
      system:
        'Sos el asistente de un gestor de tareas en español rioplatense. Dividís una tarea en 3 a 8 hijas concretas, ' +
        'accionables y en orden, cada una de menos de 80 caracteres, empezando con un verbo. No repitas hijas que ya existen.',
      messages: [{
        role: 'user',
        content: `Tarea: ${task.title}\n\nDescripción:\n${task.description || '(sin descripción)'}\n\n` +
          `Checklist: ${task.subtasks.map((s) => s.title).join('; ') || '(vacío)'}\n\nHijas que ya tiene: ${siblings.join('; ') || '(ninguna)'}`,
      }],
    });
    if (message.stop_reason === 'refusal') return fallback;
    const titles = (message.parsed_output?.hijas ?? []).map((t) => t.trim()).filter(Boolean).slice(0, MAX);
    return titles.length ? { source: 'ia', titles } : fallback;
  } catch {
    return fallback;
  }
}
