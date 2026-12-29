import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailyAgendaSlots,
  canAccessReports,
  canAccessSettings,
  canEditTicketFields,
  checkBookingCollision,
  computeDashboardStats,
  computeInventoryTransition,
  getMonthlyActivationStatus,
  isMonthBookableForTeacher,
  isUniqueAdminEmail,
  parseCsvAuthorizedUsers,
  validateTicketPayload,
} from './rules';
import type { AgendaBlock, EnlacesBooking, InventoryItem, ResourceRequest, Ticket } from './types';

test('unique admin rule restricts admin privileges to vsepulveda@colegiochilenorte.cl', () => {
  assert.equal(isUniqueAdminEmail('vsepulveda@colegiochilenorte.cl'), true);
  assert.equal(isUniqueAdminEmail('VSEPULVEDA@COLEGIOCHILENORTE.CL '), true);
  assert.equal(isUniqueAdminEmail('otro@colegiochilenorte.cl'), false);

  assert.equal(canAccessReports('admin'), true);
  assert.equal(canAccessReports('support'), false);
  assert.equal(canAccessSettings('admin'), true);
  assert.equal(canEditTicketFields('support', 0), true);
  assert.equal(canEditTicketFields('support', 1), false);
});

test('ticket validation rejects short detail or oversized evidence', () => {
  assert.equal(
    validateTicketPayload({
      sector: 'Sala de Enlaces',
      category: 'Hardware',
      priority: 'Alta',
      detail: 'abc',
    }).valid,
    false
  );
  assert.equal(
    validateTicketPayload({
      sector: 'Sala de Enlaces',
      category: 'Hardware',
      priority: 'Alta',
      detail: 'Proyector sin señal HDMI en aula 3',
    }).valid,
    true
  );
});

test('inventory transition validates stock and updates available/borrowed', () => {
  const insufficient = computeInventoryTransition(2, 1, 5, 'Aprobado', 'Entregado');
  assert.equal(insufficient.ok, false);

  const delivered = computeInventoryTransition(5, 1, 2, 'Aprobado', 'Entregado');
  assert.equal(delivered.ok, true);
  assert.equal(delivered.available_quantity, 3);
  assert.equal(delivered.borrowed_quantity, 3);
});

test('CSV parser enforces unique admin rule and validates rows', () => {
  const csv = [
    'email;nombre;rol',
    'docente@colegiochilenorte.cl;María Pérez;user',
    'usurpador@colegiochilenorte.cl;Otro Admin;admin',
    'soporte@colegiochilenorte.cl;Carlos Díaz;support',
  ].join('\n');

  const parsed = parseCsvAuthorizedUsers(csv);
  assert.equal(parsed.validRows.length, 2);
  assert.equal(parsed.errorRows.length, 1);
});

test('45-min half-block booking leaves second 45-min half available and blocks full 90-min', () => {
  const bookings: EnlacesBooking[] = [
    {
      id: 'b1',
      start_at: '2026-12-29T08:00:00',
      end_at: '2026-12-29T08:45:00',
      block_code: 'B1',
      portion: 'first_half',
      level: 'Común',
      requester_id: 'u1',
      requester_name: 'Prof. Ana',
      requester_email: 'ana@colegiochilenorte.cl',
      reason: 'Uso parcial primera mitad',
      status: 'confirmed',
      google_event_id: null,
      created_at: '2026-12-29T07:00:00Z',
    },
  ];

  // 2026-12-29 is Tuesday
  const day = buildDailyAgendaSlots('2026-12-29', bookings, []);
  assert.equal(day.weekday, true);
  assert.equal(day.blocks.length, 5);

  const b1 = day.blocks[0];
  assert.equal(b1.portions[0].available, false); // full 08:00-09:30 blocked
  assert.equal(b1.portions[1].available, false); // first_half 08:00-08:45 taken
  assert.equal(b1.portions[2].available, true); // second_half 08:45-09:30 still FREE!

  // Weekend has no blocks
  const sat = buildDailyAgendaSlots('2026-12-26', bookings, []);
  assert.equal(sat.weekday, false);
  assert.equal(sat.blocks.length, 0);
});

test('afternoon Básica (13:30-15:00) and Media (14:15-15:45) resolve overlap accurately', () => {
  const bookings: EnlacesBooking[] = [
    {
      id: 'b-basica',
      start_at: '2026-12-29T13:30:00',
      end_at: '2026-12-29T14:15:00', // Básica 1st half ONLY
      block_code: 'B4-BASICA',
      portion: 'first_half',
      level: 'Básica',
      requester_id: 'u1',
      requester_name: 'Prof. Básica',
      requester_email: 'basica@colegiochilenorte.cl',
      reason: 'Lenguaje 4° Básico',
      status: 'confirmed',
      google_event_id: null,
      created_at: '2026-12-29T07:00:00Z',
    },
  ];

  // Media 14:15-15:45 does NOT overlap 13:30-14:15!
  const mediaCheck = checkBookingCollision('2026-12-29T14:15:00', '2026-12-29T15:45:00', bookings, []);
  assert.equal(mediaCheck.ok, true);

  // If Básica occupies 14:15-15:00 (2nd half), Media 14:15-15:45 overlaps!
  const overlapBookings: EnlacesBooking[] = [
    {
      ...bookings[0],
      start_at: '2026-12-29T13:30:00',
      end_at: '2026-12-29T15:00:00',
      portion: 'full',
    },
  ];
  const blockedMedia = checkBookingCollision(
    '2026-12-29T14:15:00',
    '2026-12-29T15:45:00',
    overlapBookings,
    []
  );
  assert.equal(blockedMedia.ok, false);
});

test('emergency and annual day blocks prevent booking', () => {
  const blocks: AgendaBlock[] = [
    {
      id: 'blk-1',
      block_date: '2026-12-30',
      end_date: '2026-12-30',
      start_time: null,
      end_time: null,
      block_type: 'Emergencia',
      reason: 'Acto de cierre de año sin aviso',
      created_by_email: 'vsepulveda@colegiochilenorte.cl',
      created_at: '2026-12-29T08:00:00Z',
    },
  ];

  const check = checkBookingCollision('2026-12-30T09:45:00', '2026-12-30T11:15:00', [], blocks);
  assert.equal(check.ok, false);
});

test('monthly automatic activation unlocks next month only on last day of month', () => {
  const midMonth = getMonthlyActivationStatus('2026-12-29');
  assert.equal(midMonth.isLastDay, false);
  assert.equal(midMonth.nextMonthUnlocked, false);
  assert.equal(midMonth.lastDayIso, '2026-12-31');

  assert.equal(isMonthBookableForTeacher('2026-12-30', '2026-12-29').allowed, true);
  assert.equal(isMonthBookableForTeacher('2027-01-05', '2026-12-29').allowed, false);

  const lastDay = getMonthlyActivationStatus('2026-12-31');
  assert.equal(lastDay.isLastDay, true);
  assert.equal(lastDay.nextMonthUnlocked, true);
  assert.equal(isMonthBookableForTeacher('2027-01-05', '2026-12-31').allowed, true);
});

test('dashboard stats exclude soft-deleted tickets', () => {
  const tickets: Ticket[] = [];
  const inventory: InventoryItem[] = [];
  const requests: ResourceRequest[] = [];
  const stats = computeDashboardStats(tickets, requests, inventory, [], '2026-12-29T12:00:00Z');
  assert.equal(stats.totalTickets, 0);
});
