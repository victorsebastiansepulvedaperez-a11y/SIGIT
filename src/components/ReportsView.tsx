import { useState } from 'react';
import { Download, FileText, FolderOpen, Plus } from 'lucide-react';
import type {
  DashboardMetrics,
  EnlacesBooking,
  InventoryItem,
  ResourceRequest,
  StoredReport,
  Ticket,
  UserProfile,
} from '../domain/types';
import { api } from '../lib/api';
import { exportExecutivePdfReport } from '../lib/pdfExport';

interface ReportsViewProps {
  profile: UserProfile;
  metrics: DashboardMetrics;
  tickets: Ticket[];
  inventory: InventoryItem[];
  requests: ResourceRequest[];
  bookings: EnlacesBooking[];
  reports: StoredReport[];
  onRefreshReports: () => Promise<void>;
  accentColor: string;
}

export function ReportsView({
  profile,
  metrics,
  tickets,
  inventory,
  requests,
  bookings,
  reports,
  onRefreshReports,
  accentColor,
}: ReportsViewProps) {
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('Soporte e Inventario');
  const [creating, setCreating] = useState(false);

  const years = Array.from(new Set([2026, 2025, ...reports.map((r) => r.year)])).sort(
    (a, b) => b - a
  );
  const filteredReports = reports.filter((r) => r.year === selectedYear);

  async function handleArchiveReport(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      await api.createReport({
        title: newTitle.trim(),
        year: selectedYear,
        category: newCategory,
      });
      setNewTitle('');
      await onRefreshReports();
    } finally {
      setCreating(false);
    }
  }

  function handleExportPdf() {
    exportExecutivePdfReport({
      year: selectedYear,
      metrics,
      tickets,
      inventory,
      requests,
      bookings,
      generatedBy: profile.full_name,
    });
  }

  return (
    <div className="space-y-6 animate-view-enter">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Informes y Exportación PDF
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Reportes ejecutivos descargables en PDF y repositorio anual de gestión TI y Enlaces.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportPdf}
          style={{ backgroundColor: accentColor }}
          className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium text-white hover:opacity-90 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Download className="h-3.5 w-3.5" />
          Exportar reporte PDF ({selectedYear})
        </button>
      </div>

      {/* Year selector & summary metrics */}
      <div className="flex items-center gap-2">
        {years.map((yr) => (
          <button
            key={yr}
            type="button"
            onClick={() => setSelectedYear(yr)}
            className={`rounded-lg px-3.5 py-1.5 font-mono text-xs font-medium tabular-nums transition-colors ${
              selectedYear === yr
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'border border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800/60'
            }`}
          >
            {yr}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/90 dark:bg-[#111114]">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Total tickets procesados</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">
            {metrics.totalTickets}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            {metrics.resolvedTickets} cerrados/resueltos ({metrics.resolutionRatePercent}%)
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/90 dark:bg-[#111114]">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Rotación de equipos Enlaces</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">
            {requests.length}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            {metrics.borrowedUnitsTotal} unidades actualmente en préstamo
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/90 dark:bg-[#111114]">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Uso de Sala de Enlaces</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">
            {bookings.length}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Bloques pedagógicos agendados
          </p>
        </div>
      </div>

      {/* Repository & Archive Form */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/90 dark:bg-[#111114] lg:col-span-2">
          <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800/80">
            <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              <FolderOpen className="h-4 w-4 text-zinc-400" />
              Repositorio documental {selectedYear}
            </h2>
            <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
              {filteredReports.length} archivos
            </span>
          </div>

          <div className="divide-y divide-zinc-200 dark:divide-zinc-800/70">
            {filteredReports.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-zinc-500">
                No hay informes archivados para el año {selectedYear}.
              </div>
            ) : (
              filteredReports.map((rep) => (
                <div
                  key={rep.id}
                  className="flex items-center justify-between gap-4 px-5 py-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      <FileText className="h-4 w-4 shrink-0 text-zinc-400" />
                      <span className="truncate">{rep.title}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      {rep.category} · <span className="font-mono">{rep.storage_path}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportPdf}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Descargar PDF
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <form
          onSubmit={handleArchiveReport}
          className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/90 dark:bg-[#111114] space-y-4 self-start"
        >
          <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Archivar nuevo corte
          </h2>
          <div>
            <label htmlFor="rep-title" className="block text-xs text-zinc-500">
              Título del informe
            </label>
            <input
              id="rep-title"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Ej. Balance Mensual Diciembre"
              className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
            />
          </div>
          <div>
            <label htmlFor="rep-cat" className="block text-xs text-zinc-500">
              Categoría
            </label>
            <select
              id="rep-cat"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
            >
              <option value="Soporte e Inventario">Soporte e Inventario</option>
              <option value="Inventario Enlaces">Inventario Enlaces</option>
              <option value="Histórico Anual">Histórico Anual</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={creating}
            style={{ backgroundColor: accentColor }}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Registrar en repositorio {selectedYear}
          </button>
        </form>
      </div>
    </div>
  );
}
