import crypto from 'node:crypto';
import { Router } from 'express';
import { and, asc, desc, eq, inArray, isNull, ne, or } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  authorizedUsers,
  chatMessages,
  enlacesBookings,
  profiles,
  reports,
  resourceRequests,
  supportNotificationEmails,
  ticketHistory,
  ticketResolutionNotificationOutbox,
  tickets,
  userNotifications,
} from '../../src/db/schema.ts';
import { mapDbProfile } from '../../src/db/seed.ts';
import { broadcastEvent } from '../events.ts';
import { requireAuth, requireRole, type AuthRequest } from '../../src/middleware/auth.ts';
import { isUniqueAdminEmail, parseCsvAuthorizedUsers, UNIQUE_ADMIN_EMAIL } from '../../src/domain/rules.ts';
import type { UserRole } from '../../src/domain/types.ts';

export const commsRouter = Router();

commsRouter.use(requireAuth);

// --- Notifications ---
commsRouter.get('/notifications', async (req: AuthRequest, res) => {
  try {
    const notifications = await db
      .select()
      .from(userNotifications)
      .where(eq(userNotifications.user_id, req.user!.id))
      .orderBy(desc(userNotifications.created_at))
      .limit(50);
    res.json({ notifications });
  } catch (error) {
    console.error('Failed to fetch notifications:', error);
    res.status(500).json({ error: 'No se pudieron cargar las notificaciones.' });
  }
});

commsRouter.post('/notifications/:id/read', async (req: AuthRequest, res) => {
  try {
    const now = new Date().toISOString();
    await db
      .update(userNotifications)
      .set({ read_at: now })
      .where(
        and(
          eq(userNotifications.id, req.params.id),
          eq(userNotifications.user_id, req.user!.id),
          isNull(userNotifications.read_at)
        )
      );
    res.json({ ok: true });
  } catch (error) {
    console.error('Failed to mark notification read:', error);
    res.status(500).json({ error: 'Error al marcar notificación.' });
  }
});

commsRouter.post('/notifications/read-all', async (req: AuthRequest, res) => {
  try {
    const now = new Date().toISOString();
    await db
      .update(userNotifications)
      .set({ read_at: now })
      .where(and(eq(userNotifications.user_id, req.user!.id), isNull(userNotifications.read_at)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Failed to mark all notifications read:', error);
    res.status(500).json({ error: 'Error al marcar notificaciones.' });
  }
});

// --- Private Messages ---
commsRouter.get('/messages', async (req: AuthRequest, res) => {
  const userId = req.user!.id;
  try {
    const contacts = await db
      .select({
        id: profiles.id,
        email: profiles.email,
        full_name: profiles.full_name,
        role: profiles.role,
        job_title: profiles.job_title,
      })
      .from(profiles)
      .where(and(eq(profiles.is_active, true), ne(profiles.id, userId)))
      .orderBy(asc(profiles.full_name));

    const messages = await db
      .select()
      .from(chatMessages)
      .where(or(eq(chatMessages.sender_id, userId), eq(chatMessages.recipient_id, userId)))
      .orderBy(asc(chatMessages.created_at));

    res.json({ contacts, messages });
  } catch (error) {
    console.error('Failed to load messages:', error);
    res.status(500).json({ error: 'No se pudieron cargar los mensajes.' });
  }
});

commsRouter.post('/messages', async (req: AuthRequest, res) => {
  const user = req.user!;
  const body = req.body as { recipient_id?: string; message?: string };
  const recipientId = (body.recipient_id ?? '').trim();
  const message = (body.message ?? '').trim();

  if (!recipientId || message.length < 1 || message.length > 5000) {
    res.status(400).json({ error: 'Destinatario y mensaje válido (1–5000 caracteres) son requeridos.' });
    return;
  }

  try {
    const recipient = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.id, recipientId));
    if (recipient.length === 0) {
      res.status(404).json({ error: 'Destinatario no encontrado.' });
      return;
    }

    const now = new Date().toISOString();
    const id = `msg-${crypto.randomUUID().slice(0, 8)}`;
    const created = await db
      .insert(chatMessages)
      .values({
        id,
        sender_id: user.id,
        recipient_id: recipientId,
        message,
        read_at: null,
        created_at: now,
      })
      .returning();

    broadcastEvent('message_created', { message: created[0] });
    res.status(201).json({ message: created[0] });
  } catch (error) {
    console.error('Failed to send message:', error);
    res.status(500).json({ error: 'No se pudo enviar el mensaje.' });
  }
});

commsRouter.post('/messages/mark-read/:contactId', async (req: AuthRequest, res) => {
  try {
    const now = new Date().toISOString();
    await db
      .update(chatMessages)
      .set({ read_at: now })
      .where(
        and(
          eq(chatMessages.sender_id, req.params.contactId),
          eq(chatMessages.recipient_id, req.user!.id),
          isNull(chatMessages.read_at)
        )
      );
    res.json({ ok: true });
  } catch (error) {
    console.error('Failed to mark messages read:', error);
    res.status(500).json({ error: 'Error al actualizar lectura de mensajes.' });
  }
});

// --- Reports (Admin only) ---
commsRouter.get('/reports', requireRole('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(reports)
      .orderBy(desc(reports.year), desc(reports.created_at));
    res.json({ reports: rows });
  } catch (error) {
    console.error('Failed to fetch reports:', error);
    res.status(500).json({ error: 'No se pudieron obtener los informes.' });
  }
});

commsRouter.post('/reports', requireRole('admin'), async (req: AuthRequest, res) => {
  const body = req.body as { title?: string; year?: number; category?: string };
  const title = (body.title ?? '').trim();
  const year = Number(body.year ?? new Date().getFullYear());
  const category = (body.category ?? 'Soporte e Inventario').trim();
  if (!title) {
    res.status(400).json({ error: 'El título del informe es obligatorio.' });
    return;
  }

  try {
    const now = new Date().toISOString();
    const id = `rep-${crypto.randomUUID().slice(0, 8)}`;
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
    const storagePath = `drive/${year}/${slug}-${id}.pdf`;

    const created = await db
      .insert(reports)
      .values({
        id,
        title,
        year,
        category,
        storage_path: storagePath,
        mime_type: 'application/pdf',
        uploaded_by: req.user!.id,
        created_at: now,
      })
      .returning();

    res.status(201).json({ report: created[0] });
  } catch (error) {
    console.error('Failed to create report:', error);
    res.status(500).json({ error: 'No se pudo registrar el informe PDF.' });
  }
});

// --- Self-service Account ---
commsRouter.patch('/account', async (req: AuthRequest, res) => {
  const user = req.user!;
  const body = req.body as {
    full_name?: string;
    phone?: string;
    job_title?: string;
  };
  const fullName = (body.full_name ?? user.full_name).trim();
  if (!fullName) {
    res.status(400).json({ error: 'El nombre completo no puede estar vacío.' });
    return;
  }

  try {
    const now = new Date().toISOString();
    const updatedRows = await db
      .update(profiles)
      .set({
        full_name: fullName,
        phone: body.phone ?? null,
        job_title: body.job_title ?? null,
        updated_at: now,
      })
      .where(eq(profiles.id, user.id))
      .returning();

    await db
      .update(authorizedUsers)
      .set({ full_name: fullName })
      .where(eq(authorizedUsers.email, user.email));

    res.json({ profile: mapDbProfile(updatedRows[0]) });
  } catch (error) {
    console.error('Failed to update account profile:', error);
    res.status(500).json({ error: 'No se pudo actualizar el perfil.' });
  }
});

// --- Admin Settings (Unique Admin: vsepulveda@colegiochilenorte.cl) ---
commsRouter.get('/admin/overview', requireRole('admin'), async (_req, res) => {
  try {
    const authRows = await db
      .select()
      .from(authorizedUsers)
      .orderBy(desc(authorizedUsers.created_at));

    const supRows = await db
      .select()
      .from(supportNotificationEmails)
      .orderBy(asc(supportNotificationEmails.label));

    const profRows = await db.select().from(profiles).orderBy(asc(profiles.full_name));

    res.json({
      authorizedUsers: authRows,
      supportEmails: supRows,
      profiles: profRows.map(mapDbProfile),
    });
  } catch (error) {
    console.error('Failed to load admin overview:', error);
    res.status(500).json({ error: 'No se pudo cargar la configuración de administración.' });
  }
});

commsRouter.post('/admin/authorized-users', requireRole('admin'), async (req, res) => {
  const body = req.body as {
    email?: string;
    full_name?: string;
    role?: UserRole;
    job_title?: string;
  };
  const email = (body.email ?? '').trim().toLowerCase();
  const fullName = (body.full_name ?? '').trim();
  const requestedRole = body.role ?? 'user';

  if (!email.includes('@') || !fullName) {
    res.status(400).json({ error: 'Correo institucional válido y nombre completo son obligatorios.' });
    return;
  }

  if (requestedRole === 'admin' && !isUniqueAdminEmail(email)) {
    res.status(403).json({
      error: `Solo ${UNIQUE_ADMIN_EMAIL} puede tener el rol de Administrador único.`,
    });
    return;
  }

  const role: UserRole = isUniqueAdminEmail(email)
    ? 'admin'
    : requestedRole === 'support'
    ? 'support'
    : 'user';

  try {
    const now = new Date().toISOString();

    await db
      .insert(authorizedUsers)
      .values({ email, full_name: fullName, role, is_active: true, created_at: now })
      .onConflictDoUpdate({
        target: authorizedUsers.email,
        set: { full_name: fullName, role, is_active: true },
      });

    const existingProfile = await db
      .select({ id: profiles.id, job_title: profiles.job_title })
      .from(profiles)
      .where(eq(profiles.email, email));

    if (existingProfile.length > 0) {
      await db
        .update(profiles)
        .set({
          full_name: fullName,
          role,
          job_title: body.job_title?.trim() || existingProfile[0].job_title,
          is_active: true,
          updated_at: now,
        })
        .where(eq(profiles.email, email));
    } else {
      await db.insert(profiles).values({
        id: `usr-${crypto.randomUUID().slice(0, 8)}`,
        uid: null,
        email,
        full_name: fullName,
        role,
        is_active: true,
        phone: null,
        job_title: body.job_title?.trim() || (role === 'user' ? 'Docente Colegio Chile Norte' : 'Equipo Soporte TI'),
        created_at: now,
        updated_at: now,
      });
    }

    res.status(201).json({ ok: true });
  } catch (error) {
    console.error('Failed to add authorized user:', error);
    res.status(500).json({ error: 'No se pudo autorizar al funcionario.' });
  }
});

commsRouter.post('/admin/bulk-invite', requireRole('admin'), async (req, res) => {
  const body = req.body as { csv?: string };
  const parsed = parseCsvAuthorizedUsers(body.csv ?? '');
  if (parsed.headerError) {
    res.status(400).json({ error: parsed.headerError });
    return;
  }

  try {
    const now = new Date().toISOString();
    for (const row of parsed.validRows) {
      await db
        .insert(authorizedUsers)
        .values({
          email: row.email,
          full_name: row.full_name,
          role: row.role,
          is_active: true,
          created_at: now,
        })
        .onConflictDoUpdate({
          target: authorizedUsers.email,
          set: { full_name: row.full_name, role: row.role, is_active: true },
        });

      const existing = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(eq(profiles.email, row.email));
      if (existing.length > 0) {
        await db
          .update(profiles)
          .set({ full_name: row.full_name, role: row.role, is_active: true, updated_at: now })
          .where(eq(profiles.email, row.email));
      } else {
        await db.insert(profiles).values({
          id: `usr-${crypto.randomUUID().slice(0, 8)}`,
          uid: null,
          email: row.email,
          full_name: row.full_name,
          role: row.role,
          is_active: true,
          phone: null,
          job_title: row.role === 'user' ? 'Docente Colegio Chile Norte' : 'Equipo Enlaces',
          created_at: now,
          updated_at: now,
        });
      }
    }

    res.json({
      importedCount: parsed.validRows.length,
      errorCount: parsed.errorRows.length,
      errors: parsed.errorRows,
    });
  } catch (error) {
    console.error('Failed to bulk invite users:', error);
    res.status(500).json({ error: 'Error al procesar el lote CSV.' });
  }
});

commsRouter.patch('/admin/authorized-users/:email', requireRole('admin'), async (req, res) => {
  const email = decodeURIComponent(req.params.email).toLowerCase();
  const body = req.body as { role?: UserRole; is_active?: boolean };

  try {
    const existingRows = await db
      .select()
      .from(authorizedUsers)
      .where(eq(authorizedUsers.email, email));
    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ error: 'Funcionario autorizado no encontrado.' });
      return;
    }

    if (isUniqueAdminEmail(email)) {
      if (body.role && body.role !== 'admin') {
        res.status(403).json({ error: 'No es posible cambiar el rol del administrador único.' });
        return;
      }
      if (body.is_active === false) {
        res.status(403).json({ error: 'No es posible desactivar al administrador único.' });
        return;
      }
    }

    if (body.role === 'admin' && !isUniqueAdminEmail(email)) {
      res.status(403).json({
        error: `Solo ${UNIQUE_ADMIN_EMAIL} puede mantener el rol Administrador.`,
      });
      return;
    }

    const nextRole = body.role ?? (existing.role as UserRole);
    const nextActive = body.is_active !== undefined ? body.is_active : existing.is_active;
    const now = new Date().toISOString();

    await db
      .update(authorizedUsers)
      .set({ role: nextRole, is_active: nextActive })
      .where(eq(authorizedUsers.email, email));

    await db
      .update(profiles)
      .set({ role: nextRole, is_active: nextActive, updated_at: now })
      .where(eq(profiles.email, email));

    broadcastEvent('users_updated', { email, role: nextRole });
    res.json({ ok: true });
  } catch (error) {
    console.error('Failed to update authorized user:', error);
    res.status(500).json({ error: 'No se pudo actualizar el usuario autorizado.' });
  }
});

commsRouter.delete('/admin/authorized-users/:email', requireRole('admin'), async (req, res) => {
  const email = decodeURIComponent(req.params.email).trim().toLowerCase();
  if (isUniqueAdminEmail(email)) {
    res.status(403).json({ error: 'No es posible eliminar la cuenta del administrador único.' });
    return;
  }

  try {
    const profileRows = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.email, email));
    const authRows = await db
      .select({ email: authorizedUsers.email })
      .from(authorizedUsers)
      .where(eq(authorizedUsers.email, email));

    if (profileRows.length === 0 && authRows.length === 0) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx.delete(authorizedUsers).where(eq(authorizedUsers.email, email));
      if (profileRows[0]) {
        const uid = profileRows[0].id;
        await tx.update(tickets).set({ assigned_to: null }).where(eq(tickets.assigned_to, uid));
        await tx.update(ticketHistory).set({ actor_id: null }).where(eq(ticketHistory.actor_id, uid));

        const userTickets = await tx
          .select({ id: tickets.id })
          .from(tickets)
          .where(eq(tickets.requester_id, uid));
        if (userTickets.length > 0) {
          await tx.delete(ticketResolutionNotificationOutbox).where(
            inArray(
              ticketResolutionNotificationOutbox.ticket_id,
              userTickets.map((t) => t.id)
            )
          );
        }

        await tx.delete(tickets).where(eq(tickets.requester_id, uid));
        await tx.delete(resourceRequests).where(eq(resourceRequests.requester_id, uid));
        await tx.delete(enlacesBookings).where(eq(enlacesBookings.requester_id, uid));
        await tx
          .delete(chatMessages)
          .where(or(eq(chatMessages.sender_id, uid), eq(chatMessages.recipient_id, uid)));
        await tx.delete(userNotifications).where(eq(userNotifications.user_id, uid));
        await tx.delete(profiles).where(eq(profiles.id, uid));
      }
    });

    broadcastEvent('users_updated', { deletedEmail: email });
    res.json({ ok: true });
  } catch (error) {
    console.error('Failed to delete authorized user:', error);
    res.status(500).json({ error: 'No se pudo eliminar al usuario.' });
  }
});

commsRouter.post('/admin/support-emails', requireRole('admin'), async (req, res) => {
  const body = req.body as {
    email?: string;
    label?: string;
    recipient_type?: 'soporte' | 'supervisor';
  };
  const email = (body.email ?? '').trim().toLowerCase();
  const label = (body.label ?? '').trim();
  const recipientType = body.recipient_type === 'supervisor' ? 'supervisor' : 'soporte';
  if (!email.includes('@') || !label) {
    res.status(400).json({ error: 'Correo y etiqueta son obligatorios.' });
    return;
  }

  try {
    const id = `sne-${crypto.randomUUID().slice(0, 8)}`;
    await db
      .insert(supportNotificationEmails)
      .values({ id, email, label, recipient_type: recipientType, active: true })
      .onConflictDoUpdate({
        target: supportNotificationEmails.email,
        set: { label, recipient_type: recipientType, active: true },
      });
    res.status(201).json({ ok: true });
  } catch (error) {
    console.error('Failed to save support email:', error);
    res.status(500).json({ error: 'No se pudo guardar el correo destinatario.' });
  }
});

commsRouter.patch('/admin/support-emails/:id', requireRole('admin'), async (req, res) => {
  const body = req.body as { active?: boolean };
  try {
    await db
      .update(supportNotificationEmails)
      .set({ active: Boolean(body.active) })
      .where(eq(supportNotificationEmails.id, req.params.id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Failed to toggle support email:', error);
    res.status(500).json({ error: 'Error al actualizar estado del correo.' });
  }
});

commsRouter.delete('/admin/support-emails/:id', requireRole('admin'), async (req, res) => {
  try {
    await db
      .delete(supportNotificationEmails)
      .where(eq(supportNotificationEmails.id, req.params.id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Failed to delete support email:', error);
    res.status(500).json({ error: 'No se pudo eliminar el correo.' });
  }
});
