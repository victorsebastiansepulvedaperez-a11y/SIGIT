import {
  ArrowUpRight,
  Bot,
  CalendarClock,
  CheckCircle2,
  Clock,
  Package,
  Ticket as TicketIcon,
} from 'lucide-react';
import type {
  DashboardMetrics,
  EnlacesBooking,
  NavModule,
  ResourceRequest,
  Ticket,
  UserProfile,
} from '../domain/types';
import { canManageOperations } from '../domain/rules';

interface DashboardViewProps {
  profile: UserProfile;
  metrics: DashboardMetrics;
  tickets: Ticket[];
  requests: ResourceRequest[];
  bookings: EnlacesBooking[];
  onNavigate: (mod: NavModule) => void;
  onNewTicket: () => void;
  onNewRequest: () => void;
  accentColor: string;
}

export function DashboardView({
  profile,
  metrics,
  tickets,
  requests,
  bookings,
  onNavigate,
  onNewRequest,
  accentColor,
}: DashboardViewProps) {
  const isStaff = canManageOperations(profile.role);

  const maxTrend = Math.max(
    1,
    ...metrics.weeklyActivity.flatMap((d) => [d.created, d.resolved])
  );
  const maxCategory = Math.max(1, ...metrics.byCategory.map((c) => c.count));

  const visibleTickets = isStaff
    ? tickets
    : tickets.filter((t) => t.requester_id === profile.id);
  const visibleBookings = isStaff
    ? bookings
    : bookings.filter((b) => b.requester_id === profile.id);

  const recentTickets = visibleTickets.slice(0, 5);
  const recentBookings = visibleBookings.slice(0, 4);

  return (
    <div className="space-y-6 animate-view-enter">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 text-balance">
            Hola, {profile.full_name.split(' ')[0]}
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {isStaff
              ? 'Resumen operativo en tiempo real de soporte TI, inventario de Enlaces y reservas de sala.'
              : 'Tus solicitudes de soporte, pedidos de equipos y agendamientos en Colegio Chile Norte.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onNewRequest}
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#141418] dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
          >
            <Package className="h-3.5 w-3.5" />
            Solicitar recurso
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/90 dark:bg-[#111114]">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            {isStaff ? 'Tickets abiertos' : 'Mis tickets abiertos'}
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">
              {metrics.openTickets}
            </span>
            <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              {isStaff
                ? `${metrics.urgentTickets} urgentes · ${metrics.inProgressTickets} en curso`
                : `${metrics.inProgressTickets} en curso`}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/90 dark:bg-[#111114]">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            {isStaff ? 'Tasa de resolución' : 'Mis tickets resueltos'}
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">
              {isStaff ? `${metrics.resolutionRatePercent}%` : metrics.resolvedTickets}
            </span>
            <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              {isStaff
                ? `${metrics.resolvedTickets} de ${metrics.totalTickets} resueltos`
                : `de ${metrics.totalTickets} ingresados`}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/90 dark:bg-[#111114]">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            {isStaff ? 'Stock Enlaces' : 'Mis pedidos de equipos'}
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">
              {isStaff ? metrics.availableUnitsTotal : requests.length}
            </span>
            <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              {isStaff
                ? `${metrics.borrowedUnitsTotal} prestadas · ${metrics.pendingRequests} pedidos`
                : `${metrics.pendingRequests} en trámite · ${metrics.deliveredRequests} entregados`}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/90 dark:bg-[#111114]">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            {isStaff ? 'Agenda Sala de Enlaces' : 'Mis reservas en Agenda'}
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">
              {isStaff ? metrics.bookingsToday : metrics.totalBookings}
            </span>
            <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              {isStaff
                ? `hoy · ${metrics.totalBookings} registradas`
                : `${metrics.bookingsToday} para hoy`}
            </span>
          </div>
        </div>
      </div>

      {/* Real-time Analytics Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/90 dark:bg-[#111114] lg:col-span-2">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {isStaff ? 'Actividad semanal de soporte' : 'Mi actividad semanal'}
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {isStaff
                  ? 'Tickets ingresados frente a solicitudes cerradas en los últimos 7 días'
                  : 'Tus tickets ingresados frente a resueltos en los últimos 7 días'}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="flex items-center gap-1.5">
                <span
                  className="inline-block h-2 w-2 rounded-xs"
                  style={{ backgroundColor: accentColor }}
                />
                Creados
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-xs bg-zinc-400 dark:bg-zinc-600" />
                Resueltos
              </span>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-7 items-end gap-3 h-40 pt-4">
            {metrics.weeklyActivity.map((day) => {
              const createdH = Math.max(8, Math.round((day.created / maxTrend) * 100));
              const resolvedH = Math.max(8, Math.round((day.resolved / maxTrend) * 100));
              return (
                <div key={day.label} className="flex h-full flex-col items-center justify-end gap-2">
                  <div className="flex w-full items-end justify-center gap-1.5 h-28">
                    <div
                      className="w-3 rounded-t-sm transition-transform duration-200"
                      style={{
                        height: `${day.created === 0 ? 4 : createdH}%`,
                        backgroundColor: day.created === 0 ? 'rgba(161,161,170,0.18)' : accentColor,
                      }}
                      title={`${day.label}: ${day.created} creados`}
                    />
                    <div
                      className="w-3 rounded-t-sm bg-zinc-300 dark:bg-zinc-700 transition-transform duration-200"
                      style={{
                        height: `${day.resolved === 0 ? 4 : resolvedH}%`,
                        opacity: day.resolved === 0 ? 0.35 : 1,
                      }}
                      title={`${day.label}: ${day.resolved} resueltos`}
                    />
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/90 dark:bg-[#111114]">
          <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {isStaff ? 'Distribución por categoría' : 'Mis tickets por categoría'}
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            {isStaff ? 'Incidencias activas acumuladas' : 'Solicitudes que has reportado'}
          </p>

          <div className="mt-5 space-y-3.5">
            {metrics.byCategory.length === 0 ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Sin datos registrados.</p>
            ) : (
              metrics.byCategory.slice(0, 5).map((cat) => (
                <div key={cat.category} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="truncate text-zinc-700 dark:text-zinc-300">{cat.category}</span>
                    <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                      {cat.count}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.round((cat.count / maxCategory) * 100)}%`,
                        backgroundColor: accentColor,
                      }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Bottom Split: Recent Tickets + Quick Access & Bookings */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/90 dark:bg-[#111114] lg:col-span-2">
          <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800/80">
            <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {isStaff ? 'Tickets recientes' : 'Mis tickets recientes'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('tickets')}
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 whitespace-nowrap"
            >
              Ver todos
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="divide-y divide-zinc-200 dark:divide-zinc-800/70">
            {recentTickets.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                {isStaff
                  ? 'No hay tickets activos registrados.'
                  : 'Aún no tienes tickets registrados.'}
              </div>
            ) : (
              recentTickets.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onNavigate('tickets')}
                  className="flex w-full items-center justify-between gap-4 px-5 py-3 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {t.detail}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="font-mono tabular-nums">{t.ticket_number}</span>
                      {' · '}
                      {t.sector}
                      {isStaff ? ` · ${t.requester_name}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-xs">
                    <span
                      className={`font-medium ${
                        t.priority === 'Urgente'
                          ? 'text-rose-500'
                          : t.priority === 'Alta'
                          ? 'text-amber-500'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {t.priority}
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-zinc-700 dark:text-zinc-300">
                      {t.status === 'Resuelto' || t.status === 'Cerrado' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Clock className="h-3.5 w-3.5 text-zinc-400" />
                      )}
                      {t.status}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/90 dark:bg-[#111114]">
          <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800/80">
            <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {isStaff ? 'Accesos y próximas reservas' : 'Mis próximas reservas'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('agendas')}
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 whitespace-nowrap"
            >
              Agenda
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="divide-y divide-zinc-200 dark:divide-zinc-800/70">
            {recentBookings.length === 0 ? (
              <div className="px-5 py-4 text-xs text-zinc-500 dark:text-zinc-400">
                Sin reservas próximas registradas a tu nombre.
              </div>
            ) : (
              recentBookings.map((b) => (
                <div key={b.id} className="px-5 py-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                      {b.start_at.slice(0, 10)} · {b.start_at.slice(11, 16)}
                    </span>
                    <span className={b.status === 'confirmed' ? 'text-emerald-500' : 'text-amber-500'}>
                      {b.status === 'confirmed' ? 'Confirmada' : 'Pendiente'}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
                    {isStaff ? `${b.requester_name} — ` : ''}
                    {b.reason}
                  </p>
                </div>
              ))
            )}

            <div className="p-4 space-y-2">
              <button
                type="button"
                onClick={() => onNavigate('asistente')}
                className="flex w-full items-center justify-between rounded-lg border border-zinc-200 px-3.5 py-2.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-800/60"
              >
                <span className="flex items-center gap-2">
                  <Bot className="h-4 w-4" style={{ color: accentColor }} />
                  Consultar al Asistente IA
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-zinc-400" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('agendas')}
                className="flex w-full items-center justify-between rounded-lg border border-zinc-200 px-3.5 py-2.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-800/60"
              >
                <span className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-zinc-400" />
                  Reservar Sala de Enlaces
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-zinc-400" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('recursos')}
                className="flex w-full items-center justify-between rounded-lg border border-zinc-200 px-3.5 py-2.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-800/60"
              >
                <span className="flex items-center gap-2">
                  <TicketIcon className="h-4 w-4 text-zinc-400" />
                  Mis pedidos de equipos: {requests.length}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-zinc-400" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
