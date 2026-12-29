import type {
  AgendaBlock,
  AgendaBlockType,
  AuthorizedUser,
  BookingPortion,
  ChatMessage,
  DashboardMetrics,
  EducationLevel,
  EmailOutboxEntry,
  EnlacesBooking,
  InventoryItem,
  LegacyTicket,
  ResourceRequest,
  StoredReport,
  SupportNotificationEmail,
  Ticket,
  TicketHistoryEntry,
  UserNotification,
  UserProfile,
  UserRole,
} from '../domain/types';
import type { MonthlyActivationStatus } from '../domain/rules';
import { authFetch, logOut } from './firebase';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(url: string, options: RequestInit = {}, useAuth = true): Promise<T> {
  const headers = new Headers(options.headers ?? {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = useAuth
    ? await authFetch(url, { ...options, headers })
    : await fetch(url, { ...options, headers });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new ApiError(data.error || `Error HTTP ${res.status}`, res.status);
  }
  return data;
}

export const api = {
  getAuthStatus: () =>
    requestJson<{ adminEmail: string; authProvider: string }>('/api/auth/status', {}, false),

  getMe: () => requestJson<{ profile: UserProfile }>('/api/auth/me'),

  logout: () => logOut(),

  getDashboard: () => requestJson<{ metrics: DashboardMetrics }>('/api/dashboard'),

  // Tickets
  getTickets: (opts?: { trash?: boolean; legacy?: boolean }) => {
    const query = opts?.trash ? '?trash=1' : opts?.legacy ? '?legacy=1' : '';
    return requestJson<{ tickets?: Ticket[]; legacyTickets?: LegacyTicket[] }>(
      `/api/tickets${query}`
    );
  },

  createTicket: (payload: {
    sector: string;
    course?: string;
    category: string;
    priority: string;
    detail: string;
    evidence_name?: string;
    evidence_size?: number;
  }) =>
    requestJson<{ ticket: Ticket; emailDispatched: boolean; recipientCount: number }>(
      '/api/tickets',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  updateTicket: (id: string, payload: Record<string, unknown>) =>
    requestJson<{ ticket: Ticket }>(`/api/tickets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteTicket: (id: string, permanent = false) =>
    requestJson<{ ok: boolean }>(`/api/tickets/${id}${permanent ? '?permanent=1' : ''}`, {
      method: 'DELETE',
    }),

  restoreTicket: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/tickets/${id}/restore`, { method: 'POST' }),

  reopenTicket: (id: string, note?: string) =>
    requestJson<{ ticket: Ticket }>(`/api/tickets/${id}/reopen`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),

  getTicketHistory: (id: string) =>
    requestJson<{ history: TicketHistoryEntry[] }>(`/api/tickets/${id}/history`),

  getTicketOutbox: () => requestJson<{ outbox: EmailOutboxEntry[] }>('/api/tickets/outbox'),

  retryOutbox: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/tickets/outbox/${id}/retry`, { method: 'POST' }),

  // Inventory & Resource Requests
  getInventory: () => requestJson<{ inventory: InventoryItem[] }>('/api/resources/inventory'),

  saveInventoryItem: (payload: {
    id: string;
    name: string;
    brand?: string;
    model?: string;
    available_quantity: number;
    borrowed_quantity: number;
  }) =>
    requestJson<{ item: InventoryItem }>('/api/resources/inventory', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getRequests: () => requestJson<{ requests: ResourceRequest[] }>('/api/resources/requests'),

  createRequest: (payload: {
    product_id: string;
    quantity: number;
    requester_phone: string;
    requester_job_title: string;
    office_course: string;
    usage_location: string;
    return_due_date?: string;
  }) =>
    requestJson<{ request: ResourceRequest }>('/api/resources/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateRequest: (id: string, payload: Record<string, unknown>) =>
    requestJson<{ request: ResourceRequest; inventoryItem: InventoryItem }>(
      `/api/resources/requests/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  // Bookings & Emergency/Annual Blocks
  getBookings: () =>
    requestJson<{
      bookings: EnlacesBooking[];
      agendaBlocks: AgendaBlock[];
      activationStatus: MonthlyActivationStatus;
    }>('/api/bookings'),

  createBooking: (payload: {
    start_at: string;
    end_at: string;
    block_code: string;
    portion: BookingPortion;
    level: EducationLevel;
    reason: string;
  }) =>
    requestJson<{ booking: EnlacesBooking }>('/api/bookings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateBooking: (id: string, status: 'pending' | 'confirmed') =>
    requestJson<{ booking: EnlacesBooking }>(`/api/bookings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  deleteBooking: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/bookings/${id}`, { method: 'DELETE' }),

  createAgendaBlock: (payload: {
    block_date: string;
    end_date?: string | null;
    start_time?: string | null;
    end_time?: string | null;
    block_type: AgendaBlockType;
    reason: string;
  }) =>
    requestJson<{ block: AgendaBlock }>('/api/bookings/blocks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteAgendaBlock: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/bookings/blocks/${id}`, { method: 'DELETE' }),

  // Comms, Reports, Account, Admin
  getNotifications: () =>
    requestJson<{ notifications: UserNotification[] }>('/api/comms/notifications'),

  markNotificationRead: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/comms/notifications/${id}/read`, { method: 'POST' }),

  markAllNotificationsRead: () =>
    requestJson<{ ok: boolean }>('/api/comms/notifications/read-all', { method: 'POST' }),

  getMessages: () =>
    requestJson<{
      contacts: Array<{
        id: string;
        email: string;
        full_name: string;
        role: UserRole;
        job_title: string | null;
      }>;
      messages: ChatMessage[];
    }>('/api/comms/messages'),

  sendMessage: (recipient_id: string, message: string) =>
    requestJson<{ message: ChatMessage }>('/api/comms/messages', {
      method: 'POST',
      body: JSON.stringify({ recipient_id, message }),
    }),

  markMessagesRead: (contactId: string) =>
    requestJson<{ ok: boolean }>(`/api/comms/messages/mark-read/${contactId}`, { method: 'POST' }),

  getReports: () => requestJson<{ reports: StoredReport[] }>('/api/comms/reports'),

  createReport: (payload: { title: string; year: number; category: string }) =>
    requestJson<{ report: StoredReport }>('/api/comms/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAccount: (payload: {
    full_name: string;
    phone?: string;
    job_title?: string;
  }) =>
    requestJson<{ profile: UserProfile }>('/api/comms/account', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getAdminOverview: () =>
    requestJson<{
      authorizedUsers: AuthorizedUser[];
      supportEmails: SupportNotificationEmail[];
      profiles: UserProfile[];
    }>('/api/comms/admin/overview'),

  addAuthorizedUser: (payload: {
    email: string;
    full_name: string;
    role: UserRole;
    job_title?: string;
  }) =>
    requestJson<{ ok: boolean }>('/api/comms/admin/authorized-users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  bulkInviteCsv: (csv: string) =>
    requestJson<{ importedCount: number; errorCount: number }>('/api/comms/admin/bulk-invite', {
      method: 'POST',
      body: JSON.stringify({ csv }),
    }),

  updateAuthorizedUser: (email: string, payload: { role?: UserRole; is_active?: boolean }) =>
    requestJson<{ ok: boolean }>(
      `/api/comms/admin/authorized-users/${encodeURIComponent(email)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  deleteAuthorizedUser: (email: string) =>
    requestJson<{ ok: boolean }>(
      `/api/comms/admin/authorized-users/${encodeURIComponent(email)}`,
      { method: 'DELETE' }
    ),

  addSupportEmail: (
    email: string,
    label: string,
    recipient_type: 'soporte' | 'supervisor' = 'soporte'
  ) =>
    requestJson<{ ok: boolean }>('/api/comms/admin/support-emails', {
      method: 'POST',
      body: JSON.stringify({ email, label, recipient_type }),
    }),

  toggleSupportEmail: (id: string, active: boolean) =>
    requestJson<{ ok: boolean }>(`/api/comms/admin/support-emails/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    }),

  deleteSupportEmail: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/comms/admin/support-emails/${id}`, { method: 'DELETE' }),

  askAiAssistant: (
    message: string,
    history: Array<{ role: 'user' | 'assistant'; text: string }>
  ) =>
    requestJson<{ reply: string }>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ message, history }),
    }),
};
