import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  agendaBlocks,
  authorizedUsers,
  chatMessages,
  enlacesBookings,
  inventory,
  legacyTickets,
  profiles,
  reports,
  resourceRequests,
  sequences,
  supportNotificationEmails,
  ticketHistory,
  ticketResolutionNotificationOutbox,
  tickets,
  userNotifications,
} from './schema.ts';
import { isUniqueAdminEmail, UNIQUE_ADMIN_EMAIL } from '../domain/rules.ts';
import type { UserProfile, UserRole } from '../domain/types.ts';

let seedPromise: Promise<void> | null = null;

export function mapDbProfile(row: typeof profiles.$inferSelect): UserProfile {
  return {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    role: row.role as UserRole,
    is_active: Boolean(row.is_active),
    phone: row.phone ?? null,
    job_title: row.job_title ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function nextSequence(name: string, prefix: string, pad: number): Promise<string> {
  try {
    const rows = await db
      .insert(sequences)
      .values({ name, value: 1 })
      .onConflictDoUpdate({
        target: sequences.name,
        set: { value: sql`${sequences.value} + 1` },
      })
      .returning({ value: sequences.value });
    const nextVal = rows[0]?.value ?? 1;
    return `${prefix}${String(nextVal).padStart(pad, '0')}`;
  } catch (error) {
    console.error('Database sequence generation failed:', error);
    throw new Error('Error al generar correlativo en la base de datos.', { cause: error });
  }
}

async function runSeedIfEmpty(): Promise<void> {
  const existingCountRows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(profiles);
  const count = Number(existingCountRows[0]?.count ?? 0);

  const now = new Date();
  const isoNow = now.toISOString();

  if (count > 0) {
    const adminProfile = await db
      .select()
      .from(profiles)
      .where(eq(profiles.email, UNIQUE_ADMIN_EMAIL));
    if (adminProfile.length === 0) {
      await db
        .update(authorizedUsers)
        .set({ role: 'support' })
        .where(eq(authorizedUsers.role, 'admin'));
      await db
        .update(profiles)
        .set({ role: 'support', updated_at: isoNow })
        .where(eq(profiles.role, 'admin'));

      await db
        .insert(authorizedUsers)
        .values({
          email: UNIQUE_ADMIN_EMAIL,
          full_name: 'Víctor Sepúlveda',
          role: 'admin',
          is_active: true,
          created_at: isoNow,
        })
        .onConflictDoUpdate({
          target: authorizedUsers.email,
          set: { full_name: 'Víctor Sepúlveda', role: 'admin', is_active: true },
        });

      await db.insert(profiles).values({
        id: 'usr-admin-unique',
        uid: null,
        email: UNIQUE_ADMIN_EMAIL,
        full_name: 'Víctor Sepúlveda',
        role: 'admin',
        is_active: true,
        phone: '+56 9 8412 3300',
        job_title: 'Administrador Único · Enlaces Colegio Chile Norte',
        created_at: isoNow,
        updated_at: isoNow,
      });
    }
    return;
  }

  const dayIso = (daysAgo: number, hour = 10) => {
    const d = new Date(now.getTime() - daysAgo * 86400000);
    d.setUTCHours(hour, 15, 0, 0);
    return d.toISOString();
  };

  const refBookingDate = new Date(now);
  while (refBookingDate.getUTCDay() === 0 || refBookingDate.getUTCDay() === 6) {
    refBookingDate.setUTCDate(refBookingDate.getUTCDate() + 1);
  }
  const bookingDate = refBookingDate.toISOString().slice(0, 10);

  const seedUsers = [
    {
      id: 'usr-admin-unique',
      email: UNIQUE_ADMIN_EMAIL,
      full_name: 'Víctor Sepúlveda',
      role: 'admin',
      phone: '+56 9 8412 3300',
      job_title: 'Administrador Único · Enlaces Colegio Chile Norte',
    },
    {
      id: 'usr-support-1',
      email: 'soporte@colegiochilenorte.cl',
      full_name: 'Carlos Mendoza',
      role: 'support',
      phone: '+56 9 7721 1904',
      job_title: 'Técnico Soporte Enlaces',
    },
    {
      id: 'usr-docente-1',
      email: 'claudia.rojas@colegiochilenorte.cl',
      full_name: 'Claudia Rojas',
      role: 'user',
      phone: '+56 9 6504 8812',
      job_title: 'Docente Lenguaje y Comunicación',
    },
    {
      id: 'usr-docente-2',
      email: 'felipe.araya@colegiochilenorte.cl',
      full_name: 'Felipe Araya',
      role: 'user',
      phone: '+56 9 5490 2180',
      job_title: 'Docente Ciencias Naturales',
    },
  ];

  await db
    .insert(authorizedUsers)
    .values(
      seedUsers.map((u) => ({
        email: u.email,
        full_name: u.full_name,
        role: u.role,
        is_active: true,
        created_at: dayIso(30),
      }))
    )
    .onConflictDoNothing();

  await db
    .insert(profiles)
    .values(
      seedUsers.map((u) => ({
        id: u.id,
        uid: null,
        email: u.email,
        full_name: u.full_name,
        role: u.role,
        is_active: true,
        phone: u.phone,
        job_title: u.job_title,
        created_at: dayIso(30),
        updated_at: isoNow,
      }))
    )
    .onConflictDoNothing();

  await db
    .insert(sequences)
    .values([
      { name: 'ticket_number', value: 5 },
      { name: 'resource_request_number', value: 3 },
    ])
    .onConflictDoNothing();

  const seedTickets = [
    {
      id: 'tkt-001',
      ticket_number: 'TICKET-00001',
      requester_id: 'usr-docente-1',
      requester_name: 'Claudia Rojas',
      requester_email: 'claudia.rojas@colegiochilenorte.cl',
      sector: 'Sala de Clases',
      course: '3° Medio B',
      detail: 'El proyector Epson del techo parpadea en tono magenta y pierde señal HDMI cada 5 minutos.',
      priority: 'Urgente',
      category: 'Proyector / Audio',
      status: 'Abierto',
      assigned_to: 'usr-support-1',
      resolution_notes: null,
      evidence_path: null,
      created_at: dayIso(0, 9),
      updated_at: dayIso(0, 9),
      closed_at: null,
      edit_count_support: 0,
      edit_count_admin: 0,
      deleted_at: null,
      deleted_by: null,
    },
    {
      id: 'tkt-002',
      ticket_number: 'TICKET-00002',
      requester_id: 'usr-docente-2',
      requester_name: 'Felipe Araya',
      requester_email: 'felipe.araya@colegiochilenorte.cl',
      sector: 'Laboratorio Ciencias',
      course: '2° Medio A',
      detail: 'Sin acceso a red Wi-Fi docente en las estaciones de microscopía digital.',
      priority: 'Alta',
      category: 'Red / Wi-Fi',
      status: 'En Progreso',
      assigned_to: 'usr-support-1',
      resolution_notes: 'Revisando punto de acceso Ubiquiti del pasillo norte.',
      evidence_path: null,
      created_at: dayIso(1, 11),
      updated_at: dayIso(0, 10),
      closed_at: null,
      edit_count_support: 0,
      edit_count_admin: 0,
      deleted_at: null,
      deleted_by: null,
    },
    {
      id: 'tkt-003',
      ticket_number: 'TICKET-00003',
      requester_id: 'usr-docente-1',
      requester_name: 'Claudia Rojas',
      requester_email: 'claudia.rojas@colegiochilenorte.cl',
      sector: 'Biblioteca / CRA',
      course: null,
      detail: 'Impresora multifuncional HP LaserJet muestra atasco fantasma en bandeja 2.',
      priority: 'Media',
      category: 'Hardware',
      status: 'En Espera',
      assigned_to: 'usr-admin-unique',
      resolution_notes: 'Esperando rodillo de repuesto desde bodega Enlaces.',
      evidence_path: null,
      created_at: dayIso(2, 14),
      updated_at: dayIso(1, 16),
      closed_at: null,
      edit_count_support: 0,
      edit_count_admin: 0,
      deleted_at: null,
      deleted_by: null,
    },
    {
      id: 'tkt-004',
      ticket_number: 'TICKET-00004',
      requester_id: 'usr-docente-2',
      requester_name: 'Felipe Araya',
      requester_email: 'felipe.araya@colegiochilenorte.cl',
      sector: 'Sala de Enlaces',
      course: '8° Básico A',
      detail: 'Actualización de navegador y permisos para plataforma de evaluación diagnóstica.',
      priority: 'Media',
      category: 'Software',
      status: 'Resuelto',
      assigned_to: 'usr-support-1',
      resolution_notes: 'Se aplicó política de actualización en los 32 equipos de Sala de Enlaces.',
      evidence_path: null,
      created_at: dayIso(3, 10),
      updated_at: dayIso(2, 15),
      closed_at: dayIso(2, 15),
      edit_count_support: 0,
      edit_count_admin: 0,
      deleted_at: null,
      deleted_by: null,
    },
    {
      id: 'tkt-005',
      ticket_number: 'TICKET-00005',
      requester_id: 'usr-docente-1',
      requester_name: 'Claudia Rojas',
      requester_email: 'claudia.rojas@colegiochilenorte.cl',
      sector: 'Dirección / UTP',
      course: null,
      detail: 'Restablecimiento de acceso a cuenta institucional Google Workspace para nueva asistente.',
      priority: 'Baja',
      category: 'Plataforma Educativa',
      status: 'Cerrado',
      assigned_to: 'usr-admin-unique',
      resolution_notes: 'Credencial activada y verificada en consola administrativa.',
      evidence_path: null,
      created_at: dayIso(5, 11),
      updated_at: dayIso(4, 13),
      closed_at: dayIso(4, 13),
      edit_count_support: 0,
      edit_count_admin: 0,
      deleted_at: null,
      deleted_by: null,
    },
  ];

  await db.insert(tickets).values(seedTickets).onConflictDoNothing();

  await db
    .insert(ticketHistory)
    .values(
      seedTickets.map((t) => ({
        id: `hist-${t.id}-1`,
        ticket_id: t.id,
        actor_id: t.requester_id,
        actor_email: t.requester_email,
        action: 'created',
        old_values: null,
        new_values: JSON.stringify({ status: 'Abierto', priority: t.priority }),
        created_at: t.created_at,
      }))
    )
    .onConflictDoNothing();

  await db
    .insert(legacyTickets)
    .values([
      {
        source_row: 1,
        legacy_ticket_id: 'SIGIT-2025-114',
        created_date: '2025-11-18',
        created_time: '09:40',
        requester_name: 'Patricio Silva',
        requester_email: 'psilva@colegiochilenorte.cl',
        sector: 'Sala de Enlaces',
        course: '7° Básico B',
        detail: 'Cambio de fuente de poder PC estación 14',
        priority: 'Alta',
        status: 'Cerrado',
        category: 'Hardware',
        assigned_to: 'Carlos Mendoza',
        closed_at: '2025-11-19',
        resolution_notes: 'Fuente reemplazada por unidad de respaldo.',
      },
      {
        source_row: 2,
        legacy_ticket_id: 'SIGIT-2025-115',
        created_date: '2025-12-03',
        created_time: '11:15',
        requester_name: 'Marcela Soto',
        requester_email: 'msoto@colegiochilenorte.cl',
        sector: 'UTP',
        course: null,
        detail: 'Configuración proyector sala de reuniones',
        priority: 'Media',
        status: 'Cerrado',
        category: 'Proyector / Audio',
        assigned_to: 'Víctor Sepúlveda',
        closed_at: '2025-12-03',
        resolution_notes: 'Cable HDMI reemplazado y audio verificado.',
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(inventory)
    .values([
      {
        id: 'ENL-NB-01',
        name: 'Notebook Docente Dell Latitude',
        brand: 'Dell',
        model: 'Latitude 3520',
        borrowed_quantity: 2,
        available_quantity: 8,
        status: 'Stock parcial',
        updated_at: isoNow,
      },
      {
        id: 'ENL-TB-02',
        name: 'Carro Móvil Tablets Samsung',
        brand: 'Samsung',
        model: 'Galaxy Tab A9 (Pack 15)',
        borrowed_quantity: 1,
        available_quantity: 2,
        status: 'Stock parcial',
        updated_at: isoNow,
      },
      {
        id: 'ENL-PR-03',
        name: 'Proyector Portátil Epson',
        brand: 'Epson',
        model: 'PowerLite E20',
        borrowed_quantity: 0,
        available_quantity: 4,
        status: 'Disponible',
        updated_at: isoNow,
      },
      {
        id: 'ENL-AD-04',
        name: 'Kit Adaptador HDMI a USB-C',
        brand: 'UGREEN',
        model: 'CM512 4K',
        borrowed_quantity: 3,
        available_quantity: 9,
        status: 'Stock parcial',
        updated_at: isoNow,
      },
      {
        id: 'ENL-AU-05',
        name: 'Parlante Amplificado Aula',
        brand: 'JBL',
        model: 'PartyBox Encore Essential',
        borrowed_quantity: 0,
        available_quantity: 3,
        status: 'Disponible',
        updated_at: isoNow,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(resourceRequests)
    .values([
      {
        id: 'req-001',
        request_number: 'PEDIDO-0001',
        requester_id: 'usr-docente-1',
        requester_name: 'Claudia Rojas',
        requester_email: 'claudia.rojas@colegiochilenorte.cl',
        requester_phone: '+56 9 6504 8812',
        requester_job_title: 'Docente Lenguaje',
        office_course: '3° Medio B',
        product_id: 'ENL-NB-01',
        product_name: 'Notebook Docente Dell Latitude',
        quantity: 2,
        usage_location: 'Sala 12 - Segundo Piso',
        status: 'Entregado',
        admin_description: 'Entregado con cargadores originales',
        delivery_condition: 'Óptima',
        actual_delivery_date: bookingDate,
        delivery_confirmed_by: 'Víctor Sepúlveda',
        return_due_date: bookingDate,
        delivery_notes: 'Uso en taller de redacción digital',
        actual_return_date: null,
        return_notes: null,
        evidence_path: null,
        created_at: dayIso(1, 9),
        updated_at: dayIso(0, 8),
      },
      {
        id: 'req-002',
        request_number: 'PEDIDO-0002',
        requester_id: 'usr-docente-2',
        requester_name: 'Felipe Araya',
        requester_email: 'felipe.araya@colegiochilenorte.cl',
        requester_phone: '+56 9 5490 2180',
        requester_job_title: 'Docente Ciencias',
        office_course: '1° Medio C',
        product_id: 'ENL-PR-03',
        product_name: 'Proyector Portátil Epson',
        quantity: 1,
        usage_location: 'Laboratorio Ciencias',
        status: 'Pendiente',
        admin_description: null,
        delivery_condition: null,
        actual_delivery_date: null,
        delivery_confirmed_by: null,
        return_due_date: bookingDate,
        delivery_notes: null,
        actual_return_date: null,
        return_notes: null,
        evidence_path: null,
        created_at: dayIso(0, 10),
        updated_at: dayIso(0, 10),
      },
      {
        id: 'req-003',
        request_number: 'PEDIDO-0003',
        requester_id: 'usr-docente-1',
        requester_name: 'Claudia Rojas',
        requester_email: 'claudia.rojas@colegiochilenorte.cl',
        requester_phone: '+56 9 6504 8812',
        requester_job_title: 'Docente Lenguaje',
        office_course: '4° Medio A',
        product_id: 'ENL-TB-02',
        product_name: 'Carro Móvil Tablets Samsung',
        quantity: 1,
        usage_location: 'Biblioteca CRA',
        status: 'Aprobado',
        admin_description: 'Aprobado para bloque de mañana',
        delivery_condition: null,
        actual_delivery_date: null,
        delivery_confirmed_by: null,
        return_due_date: bookingDate,
        delivery_notes: null,
        actual_return_date: null,
        return_notes: null,
        evidence_path: null,
        created_at: dayIso(0, 11),
        updated_at: dayIso(0, 11),
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(enlacesBookings)
    .values([
      {
        id: 'bkg-001',
        start_at: `${bookingDate}T09:45:00`,
        end_at: `${bookingDate}T10:30:00`,
        block_code: 'B2',
        portion: 'first_half',
        level: 'Común',
        requester_id: 'usr-docente-1',
        requester_name: 'Claudia Rojas',
        requester_email: 'claudia.rojas@colegiochilenorte.cl',
        reason: 'Taller de comprensión lectora (solo 1ª mitad 45 min)',
        status: 'confirmed',
        google_event_id: 'gcal-sigit-001',
        created_at: dayIso(1, 14),
      },
      {
        id: 'bkg-002',
        start_at: `${bookingDate}T13:30:00`,
        end_at: `${bookingDate}T15:00:00`,
        block_code: 'B4-BASICA',
        portion: 'full',
        level: 'Básica',
        requester_id: 'usr-docente-2',
        requester_name: 'Felipe Araya',
        requester_email: 'felipe.araya@colegiochilenorte.cl',
        reason: 'Laboratorio digital 6° Básico A (bloque completo 90 min)',
        status: 'confirmed',
        google_event_id: 'gcal-sigit-002',
        created_at: dayIso(0, 9),
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(agendaBlocks)
    .values({
      id: 'blk-seed-1',
      block_date: '2026-12-31',
      end_date: '2026-12-31',
      start_time: null,
      end_time: null,
      block_type: 'Planificación Anual',
      reason: 'Cierre administrativo anual Colegio Chile Norte',
      created_by_email: UNIQUE_ADMIN_EMAIL,
      created_at: isoNow,
    })
    .onConflictDoNothing();

  await db
    .insert(supportNotificationEmails)
    .values([
      {
        id: 'sne-1',
        email: UNIQUE_ADMIN_EMAIL,
        label: 'Administrador Único Enlaces',
        recipient_type: 'supervisor',
        active: true,
      },
      {
        id: 'sne-2',
        email: 'soporte@colegiochilenorte.cl',
        label: 'Mesa de Ayuda TI',
        recipient_type: 'soporte',
        active: true,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(ticketResolutionNotificationOutbox)
    .values([
      {
        id: 'out-1',
        ticket_id: 'tkt-001',
        ticket_number: 'TICKET-00001',
        recipients: JSON.stringify([UNIQUE_ADMIN_EMAIL, 'soporte@colegiochilenorte.cl']),
        subject: '[SIGIT] Nuevo ticket Urgente: TICKET-00001 — Sala de Clases',
        body_preview: 'Claudia Rojas reportó: El proyector Epson del techo parpadea en tono magenta...',
        status: 'sent',
        attempts: 1,
        created_at: dayIso(0, 9),
        sent_at: dayIso(0, 9),
      },
      {
        id: 'out-2',
        ticket_id: 'tkt-004',
        ticket_number: 'TICKET-00004',
        recipients: JSON.stringify(['felipe.araya@colegiochilenorte.cl']),
        subject: '[SIGIT] Ticket Resuelto: TICKET-00004',
        body_preview: 'Su solicitud en Sala de Enlaces ha sido marcada como Resuelta.',
        status: 'sent',
        attempts: 1,
        created_at: dayIso(2, 15),
        sent_at: dayIso(2, 15),
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(userNotifications)
    .values([
      {
        id: 'not-1',
        user_id: 'usr-admin-unique',
        kind: 'ticket_created',
        title: 'Nuevo ticket Urgente TICKET-00001',
        body: 'Claudia Rojas reportó falla de proyector en 3° Medio B.',
        target_page: 'tickets',
        target_id: 'tkt-001',
        created_at: dayIso(0, 9),
        read_at: null,
      },
      {
        id: 'not-2',
        user_id: 'usr-admin-unique',
        kind: 'resource_request_created',
        title: 'Nuevo pedido PEDIDO-0002',
        body: 'Felipe Araya solicitó Proyector Portátil Epson para Laboratorio Ciencias.',
        target_page: 'resources',
        target_id: 'req-002',
        created_at: dayIso(0, 10),
        read_at: null,
      },
      {
        id: 'not-3',
        user_id: 'usr-admin-unique',
        kind: 'booking_confirmed',
        title: 'Reserva Agenda Única registrada',
        body: 'Felipe Araya reservó Bloque 4 Básica (13:30–15:00).',
        target_page: 'agendas',
        target_id: 'bkg-002',
        created_at: dayIso(0, 9),
        read_at: null,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(chatMessages)
    .values([
      {
        id: 'msg-1',
        sender_id: 'usr-docente-1',
        recipient_id: 'usr-admin-unique',
        message: 'Hola Víctor, ¿el proyector de respaldo está disponible mientras revisan la Sala 12?',
        read_at: null,
        created_at: dayIso(0, 9),
      },
      {
        id: 'msg-2',
        sender_id: 'usr-support-1',
        recipient_id: 'usr-admin-unique',
        message: 'Ya revisé los equipos de Sala de Enlaces para la evaluación de mañana.',
        read_at: dayIso(0, 10),
        created_at: dayIso(0, 9),
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(reports)
    .values([
      {
        id: 'rep-1',
        title: 'Consolidado Anual Soporte TI y Enlaces 2026',
        year: 2026,
        category: 'Soporte e Inventario',
        storage_path: 'drive/2026/consolidado-sigit-2026.pdf',
        mime_type: 'application/pdf',
        uploaded_by: 'usr-admin-unique',
        created_at: dayIso(2, 12),
      },
      {
        id: 'rep-2',
        title: 'Auditoría Inventario Enlaces Primer Semestre 2026',
        year: 2026,
        category: 'Inventario Enlaces',
        storage_path: 'drive/2026/auditoria-enlaces-s1.pdf',
        mime_type: 'application/pdf',
        uploaded_by: 'usr-admin-unique',
        created_at: dayIso(15, 12),
      },
      {
        id: 'rep-3',
        title: 'Memoria Técnica Soporte Escolar 2025',
        year: 2025,
        category: 'Histórico Anual',
        storage_path: 'drive/2025/memoria-sigit-2025.pdf',
        mime_type: 'application/pdf',
        uploaded_by: 'usr-admin-unique',
        created_at: dayIso(120, 12),
      },
    ])
    .onConflictDoNothing();
}

export async function ensureDatabaseSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeedIfEmpty().catch((err) => {
      seedPromise = null;
      console.error('Database seed check failed:', err);
      throw new Error('No se pudo inicializar los datos en PostgreSQL.', { cause: err });
    });
  }
  await seedPromise;
}

export class AuthAccessError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function syncFirebaseUserProfile(
  uid: string,
  rawEmail: string,
  displayName?: string
): Promise<UserProfile> {
  const email = rawEmail.trim().toLowerCase();
  if (!email) {
    throw new AuthAccessError(400, 'La cuenta de Google no incluye un correo electrónico válido.');
  }

  try {
    await ensureDatabaseSeeded();
    const now = new Date().toISOString();

    if (isUniqueAdminEmail(email)) {
      await db
        .insert(authorizedUsers)
        .values({
          email,
          full_name: displayName?.trim() || 'Víctor Sepúlveda',
          role: 'admin',
          is_active: true,
          created_at: now,
        })
        .onConflictDoUpdate({
          target: authorizedUsers.email,
          set: { role: 'admin', is_active: true },
        });

      const byEmail = await db.select().from(profiles).where(eq(profiles.email, email));
      if (byEmail.length > 0) {
        const updated = await db
          .update(profiles)
          .set({
            uid,
            role: 'admin',
            is_active: true,
            updated_at: now,
          })
          .where(eq(profiles.email, email))
          .returning();
        return mapDbProfile(updated[0]);
      }

      const upserted = await db
        .insert(profiles)
        .values({
          id: 'usr-admin-unique',
          uid,
          email,
          full_name: displayName?.trim() || 'Víctor Sepúlveda',
          role: 'admin',
          is_active: true,
          phone: '+56 9 8412 3300',
          job_title: 'Administrador Único · Enlaces Colegio Chile Norte',
          created_at: now,
          updated_at: now,
        })
        .onConflictDoUpdate({
          target: profiles.uid,
          set: { email, role: 'admin', is_active: true, updated_at: now },
        })
        .returning();
      return mapDbProfile(upserted[0]);
    }

    const authRows = await db
      .select()
      .from(authorizedUsers)
      .where(eq(authorizedUsers.email, email));
    const authUser = authRows[0];

    if (!authUser) {
      throw new AuthAccessError(
        403,
        `El correo ${email} no está autorizado en SIGIT. Solicita habilitación a ${UNIQUE_ADMIN_EMAIL}.`
      );
    }

    if (!authUser.is_active) {
      throw new AuthAccessError(403, 'Cuenta desactivada. Contacta al administrador.');
    }

    const byEmail = await db.select().from(profiles).where(eq(profiles.email, email));
    if (byEmail.length > 0) {
      const updated = await db
        .update(profiles)
        .set({
          uid,
          full_name: byEmail[0].full_name || authUser.full_name || displayName?.trim() || email,
          role: authUser.role,
          is_active: authUser.is_active,
          updated_at: now,
        })
        .where(eq(profiles.email, email))
        .returning();
      return mapDbProfile(updated[0]);
    }

    const inserted = await db
      .insert(profiles)
      .values({
        id: `usr-${crypto.randomUUID().slice(0, 8)}`,
        uid,
        email,
        full_name: authUser.full_name || displayName?.trim() || email.split('@')[0],
        role: authUser.role,
        is_active: authUser.is_active,
        phone: null,
        job_title: authUser.role === 'support' ? 'Equipo Soporte TI' : 'Docente Colegio Chile Norte',
        created_at: now,
        updated_at: now,
      })
      .onConflictDoUpdate({
        target: profiles.uid,
        set: {
          email,
          role: authUser.role,
          is_active: authUser.is_active,
          updated_at: now,
        },
      })
      .returning();

    return mapDbProfile(inserted[0]);
  } catch (error) {
    if (error instanceof AuthAccessError) {
      throw error;
    }
    console.error('Database user sync failed:', error);
    throw new Error('Error al sincronizar el usuario con PostgreSQL.', { cause: error });
  }
}
