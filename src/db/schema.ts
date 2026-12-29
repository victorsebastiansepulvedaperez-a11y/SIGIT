import { boolean, integer, pgTable, text } from 'drizzle-orm/pg-core';

export const sequences = pgTable('sequences', {
  name: text('name').primaryKey(),
  value: integer('value').notNull(),
});

export const authorizedUsers = pgTable('authorized_users', {
  email: text('email').primaryKey(),
  full_name: text('full_name').notNull().default(''),
  role: text('role').notNull().default('user'),
  is_active: boolean('is_active').notNull().default(true),
  created_at: text('created_at').notNull(),
});

export const profiles = pgTable('profiles', {
  id: text('id').primaryKey(),
  uid: text('uid').unique(),
  email: text('email').notNull().unique(),
  full_name: text('full_name').notNull().default(''),
  role: text('role').notNull().default('user'),
  is_active: boolean('is_active').notNull().default(true),
  phone: text('phone'),
  job_title: text('job_title'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
});

export const tickets = pgTable('tickets', {
  id: text('id').primaryKey(),
  ticket_number: text('ticket_number').notNull().unique(),
  requester_id: text('requester_id')
    .notNull()
    .references(() => profiles.id),
  requester_name: text('requester_name').notNull(),
  requester_email: text('requester_email').notNull(),
  sector: text('sector').notNull(),
  course: text('course'),
  detail: text('detail').notNull(),
  priority: text('priority').notNull().default('Media'),
  category: text('category').notNull(),
  status: text('status').notNull().default('Abierto'),
  assigned_to: text('assigned_to').references(() => profiles.id),
  resolution_notes: text('resolution_notes'),
  evidence_path: text('evidence_path'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  closed_at: text('closed_at'),
  edit_count_support: integer('edit_count_support').notNull().default(0),
  edit_count_admin: integer('edit_count_admin').notNull().default(0),
  deleted_at: text('deleted_at'),
  deleted_by: text('deleted_by'),
});

export const ticketHistory = pgTable('ticket_history', {
  id: text('id').primaryKey(),
  ticket_id: text('ticket_id')
    .notNull()
    .references(() => tickets.id, { onDelete: 'cascade' }),
  actor_id: text('actor_id'),
  actor_email: text('actor_email').notNull(),
  action: text('action').notNull(),
  old_values: text('old_values'),
  new_values: text('new_values'),
  created_at: text('created_at').notNull(),
});

export const legacyTickets = pgTable('legacy_tickets', {
  source_row: integer('source_row').primaryKey(),
  legacy_ticket_id: text('legacy_ticket_id'),
  created_date: text('created_date'),
  created_time: text('created_time'),
  requester_name: text('requester_name'),
  requester_email: text('requester_email'),
  sector: text('sector'),
  course: text('course'),
  detail: text('detail'),
  priority: text('priority'),
  status: text('status'),
  category: text('category'),
  assigned_to: text('assigned_to'),
  closed_at: text('closed_at'),
  resolution_notes: text('resolution_notes'),
});

export const inventory = pgTable('inventory', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  brand: text('brand'),
  model: text('model'),
  borrowed_quantity: integer('borrowed_quantity').notNull().default(0),
  available_quantity: integer('available_quantity').notNull().default(0),
  status: text('status').notNull().default('Disponible'),
  updated_at: text('updated_at').notNull(),
});

export const resourceRequests = pgTable('resource_requests', {
  id: text('id').primaryKey(),
  request_number: text('request_number').notNull().unique(),
  requester_id: text('requester_id')
    .notNull()
    .references(() => profiles.id),
  requester_name: text('requester_name').notNull(),
  requester_email: text('requester_email').notNull(),
  requester_phone: text('requester_phone').notNull(),
  requester_job_title: text('requester_job_title').notNull(),
  office_course: text('office_course').notNull(),
  product_id: text('product_id')
    .notNull()
    .references(() => inventory.id),
  product_name: text('product_name').notNull(),
  quantity: integer('quantity').notNull(),
  usage_location: text('usage_location').notNull(),
  status: text('status').notNull().default('Pendiente'),
  admin_description: text('admin_description'),
  delivery_condition: text('delivery_condition'),
  actual_delivery_date: text('actual_delivery_date'),
  delivery_confirmed_by: text('delivery_confirmed_by'),
  return_due_date: text('return_due_date'),
  delivery_notes: text('delivery_notes'),
  actual_return_date: text('actual_return_date'),
  return_notes: text('return_notes'),
  evidence_path: text('evidence_path'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
});

export const enlacesBookings = pgTable('enlaces_bookings', {
  id: text('id').primaryKey(),
  start_at: text('start_at').notNull().unique(),
  end_at: text('end_at').notNull(),
  block_code: text('block_code').notNull().default('B1'),
  portion: text('portion').notNull().default('full'),
  level: text('level').notNull().default('Común'),
  requester_id: text('requester_id').notNull(),
  requester_name: text('requester_name').notNull(),
  requester_email: text('requester_email').notNull(),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('pending'),
  google_event_id: text('google_event_id').unique(),
  created_at: text('created_at').notNull(),
});

export const agendaBlocks = pgTable('agenda_blocks', {
  id: text('id').primaryKey(),
  block_date: text('block_date').notNull(),
  end_date: text('end_date'),
  start_time: text('start_time'),
  end_time: text('end_time'),
  block_type: text('block_type').notNull(),
  reason: text('reason').notNull(),
  created_by_email: text('created_by_email').notNull(),
  created_at: text('created_at').notNull(),
});

export const chatMessages = pgTable('chat_messages', {
  id: text('id').primaryKey(),
  sender_id: text('sender_id').notNull(),
  recipient_id: text('recipient_id').notNull(),
  message: text('message').notNull(),
  read_at: text('read_at'),
  created_at: text('created_at').notNull(),
});

export const reports = pgTable('reports', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  year: integer('year').notNull(),
  category: text('category').notNull(),
  storage_path: text('storage_path').notNull().unique(),
  mime_type: text('mime_type').notNull(),
  uploaded_by: text('uploaded_by').notNull(),
  created_at: text('created_at').notNull(),
});

export const supportNotificationEmails = pgTable('support_notification_emails', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  label: text('label').notNull(),
  recipient_type: text('recipient_type').notNull().default('soporte'),
  active: boolean('active').notNull().default(true),
});

export const ticketResolutionNotificationOutbox = pgTable('ticket_resolution_notification_outbox', {
  id: text('id').primaryKey(),
  ticket_id: text('ticket_id').notNull(),
  ticket_number: text('ticket_number').notNull(),
  recipients: text('recipients').notNull(),
  subject: text('subject').notNull(),
  body_preview: text('body_preview').notNull(),
  status: text('status').notNull().default('sent'),
  attempts: integer('attempts').notNull().default(1),
  created_at: text('created_at').notNull(),
  sent_at: text('sent_at'),
});

export const userNotifications = pgTable('user_notifications', {
  id: text('id').primaryKey(),
  user_id: text('user_id').notNull(),
  kind: text('kind').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  target_page: text('target_page').notNull(),
  target_id: text('target_id'),
  created_at: text('created_at').notNull(),
  read_at: text('read_at'),
});
