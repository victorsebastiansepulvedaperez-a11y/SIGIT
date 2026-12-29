export type UserRole = 'user' | 'support' | 'admin';

export type TicketPriority = 'Baja' | 'Media' | 'Alta' | 'Urgente';
export type TicketStatus = 'Abierto' | 'En Progreso' | 'En Espera' | 'Resuelto' | 'Cerrado';

export type ResourceRequestStatus =
  | 'Pendiente'
  | 'Procesando'
  | 'Aprobado'
  | 'Entregado'
  | 'Rechazado'
  | 'Cancelado'
  | 'Devuelto';

export type BookingStatus = 'pending' | 'confirmed';
export type BookingPortion = 'full' | 'first_half' | 'second_half';
export type EducationLevel = 'Común' | 'Básica' | 'Media';
export type AgendaBlockType = 'Planificación Anual' | 'Emergencia';

export type NavModule =
  | 'inicio'
  | 'tickets'
  | 'recursos'
  | 'agendas'
  | 'mensajes'
  | 'informes'
  | 'configuracion'
  | 'cuenta'
  | 'asistente';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  phone: string | null;
  job_title: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthorizedUser {
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
}

export interface Ticket {
  id: string;
  ticket_number: string;
  requester_id: string;
  requester_name: string;
  requester_email: string;
  sector: string;
  course: string | null;
  detail: string;
  priority: TicketPriority;
  category: string;
  status: TicketStatus;
  assigned_to: string | null;
  assigned_to_name?: string | null;
  resolution_notes: string | null;
  evidence_path: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  edit_count_support: number;
  edit_count_admin: number;
  deleted_at: string | null;
  deleted_by: string | null;
}

export interface TicketHistoryEntry {
  id: string;
  ticket_id: string;
  actor_id: string | null;
  actor_email: string;
  action:
    | 'created'
    | 'edited'
    | 'status_changed'
    | 'closed'
    | 'assigned'
    | 'resolution_notes_changed'
    | 'deleted';
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  created_at: string;
}

export interface LegacyTicket {
  source_row: number;
  legacy_ticket_id: string;
  created_date: string;
  created_time: string;
  requester_name: string;
  requester_email: string;
  sector: string;
  course: string | null;
  detail: string;
  priority: string;
  status: string;
  category: string;
  assigned_to: string | null;
  closed_at: string | null;
  resolution_notes: string | null;
}

export interface InventoryItem {
  id: string;
  name: string;
  brand: string | null;
  model: string | null;
  borrowed_quantity: number;
  available_quantity: number;
  status: string;
  updated_at: string;
}

export interface ResourceRequest {
  id: string;
  request_number: string;
  requester_id: string;
  requester_name: string;
  requester_email: string;
  requester_phone: string;
  requester_job_title: string;
  office_course: string;
  product_id: string;
  product_name: string;
  quantity: number;
  usage_location: string;
  status: ResourceRequestStatus;
  admin_description: string | null;
  delivery_condition: string | null;
  actual_delivery_date: string | null;
  delivery_confirmed_by: string | null;
  return_due_date: string | null;
  delivery_notes: string | null;
  actual_return_date: string | null;
  return_notes: string | null;
  evidence_path: string | null;
  created_at: string;
  updated_at: string;
}

export interface EnlacesBooking {
  id: string;
  start_at: string;
  end_at: string;
  block_code: string;
  portion: BookingPortion;
  level: EducationLevel;
  requester_id: string;
  requester_name: string;
  requester_email: string;
  reason: string;
  status: BookingStatus;
  google_event_id: string | null;
  created_at: string;
}

export interface AgendaBlock {
  id: string;
  block_date: string;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  block_type: AgendaBlockType;
  reason: string;
  created_by_email: string;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  sender_id: string;
  recipient_id: string;
  message: string;
  read_at: string | null;
  created_at: string;
}

export interface UserNotification {
  id: string;
  user_id: string;
  kind:
    | 'ticket_created'
    | 'ticket_assigned'
    | 'ticket_status'
    | 'ticket_edited'
    | 'resource_request_created'
    | 'resource_request_status'
    | 'booking_confirmed';
  title: string;
  body: string;
  target_page: 'tickets' | 'resources' | 'agendas';
  target_id: string | null;
  created_at: string;
  read_at: string | null;
}

export interface SupportNotificationEmail {
  id: string;
  email: string;
  label: string;
  recipient_type: 'soporte' | 'supervisor';
  active: boolean;
}

export interface EmailOutboxEntry {
  id: string;
  ticket_id: string;
  ticket_number?: string;
  recipients: string[];
  subject: string;
  body_preview: string;
  status: 'pending' | 'processing' | 'sent';
  attempts: number;
  created_at: string;
  sent_at: string | null;
}

export interface StoredReport {
  id: string;
  title: string;
  year: number;
  category: string;
  storage_path: string;
  mime_type: string;
  uploaded_by: string;
  created_at: string;
}

export interface DashboardMetrics {
  totalTickets: number;
  openTickets: number;
  inProgressTickets: number;
  resolvedTickets: number;
  urgentTickets: number;
  pendingRequests: number;
  deliveredRequests: number;
  availableUnitsTotal: number;
  borrowedUnitsTotal: number;
  bookingsToday: number;
  totalBookings: number;
  resolutionRatePercent: number;
  byCategory: Array<{ category: string; count: number }>;
  byPriority: Array<{ priority: TicketPriority; count: number }>;
  weeklyActivity: Array<{ label: string; created: number; resolved: number }>;
}
