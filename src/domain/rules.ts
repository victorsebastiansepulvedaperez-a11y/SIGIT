import type {
  AgendaBlock,
  BookingPortion,
  DashboardMetrics,
  EducationLevel,
  EnlacesBooking,
  InventoryItem,
  ResourceRequest,
  ResourceRequestStatus,
  Ticket,
  TicketPriority,
  UserRole,
} from './types';

export const UNIQUE_ADMIN_EMAIL = 'vsepulveda@colegiochilenorte.cl';
export const SCHOOL_EMAIL_DOMAIN = 'colegiochilenorte.cl';

export const ALLOWED_PRIORITIES: TicketPriority[] = ['Baja', 'Media', 'Alta', 'Urgente'];
export const ALLOWED_CATEGORIES = [
  'Hardware',
  'Software',
  'Red / Wi-Fi',
  'Proyector / Audio',
  'Plataforma Educativa',
  'Sala de Enlaces',
] as const;

export const ALLOWED_SECTORS = [
  'Sala de Clases',
  'Sala de Enlaces',
  'Biblioteca / CRA',
  'Laboratorio Ciencias',
  'Dirección / UTP',
  'Inspectoría',
  'Sala de Profesores',
] as const;

export function isUniqueAdminEmail(email: string): boolean {
  return email.trim().toLowerCase() === UNIQUE_ADMIN_EMAIL;
}

export function canAccessReports(role: UserRole): boolean {
  return role === 'admin';
}

export function canAccessSettings(role: UserRole): boolean {
  return role === 'admin';
}

export function canManageOperations(role: UserRole): boolean {
  return role === 'admin' || role === 'support';
}

export function canEditTicketFields(role: UserRole, editCountSupport: number): boolean {
  if (role === 'admin') return true;
  if (role === 'support') return editCountSupport < 1;
  return false;
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export function validateTicketPayload(input: {
  sector?: string;
  category?: string;
  priority?: string;
  detail?: string;
  evidenceSizeBytes?: number;
}): ValidationResult {
  const sector = (input.sector ?? '').trim();
  const category = (input.category ?? '').trim();
  const priority = (input.priority ?? 'Media').trim() as TicketPriority;
  const detail = (input.detail ?? '').trim();

  if (!sector) {
    return { valid: false, error: 'El sector es obligatorio.' };
  }
  if (!category) {
    return { valid: false, error: 'La categoría es obligatoria.' };
  }
  if (!ALLOWED_PRIORITIES.includes(priority)) {
    return { valid: false, error: 'Prioridad inválida.' };
  }
  if (detail.length < 5) {
    return { valid: false, error: 'El detalle del problema debe tener al menos 5 caracteres.' };
  }
  if (input.evidenceSizeBytes !== undefined && input.evidenceSizeBytes > 5 * 1024 * 1024) {
    return { valid: false, error: 'La evidencia no puede superar los 5 MB.' };
  }
  return { valid: true };
}

export interface InventoryTransitionResult {
  ok: boolean;
  error?: string;
  available_quantity: number;
  borrowed_quantity: number;
  item_status: string;
}

export function deriveInventoryStatus(available: number, borrowed: number): string {
  if (available <= 0 && borrowed > 0) return 'Agotado (En préstamo)';
  if (available <= 0) return 'Sin stock';
  if (borrowed > 0) return 'Stock parcial';
  return 'Disponible';
}

export function computeInventoryTransition(
  currentAvailable: number,
  currentBorrowed: number,
  requestQuantity: number,
  previousStatus: ResourceRequestStatus,
  nextStatus: ResourceRequestStatus
): InventoryTransitionResult {
  if (requestQuantity <= 0 || !Number.isInteger(requestQuantity)) {
    return {
      ok: false,
      error: 'La cantidad solicitada debe ser un entero positivo.',
      available_quantity: currentAvailable,
      borrowed_quantity: currentBorrowed,
      item_status: deriveInventoryStatus(currentAvailable, currentBorrowed),
    };
  }

  let nextAvailable = currentAvailable;
  let nextBorrowed = currentBorrowed;

  const wasDelivered = previousStatus === 'Entregado';
  const willBeDelivered = nextStatus === 'Entregado';
  const willBeReturned = nextStatus === 'Devuelto';

  if (!wasDelivered && willBeDelivered) {
    if (currentAvailable < requestQuantity) {
      return {
        ok: false,
        error: `Stock insuficiente. Disponible: ${currentAvailable}, solicitado: ${requestQuantity}.`,
        available_quantity: currentAvailable,
        borrowed_quantity: currentBorrowed,
        item_status: deriveInventoryStatus(currentAvailable, currentBorrowed),
      };
    }
    nextAvailable = currentAvailable - requestQuantity;
    nextBorrowed = currentBorrowed + requestQuantity;
  } else if (wasDelivered && (willBeReturned || nextStatus === 'Cancelado')) {
    const restored = Math.min(currentBorrowed, requestQuantity);
    nextAvailable = currentAvailable + restored;
    nextBorrowed = Math.max(0, currentBorrowed - restored);
  }

  return {
    ok: true,
    available_quantity: nextAvailable,
    borrowed_quantity: nextBorrowed,
    item_status: deriveInventoryStatus(nextAvailable, nextBorrowed),
  };
}

export interface CsvInviteRow {
  rowNumber: number;
  email: string;
  full_name: string;
  role: UserRole;
  error?: string;
}

export function parseCsvAuthorizedUsers(csvContent: string): {
  rows: CsvInviteRow[];
  validRows: CsvInviteRow[];
  errorRows: CsvInviteRow[];
  headerError?: string;
} {
  const lines = csvContent
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    return {
      rows: [],
      validRows: [],
      errorRows: [],
      headerError: 'El archivo CSV debe incluir encabezados y al menos una fila de funcionario.',
    };
  }

  const separator = lines[0].includes(';') ? ';' : ',';
  const headers = lines[0]
    .split(separator)
    .map((h) => h.trim().toLowerCase().replace(/^"|"$/g, ''));

  const emailIdx = headers.indexOf('email');
  const nameIdx = headers.findIndex((h) => h === 'nombre' || h === 'full_name');
  const roleIdx = headers.findIndex((h) => h === 'rol' || h === 'role');

  if (emailIdx === -1 || nameIdx === -1 || roleIdx === -1) {
    return {
      rows: [],
      validRows: [],
      errorRows: [],
      headerError: 'Encabezados requeridos: email, nombre, rol.',
    };
  }

  const dataLines = lines.slice(1, 51);
  const rows: CsvInviteRow[] = [];
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  dataLines.forEach((line, index) => {
    const cols = line.split(separator).map((c) => c.trim().replace(/^"|"$/g, ''));
    const email = (cols[emailIdx] ?? '').toLowerCase();
    const full_name = cols[nameIdx] ?? '';
    const rawRole = (cols[roleIdx] ?? 'user').toLowerCase();

    let error: string | undefined;
    if (!emailRegex.test(email)) {
      error = 'Correo electrónico inválido';
    } else if (!full_name) {
      error = 'Nombre obligatorio';
    } else if (rawRole === 'admin' && !isUniqueAdminEmail(email)) {
      error = `Solo ${UNIQUE_ADMIN_EMAIL} puede tener rol admin`;
    } else if (rawRole !== 'user' && rawRole !== 'support' && rawRole !== 'admin') {
      error = `Rol inválido (${rawRole}). Use user o support`;
    }

    rows.push({
      rowNumber: index + 2,
      email,
      full_name,
      role: (isUniqueAdminEmail(email) ? 'admin' : rawRole === 'support' ? 'support' : 'user') as UserRole,
      error,
    });
  });

  return {
    rows,
    validRows: rows.filter((r) => !r.error),
    errorRows: rows.filter((r) => Boolean(r.error)),
  };
}

// --- Agenda Única Colegio Chile Norte (Bloques 90 min / 2x45 min, Lunes-Viernes, Básica/Media, Activación Mensual) ---

export interface ScheduleBlockDefinition {
  code: string;
  label: string;
  level: EducationLevel;
  startTime: string; // HH:mm
  midTime: string; // HH:mm (45 min mark)
  endTime: string; // HH:mm (90 min mark)
  note?: string;
}

export const SCHOOL_SCHEDULE_BLOCKS: ScheduleBlockDefinition[] = [
  {
    code: 'B1',
    label: 'Bloque 1 · 08:00 – 09:30',
    level: 'Común',
    startTime: '08:00',
    midTime: '08:45',
    endTime: '09:30',
  },
  {
    code: 'B2',
    label: 'Bloque 2 · 09:45 – 11:15',
    level: 'Común',
    startTime: '09:45',
    midTime: '10:30',
    endTime: '11:15',
  },
  {
    code: 'B3',
    label: 'Bloque 3 · 11:30 – 13:00',
    level: 'Común',
    startTime: '11:30',
    midTime: '12:15',
    endTime: '13:00',
  },
  {
    code: 'B4-BASICA',
    label: 'Bloque 4 Básica · 13:30 – 15:00',
    level: 'Básica',
    startTime: '13:30',
    midTime: '14:15',
    endTime: '15:00',
    note: 'Descanso 13:00–13:30 · Ingreso Ed. Básica 13:30',
  },
  {
    code: 'B4-MEDIA',
    label: 'Bloque 4 Media · 14:15 – 15:45',
    level: 'Media',
    startTime: '14:15',
    midTime: '15:00',
    endTime: '15:45',
    note: 'Salida 13:45 · Descanso 13:45–14:15 · Ingreso Ed. Media 14:15',
  },
];

export interface PortionOption {
  portion: BookingPortion;
  label: string;
  start_at: string;
  end_at: string;
  available: boolean;
  conflictReason?: string;
}

export interface AgendaBlockSlot {
  definition: ScheduleBlockDefinition;
  date: string;
  portions: PortionOption[];
  bookingsInBlock: EnlacesBooking[];
  blockedByAdmin: AgendaBlock | null;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function intervalsOverlap(startA: string, endA: string, startB: string, endB: string): boolean {
  const a0 = toMinutes(startA);
  const a1 = toMinutes(endA);
  const b0 = toMinutes(startB);
  const b1 = toMinutes(endB);
  return a0 < b1 && b0 < a1;
}

export function isWeekday(dateIso: string): boolean {
  const d = new Date(`${dateIso}T12:00:00Z`);
  const day = d.getUTCDay(); // 0=Sun, 6=Sat
  return day >= 1 && day <= 5;
}

export function isLastDayOfMonth(dateIso: string): boolean {
  const [y, m, d] = dateIso.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d === lastDay;
}

export interface MonthlyActivationStatus {
  currentMonthKey: string; // YYYY-MM
  nextMonthKey: string; // YYYY-MM
  isLastDay: boolean;
  nextMonthUnlocked: boolean;
  lastDayIso: string;
}

export function getMonthlyActivationStatus(referenceDateIso: string): MonthlyActivationStatus {
  const datePart = referenceDateIso.slice(0, 10);
  const [y, m] = datePart.split('-').map(Number);
  const lastDayNum = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lastDayIso = `${y}-${String(m).padStart(2, '0')}-${String(lastDayNum).padStart(2, '0')}`;
  const isLastDay = datePart === lastDayIso;

  const nextMonthDate = new Date(Date.UTC(y, m, 1));
  const nextMonthKey = nextMonthDate.toISOString().slice(0, 7);

  return {
    currentMonthKey: `${y}-${String(m).padStart(2, '0')}`,
    nextMonthKey,
    isLastDay,
    nextMonthUnlocked: isLastDay,
    lastDayIso,
  };
}

export function isMonthBookableForTeacher(targetDateIso: string, referenceTodayIso: string): {
  allowed: boolean;
  reason?: string;
} {
  const targetMonth = targetDateIso.slice(0, 7);
  const status = getMonthlyActivationStatus(referenceTodayIso);
  if (targetMonth < status.currentMonthKey) {
    return { allowed: false, reason: 'No es posible agendar fechas en meses pasados.' };
  }
  if (targetMonth === status.currentMonthKey) {
    return { allowed: true };
  }
  if (targetMonth === status.nextMonthKey && status.nextMonthUnlocked) {
    return { allowed: true };
  }
  return {
    allowed: false,
    reason: `El calendario del mes ${targetMonth} se activará automáticamente el ${status.lastDayIso} (último día del mes).`,
  };
}

export function findBlockingEntryForDate(
  dateIso: string,
  blocks: AgendaBlock[],
  startTime?: string,
  endTime?: string
): AgendaBlock | null {
  for (const b of blocks) {
    const endRange = b.end_date ?? b.block_date;
    if (dateIso < b.block_date || dateIso > endRange) {
      continue;
    }
    if (!b.start_time || !b.end_time) {
      return b; // Full day block
    }
    if (startTime && endTime && intervalsOverlap(startTime, endTime, b.start_time, b.end_time)) {
      return b;
    }
  }
  return null;
}

export function buildDailyAgendaSlots(
  dateIso: string,
  existingBookings: EnlacesBooking[],
  adminBlocks: AgendaBlock[]
): {
  weekday: boolean;
  fullDayBlock: AgendaBlock | null;
  blocks: AgendaBlockSlot[];
} {
  const weekday = isWeekday(dateIso);
  const fullDayBlock = findBlockingEntryForDate(dateIso, adminBlocks);

  if (!weekday) {
    return { weekday: false, fullDayBlock, blocks: [] };
  }

  const dayBookings = existingBookings.filter((b) => b.start_at.startsWith(dateIso));

  const blocks: AgendaBlockSlot[] = SCHOOL_SCHEDULE_BLOCKS.map((def) => {
    const blockLevelAdminBlock = findBlockingEntryForDate(
      dateIso,
      adminBlocks,
      def.startTime,
      def.endTime
    );

    const portionDefs: Array<{ portion: BookingPortion; label: string; start: string; end: string }> =
      [
        {
          portion: 'full',
          label: `Bloque completo 90 min (${def.startTime}–${def.endTime})`,
          start: def.startTime,
          end: def.endTime,
        },
        {
          portion: 'first_half',
          label: `1ª mitad 45 min (${def.startTime}–${def.midTime})`,
          start: def.startTime,
          end: def.midTime,
        },
        {
          portion: 'second_half',
          label: `2ª mitad 45 min (${def.midTime}–${def.endTime})`,
          start: def.midTime,
          end: def.endTime,
        },
      ];

    const portions: PortionOption[] = portionDefs.map((p) => {
      const start_at = `${dateIso}T${p.start}:00`;
      const end_at = `${dateIso}T${p.end}:00`;

      const adminBlock = findBlockingEntryForDate(dateIso, adminBlocks, p.start, p.end);
      if (adminBlock) {
        return {
          portion: p.portion,
          label: p.label,
          start_at,
          end_at,
          available: false,
          conflictReason: `${adminBlock.block_type}: ${adminBlock.reason}`,
        };
      }

      const conflictingBooking = dayBookings.find((b) => {
        const bStart = b.start_at.slice(11, 16);
        const bEnd = b.end_at.slice(11, 16);
        return intervalsOverlap(p.start, p.end, bStart, bEnd);
      });

      if (conflictingBooking) {
        return {
          portion: p.portion,
          label: p.label,
          start_at,
          end_at,
          available: false,
          conflictReason: `Ocupado por ${conflictingBooking.requester_email}`,
        };
      }

      return {
        portion: p.portion,
        label: p.label,
        start_at,
        end_at,
        available: true,
      };
    });

    const bookingsInBlock = dayBookings.filter((b) => {
      const bStart = b.start_at.slice(11, 16);
      const bEnd = b.end_at.slice(11, 16);
      return intervalsOverlap(def.startTime, def.endTime, bStart, bEnd);
    });

    return {
      definition: def,
      date: dateIso,
      portions,
      bookingsInBlock,
      blockedByAdmin: blockLevelAdminBlock,
    };
  });

  return { weekday: true, fullDayBlock, blocks };
}

export function checkBookingCollision(
  startAt: string,
  endAt: string,
  existingBookings: EnlacesBooking[],
  adminBlocks: AgendaBlock[]
): { ok: boolean; error?: string } {
  const dateIso = startAt.slice(0, 10);
  const startTime = startAt.slice(11, 16);
  const endTime = endAt.slice(11, 16);

  if (!isWeekday(dateIso)) {
    return { ok: false, error: 'La agenda escolar funciona únicamente de Lunes a Viernes.' };
  }

  const blocked = findBlockingEntryForDate(dateIso, adminBlocks, startTime, endTime);
  if (blocked) {
    return {
      ok: false,
      error: `Horario bloqueado por ${blocked.block_type}: ${blocked.reason}.`,
    };
  }

  const dayBookings = existingBookings.filter((b) => b.start_at.startsWith(dateIso));
  const conflict = dayBookings.find((b) =>
    intervalsOverlap(startTime, endTime, b.start_at.slice(11, 16), b.end_at.slice(11, 16))
  );
  if (conflict) {
    return {
      ok: false,
      error: `Conflicto de horario con reserva existente de ${conflict.requester_email} (${conflict.start_at.slice(11, 16)}–${conflict.end_at.slice(11, 16)}).`,
    };
  }

  return { ok: true };
}

export function computeDashboardStats(
  tickets: Ticket[],
  requests: ResourceRequest[],
  inventory: InventoryItem[],
  bookings: EnlacesBooking[],
  referenceDateIso?: string
): DashboardMetrics {
  const activeTickets = tickets.filter((t) => !t.deleted_at);
  const openTickets = activeTickets.filter((t) => t.status === 'Abierto').length;
  const inProgressTickets = activeTickets.filter(
    (t) => t.status === 'En Progreso' || t.status === 'En Espera'
  ).length;
  const resolvedTickets = activeTickets.filter(
    (t) => t.status === 'Resuelto' || t.status === 'Cerrado'
  ).length;
  const urgentTickets = activeTickets.filter(
    (t) => t.priority === 'Urgente' && t.status !== 'Resuelto' && t.status !== 'Cerrado'
  ).length;

  const pendingRequests = requests.filter(
    (r) => r.status === 'Pendiente' || r.status === 'Procesando' || r.status === 'Aprobado'
  ).length;
  const deliveredRequests = requests.filter((r) => r.status === 'Entregado').length;

  const availableUnitsTotal = inventory.reduce((sum, item) => sum + item.available_quantity, 0);
  const borrowedUnitsTotal = inventory.reduce((sum, item) => sum + item.borrowed_quantity, 0);

  const todayPrefix = (referenceDateIso ?? new Date().toISOString()).slice(0, 10);
  const bookingsToday = bookings.filter((b) => b.start_at.startsWith(todayPrefix)).length;

  const totalTickets = activeTickets.length;
  const resolutionRatePercent =
    totalTickets > 0 ? Math.round((resolvedTickets / totalTickets) * 100) : 0;

  const categoryMap = new Map<string, number>();
  for (const t of activeTickets) {
    categoryMap.set(t.category, (categoryMap.get(t.category) ?? 0) + 1);
  }
  const byCategory = Array.from(categoryMap.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);

  const byPriority: Array<{ priority: TicketPriority; count: number }> = ALLOWED_PRIORITIES.map(
    (priority) => ({
      priority,
      count: activeTickets.filter((t) => t.priority === priority).length,
    })
  );

  const baseDate = new Date(`${todayPrefix}T12:00:00Z`);
  const dayNames = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const weeklyActivity: Array<{ label: string; created: number; resolved: number }> = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(baseDate.getTime() - offset * 86400000);
    const isoDay = d.toISOString().slice(0, 10);
    const created = activeTickets.filter((t) => t.created_at.startsWith(isoDay)).length;
    const resolved = activeTickets.filter(
      (t) => t.closed_at && t.closed_at.startsWith(isoDay)
    ).length;
    weeklyActivity.push({
      label: dayNames[d.getUTCDay()],
      created,
      resolved,
    });
  }

  return {
    totalTickets,
    openTickets,
    inProgressTickets,
    resolvedTickets,
    urgentTickets,
    pendingRequests,
    deliveredRequests,
    availableUnitsTotal,
    borrowedUnitsTotal,
    bookingsToday,
    totalBookings: bookings.length,
    resolutionRatePercent,
    byCategory,
    byPriority,
    weeklyActivity,
  };
}
