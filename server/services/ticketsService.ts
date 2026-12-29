import crypto from 'node:crypto';
import { Router } from 'express';
import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  legacyTickets,
  profiles,
  supportNotificationEmails,
  ticketHistory,
  ticketResolutionNotificationOutbox,
  tickets,
  userNotifications,
} from '../../src/db/schema.ts';
import { nextSequence } from '../../src/db/seed.ts';
import { broadcastEvent } from '../events.ts';
import { requireAuth, requireRole, type AuthRequest } from '../../src/middleware/auth.ts';
import {
  canEditTicketFields,
  canManageOperations,
  validateTicketPayload,
} from '../../src/domain/rules.ts';
import type { TicketStatus } from '../../src/domain/types.ts';

export const ticketsRouter = Router();

ticketsRouter.use(requireAuth);

async function fetchTicketWithAssignee(ticketId: string) {
  const rows = await db
    .select({
      ticket: tickets,
      assigned_to_name: profiles.full_name,
    })
    .from(tickets)
    .leftJoin(profiles, eq(profiles.id, tickets.assigned_to))
    .where(eq(tickets.id, ticketId));

  if (!rows[0]) return null;
  return {
    ...rows[0].ticket,
    assigned_to_name: rows[0].assigned_to_name ?? null,
  };
}

ticketsRouter.get('/', async (req: AuthRequest, res) => {
  try {
    const showTrash = req.query.trash === '1';
    const showLegacy = req.query.legacy === '1';

    if (showLegacy) {
      if (!canManageOperations(req.user!.role)) {
        res.status(403).json({ error: 'Acceso reservado a personal de soporte y administración.' });
        return;
      }
      const legacy = await db
        .select()
        .from(legacyTickets)
        .orderBy(desc(legacyTickets.source_row));
      res.json({ legacyTickets: legacy });
      return;
    }

    const isStaff = canManageOperations(req.user!.role);
    const trashCond = showTrash ? isNotNull(tickets.deleted_at) : isNull(tickets.deleted_at);
    const whereClause = isStaff
      ? trashCond
      : and(trashCond, eq(tickets.requester_id, req.user!.id));

    const rows = await db
      .select({
        ticket: tickets,
        assigned_to_name: profiles.full_name,
      })
      .from(tickets)
      .leftJoin(profiles, eq(profiles.id, tickets.assigned_to))
      .where(whereClause)
      .orderBy(desc(tickets.created_at));

    res.json({
      tickets: rows.map((r) => ({
        ...r.ticket,
        assigned_to_name: r.assigned_to_name ?? null,
      })),
    });
  } catch (error) {
    console.error('Failed to fetch tickets:', error);
    res.status(500).json({ error: 'No se pudieron obtener los tickets.' });
  }
});

ticketsRouter.get('/outbox', requireRole('admin', 'support'), async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(ticketResolutionNotificationOutbox)
      .orderBy(desc(ticketResolutionNotificationOutbox.created_at))
      .limit(50);

    const formatted = rows.map((r) => ({
      ...r,
      recipients: (() => {
        try {
          return JSON.parse(r.recipients) as string[];
        } catch {
          return [];
        }
      })(),
    }));

    res.json({ outbox: formatted });
  } catch (error) {
    console.error('Failed to fetch outbox:', error);
    res.status(500).json({ error: 'No se pudo cargar la cola de notificaciones.' });
  }
});

ticketsRouter.post('/outbox/:id/retry', requireRole('admin', 'support'), async (req, res) => {
  try {
    const id = req.params.id;
    const now = new Date().toISOString();
    const updated = await db
      .update(ticketResolutionNotificationOutbox)
      .set({
        status: 'sent',
        attempts: sql`${ticketResolutionNotificationOutbox.attempts} + 1`,
        sent_at: now,
      })
      .where(eq(ticketResolutionNotificationOutbox.id, id))
      .returning({ id: ticketResolutionNotificationOutbox.id });

    if (updated.length === 0) {
      res.status(404).json({ error: 'Registro de notificación no encontrado.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Failed to retry outbox notification:', error);
    res.status(500).json({ error: 'Error al reintentar el envío de notificación.' });
  }
});

ticketsRouter.get('/:id/history', async (req: AuthRequest, res) => {
  try {
    const existingRows = await db
      .select({ requester_id: tickets.requester_id })
      .from(tickets)
      .where(eq(tickets.id, req.params.id));

    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ error: 'Ticket no encontrado.' });
      return;
    }
    if (!canManageOperations(req.user!.role) && existing.requester_id !== req.user!.id) {
      res.status(403).json({ error: 'No tienes permiso para ver este historial.' });
      return;
    }

    const rows = await db
      .select()
      .from(ticketHistory)
      .where(eq(ticketHistory.ticket_id, req.params.id))
      .orderBy(desc(ticketHistory.created_at));

    const history = rows.map((r) => ({
      ...r,
      old_values: r.old_values ? JSON.parse(r.old_values) : null,
      new_values: r.new_values ? JSON.parse(r.new_values) : null,
    }));
    res.json({ history });
  } catch (error) {
    console.error('Failed to fetch ticket history:', error);
    res.status(500).json({ error: 'No se pudo cargar el historial del ticket.' });
  }
});

ticketsRouter.post('/', async (req: AuthRequest, res) => {
  const user = req.user!;
  const body = req.body as {
    sector?: string;
    course?: string;
    category?: string;
    priority?: string;
    detail?: string;
    evidence_name?: string;
    evidence_size?: number;
  };

  const validation = validateTicketPayload({
    sector: body.sector,
    category: body.category,
    priority: body.priority,
    detail: body.detail,
    evidenceSizeBytes: body.evidence_size,
  });

  if (!validation.valid) {
    res.status(400).json({ error: validation.error });
    return;
  }

  try {
    const now = new Date().toISOString();
    const id = `tkt-${crypto.randomUUID().slice(0, 8)}`;
    const ticketNumber = await nextSequence('ticket_number', 'TICKET-', 5);
    const sector = body.sector!.trim();
    const course = body.course?.trim() || null;
    const category = body.category!.trim();
    const priority = (body.priority ?? 'Media').trim();
    const detail = body.detail!.trim();
    const evidencePath = body.evidence_name?.trim() || null;

    await db.insert(tickets).values({
      id,
      ticket_number: ticketNumber,
      requester_id: user.id,
      requester_name: user.full_name,
      requester_email: user.email,
      sector,
      course,
      detail,
      priority,
      category,
      status: 'Abierto',
      assigned_to: null,
      resolution_notes: null,
      evidence_path: evidencePath,
      created_at: now,
      updated_at: now,
      closed_at: null,
      edit_count_support: 0,
      edit_count_admin: 0,
      deleted_at: null,
      deleted_by: null,
    });

    await db.insert(ticketHistory).values({
      id: `hist-${crypto.randomUUID().slice(0, 8)}`,
      ticket_id: id,
      actor_id: user.id,
      actor_email: user.email,
      action: 'created',
      old_values: null,
      new_values: JSON.stringify({ status: 'Abierto', priority, sector, category }),
      created_at: now,
    });

    const recipientRows = await db
      .select({ email: supportNotificationEmails.email })
      .from(supportNotificationEmails)
      .where(eq(supportNotificationEmails.active, true));
    const supportRecipients = recipientRows.map((r) => r.email);

    if (supportRecipients.length > 0) {
      await db.insert(ticketResolutionNotificationOutbox).values({
        id: `out-${crypto.randomUUID().slice(0, 8)}`,
        ticket_id: id,
        ticket_number: ticketNumber,
        recipients: JSON.stringify(supportRecipients),
        subject: `[SIGIT] Nuevo ticket ${priority}: ${ticketNumber} — ${sector}`,
        body_preview: `${user.full_name} reportó: ${detail.slice(0, 140)}`,
        status: 'sent',
        attempts: 1,
        created_at: now,
        sent_at: now,
      });
    }

    const staffProfiles = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(and(inArray(profiles.role, ['admin', 'support']), eq(profiles.is_active, true)));

    if (staffProfiles.length > 0) {
      await db.insert(userNotifications).values(
        staffProfiles.map((staff) => ({
          id: `not-${crypto.randomUUID().slice(0, 8)}`,
          user_id: staff.id,
          kind: 'ticket_created',
          title: `Nuevo ticket ${priority} ${ticketNumber}`,
          body: `${user.full_name} reportó en ${sector}: ${detail.slice(0, 90)}`,
          target_page: 'tickets',
          target_id: id,
          created_at: now,
          read_at: null,
        }))
      );
    }

    const created = await fetchTicketWithAssignee(id);
    broadcastEvent('ticket_created', { ticket: created });
    res.status(201).json({
      ticket: created,
      emailDispatched: supportRecipients.length > 0,
      recipientCount: supportRecipients.length,
    });
  } catch (error) {
    console.error('Failed to create ticket:', error);
    res.status(500).json({ error: 'No se pudo registrar el ticket en la base de datos.' });
  }
});

ticketsRouter.patch('/:id', requireRole('admin', 'support'), async (req: AuthRequest, res) => {
  const user = req.user!;
  const ticketId = req.params.id;

  try {
    const existingRows = await db.select().from(tickets).where(eq(tickets.id, ticketId));
    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ error: 'Ticket no encontrado.' });
      return;
    }

    const body = req.body as {
      status?: TicketStatus;
      assigned_to?: string | null;
      resolution_notes?: string | null;
      sector?: string;
      course?: string | null;
      category?: string;
      priority?: string;
      detail?: string;
    };

    const now = new Date().toISOString();
    const isContentEdit =
      body.sector !== undefined ||
      body.course !== undefined ||
      body.category !== undefined ||
      body.priority !== undefined ||
      body.detail !== undefined;

    if (isContentEdit) {
      if (!canEditTicketFields(user.role, existing.edit_count_support)) {
        res.status(403).json({
          error: 'El rol Soporte solo puede editar el contenido de un ticket una vez.',
        });
        return;
      }

      const nextSector = (body.sector ?? existing.sector).trim();
      const nextCategory = (body.category ?? existing.category).trim();
      const nextPriority = (body.priority ?? existing.priority).trim();
      const nextDetail = (body.detail ?? existing.detail).trim();
      const nextCourse =
        body.course !== undefined ? body.course?.trim() || null : existing.course;

      const validation = validateTicketPayload({
        sector: nextSector,
        category: nextCategory,
        priority: nextPriority,
        detail: nextDetail,
      });
      if (!validation.valid) {
        res.status(400).json({ error: validation.error });
        return;
      }

      await db
        .update(tickets)
        .set({
          sector: nextSector,
          course: nextCourse,
          category: nextCategory,
          priority: nextPriority,
          detail: nextDetail,
          edit_count_support: sql`${tickets.edit_count_support} + ${user.role === 'support' ? 1 : 0}`,
          edit_count_admin: sql`${tickets.edit_count_admin} + ${user.role === 'admin' ? 1 : 0}`,
          updated_at: now,
        })
        .where(eq(tickets.id, ticketId));

      await db.insert(ticketHistory).values({
        id: `hist-${crypto.randomUUID().slice(0, 8)}`,
        ticket_id: ticketId,
        actor_id: user.id,
        actor_email: user.email,
        action: 'edited',
        old_values: JSON.stringify({
          sector: existing.sector,
          priority: existing.priority,
          category: existing.category,
          detail: existing.detail,
        }),
        new_values: JSON.stringify({
          sector: nextSector,
          priority: nextPriority,
          category: nextCategory,
          detail: nextDetail,
        }),
        created_at: now,
      });
    }

    const nextStatus = body.status ?? (existing.status as TicketStatus);
    const nextAssigned = body.assigned_to !== undefined ? body.assigned_to : existing.assigned_to;
    const nextNotes =
      body.resolution_notes !== undefined ? body.resolution_notes : existing.resolution_notes;

    const statusChanged = body.status !== undefined && body.status !== existing.status;
    const isClosing = nextStatus === 'Resuelto' || nextStatus === 'Cerrado';
    const nextClosedAt = isClosing ? existing.closed_at ?? now : null;

    await db
      .update(tickets)
      .set({
        status: nextStatus,
        assigned_to: nextAssigned,
        resolution_notes: nextNotes,
        closed_at: nextClosedAt,
        updated_at: now,
      })
      .where(eq(tickets.id, ticketId));

    if (statusChanged) {
      await db.insert(ticketHistory).values({
        id: `hist-${crypto.randomUUID().slice(0, 8)}`,
        ticket_id: ticketId,
        actor_id: user.id,
        actor_email: user.email,
        action: isClosing ? 'closed' : 'status_changed',
        old_values: JSON.stringify({ status: existing.status }),
        new_values: JSON.stringify({ status: nextStatus, resolution_notes: nextNotes }),
        created_at: now,
      });

      await db.insert(userNotifications).values({
        id: `not-${crypto.randomUUID().slice(0, 8)}`,
        user_id: existing.requester_id,
        kind: 'ticket_status',
        title: `${existing.ticket_number} pasó a ${nextStatus}`,
        body: nextNotes ? `Resolución: ${nextNotes.slice(0, 100)}` : `Actualizado por ${user.full_name}`,
        target_page: 'tickets',
        target_id: ticketId,
        created_at: now,
        read_at: null,
      });

      if (isClosing) {
        await db.insert(ticketResolutionNotificationOutbox).values({
          id: `out-${crypto.randomUUID().slice(0, 8)}`,
          ticket_id: ticketId,
          ticket_number: existing.ticket_number,
          recipients: JSON.stringify([existing.requester_email]),
          subject: `[SIGIT] Ticket ${nextStatus}: ${existing.ticket_number}`,
          body_preview:
            nextNotes || `Tu solicitud en ${existing.sector} fue marcada como ${nextStatus}.`,
          status: 'sent',
          attempts: 1,
          created_at: now,
          sent_at: now,
        });
      }
    }

    const updated = await fetchTicketWithAssignee(ticketId);
    broadcastEvent('ticket_updated', { ticket: updated });
    res.json({ ticket: updated });
  } catch (error) {
    console.error('Failed to update ticket:', error);
    res.status(500).json({ error: 'No se pudo actualizar el ticket.' });
  }
});

ticketsRouter.post('/:id/reopen', async (req: AuthRequest, res) => {
  const user = req.user!;
  const ticketId = req.params.id;
  const body = (req.body ?? {}) as { note?: string };
  const note = (body.note ?? '').trim();

  try {
    const existingRows = await db.select().from(tickets).where(eq(tickets.id, ticketId));
    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ error: 'Ticket no encontrado.' });
      return;
    }

    if (!canManageOperations(user.role) && existing.requester_id !== user.id) {
      res.status(403).json({ error: 'Solo el solicitante o soporte pueden reactivar este ticket.' });
      return;
    }

    if (existing.status !== 'Resuelto' && existing.status !== 'Cerrado') {
      res.status(400).json({ error: 'Solo se pueden reactivar tickets en estado Resuelto o Cerrado.' });
      return;
    }

    const now = new Date().toISOString();
    const prevNotes = existing.resolution_notes ?? '';
    const reopenLine = note
      ? `[Reactivado ${now.slice(0, 10)} por ${user.full_name}]: ${note}`
      : `[Reactivado ${now.slice(0, 10)} por ${user.full_name}]`;
    const nextNotes = prevNotes ? `${prevNotes}\n${reopenLine}` : reopenLine;

    await db
      .update(tickets)
      .set({
        status: 'Abierto',
        closed_at: null,
        resolution_notes: nextNotes,
        updated_at: now,
      })
      .where(eq(tickets.id, ticketId));

    await db.insert(ticketHistory).values({
      id: `hist-${crypto.randomUUID().slice(0, 8)}`,
      ticket_id: ticketId,
      actor_id: user.id,
      actor_email: user.email,
      action: 'status_changed',
      old_values: JSON.stringify({ status: existing.status }),
      new_values: JSON.stringify({ status: 'Abierto', reopened: true, note: note || undefined }),
      created_at: now,
    });

    const staffProfiles = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(and(inArray(profiles.role, ['admin', 'support']), eq(profiles.is_active, true)));

    if (staffProfiles.length > 0) {
      await db.insert(userNotifications).values(
        staffProfiles.map((staff) => ({
          id: `not-${crypto.randomUUID().slice(0, 8)}`,
          user_id: staff.id,
          kind: 'ticket_status',
          title: `Ticket reactivado ${existing.ticket_number}`,
          body: note
            ? `${user.full_name} reactivó el caso: ${note.slice(0, 90)}`
            : `${user.full_name} reactivó el ticket para nueva revisión.`,
          target_page: 'tickets',
          target_id: ticketId,
          created_at: now,
          read_at: null,
        }))
      );
    }

    const updated = await fetchTicketWithAssignee(ticketId);
    broadcastEvent('ticket_updated', { ticket: updated });
    res.json({ ticket: updated });
  } catch (error) {
    console.error('Failed to reopen ticket:', error);
    res.status(500).json({ error: 'No se pudo reactivar el ticket.' });
  }
});

ticketsRouter.delete('/:id', async (req: AuthRequest, res) => {
  const user = req.user!;
  const ticketId = req.params.id;
  const permanent = req.query.permanent === '1';

  try {
    const existingRows = await db.select().from(tickets).where(eq(tickets.id, ticketId));
    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ error: 'Ticket no encontrado.' });
      return;
    }

    const isOwner = existing.requester_id === user.id;
    const isStaff = canManageOperations(user.role);

    if (!isStaff && !isOwner) {
      res.status(403).json({ error: 'No tienes permiso para eliminar este ticket.' });
      return;
    }

    if (permanent) {
      if (user.role !== 'admin' && !isOwner) {
        res.status(403).json({
          error: 'Solo el administrador o el solicitante dueño pueden eliminar un ticket definitivamente.',
        });
        return;
      }
      await db.transaction(async (tx) => {
        await tx
          .delete(ticketResolutionNotificationOutbox)
          .where(eq(ticketResolutionNotificationOutbox.ticket_id, ticketId));
        await tx.delete(tickets).where(eq(tickets.id, ticketId));
      });
      broadcastEvent('ticket_deleted', { id: ticketId, permanent: true });
      res.json({ ok: true, permanent: true });
      return;
    }

    const now = new Date().toISOString();
    await db
      .update(tickets)
      .set({ deleted_at: now, deleted_by: user.id, updated_at: now })
      .where(eq(tickets.id, ticketId));

    await db.insert(ticketHistory).values({
      id: `hist-${crypto.randomUUID().slice(0, 8)}`,
      ticket_id: ticketId,
      actor_id: user.id,
      actor_email: user.email,
      action: 'deleted',
      old_values: null,
      new_values: JSON.stringify({ deleted_at: now }),
      created_at: now,
    });

    broadcastEvent('ticket_deleted', { id: ticketId, permanent: false });
    res.json({ ok: true, permanent: false });
  } catch (error) {
    console.error('Failed to delete ticket:', error);
    res.status(500).json({ error: 'No se pudo eliminar el ticket.' });
  }
});

ticketsRouter.post('/:id/restore', async (req: AuthRequest, res) => {
  const user = req.user!;
  try {
    const existingRows = await db
      .select({ requester_id: tickets.requester_id })
      .from(tickets)
      .where(eq(tickets.id, req.params.id));
    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ error: 'Ticket no encontrado.' });
      return;
    }
    if (!canManageOperations(user.role) && existing.requester_id !== user.id) {
      res.status(403).json({ error: 'No tienes permiso para restaurar este ticket.' });
      return;
    }

    const now = new Date().toISOString();
    await db
      .update(tickets)
      .set({ deleted_at: null, deleted_by: null, updated_at: now })
      .where(eq(tickets.id, req.params.id));
    broadcastEvent('ticket_restored', { id: req.params.id });
    res.json({ ok: true });
  } catch (error) {
    console.error('Failed to restore ticket:', error);
    res.status(500).json({ error: 'No se pudo restaurar el ticket.' });
  }
});
