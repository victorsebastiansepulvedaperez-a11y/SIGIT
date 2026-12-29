import { GoogleGenAI } from '@google/genai';
import { Router } from 'express';
import { and, isNull, like, notInArray } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { enlacesBookings, inventory, tickets } from '../../src/db/schema.ts';
import { requireAuth, type AuthRequest } from '../../src/middleware/auth.ts';

export const aiRouter = Router();

aiRouter.use(requireAuth);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

aiRouter.post('/chat', async (req: AuthRequest, res) => {
  const user = req.user!;
  const body = req.body as {
    message?: string;
    history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  };

  const userMessage = (body.message ?? '').trim();
  if (!userMessage) {
    res.status(400).json({ error: 'Escribe una consulta para el asistente.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'El Asistente IA requiere configurar GEMINI_API_KEY en Settings > Secrets del entorno.',
    });
    return;
  }

  try {
    const openTickets = await db
      .select({
        ticket_number: tickets.ticket_number,
        sector: tickets.sector,
        category: tickets.category,
        priority: tickets.priority,
        status: tickets.status,
        detail: tickets.detail,
      })
      .from(tickets)
      .where(and(isNull(tickets.deleted_at), notInArray(tickets.status, ['Resuelto', 'Cerrado'])))
      .limit(12);

    const invItems = await db
      .select({
        id: inventory.id,
        name: inventory.name,
        available_quantity: inventory.available_quantity,
        borrowed_quantity: inventory.borrowed_quantity,
        status: inventory.status,
      })
      .from(inventory);

    const today = new Date().toISOString().slice(0, 10);
    const todayBookings = await db
      .select({
        start_at: enlacesBookings.start_at,
        end_at: enlacesBookings.end_at,
        requester_name: enlacesBookings.requester_name,
        reason: enlacesBookings.reason,
        status: enlacesBookings.status,
      })
      .from(enlacesBookings)
      .where(like(enlacesBookings.start_at, `${today}%`));

    const systemInstruction = `Eres el Asistente Técnico Inteligente de SIGIT (Sistema Integral de Gestión de Información Tecnológica y Enlaces del colegio).
Respondes en español de forma precisa, concisa, amable y práctica.
Usuario actual: ${user.full_name} (${user.email}), rol: ${user.role}.

Contexto operativo en tiempo real de la plataforma:
- Tickets activos abiertos/en progreso: ${JSON.stringify(openTickets)}
- Inventario actual de Enlaces: ${JSON.stringify(invItems)}
- Reservas de Sala de Enlaces para hoy (${today}): ${JSON.stringify(todayBookings)}

Puedes ayudar a:
1. Diagnosticar fallas de proyectores, Wi-Fi, notebooks, impresoras o plataformas educativas paso a paso.
2. Sugerir la categoría, prioridad y redacción clara de un ticket si el usuario necesita reportar una falla.
3. Informar el stock real disponible de equipos de Enlaces y horarios ocupados/libres de hoy.
No inventes números de tickets o inventario fuera del contexto proporcionado.`;

    const priorTurns = (body.history ?? []).slice(-6).map((m) => ({
      type: 'user_input' as const,
      content: [{ type: 'text' as const, text: `${m.role === 'user' ? 'Usuario' : 'Asistente'}: ${m.text}` }],
    }));

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input:
        priorTurns.length > 0
          ? [
              ...priorTurns,
              { type: 'user_input', content: [{ type: 'text', text: userMessage }] },
            ]
          : userMessage,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const reply = interaction.output_text?.trim();
    if (!reply) {
      res.status(502).json({ error: 'El modelo no devolvió texto de respuesta.' });
      return;
    }
    res.json({ reply });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error al consultar el servicio de Gemini.';
    res.status(502).json({ error: message });
  }
});
