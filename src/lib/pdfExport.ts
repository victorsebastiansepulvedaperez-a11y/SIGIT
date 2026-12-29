import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  DashboardMetrics,
  EnlacesBooking,
  InventoryItem,
  ResourceRequest,
  Ticket,
} from '../domain/types';

export function exportExecutivePdfReport(params: {
  year: number;
  metrics: DashboardMetrics;
  tickets: Ticket[];
  inventory: InventoryItem[];
  requests: ResourceRequest[];
  bookings: EnlacesBooking[];
  generatedBy: string;
}): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const nowStr = new Date().toLocaleString('es-CL');

  // Header
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(`SIGIT — Informe Ejecutivo ${params.year}`, 14, 15);
  doc.setFontSize(9.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Soporte Técnico Escolar · Departamento de Enlaces · Generado por ${params.generatedBy} (${nowStr})`,
    14,
    23
  );

  // KPIs
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text('1. Resumen Operativo', 14, 42);

  autoTable(doc, {
    startY: 46,
    head: [['Indicador', 'Valor', 'Indicador', 'Valor']],
    body: [
      [
        'Tickets Activos Totales',
        String(params.metrics.totalTickets),
        'Tasa de Resolución',
        `${params.metrics.resolutionRatePercent}%`,
      ],
      [
        'Tickets Abiertos / Urgentes',
        `${params.metrics.openTickets} (${params.metrics.urgentTickets} urgentes)`,
        'Pedidos Enlaces Pendientes',
        String(params.metrics.pendingRequests),
      ],
      [
        'Unidades Disponibles Enlaces',
        String(params.metrics.availableUnitsTotal),
        'Unidades en Préstamo',
        String(params.metrics.borrowedUnitsTotal),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [20, 184, 166], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 8.5 },
  });

  const afterKpiY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  // Tickets table
  doc.setFontSize(12);
  doc.text('2. Registro de Tickets de Soporte', 14, afterKpiY);
  autoTable(doc, {
    startY: afterKpiY + 4,
    head: [['Ticket', 'Solicitante', 'Sector', 'Categoría', 'Prioridad', 'Estado']],
    body: params.tickets.slice(0, 20).map((t) => [
      t.ticket_number,
      t.requester_name,
      t.sector,
      t.category,
      t.priority,
      t.status,
    ]),
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8 },
  });

  const afterTicketsY =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  // Inventory table
  doc.setFontSize(12);
  doc.text('3. Inventario Departamento de Enlaces', 14, afterTicketsY);
  autoTable(doc, {
    startY: afterTicketsY + 4,
    head: [['Código', 'Equipo', 'Marca / Modelo', 'Disponibles', 'Prestadas', 'Estado']],
    body: params.inventory.map((item) => [
      item.id,
      item.name,
      `${item.brand ?? ''} ${item.model ?? ''}`.trim() || '—',
      String(item.available_quantity),
      String(item.borrowed_quantity),
      item.status,
    ]),
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8 },
  });

  doc.save(`SIGIT_Informe_${params.year}.pdf`);
}

export function downloadBookingIcs(booking: EnlacesBooking): void {
  const toIcsStamp = (iso: string) =>
    iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '').slice(0, 15);
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SIGIT//Sala de Enlaces//ES',
    'BEGIN:VEVENT',
    `UID:${booking.id}@sigit.colegio.cl`,
    `DTSTAMP:${toIcsStamp(new Date().toISOString())}Z`,
    `DTSTART;TZID=America/Santiago:${toIcsStamp(booking.start_at)}`,
    `DTEND;TZID=America/Santiago:${toIcsStamp(booking.end_at)}`,
    `SUMMARY:Sala de Enlaces — ${booking.requester_name}`,
    `DESCRIPTION:${booking.reason.replace(/\n/g, ' ')}`,
    'LOCATION:Sala de Enlaces',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `reserva-${booking.id}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

export function buildGoogleCalendarTemplateUrl(booking: EnlacesBooking): string {
  const fmt = (iso: string) => iso.replace(/[-:]/g, '').slice(0, 15);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Sala de Enlaces: ${booking.requester_name}`,
    dates: `${fmt(booking.start_at)}/${fmt(booking.end_at)}`,
    details: `${booking.reason} (Solicitado vía SIGIT)`,
    location: 'Sala de Enlaces',
    ctz: 'America/Santiago',
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
