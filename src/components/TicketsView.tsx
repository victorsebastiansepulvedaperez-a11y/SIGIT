import { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Clock,
  Edit3,
  History,
  Mail,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  EmailOutboxEntry,
  LegacyTicket,
  Ticket,
  TicketHistoryEntry,
  TicketPriority,
  TicketStatus,
  UserProfile,
} from '../domain/types';
import {
  ALLOWED_CATEGORIES,
  ALLOWED_PRIORITIES,
  ALLOWED_SECTORS,
  canEditTicketFields,
  canManageOperations,
} from '../domain/rules';
import { api } from '../lib/api';

interface TicketsViewProps {
  profile: UserProfile;
  tickets: Ticket[];
  staffProfiles: UserProfile[];
  onRefresh: () => Promise<void>;
  openNewModal: boolean;
  onSetOpenNewModal: (open: boolean) => void;
  initialDraft?: { detail?: string; category?: string; priority?: TicketPriority } | null;
  accentColor: string;
}

type TicketTab = 'activos' | 'historicos' | 'papelera' | 'correos';

const STATUS_FILTERS: Array<'Todos' | TicketStatus> = [
  'Todos',
  'Abierto',
  'En Progreso',
  'En Espera',
  'Resuelto',
  'Cerrado',
];

export function TicketsView({
  profile,
  tickets,
  staffProfiles,
  onRefresh,
  openNewModal,
  onSetOpenNewModal,
  initialDraft,
  accentColor,
}: TicketsViewProps) {
  const isStaff = canManageOperations(profile.role);
  const [tab, setTab] = useState<TicketTab>('activos');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Todos' | TicketStatus>('Todos');

  const [trashTickets, setTrashTickets] = useState<Ticket[]>([]);
  const [legacyTickets, setLegacyTickets] = useState<LegacyTicket[]>([]);
  const [outbox, setOutbox] = useState<EmailOutboxEntry[]>([]);

  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [history, setHistory] = useState<TicketHistoryEntry[]>([]);
  const [editingContent, setEditingContent] = useState(false);

  // Create form state
  const [sector, setSector] = useState<string>(ALLOWED_SECTORS[0]);
  const [course, setCourse] = useState('');
  const [category, setCategory] = useState<string>(initialDraft?.category ?? ALLOWED_CATEGORIES[0]);
  const [priority, setPriority] = useState<TicketPriority>(initialDraft?.priority ?? 'Media');
  const [detail, setDetail] = useState(initialDraft?.detail ?? '');
  const [evidenceName, setEvidenceName] = useState('');
  const [evidenceSize, setEvidenceSize] = useState<number | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  // Reopen state (available when ticket is Resuelto or Cerrado)
  const [reopenNote, setReopenNote] = useState('');
  const [reopening, setReopening] = useState(false);

  // Staff manage state
  const [manageStatus, setManageStatus] = useState<TicketStatus>('Abierto');
  const [manageAssigned, setManageAssigned] = useState<string>('');
  const [manageNotes, setManageNotes] = useState<string>('');
  const [editDetail, setEditDetail] = useState('');
  const [editSector, setEditSector] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editPriority, setEditPriority] = useState<TicketPriority>('Media');
  const [editCourse, setEditCourse] = useState('');
  const [manageError, setManageError] = useState<string | null>(null);

  const visibleOwnOrAllTickets = useMemo(() => {
    if (isStaff) return tickets;
    return tickets.filter((t) => t.requester_id === profile.id);
  }, [tickets, isStaff, profile.id]);

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleOwnOrAllTickets.filter((t) => {
      if (statusFilter !== 'Todos' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.ticket_number.toLowerCase().includes(q) ||
        t.requester_name.toLowerCase().includes(q) ||
        t.detail.toLowerCase().includes(q) ||
        t.sector.toLowerCase().includes(q)
      );
    });
  }, [visibleOwnOrAllTickets, search, statusFilter]);

  async function switchTab(nextTab: TicketTab) {
    setTab(nextTab);
    if (nextTab === 'papelera') {
      const res = await api.getTickets({ trash: true });
      setTrashTickets(res.tickets ?? []);
    } else if (nextTab === 'historicos' && isStaff) {
      const res = await api.getTickets({ legacy: true });
      setLegacyTickets(res.legacyTickets ?? []);
    } else if (nextTab === 'correos' && isStaff) {
      const res = await api.getTicketOutbox();
      setOutbox(res.outbox ?? []);
    }
  }

  async function openTicketDetail(t: Ticket) {
    setSelectedTicket(t);
    setManageStatus(t.status);
    setManageAssigned(t.assigned_to ?? '');
    setManageNotes(t.resolution_notes ?? '');
    setEditDetail(t.detail);
    setEditSector(t.sector);
    setEditCategory(t.category);
    setEditPriority(t.priority);
    setEditCourse(t.course ?? '');
    setEditingContent(false);
    setReopenNote('');
    setManageError(null);
    try {
      const res = await api.getTicketHistory(t.id);
      setHistory(res.history);
    } catch {
      setHistory([]);
    }
  }

  async function handleCreateTicket(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await api.createTicket({
        sector,
        course: course || undefined,
        category,
        priority,
        detail,
        evidence_name: evidenceName || undefined,
        evidence_size: evidenceSize,
      });
      setDetail('');
      setCourse('');
      setEvidenceName('');
      setEvidenceSize(undefined);
      onSetOpenNewModal(false);
      setFeedbackBanner(
        `${res.ticket.ticket_number} creado.${
          res.emailDispatched
            ? ` Notificación automática enviada a ${res.recipientCount} destinatarios de soporte.`
            : ''
        }`
      );
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo crear el ticket.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTicket) return;
    setManageError(null);
    try {
      const payload: Record<string, unknown> = {
        status: manageStatus,
        assigned_to: manageAssigned || null,
        resolution_notes: manageNotes || null,
      };
      if (editingContent) {
        payload.sector = editSector;
        payload.course = editCourse || null;
        payload.category = editCategory;
        payload.priority = editPriority;
        payload.detail = editDetail;
      }
      const res = await api.updateTicket(selectedTicket.id, payload);
      await onRefresh();
      await openTicketDetail(res.ticket);
      setFeedbackBanner(`${res.ticket.ticket_number} actualizado a estado ${res.ticket.status}.`);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'Error al actualizar ticket.');
    }
  }

  async function handleReopenTicket(t: Ticket) {
    setReopening(true);
    setManageError(null);
    try {
      const res = await api.reopenTicket(t.id, reopenNote.trim() || undefined);
      setReopenNote('');
      await onRefresh();
      await openTicketDetail(res.ticket);
      setFeedbackBanner(`${res.ticket.ticket_number} reactivado y enviado a Soporte TI.`);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'No se pudo reactivar el ticket.');
    } finally {
      setReopening(false);
    }
  }

  async function handleMoveToTrash(t: Ticket) {
    await api.deleteTicket(t.id, false);
    setSelectedTicket(null);
    setFeedbackBanner(`${t.ticket_number} movido a Papelera.`);
    await onRefresh();
  }

  async function handleRestore(id: string) {
    await api.restoreTicket(id);
    const res = await api.getTickets({ trash: true });
    setTrashTickets(res.tickets ?? []);
    await onRefresh();
  }

  async function handlePermanentDelete(t: Ticket) {
    await api.deleteTicket(t.id, true);
    if (selectedTicket?.id === t.id) {
      setSelectedTicket(null);
    }
    if (tab === 'papelera') {
      const res = await api.getTickets({ trash: true });
      setTrashTickets(res.tickets ?? []);
    }
    setFeedbackBanner(`${t.ticket_number} eliminado definitivamente.`);
    await onRefresh();
  }

  const canDeleteSelected =
    selectedTicket && (isStaff || selectedTicket.requester_id === profile.id);
  const canPermanentDeleteSelected =
    selectedTicket && (profile.role === 'admin' || selectedTicket.requester_id === profile.id);
  const canReopenSelected =
    selectedTicket &&
    (selectedTicket.status === 'Resuelto' || selectedTicket.status === 'Cerrado') &&
    (isStaff || selectedTicket.requester_id === profile.id);

  return (
    <div className="space-y-5 animate-view-enter">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            {isStaff ? 'Tickets de soporte' : 'Mis tickets de soporte'}
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {isStaff
              ? 'Incidencias escolares, trazabilidad de cambios y notificaciones automáticas por correo.'
              : 'Revisa tus tickets pendientes o solucionados, reactívalos si el problema persiste o elimínalos para mantener limpia tu vista.'}
          </p>
        </div>
      </div>

      {feedbackBanner && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          <span>{feedbackBanner}</span>
          <button
            type="button"
            aria-label="Cerrar aviso"
            onClick={() => setFeedbackBanner(null)}
            className="text-emerald-500 hover:text-emerald-300"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Segmented Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-[#111114]">
          <button
            type="button"
            onClick={() => switchTab('activos')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'activos'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            {isStaff ? `Activos (${visibleOwnOrAllTickets.length})` : `Mis tickets (${visibleOwnOrAllTickets.length})`}
          </button>
          <button
            type="button"
            onClick={() => switchTab('papelera')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'papelera'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            Papelera
          </button>
          {isStaff && (
            <>
              <button
                type="button"
                onClick={() => switchTab('historicos')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === 'historicos'
                    ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                Históricos
              </button>
              <button
                type="button"
                onClick={() => switchTab('correos')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === 'correos'
                    ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                Cola de correos
              </button>
            </>
          )}
        </div>

        {tab === 'activos' && (
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              aria-label="Buscar tickets"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por código, sector o detalle..."
              className="w-full rounded-lg border border-zinc-200 bg-white py-1.5 pl-8 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-teal-500 focus:outline-none dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-100"
            />
          </div>
        )}
      </div>

      {tab === 'activos' && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_FILTERS.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800/70'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/90 dark:bg-[#111114]">
            {filteredTickets.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  No se encontraron tickets con ese criterio
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Prueba limpiando los filtros o registra una nueva solicitud de soporte.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-zinc-200 dark:divide-zinc-800/70">
                {filteredTickets.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-col gap-2 px-5 py-4 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/50 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <button
                      type="button"
                      onClick={() => openTicketDetail(t)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                        <span className="font-mono font-medium tabular-nums text-zinc-700 dark:text-zinc-300">
                          {t.ticket_number}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{t.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {t.sector}
                          {t.course ? ` (${t.course})` : ''}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        {t.detail}
                      </p>
                      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                        Solicitante: {t.requester_name}
                        {t.assigned_to_name ? ` · Asignado a ${t.assigned_to_name}` : ''}
                        {' · '}
                        <span className="font-mono tabular-nums">{t.created_at.slice(0, 10)}</span>
                      </p>
                    </button>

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
                      <span className="inline-flex items-center gap-1.5 font-medium text-zinc-800 dark:text-zinc-200">
                        {t.status === 'Resuelto' || t.status === 'Cerrado' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 text-zinc-400" />
                        )}
                        {t.status}
                      </span>

                      {(t.status === 'Resuelto' || t.status === 'Cerrado') &&
                        (isStaff || t.requester_id === profile.id) && (
                          <button
                            type="button"
                            onClick={() => handleReopenTicket(t)}
                            title="Reactivar ticket si persiste el problema"
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-[11px] font-medium text-teal-500 hover:bg-teal-500/10 dark:border-zinc-800"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Reactivar
                          </button>
                        )}

                      {(isStaff || t.requester_id === profile.id) && (
                        <button
                          type="button"
                          aria-label={`Eliminar ticket ${t.ticket_number}`}
                          onClick={() => handleMoveToTrash(t)}
                          title="Enviar a papelera"
                          className="rounded-md p-1.5 text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {tab === 'historicos' && isStaff && (
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/90 dark:bg-[#111114]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">ID Histórico</th>
                <th className="px-4 py-3 font-medium">Fecha</th>
                <th className="px-4 py-3 font-medium">Solicitante</th>
                <th className="px-4 py-3 font-medium">Sector / Curso</th>
                <th className="px-4 py-3 font-medium">Detalle</th>
                <th className="px-4 py-3 font-medium">Resolución</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800/70">
              {legacyTickets.map((lt) => (
                <tr key={lt.source_row} className="hover:bg-zinc-50 dark:hover:bg-zinc-900/40">
                  <td className="px-4 py-3 font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                    {lt.legacy_ticket_id}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {lt.created_date}
                  </td>
                  <td className="px-4 py-3 text-zinc-800 dark:text-zinc-200">{lt.requester_name}</td>
                  <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                    {lt.sector} {lt.course ? `· ${lt.course}` : ''}
                  </td>
                  <td className="px-4 py-3 text-zinc-800 dark:text-zinc-200">{lt.detail}</td>
                  <td className="px-4 py-3 text-zinc-500 dark:text-zinc-400">
                    {lt.resolution_notes ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'papelera' && (
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/90 dark:bg-[#111114]">
          {trashTickets.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
              La papelera de tickets está vacía.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 dark:divide-zinc-800/70">
              {trashTickets.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                      {t.ticket_number} · Eliminado el {t.deleted_at?.slice(0, 10)}
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {t.detail}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRestore(t.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restaurar
                    </button>
                    {(profile.role === 'admin' || t.requester_id === profile.id) && (
                      <button
                        type="button"
                        onClick={() => handlePermanentDelete(t)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-500 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Eliminar definitivo
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'correos' && isStaff && (
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/90 dark:bg-[#111114]">
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800/70">
            {outbox.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <Mail className="h-3.5 w-3.5" />
                    <span className="font-mono tabular-nums">{entry.ticket_number}</span>
                    <span>·</span>
                    <span>Para: {entry.recipients.join(', ')}</span>
                  </div>
                  <p className="mt-1 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {entry.subject}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
                    {entry.body_preview}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0 text-xs">
                  <span className="text-emerald-500 font-medium">
                    Enviado ({entry.attempts})
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.retryOutbox(entry.id);
                      const res = await api.getTicketOutbox();
                      setOutbox(res.outbox ?? []);
                    }}
                    className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    Reenviar
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* New Ticket Modal */}
      {openNewModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-ticket-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
        >
          <div className="animate-modal-reveal w-full max-w-lg rounded-xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-[#111114]">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3 dark:border-zinc-800">
              <h2
                id="new-ticket-title"
                className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-50"
              >
                Registrar ticket de soporte
              </h2>
              <button
                type="button"
                aria-label="Cerrar formulario"
                onClick={() => onSetOpenNewModal(false)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateTicket} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="ticket-sector"
                    className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                  >
                    Sector
                  </label>
                  <select
                    id="ticket-sector"
                    value={sector}
                    onChange={(e) => setSector(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-teal-500 focus:outline-none dark:border-zinc-800 dark:bg-[#18181D] dark:text-zinc-100"
                  >
                    {ALLOWED_SECTORS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="ticket-course"
                    className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                  >
                    Curso o sala (opcional)
                  </label>
                  <input
                    id="ticket-course"
                    type="text"
                    value={course}
                    onChange={(e) => setCourse(e.target.value)}
                    placeholder="Ej. 3° Medio B / Aula 12"
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-teal-500 focus:outline-none dark:border-zinc-800 dark:bg-[#18181D] dark:text-zinc-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="ticket-category"
                    className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                  >
                    Categoría
                  </label>
                  <select
                    id="ticket-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-teal-500 focus:outline-none dark:border-zinc-800 dark:bg-[#18181D] dark:text-zinc-100"
                  >
                    {ALLOWED_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="ticket-priority"
                    className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                  >
                    Prioridad
                  </label>
                  <select
                    id="ticket-priority"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TicketPriority)}
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-teal-500 focus:outline-none dark:border-zinc-800 dark:bg-[#18181D] dark:text-zinc-100"
                  >
                    {ALLOWED_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="ticket-detail"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Detalle del problema
                </label>
                <textarea
                  id="ticket-detail"
                  rows={3}
                  required
                  value={detail}
                  onChange={(e) => setDetail(e.target.value)}
                  placeholder="Describe brevemente el equipo afectado y los síntomas observados..."
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-teal-500 focus:outline-none dark:border-zinc-800 dark:bg-[#18181D] dark:text-zinc-100"
                />
              </div>

              <div>
                <label
                  htmlFor="ticket-evidence"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Evidencia opcional (máx. 5 MB)
                </label>
                <input
                  id="ticket-evidence"
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setEvidenceName(f.name);
                      setEvidenceSize(f.size);
                    } else {
                      setEvidenceName('');
                      setEvidenceSize(undefined);
                    }
                  }}
                  className="mt-1 block w-full text-xs text-zinc-500 file:mr-3 file:rounded-md file:border file:border-zinc-700 file:bg-zinc-800 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-zinc-200"
                />
              </div>

              {formError && <p className="text-xs text-rose-500">{formError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => onSetOpenNewModal(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ backgroundColor: accentColor }}
                  className="rounded-lg px-4 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {submitting ? 'Enviando...' : 'Crear ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Ticket Detail Slide-Over */}
      {selectedTicket && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ticket-detail-heading"
          className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-[1px]"
        >
          <div className="h-full w-full max-w-xl overflow-y-auto border-l border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-[#0D0D10]">
            <div className="flex items-start justify-between gap-4 border-b border-zinc-200 pb-4 dark:border-zinc-800">
              <div>
                <p className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                  {selectedTicket.ticket_number} · {selectedTicket.sector}
                  {selectedTicket.course ? ` · ${selectedTicket.course}` : ''}
                </p>
                <h2
                  id="ticket-detail-heading"
                  className="mt-1 font-display text-lg font-semibold text-zinc-900 dark:text-zinc-50"
                >
                  {selectedTicket.category} — {selectedTicket.priority} · {selectedTicket.status}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Cerrar detalle del ticket"
                onClick={() => setSelectedTicket(null)}
                className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-5">
              <div>
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Descripción reportada por {selectedTicket.requester_name} ({selectedTicket.requester_email})
                </p>
                <p className="mt-2 text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                  {selectedTicket.detail}
                </p>
                {selectedTicket.evidence_path && (
                  <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                    Adjunto: <span className="font-mono">{selectedTicket.evidence_path}</span>
                  </p>
                )}
                {selectedTicket.resolution_notes && (
                  <div className="mt-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-900/50">
                    <p className="font-semibold text-zinc-700 dark:text-zinc-300">
                      Respuesta / notas de Soporte TI
                    </p>
                    <p className="mt-1 whitespace-pre-line text-zinc-600 dark:text-zinc-400">
                      {selectedTicket.resolution_notes}
                    </p>
                  </div>
                )}
              </div>

              {/* Reactivate Action for Resolved/Closed Tickets (Owner & Staff) */}
              {canReopenSelected && (
                <div className="space-y-2.5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
                  <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    ¿El problema persiste o volvió a ocurrir algo similar?
                  </p>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      aria-label="Motivo de reactivación"
                      value={reopenNote}
                      onChange={(e) => setReopenNote(e.target.value)}
                      placeholder="Nota opcional (ej. volvió a fallar el proyector)"
                      className="flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs dark:border-zinc-800 dark:bg-[#141418]"
                    />
                    <button
                      type="button"
                      disabled={reopening}
                      onClick={() => handleReopenTicket(selectedTicket)}
                      style={{ backgroundColor: accentColor }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {reopening ? 'Reactivando...' : 'Reactivar ticket'}
                    </button>
                  </div>
                </div>
              )}

              {isStaff && (
                <form
                  onSubmit={handleUpdateTicket}
                  className="space-y-4 border-t border-zinc-200 pt-4 dark:border-zinc-800"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Gestión de soporte
                    </h3>
                    {canEditTicketFields(profile.role, selectedTicket.edit_count_support) && (
                      <button
                        type="button"
                        onClick={() => setEditingContent(!editingContent)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-500 hover:text-teal-400"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        {editingContent ? 'Ocultar edición de campos' : 'Editar campos'}
                      </button>
                    )}
                  </div>

                  {editingContent && (
                    <div className="space-y-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                      <div className="grid grid-cols-2 gap-2.5">
                        <select
                          aria-label="Editar sector"
                          value={editSector}
                          onChange={(e) => setEditSector(e.target.value)}
                          className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-[#141418]"
                        >
                          {ALLOWED_SECTORS.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Editar prioridad"
                          value={editPriority}
                          onChange={(e) => setEditPriority(e.target.value as TicketPriority)}
                          className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-[#141418]"
                        >
                          {ALLOWED_PRIORITIES.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                      <textarea
                        aria-label="Editar detalle"
                        rows={2}
                        value={editDetail}
                        onChange={(e) => setEditDetail(e.target.value)}
                        className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-[#141418]"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="manage-status"
                        className="block text-xs text-zinc-500 dark:text-zinc-400"
                      >
                        Estado
                      </label>
                      <select
                        id="manage-status"
                        value={manageStatus}
                        onChange={(e) => setManageStatus(e.target.value as TicketStatus)}
                        className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#141418]"
                      >
                        {STATUS_FILTERS.filter((s) => s !== 'Todos').map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="manage-assigned"
                        className="block text-xs text-zinc-500 dark:text-zinc-400"
                      >
                        Técnico asignado
                      </label>
                      <select
                        id="manage-assigned"
                        value={manageAssigned}
                        onChange={(e) => setManageAssigned(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#141418]"
                      >
                        <option value="">Sin asignar</option>
                        {staffProfiles.map((sp) => (
                          <option key={sp.id} value={sp.id}>
                            {sp.full_name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="manage-notes"
                      className="block text-xs text-zinc-500 dark:text-zinc-400"
                    >
                      Notas de resolución
                    </label>
                    <textarea
                      id="manage-notes"
                      rows={2}
                      value={manageNotes}
                      onChange={(e) => setManageNotes(e.target.value)}
                      placeholder="Registra diagnóstico técnico o solución aplicada..."
                      className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#141418]"
                    />
                  </div>

                  {manageError && <p className="text-xs text-rose-500">{manageError}</p>}

                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      style={{ backgroundColor: accentColor }}
                      className="rounded-lg px-4 py-2 text-xs font-medium text-white hover:opacity-90"
                    >
                      Guardar cambios
                    </button>
                  </div>
                </form>
              )}

              {/* Delete Actions Available to All Profiles (Own Tickets / Staff) */}
              {canDeleteSelected && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => handleMoveToTrash(selectedTicket)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-rose-500 hover:bg-rose-500/10 dark:border-zinc-800"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    Enviar a papelera
                  </button>

                  {canPermanentDeleteSelected && (
                    <button
                      type="button"
                      onClick={() => handlePermanentDelete(selectedTicket)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-500 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Eliminar definitivo
                    </button>
                  )}
                </div>
              )}

              {/* Audit History */}
              <div className="border-t border-zinc-200 pt-4 dark:border-zinc-800">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  <History className="h-3.5 w-3.5 text-zinc-400" />
                  Historial de auditoría
                </h3>
                <div className="mt-3 space-y-2.5">
                  {history.map((h) => (
                    <div key={h.id} className="text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="font-mono tabular-nums">
                        {h.created_at.slice(0, 16).replace('T', ' ')}
                      </span>
                      {' · '}
                      <span className="text-zinc-800 dark:text-zinc-200">{h.actor_email}</span>
                      {' · '}
                      <span>{h.action}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
