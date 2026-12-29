import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CalendarOff,
  Check,
  Clock,
  Download,
  ExternalLink,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  AgendaBlock,
  AgendaBlockType,
  EnlacesBooking,
  UserProfile,
} from '../domain/types';
import {
  buildDailyAgendaSlots,
  canManageOperations,
  findBlockingEntryForDate,
  getMonthlyActivationStatus,
  isMonthBookableForTeacher,
  isWeekday,
  type AgendaBlockSlot,
  type MonthlyActivationStatus,
  type PortionOption,
} from '../domain/rules';
import { api } from '../lib/api';
import { buildGoogleCalendarTemplateUrl, downloadBookingIcs } from '../lib/pdfExport';

interface AgendasViewProps {
  profile: UserProfile;
  bookings: EnlacesBooking[];
  agendaBlocks: AgendaBlock[];
  activationStatus: MonthlyActivationStatus | null;
  onRefresh: () => Promise<void>;
  accentColor: string;
}

const WEEKDAYS_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return `${MONTHS_ES[m - 1]} ${y}`;
}

export function AgendasView({
  profile,
  bookings,
  agendaBlocks,
  activationStatus,
  onRefresh,
  accentColor,
}: AgendasViewProps) {
  const isStaff = canManageOperations(profile.role);
  const isAdmin = profile.role === 'admin';
  const todayIso = new Date().toISOString().slice(0, 10);
  const effectiveActivation = useMemo(
    () => activationStatus ?? getMonthlyActivationStatus(todayIso),
    [activationStatus, todayIso]
  );

  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [selection, setSelection] = useState<{
    block: AgendaBlockSlot;
    portion: PortionOption;
  } | null>(null);
  const [reason, setReason] = useState('');
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [bookingSuccess, setBookingSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Admin Emergency / Annual Block Form
  const [blockType, setBlockType] = useState<AgendaBlockType>('Emergencia');
  const [blockDate, setBlockDate] = useState(todayIso);
  const [blockEndDate, setBlockEndDate] = useState('');
  const [blockStartTime, setBlockStartTime] = useState('');
  const [blockEndTime, setBlockEndTime] = useState('');
  const [blockReason, setBlockReason] = useState('');
  const [blockError, setBlockError] = useState<string | null>(null);
  const [blockSubmitting, setBlockSubmitting] = useState(false);

  const daily = useMemo(
    () => buildDailyAgendaSlots(selectedDate, bookings, agendaBlocks),
    [selectedDate, bookings, agendaBlocks]
  );

  const monthGate = useMemo(() => {
    if (isAdmin) return { allowed: true as const };
    return isMonthBookableForTeacher(selectedDate, todayIso);
  }, [isAdmin, selectedDate, todayIso]);

  useEffect(() => {
    setSelection(null);
    setBookingError(null);
    setBlockDate(selectedDate);
  }, [selectedDate]);

  const calendarDays = useMemo(() => {
    const [yearStr, monthStr] = selectedDate.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr) - 1;
    const firstDay = new Date(Date.UTC(year, month, 1));
    const totalDays = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const startOffset = (firstDay.getUTCDay() + 6) % 7;
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startOffset; i += 1) cells.push({ dateStr: null, dayNum: null });
    for (let d = 1; d <= totalDays; d += 1) {
      const dd = String(d).padStart(2, '0');
      const mm = String(month + 1).padStart(2, '0');
      cells.push({ dateStr: `${year}-${mm}-${dd}`, dayNum: d });
    }
    return { year, month, cells };
  }, [selectedDate]);

  function shiftMonth(delta: number) {
    const [y, m] = selectedDate.split('-').map(Number);
    const next = new Date(Date.UTC(y, m - 1 + delta, 1));
    setSelectedDate(next.toISOString().slice(0, 10));
  }

  async function handleBook(e: React.FormEvent) {
    e.preventDefault();
    if (!selection) return;
    setBookingError(null);
    setBookingSuccess(null);
    setSubmitting(true);
    try {
      const res = await api.createBooking({
        start_at: selection.portion.start_at,
        end_at: selection.portion.end_at,
        block_code: selection.block.definition.code,
        portion: selection.portion.portion,
        level: selection.block.definition.level,
        reason,
      });
      setReason('');
      setSelection(null);
      setBookingSuccess(
        `Reserva ${res.booking.start_at.slice(11, 16)}–${res.booking.end_at.slice(11, 16)} vinculada a ${res.booking.requester_email} (${
          res.booking.status === 'confirmed' ? 'Confirmada' : 'Pendiente'
        }).`
      );
      await onRefresh();
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Error al registrar la reserva.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateBlock(e: React.FormEvent) {
    e.preventDefault();
    setBlockError(null);
    setBlockSubmitting(true);
    try {
      await api.createAgendaBlock({
        block_date: blockDate,
        end_date: blockEndDate.trim() || null,
        start_time: blockStartTime.trim() || null,
        end_time: blockEndTime.trim() || null,
        block_type: blockType,
        reason: blockReason,
      });
      setBlockReason('');
      setBlockEndDate('');
      setBlockStartTime('');
      setBlockEndTime('');
      await onRefresh();
    } catch (err) {
      setBlockError(err instanceof Error ? err.message : 'No se pudo crear el bloqueo.');
    } finally {
      setBlockSubmitting(false);
    }
  }

  return (
    <div className="space-y-5 animate-view-enter">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Agenda Única Colegio Chile Norte
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Lunes a Viernes · Bloques de 90 min dividibles en 2×45 min vinculados al correo docente.
          </p>
        </div>

        <a
          href="https://calendar.google.com/calendar/u/0/r"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-300 dark:hover:bg-zinc-800 self-start sm:self-auto whitespace-nowrap"
        >
          Google Calendar
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      {/* Monthly Automatic Activation Status Bar */}
      <div className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-xs dark:border-zinc-800/90 dark:bg-[#111114] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5 text-zinc-700 dark:text-zinc-300">
          <Clock className="h-4 w-4 shrink-0" style={{ color: accentColor }} />
          <span>
            Mes abierto:{' '}
            <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
              {formatMonthLabel(effectiveActivation.currentMonthKey)}
            </strong>
            {' · '}
            {effectiveActivation.nextMonthUnlocked ? (
              <span className="text-emerald-500 font-medium">
                {formatMonthLabel(effectiveActivation.nextMonthKey)} desbloqueado hoy (último día del mes)
              </span>
            ) : (
              <span className="text-zinc-500 dark:text-zinc-400">
                {formatMonthLabel(effectiveActivation.nextMonthKey)} se activa automáticamente el{' '}
                <span className="font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                  {effectiveActivation.lastDayIso}
                </span>
              </span>
            )}
          </span>
        </div>
        <span className="font-mono text-[11px] text-zinc-500">
          Horarios: Básica 13:30–15:00 · Media 14:15–15:45
        </span>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Monthly Calendar + Admin Blocks */}
        <div className="space-y-5 lg:col-span-5">
          <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/90 dark:bg-[#111114]">
            <div className="flex items-center justify-between pb-4">
              <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {MONTHS_ES[calendarDays.month]} {calendarDays.year}
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  Ant.
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayIso)}
                  className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  Hoy
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  Sig.
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-zinc-500 dark:text-zinc-400 pb-2">
              {WEEKDAYS_ES.map((w) => (
                <div key={w}>{w}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {calendarDays.cells.map((cell, idx) => {
                if (!cell.dateStr) {
                  return <div key={`empty-${idx}`} className="h-14 rounded-lg" />;
                }
                const weekday = isWeekday(cell.dateStr);
                const dayBookings = bookings.filter((b) => b.start_at.startsWith(cell.dateStr!));
                const dayAdminBlock = findBlockingEntryForDate(cell.dateStr, agendaBlocks);
                const isSelected = cell.dateStr === selectedDate;
                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateStr!)}
                    className={`flex h-14 flex-col items-start justify-between rounded-lg border p-1.5 text-left transition-colors ${
                      isSelected
                        ? 'border-teal-500 bg-teal-500/10'
                        : !weekday
                        ? 'border-zinc-200/40 bg-zinc-100/50 text-zinc-400 dark:border-zinc-800/40 dark:bg-zinc-900/30 dark:text-zinc-600'
                        : dayAdminBlock
                        ? 'border-rose-500/40 bg-rose-500/5 hover:bg-rose-500/10'
                        : 'border-zinc-200/70 hover:bg-zinc-50 dark:border-zinc-800/70 dark:hover:bg-zinc-900/60'
                    }`}
                  >
                    <span className="font-mono text-xs font-medium tabular-nums">
                      {cell.dayNum}
                    </span>
                    {dayAdminBlock ? (
                      <span className="text-[10px] font-medium text-rose-500 truncate w-full">
                        Bloq.
                      </span>
                    ) : dayBookings.length > 0 ? (
                      <span className="font-mono text-[10px] tabular-nums text-teal-500">
                        {dayBookings.length} res.
                      </span>
                    ) : !weekday ? (
                      <span className="text-[9px] text-zinc-400 dark:text-zinc-600">—</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Emergency & Annual Planning Blocks Panel (Unique Admin) */}
          <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/90 dark:bg-[#111114] space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                <CalendarOff className="h-4 w-4 text-rose-500" />
                Bloqueos de emergencia y planificación anual
              </h2>
              <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                {agendaBlocks.length}
              </span>
            </div>

            {isAdmin && (
              <form onSubmit={handleCreateBlock} className="space-y-2.5 border-b border-zinc-200 pb-4 dark:border-zinc-800">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    aria-label="Tipo de bloqueo"
                    value={blockType}
                    onChange={(e) => setBlockType(e.target.value as AgendaBlockType)}
                    className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
                  >
                    <option value="Emergencia">Emergencia (sin aviso)</option>
                    <option value="Planificación Anual">Planificación Anual</option>
                  </select>
                  <input
                    type="date"
                    aria-label="Fecha inicio bloqueo"
                    required
                    value={blockDate}
                    onChange={(e) => setBlockDate(e.target.value)}
                    className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-zinc-800 dark:bg-[#18181D]"
                  />
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    type="date"
                    aria-label="Fecha fin bloqueo (opcional)"
                    value={blockEndDate}
                    onChange={(e) => setBlockEndDate(e.target.value)}
                    title="Hasta fecha (opcional)"
                    className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-zinc-800 dark:bg-[#18181D]"
                  />
                  <input
                    type="time"
                    aria-label="Hora inicio bloqueo (opcional)"
                    value={blockStartTime}
                    onChange={(e) => setBlockStartTime(e.target.value)}
                    title="Hora inicio (vacío = día completo)"
                    className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-zinc-800 dark:bg-[#18181D]"
                  />
                  <input
                    type="time"
                    aria-label="Hora fin bloqueo (opcional)"
                    value={blockEndTime}
                    onChange={(e) => setBlockEndTime(e.target.value)}
                    title="Hora fin (vacío = día completo)"
                    className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-zinc-800 dark:bg-[#18181D]"
                  />
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    aria-label="Motivo del bloqueo"
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    placeholder="Motivo (ej. Acto cívico, Consejo, Emergencia)"
                    className="flex-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
                  />
                  <button
                    type="submit"
                    disabled={blockSubmitting}
                    style={{ backgroundColor: accentColor }}
                    className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Bloquear
                  </button>
                </div>
                {blockError && <p className="text-xs text-rose-500">{blockError}</p>}
              </form>
            )}

            <div className="divide-y divide-zinc-200 dark:divide-zinc-800/70 max-h-52 overflow-y-auto">
              {agendaBlocks.length === 0 ? (
                <p className="py-2 text-xs text-zinc-500">
                  Sin bloqueos registrados para este periodo.
                </p>
              ) : (
                agendaBlocks.map((b) => (
                  <div key={b.id} className="flex items-start justify-between gap-2 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-zinc-900 dark:text-zinc-100">
                        {b.block_type} ·{' '}
                        <span className="font-mono tabular-nums">
                          {b.block_date}
                          {b.end_date && b.end_date !== b.block_date ? ` → ${b.end_date}` : ''}
                        </span>
                      </p>
                      <p className="text-zinc-600 dark:text-zinc-400">
                        {b.start_time && b.end_time
                          ? `${b.start_time}–${b.end_time} · `
                          : 'Día completo · '}
                        {b.reason}
                      </p>
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        aria-label={`Eliminar bloqueo ${b.id}`}
                        onClick={async () => {
                          await api.deleteAgendaBlock(b.id);
                          await onRefresh();
                        }}
                        className="shrink-0 text-zinc-400 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right: Daily 90-min / 2x45-min Blocks & Booking Form */}
        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/90 dark:bg-[#111114] space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Bloques del <span className="font-mono tabular-nums">{selectedDate}</span>
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Elige bloque completo (90 min) o mitad (45 min) · Vinculado a {profile.email}
              </p>
            </div>
            <Calendar className="h-4 w-4 text-zinc-400" />
          </div>

          {!monthGate.allowed && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
              <span>{monthGate.reason}</span>
            </div>
          )}

          {bookingSuccess && (
            <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400">
              {bookingSuccess}
            </p>
          )}

          {!daily.weekday ? (
            <div className="rounded-lg border border-zinc-200/70 bg-zinc-50 p-6 text-center text-xs text-zinc-500 dark:border-zinc-800/70 dark:bg-zinc-900/40 dark:text-zinc-400">
              Sábado y Domingo sin atención. La Agenda Única del Colegio Chile Norte opera de Lunes a Viernes.
            </div>
          ) : (
            <>
              {daily.fullDayBlock && (
                <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-400">
                  <CalendarOff className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">
                      Jornada bloqueada ({daily.fullDayBlock.block_type})
                    </p>
                    <p>
                      {daily.fullDayBlock.reason} · Configurado por {daily.fullDayBlock.created_by_email}
                    </p>
                  </div>
                </div>
              )}

              <div className="divide-y divide-zinc-200 dark:divide-zinc-800/70 -mx-5">
                {daily.blocks.map((block) => (
                  <div key={block.definition.code} className="px-5 py-4 space-y-3">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-mono text-xs font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                          {block.definition.label}
                        </p>
                        {block.definition.note && (
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {block.definition.note}
                          </p>
                        )}
                      </div>
                      <span className="text-[11px] font-medium text-zinc-500">
                        Nivel {block.definition.level}
                      </span>
                    </div>

                    {/* 3 Portion Buttons: Full 90m | 1st Half 45m | 2nd Half 45m */}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {block.portions.map((p) => {
                        const isChosen =
                          selection?.block.definition.code === block.definition.code &&
                          selection?.portion.portion === p.portion;
                        const canBook = p.available && monthGate.allowed;
                        return (
                          <button
                            key={p.portion}
                            type="button"
                            disabled={!canBook}
                            onClick={() => setSelection({ block, portion: p })}
                            title={p.conflictReason ?? (!monthGate.allowed ? monthGate.reason : undefined)}
                            className={`rounded-lg border px-2.5 py-2 text-left text-[11px] transition-colors ${
                              isChosen
                                ? 'border-teal-500 bg-teal-500/15 text-zinc-900 dark:text-zinc-50'
                                : canBook
                                ? 'border-zinc-200 bg-zinc-50/70 text-zinc-700 hover:border-teal-500/60 dark:border-zinc-800 dark:bg-[#16161B] dark:text-zinc-200'
                                : 'cursor-not-allowed border-zinc-200/50 bg-zinc-100/50 text-zinc-400 dark:border-zinc-800/50 dark:bg-zinc-900/30 dark:text-zinc-600'
                            }`}
                          >
                            <div className="font-medium truncate">
                              {p.portion === 'full'
                                ? 'Todo el bloque (90m)'
                                : p.portion === 'first_half'
                                ? '1ª mitad (45m)'
                                : '2ª mitad (45m)'}
                            </div>
                            <div className="font-mono text-[10px] tabular-nums opacity-80">
                              {p.start_at.slice(11, 16)}–{p.end_at.slice(11, 16)}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Active Reservations in This Block */}
                    {block.bookingsInBlock.length > 0 && (
                      <div className="space-y-2 pt-1">
                        {block.bookingsInBlock.map((bk) => (
                          <div
                            key={bk.id}
                            className="flex flex-col gap-2 rounded-lg bg-zinc-50 px-3 py-2 text-xs dark:bg-zinc-900/50 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                                <span className="font-mono tabular-nums">
                                  {bk.start_at.slice(11, 16)}–{bk.end_at.slice(11, 16)}
                                </span>{' '}
                                · {bk.requester_name} ({bk.requester_email})
                              </p>
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                {bk.reason} ·{' '}
                                <span
                                  className={
                                    bk.status === 'confirmed' ? 'text-emerald-500' : 'text-amber-500'
                                  }
                                >
                                  {bk.status === 'confirmed' ? 'Confirmada' : 'Pendiente'}
                                </span>
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <a
                                href={buildGoogleCalendarTemplateUrl(bk)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] text-teal-500 hover:underline"
                              >
                                <ExternalLink className="h-3 w-3" />
                                Calendar
                              </a>
                              <button
                                type="button"
                                onClick={() => downloadBookingIcs(bk)}
                                className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200"
                              >
                                <Download className="h-3 w-3" />
                                .ICS
                              </button>
                              {isStaff && bk.status === 'pending' && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await api.updateBooking(bk.id, 'confirmed');
                                    await onRefresh();
                                  }}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-500 hover:text-emerald-400"
                                >
                                  <Check className="h-3 w-3" />
                                  Confirmar
                                </button>
                              )}
                              {(isStaff || bk.requester_id === profile.id) && (
                                <button
                                  type="button"
                                  aria-label={`Cancelar reserva ${bk.id}`}
                                  onClick={async () => {
                                    await api.deleteBooking(bk.id);
                                    await onRefresh();
                                  }}
                                  className="inline-flex items-center gap-1 text-[11px] text-rose-500 hover:text-rose-400"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  Cancelar
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {selection && (
            <form
              onSubmit={handleBook}
              className="space-y-3 border-t border-zinc-200 pt-4 dark:border-zinc-800"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-800 dark:text-zinc-200">
                  Horario elegido:{' '}
                  <span className="font-mono tabular-nums">
                    {selection.portion.start_at.slice(11, 16)}–{selection.portion.end_at.slice(11, 16)}
                  </span>{' '}
                  ({selection.block.definition.level})
                </span>
                <span className="font-mono text-[11px] text-zinc-500">{profile.email}</span>
              </div>

              <div>
                <label
                  htmlFor="booking-reason"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Actividad pedagógica o curso
                </label>
                <input
                  id="booking-reason"
                  type="text"
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Ej. Taller de Matemáticas 6° Básico B"
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
                />
              </div>
              {bookingError && <p className="text-xs text-rose-500">{bookingError}</p>}
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ backgroundColor: accentColor }}
                  className="flex-1 rounded-lg px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                >
                  {submitting
                    ? 'Registrando...'
                    : `Confirmar ${
                        selection.portion.portion === 'full' ? '90 min' : '45 min'
                      } en Agenda Única`}
                </button>
                <button
                  type="button"
                  onClick={() => setSelection(null)}
                  className="rounded-lg border border-zinc-200 px-3 py-2 text-xs text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
