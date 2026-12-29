import crypto from 'node:crypto';
import { Router } from 'express';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  inventory,
  profiles,
  resourceRequests,
  userNotifications,
} from '../../src/db/schema.ts';
import { nextSequence } from '../../src/db/seed.ts';
import { broadcastEvent } from '../events.ts';
import { requireAuth, requireRole, type AuthRequest } from '../../src/middleware/auth.ts';
import {
  canManageOperations,
  computeInventoryTransition,
  deriveInventoryStatus,
} from '../../src/domain/rules.ts';
import type { ResourceRequestStatus } from '../../src/domain/types.ts';

export const resourcesRouter = Router();

resourcesRouter.use(requireAuth);

resourcesRouter.get('/inventory', async (_req, res) => {
  try {
    const items = await db.select().from(inventory).orderBy(asc(inventory.name));
    res.json({ inventory: items });
  } catch (error) {
    console.error('Failed to load inventory:', error);
    res.status(500).json({ error: 'No se pudo obtener el inventario.' });
  }
});

resourcesRouter.post('/inventory', requireRole('admin'), async (req, res) => {
  const body = req.body as {
    id?: string;
    name?: string;
    brand?: string;
    model?: string;
    available_quantity?: number;
    borrowed_quantity?: number;
  };

  const id = (body.id ?? '').trim().toUpperCase();
  const name = (body.name ?? '').trim();
  const available = Number(body.available_quantity ?? 0);
  const borrowed = Number(body.borrowed_quantity ?? 0);

  if (!id || !name) {
    res.status(400).json({ error: 'Código e ítem de inventario son obligatorios.' });
    return;
  }
  if (!Number.isInteger(available) || available < 0 || !Number.isInteger(borrowed) || borrowed < 0) {
    res.status(400).json({ error: 'Las cantidades deben ser números enteros no negativos.' });
    return;
  }

  try {
    const now = new Date().toISOString();
    const status = deriveInventoryStatus(available, borrowed);

    const saved = await db
      .insert(inventory)
      .values({
        id,
        name,
        brand: body.brand?.trim() || null,
        model: body.model?.trim() || null,
        borrowed_quantity: borrowed,
        available_quantity: available,
        status,
        updated_at: now,
      })
      .onConflictDoUpdate({
        target: inventory.id,
        set: {
          name,
          brand: body.brand?.trim() || null,
          model: body.model?.trim() || null,
          borrowed_quantity: borrowed,
          available_quantity: available,
          status,
          updated_at: now,
        },
      })
      .returning();

    broadcastEvent('inventory_updated', { item: saved[0] });
    res.status(201).json({ item: saved[0] });
  } catch (error) {
    console.error('Failed to save inventory item:', error);
    res.status(500).json({ error: 'No se pudo guardar el ítem de inventario.' });
  }
});

resourcesRouter.get('/requests', async (req: AuthRequest, res) => {
  const user = req.user!;
  try {
    const requests = canManageOperations(user.role)
      ? await db.select().from(resourceRequests).orderBy(desc(resourceRequests.created_at))
      : await db
          .select()
          .from(resourceRequests)
          .where(eq(resourceRequests.requester_id, user.id))
          .orderBy(desc(resourceRequests.created_at));
    res.json({ requests });
  } catch (error) {
    console.error('Failed to load resource requests:', error);
    res.status(500).json({ error: 'No se pudieron cargar las solicitudes de recursos.' });
  }
});

resourcesRouter.post('/requests', async (req: AuthRequest, res) => {
  const user = req.user!;
  const body = req.body as {
    product_id?: string;
    quantity?: number;
    requester_phone?: string;
    requester_job_title?: string;
    office_course?: string;
    usage_location?: string;
    return_due_date?: string;
  };

  const productId = (body.product_id ?? '').trim();
  const quantity = Number(body.quantity ?? 0);
  const phone = (body.requester_phone ?? user.phone ?? '').trim();
  const jobTitle = (body.requester_job_title ?? user.job_title ?? '').trim();
  const officeCourse = (body.office_course ?? '').trim();
  const usageLocation = (body.usage_location ?? '').trim();

  if (!productId || !phone || !jobTitle || !officeCourse || !usageLocation) {
    res.status(400).json({ error: 'Todos los datos de contacto, ubicación y recurso son obligatorios.' });
    return;
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    res.status(400).json({ error: 'La cantidad solicitada debe ser mayor a cero.' });
    return;
  }

  try {
    const productRows = await db.select().from(inventory).where(eq(inventory.id, productId));
    const product = productRows[0];
    if (!product) {
      res.status(404).json({ error: 'El recurso seleccionado no existe en el inventario de Enlaces.' });
      return;
    }

    if (product.available_quantity < quantity) {
      res.status(409).json({
        error: `Stock insuficiente en Enlaces. Disponible: ${product.available_quantity}, solicitado: ${quantity}.`,
      });
      return;
    }

    const now = new Date().toISOString();
    const id = `req-${crypto.randomUUID().slice(0, 8)}`;
    const requestNumber = await nextSequence('resource_request_number', 'PEDIDO-', 4);

    const created = await db
      .insert(resourceRequests)
      .values({
        id,
        request_number: requestNumber,
        requester_id: user.id,
        requester_name: user.full_name,
        requester_email: user.email,
        requester_phone: phone,
        requester_job_title: jobTitle,
        office_course: officeCourse,
        product_id: productId,
        product_name: product.name,
        quantity,
        usage_location: usageLocation,
        status: 'Pendiente',
        return_due_date: body.return_due_date || null,
        created_at: now,
        updated_at: now,
      })
      .returning();

    const staffProfiles = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(and(inArray(profiles.role, ['admin', 'support']), eq(profiles.is_active, true)));

    if (staffProfiles.length > 0) {
      await db.insert(userNotifications).values(
        staffProfiles.map((staff) => ({
          id: `not-${crypto.randomUUID().slice(0, 8)}`,
          user_id: staff.id,
          kind: 'resource_request_created',
          title: `Nuevo pedido ${requestNumber}`,
          body: `${user.full_name} solicitó ${quantity}x ${product.name} (${usageLocation}).`,
          target_page: 'resources',
          target_id: id,
          created_at: now,
          read_at: null,
        }))
      );
    }

    broadcastEvent('request_created', { request: created[0] });
    res.status(201).json({ request: created[0] });
  } catch (error) {
    console.error('Failed to create resource request:', error);
    res.status(500).json({ error: 'No se pudo registrar la solicitud de equipo.' });
  }
});

resourcesRouter.patch('/requests/:id', async (req: AuthRequest, res) => {
  const user = req.user!;
  const requestId = req.params.id;

  try {
    const existingRows = await db
      .select()
      .from(resourceRequests)
      .where(eq(resourceRequests.id, requestId));
    const existing = existingRows[0];

    if (!existing) {
      res.status(404).json({ error: 'Pedido no encontrado.' });
      return;
    }

    const body = req.body as {
      status?: ResourceRequestStatus;
      admin_description?: string;
      delivery_condition?: string;
      return_due_date?: string;
      delivery_notes?: string;
      return_notes?: string;
    };

    const nextStatus = body.status ?? (existing.status as ResourceRequestStatus);
    const prevStatus = existing.status as ResourceRequestStatus;

    if (!canManageOperations(user.role)) {
      if (existing.requester_id !== user.id || nextStatus !== 'Cancelado' || prevStatus !== 'Pendiente') {
        res.status(403).json({ error: 'Solo puedes cancelar tus propios pedidos pendientes.' });
        return;
      }
    }

    const productRows = await db
      .select()
      .from(inventory)
      .where(eq(inventory.id, existing.product_id));
    const product = productRows[0];
    if (!product) {
      res.status(404).json({ error: 'Artículo asociado no encontrado en inventario.' });
      return;
    }

    const transition = computeInventoryTransition(
      product.available_quantity,
      product.borrowed_quantity,
      existing.quantity,
      prevStatus,
      nextStatus
    );

    if (!transition.ok) {
      res.status(409).json({ error: transition.error });
      return;
    }

    const now = new Date().toISOString();
    const today = now.slice(0, 10);

    const { updatedReq, updatedInv } = await db.transaction(async (tx) => {
      const invRows = await tx
        .update(inventory)
        .set({
          available_quantity: transition.available_quantity,
          borrowed_quantity: transition.borrowed_quantity,
          status: transition.item_status,
          updated_at: now,
        })
        .where(eq(inventory.id, existing.product_id))
        .returning();

      const actualDeliveryDate =
        nextStatus === 'Entregado' && !existing.actual_delivery_date
          ? today
          : existing.actual_delivery_date;
      const deliveryConfirmedBy =
        nextStatus === 'Entregado' && !existing.delivery_confirmed_by
          ? user.full_name
          : existing.delivery_confirmed_by;
      const actualReturnDate =
        nextStatus === 'Devuelto' && !existing.actual_return_date
          ? today
          : existing.actual_return_date;

      const reqRows = await tx
        .update(resourceRequests)
        .set({
          status: nextStatus,
          admin_description:
            (body.admin_description !== undefined
              ? body.admin_description
              : existing.admin_description) ?? null,
          delivery_condition:
            (body.delivery_condition !== undefined
              ? body.delivery_condition
              : existing.delivery_condition) ?? null,
          actual_delivery_date: actualDeliveryDate,
          delivery_confirmed_by: deliveryConfirmedBy,
          return_due_date:
            (body.return_due_date !== undefined
              ? body.return_due_date
              : existing.return_due_date) ?? null,
          delivery_notes:
            (body.delivery_notes !== undefined ? body.delivery_notes : existing.delivery_notes) ??
            null,
          actual_return_date: actualReturnDate,
          return_notes:
            (body.return_notes !== undefined ? body.return_notes : existing.return_notes) ?? null,
          updated_at: now,
        })
        .where(eq(resourceRequests.id, requestId))
        .returning();

      if (nextStatus !== prevStatus) {
        await tx.insert(userNotifications).values({
          id: `not-${crypto.randomUUID().slice(0, 8)}`,
          user_id: existing.requester_id,
          kind: 'resource_request_status',
          title: `${existing.request_number} actualizado a ${nextStatus}`,
          body: `${existing.product_name} (${existing.quantity} un.)`,
          target_page: 'resources',
          target_id: requestId,
          created_at: now,
          read_at: null,
        });
      }

      return { updatedReq: reqRows[0], updatedInv: invRows[0] };
    });

    broadcastEvent('request_updated', { request: updatedReq, inventoryItem: updatedInv });
    res.json({ request: updatedReq, inventoryItem: updatedInv });
  } catch (error) {
    console.error('Failed to update resource request:', error);
    res.status(500).json({ error: 'No se pudo actualizar la solicitud de equipo.' });
  }
});
