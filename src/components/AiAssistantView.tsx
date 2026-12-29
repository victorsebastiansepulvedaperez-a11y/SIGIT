import { useState } from 'react';
import { Bot, Send, TicketPlus } from 'lucide-react';
import type { TicketPriority } from '../domain/types';
import { api } from '../lib/api';

interface AiAssistantViewProps {
  onCreateTicketFromDraft: (draft: {
    detail: string;
    category: string;
    priority: TicketPriority;
  }) => void;
  accentColor: string;
}

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

const SUGGESTED_PROMPTS = [
  'El proyector de la sala parpadea en tono rosado y pierde HDMI, ¿qué reviso antes de crear ticket?',
  '¿Qué equipos de Enlaces tienen stock disponible ahora mismo?',
  '¿Qué bloques están ocupados hoy en la Sala de Enlaces?',
];

export function AiAssistantView({ onCreateTicketFromDraft, accentColor }: AiAssistantViewProps) {
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      role: 'assistant',
      text: 'Soy el asistente técnico de SIGIT. Puedo ayudarte a diagnosticar fallas en salas, consultar disponibilidad real del inventario de Enlaces o revisar las reservas de hoy.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function sendPrompt(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    const nextHistory = [...turns, { role: 'user' as const, text: trimmed }];
    setTurns(nextHistory);
    setInput('');
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await api.askAiAssistant(trimmed, turns);
      setTurns([...nextHistory, { role: 'assistant', text: res.reply }]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo obtener respuesta del Asistente IA.'
      );
    } finally {
      setLoading(false);
    }
  }

  const lastUserTurn = [...turns].reverse().find((t) => t.role === 'user')?.text ?? '';

  return (
    <div className="space-y-5 animate-view-enter">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Asistente técnico con IA
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Diagnóstico rápido, consulta en tiempo real de stock Enlaces y apoyo para generar tickets.
          </p>
        </div>

        {lastUserTurn && (
          <button
            type="button"
            onClick={() =>
              onCreateTicketFromDraft({
                detail: lastUserTurn,
                category: 'Hardware',
                priority: 'Media',
              })
            }
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#141418] dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <TicketPlus className="h-3.5 w-3.5" />
            Convertir consulta en ticket
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {SUGGESTED_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => sendPrompt(prompt)}
            className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-left text-xs text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            {prompt}
          </button>
        ))}
      </div>

      <div className="flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/90 dark:bg-[#111114] min-h-[420px]">
        <div className="flex-1 space-y-4 overflow-y-auto p-5 max-h-[440px]">
          {turns.map((turn, idx) => (
            <div
              key={idx}
              className={`flex gap-3 ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {turn.role === 'assistant' && (
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-[#17171C]">
                  <Bot className="h-3.5 w-3.5" style={{ color: accentColor }} />
                </div>
              )}
              <div
                className={`max-w-[80%] rounded-xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                  turn.role === 'user'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'border border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-800 dark:bg-[#16161B] dark:text-zinc-200'
                }`}
              >
                {turn.text}
              </div>
            </div>
          ))}
          {loading && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Analizando contexto operativo de SIGIT...
            </p>
          )}
          {errorMsg && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-500">
              {errorMsg}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendPrompt(input);
          }}
          className="flex items-center gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800"
        >
          <input
            type="text"
            aria-label="Consulta al asistente IA"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Describe una falla técnica o consulta disponibilidad de equipos..."
            className="flex-1 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs focus:border-teal-500 focus:outline-none dark:border-zinc-800 dark:bg-[#18181D]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            style={{ backgroundColor: accentColor }}
            className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            Consultar
          </button>
        </form>
      </div>
    </div>
  );
}
