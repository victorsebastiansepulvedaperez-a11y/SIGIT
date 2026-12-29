import crypto from 'node:crypto';
import { Router } from 'express';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  agendaBlocks,
  enlacesBookings,
  profiles,
  userNotifications,
} from '../../src/db/schema.ts';
import { broadcastEvent } from '../events.ts';
import { requireAuth, requireRole, type AuthRequest } from '../../src/middleware/auth.ts';
import {
  buildDailyAgendaSlots,
  canManageOperations,
  checkBookingCollision,
  getMonthlyActivationStatus,
  isMonthBookableForTeacher,
} from '../../src/domain/rules.ts';
import type {
  AgendaBlock,
  AgendaBlockType,
  BookingPortion,
  EducationLevel,
  EnlacesBooking,
} from '../../src/domain/types.ts';

export const bookingsRouter = Router();

bookingsRouter.use(requireAuth);

bookingsRouter.get('/', async (req, res) => {
  try {
    const dateParam = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const todayIso = new Date().toISOString().slice(0, 10);

    const bookings = (await db
      .select()
      .from(enlacesBookings)
      .orderBy(asc(enlacesBookings.start_at))) as unknown as EnlacesBooking[];

    const blocks = (await db
      .select()
      .from(agendaBlocks)
      .orderBy(asc(agendaBlocks.block_date))) as unknown as AgendaBlock[];

    const activationStatus = getMonthlyActivationStatus(todayIso);

    if (dateParam) {
      const daily = buildDailyAgendaSlots(dateParam, bookings, blocks);
      res.json({ bookings, agendaBlocks: blocks, activationStatus, daily });
      return;
    }
    res.json({ bookings, agendaBlocks: blocks, activationStatus });
  } catch (error) {
    console.error('Failed to load agenda bookings:', error);
    res.status(500).json({ error: 'No se pudo cargar la Agenda Única.' });
  }
});

bookingsRouter.post('/', async (req: AuthRequest, res) => {
  const user = req.user!;
  const body = req.body as {
    start_at?: string;
    end_at?: string;
    block_code?: string;
    portion?: BookingPortion;
    level?: EducationLevel;
    reason?: string;
  };

  const startAt = (body.start_at ?? '').trim();
  const endAt = (body.end_at ?? '').trim();
  const blockCode = (body.block_code ?? 'B1').trim();
  const portion: BookingPortion =
    body.portion === 'first_half' || body.portion === 'second_half' ? body.portion : 'full';
  const level: EducationLevel =
    body.level === 'Básica' || body.level === 'Media' ? body.level : 'Común';
  const reason = (body.reason ?? '').trim();

  if (!startAt || !endAt || reason.length < 3) {
    res.status(400).json({
      error: 'Selecciona un bloque horario e indica la actividad pedagógica (mín. 3 caracteres).',
    });
    return;
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  if (user.role !== 'admin') {
    const monthGate = isMonthBookableForTeacher(startAt.slice(0, 10), todayIso);
    if (!monthGate.allowed) {
      res.status(403).json({ error: monthGate.reason });
      return;
    }
  }

  try {
    const bookings = (await db.select().from(enlacesBookings)) as unknown as EnlacesBooking[];
    const blocks = (await db.select().from(agendaBlocks)) as unknown as AgendaBlock[];

    const collision = checkBookingCollision(startAt, endAt, bookings, blocks);
    if (!collision.ok) {
      res.status(409).json({ error: collision.error });
      return;
    }

    const now = new Date().toISOString();
    const id = `bkg-${crypto.randomUUID().slice(0, 8)}`;
    const status = canManageOperations(user.role) ? 'confirmed' : 'pending';
    const googleEventId = status === 'confirmed' ? `gcal-${crypto.randomUUID().slice(0, 8)}` : null;

    const created = await db
      .insert(enlacesBookings)
      .values({
        id,
        start_at: startAt,
        end_at: endAt,
        block_code: blockCode,
        portion,
        level,
        requester_id: user.id,
        requester_name: user.full_name,
        requester_email: user.email,
        reason,
        status,
        google_event_id: googleEventId,
        created_at: now,
      })
      .returning();

    const staffProfiles = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(and(inArray(profiles.role, ['admin', 'support']), eq(profiles.is_active, true)));

    const portionLabel =
      portion === 'full' ? '90 min' : portion === 'first_half' ? '1ª mitad 45 min' : '2ª mitad 45 min';

    if (staffProfiles.length > 0) {
      await db.insert(userNotifications).values(
        staffProfiles.map((staff) => ({
          id: `not-${crypto.randomUUID().slice(0, 8)}`,
          user_id: staff.id,
          kind: 'booking_confirmed',
          title: `Reserva Agenda Única (${portionLabel})`,
          body: `${user.email} reservó ${startAt.slice(0, 16).replace('T', ' ')} · ${reason.slice(0, 70)}`,
          target_page: 'agendas',
          target_id: id,
          created_at: now,
          read_at: null,
        }))
      );
    }

    broadcastEvent('booking_created', { booking: created[0] });
    res.status(201).json({ booking: created[0] });
  } catch (error) {
    console.error('Failed to create booking:', error);
    res.status(500).json({ error: 'No se pudo registrar la reserva.' });
  }
});

bookingsRouter.patch('/:id', requireRole('admin', 'support'), async (req, res) => {
  const id = req.params.id;
  try {
    const existingRows = await db.select().from(enlacesBookings).where(eq(enlacesBookings.id, id));
    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ error: 'Reserva no encontrada.' });
      return;
    }

    const body = req.body as { status?: 'pending' | 'confirmed' };
    const nextStatus = body.status ?? 'confirmed';
    const googleEventId =
      nextStatus === 'confirmed'
        ? existing.google_event_id ?? `gcal-${crypto.randomUUID().slice(0, 8)}`
        : null;

    const updated = await db
      .update(enlacesBookings)
      .set({ status: nextStatus, google_event_id: googleEventId })
      .where(eq(enlacesBookings.id, id))
      .returning();

    if (nextStatus === 'confirmed') {
      await db.insert(userNotifications).values({
        id: `not-${crypto.randomUUID().slice(0, 8)}`,
        user_id: existing.requester_id,
        kind: 'booking_confirmed',
        title: 'Reserva de Agenda confirmada',
        body: `Tu bloque ${existing.start_at.replace('T', ' ').slice(0, 16)} (${existing.requester_email}) fue confirmado.`,
        target_page: 'agendas',
        target_id: id,
        created_at: new Date().toISOString(),
        read_at: null,
      });
    }

    broadcastEvent('booking_updated', { booking: updated[0] });
    res.json({ booking: updated[0] });
  } catch (error) {
    console.error('Failed to update booking:', error);
    res.status(500).json({ error: 'No se pudo actualizar la reserva.' });
  }
});

bookingsRouter.delete('/:id', async (req: AuthRequest, res) => {
  const user = req.user!;
  try {
    const existingRows = await db
      .select()
      .from(enlacesBookings)
      .where(eq(enlacesBookings.id, req.params.id));
    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ error: 'Reserva no encontrada.' });
      return;
    }
    if (!canManageOperations(user.role) && existing.requester_id !== user.id) {
      res.status(403).json({ error: 'No puedes cancelar reservas de otro docente.' });
      return;
    }
    await db.delete(enlacesBookings).where(eq(enlacesBookings.id, req.params.id));
    broadcastEvent('booking_deleted', { id: req.params.id });
    res.json({ ok: true });
  } catch (error) {
    console.error('Failed to delete booking:', error);
    res.status(500).json({ error: 'No se pudo cancelar la reserva.' });
  }
});

bookingsRouter.post('/blocks', requireRole('admin'), async (req: AuthRequest, res) => {
  const user = req.user!;
  const body = req.body as {
    block_date?: string;
    end_date?: string | null;
    start_time?: string | null;
    end_time?: string | null;
    block_type?: AgendaBlockType;
    reason?: string;
  };

  const blockDate = (body.block_date ?? '').trim();
  const endDate = body.end_date?.trim() || blockDate;
  const startTime = body.start_time?.trim() || null;
  const endTime = body.end_time?.trim() || null;
  const blockType: AgendaBlockType =
    body.block_type === 'Planificación Anual' ? 'Planificación Anual' : 'Emergencia';
  const reason = (body.reason ?? '').trim();

  if (!blockDate || reason.length < 3) {
    res.status(400).json({ error: 'Fecha y motivo del bloqueo (mín. 3 caracteres) son obligatorios.' });
    return;
  }
  if ((startTime && !endTime) || (!startTime && endTime)) {
    res.status(400).json({ error: 'Indica hora de inicio y fin o déjalas vacías para bloqueo de día completo.' });
    return;
  }

  try {
    const now = new Date().toISOString();
    const id = `blk-${crypto.randomUUID().slice(0, 8)}`;

    const created = await db
      .insert(agendaBlocks)
      .values({
        id,
        block_date: blockDate,
        end_date: endDate,
        start_time: startTime,
        end_time: endTime,
        block_type: blockType,
        reason,
        created_by_email: user.email,
        created_at: now,
      })
      .returning();

    broadcastEvent('agenda_block_created', { block: created[0] });
    res.status(201).json({ block: created[0] });
  } catch (error) {
    console.error('Failed to create agenda block:', error);
    res.status(500).json({ error: 'No se pudo registrar el bloqueo de agenda.' });
  }
});

bookingsRouter.delete('/blocks/:id', requireRole('admin'), async (req, res) => {
  try {
    await db.delete(agendaBlocks).where(eq(agendaBlocks.id, req.params.id));
    broadcastEvent('agenda_block_deleted', { id: req.params.id });
    res.json({ ok: true });
  } catch (error) {
    console.error('Failed to delete agenda block:', error);
    res.status(500).json({ error: 'No se pudo eliminar el bloqueo.' });
  }
});
