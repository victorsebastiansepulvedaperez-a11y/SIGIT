import { useState } from 'react';
import { Box, Check, PackagePlus, Plus, X } from 'lucide-react';
import type {
  InventoryItem,
  ResourceRequest,
  ResourceRequestStatus,
  UserProfile,
} from '../domain/types';
import { canManageOperations } from '../domain/rules';
import { api } from '../lib/api';

interface ResourcesViewProps {
  profile: UserProfile;
  inventory: InventoryItem[];
  requests: ResourceRequest[];
  onRefresh: () => Promise<void>;
  openNewModal: boolean;
  onSetOpenNewModal: (open: boolean) => void;
  accentColor: string;
}

const REQUEST_STATUSES: ResourceRequestStatus[] = [
  'Pendiente',
  'Procesando',
  'Aprobado',
  'Entregado',
  'Rechazado',
  'Cancelado',
  'Devuelto',
];

export function ResourcesView({
  profile,
  inventory,
  requests,
  onRefresh,
  openNewModal,
  onSetOpenNewModal,
  accentColor,
}: ResourcesViewProps) {
  const isStaff = canManageOperations(profile.role);
  const isAdmin = profile.role === 'admin';
  const [subTab, setSubTab] = useState<'pedidos' | 'inventario'>('pedidos');

  // New Request form state
  const availableItems = inventory.filter((i) => i.available_quantity > 0);
  const [productId, setProductId] = useState(availableItems[0]?.id ?? inventory[0]?.id ?? '');
  const [quantity, setQuantity] = useState(1);
  const [phone, setPhone] = useState(profile.phone ?? '+56 9 ');
  const [jobTitle, setJobTitle] = useState(profile.job_title ?? 'Docente');
  const [officeCourse, setOfficeCourse] = useState('');
  const [usageLocation, setUsageLocation] = useState('');
  const [returnDueDate, setReturnDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [reqError, setReqError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Selected request for staff management
  const [selectedReq, setSelectedReq] = useState<ResourceRequest | null>(null);
  const [nextStatus, setNextStatus] = useState<ResourceRequestStatus>('Pendiente');
  const [deliveryCondition, setDeliveryCondition] = useState('Óptima');
  const [adminDesc, setAdminDesc] = useState('');
  const [returnNotes, setReturnNotes] = useState('');
  const [manageError, setManageError] = useState<string | null>(null);

  // Admin inventory modal
  const [invModalOpen, setInvModalOpen] = useState(false);
  const [invId, setInvId] = useState('');
  const [invName, setInvName] = useState('');
  const [invBrand, setInvBrand] = useState('');
  const [invModel, setInvModel] = useState('');
  const [invAvail, setInvAvail] = useState(1);
  const [invBorrowed, setInvBorrowed] = useState(0);
  const [invError, setInvError] = useState<string | null>(null);

  async function handleCreateRequest(e: React.FormEvent) {
    e.preventDefault();
    setReqError(null);
    setSubmitting(true);
    try {
      await api.createRequest({
        product_id: productId || availableItems[0]?.id || '',
        quantity,
        requester_phone: phone,
        requester_job_title: jobTitle,
        office_course: officeCourse,
        usage_location: usageLocation,
        return_due_date: returnDueDate,
      });
      setOfficeCourse('');
      setUsageLocation('');
      setQuantity(1);
      onSetOpenNewModal(false);
      await onRefresh();
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'No se pudo registrar el pedido.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedReq) return;
    setManageError(null);
    try {
      await api.updateRequest(selectedReq.id, {
        status: nextStatus,
        delivery_condition: deliveryCondition,
        admin_description: adminDesc,
        return_notes: returnNotes,
      });
      setSelectedReq(null);
      await onRefresh();
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'Error al actualizar pedido.');
    }
  }

  async function handleSaveInventory(e: React.FormEvent) {
    e.preventDefault();
    setInvError(null);
    try {
      await api.saveInventoryItem({
        id: invId,
        name: invName,
        brand: invBrand,
        model: invModel,
        available_quantity: invAvail,
        borrowed_quantity: invBorrowed,
      });
      setInvModalOpen(false);
      await onRefresh();
    } catch (err) {
      setInvError(err instanceof Error ? err.message : 'Error al guardar equipo.');
    }
  }

  return (
    <div className="space-y-5 animate-view-enter">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Recursos e Inventario Enlaces
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Control de stock en tiempo real, préstamos de equipamiento y seguimiento de entregas.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setInvId('');
                setInvName('');
                setInvBrand('');
                setInvModel('');
                setInvAvail(1);
                setInvBorrowed(0);
                setInvError(null);
                setInvModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#141418] dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap"
            >
              <PackagePlus className="h-3.5 w-3.5" />
              Registrar equipo
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (!productId && availableItems[0]) setProductId(availableItems[0].id);
              onSetOpenNewModal(true);
            }}
            style={{ backgroundColor: accentColor }}
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Nuevo pedido
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-[#111114]">
        <button
          type="button"
          onClick={() => setSubTab('pedidos')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            subTab === 'pedidos'
              ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
              : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
          }`}
        >
          Solicitudes ({requests.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('inventario')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            subTab === 'inventario'
              ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
              : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
          }`}
        >
          Catálogo de inventario ({inventory.length})
        </button>
      </div>

      {subTab === 'pedidos' ? (
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/90 dark:bg-[#111114]">
          {requests.length === 0 ? (
            <div className="px-6 py-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
              No hay pedidos de recursos registrados.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 dark:divide-zinc-800/70">
              {requests.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="font-mono font-medium tabular-nums text-zinc-700 dark:text-zinc-300">
                        {r.request_number}
                      </span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">{r.product_id}</span>
                      <span>·</span>
                      <span>{r.usage_location}</span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {r.quantity}× {r.product_name}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      {r.requester_name} ({r.office_course}) · Tel: {r.requester_phone}
                      {r.return_due_date ? ` · Devolución: ${r.return_due_date}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`text-xs font-medium ${
                        r.status === 'Entregado'
                          ? 'text-emerald-500'
                          : r.status === 'Pendiente'
                          ? 'text-amber-500'
                          : r.status === 'Rechazado' || r.status === 'Cancelado'
                          ? 'text-rose-500'
                          : 'text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {r.status}
                    </span>

                    {isStaff && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedReq(r);
                          setNextStatus(r.status);
                          setDeliveryCondition(r.delivery_condition ?? 'Óptima');
                          setAdminDesc(r.admin_description ?? '');
                          setReturnNotes(r.return_notes ?? '');
                          setManageError(null);
                        }}
                        className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap"
                      >
                        Gestionar
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/90 dark:bg-[#111114]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Código</th>
                <th className="px-4 py-3 font-medium">Equipo / Recurso</th>
                <th className="px-4 py-3 font-medium">Marca / Modelo</th>
                <th className="px-4 py-3 font-medium text-right">Disponibles</th>
                <th className="px-4 py-3 font-medium text-right">En préstamo</th>
                <th className="px-4 py-3 font-medium">Estado</th>
                {isAdmin && <th className="px-4 py-3 font-medium text-right">Acción</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800/70">
              {inventory.map((item) => (
                <tr key={item.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-900/40">
                  <td className="px-4 py-3 font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                    {item.id}
                  </td>
                  <td className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                    <span className="inline-flex items-center gap-2">
                      <Box className="h-3.5 w-3.5 text-zinc-400" />
                      {item.name}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-zinc-500 dark:text-zinc-400">
                    {item.brand ?? '—'} {item.model ? `· ${item.model}` : ''}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-emerald-500">
                    {item.available_quantity}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                    {item.borrowed_quantity}
                  </td>
                  <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">{item.status}</td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setInvId(item.id);
                          setInvName(item.name);
                          setInvBrand(item.brand ?? '');
                          setInvModel(item.model ?? '');
                          setInvAvail(item.available_quantity);
                          setInvBorrowed(item.borrowed_quantity);
                          setInvError(null);
                          setInvModalOpen(true);
                        }}
                        className="text-xs font-medium text-teal-500 hover:text-teal-400"
                      >
                        Editar
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* New Resource Request Modal */}
      {openNewModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-request-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
        >
          <div className="animate-modal-reveal w-full max-w-lg rounded-xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-[#111114]">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3 dark:border-zinc-800">
              <h2
                id="new-request-title"
                className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-50"
              >
                Solicitar recurso a Enlaces
              </h2>
              <button
                type="button"
                aria-label="Cerrar solicitud"
                onClick={() => onSetOpenNewModal(false)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateRequest} className="mt-4 space-y-3.5">
              <div>
                <label
                  htmlFor="req-product"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Equipo disponible
                </label>
                <select
                  id="req-product"
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
                >
                  {availableItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.available_quantity} disponibles)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="req-qty"
                    className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                  >
                    Cantidad
                  </label>
                  <input
                    id="req-qty"
                    type="number"
                    min={1}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-mono tabular-nums dark:border-zinc-800 dark:bg-[#18181D]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="req-due"
                    className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                  >
                    Fecha devolución
                  </label>
                  <input
                    id="req-due"
                    type="date"
                    value={returnDueDate}
                    onChange={(e) => setReturnDueDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-mono dark:border-zinc-800 dark:bg-[#18181D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="req-phone"
                    className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                  >
                    Teléfono contacto
                  </label>
                  <input
                    id="req-phone"
                    type="text"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="req-job"
                    className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                  >
                    Cargo
                  </label>
                  <input
                    id="req-job"
                    type="text"
                    required
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="req-course"
                    className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                  >
                    Oficina o Curso
                  </label>
                  <input
                    id="req-course"
                    type="text"
                    required
                    value={officeCourse}
                    onChange={(e) => setOfficeCourse(e.target.value)}
                    placeholder="Ej. 4° Medio A"
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="req-loc"
                    className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                  >
                    Ubicación de uso
                  </label>
                  <input
                    id="req-loc"
                    type="text"
                    required
                    value={usageLocation}
                    onChange={(e) => setUsageLocation(e.target.value)}
                    placeholder="Ej. Sala 8 / Auditorio"
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
                  />
                </div>
              </div>

              {reqError && <p className="text-xs text-rose-500">{reqError}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => onSetOpenNewModal(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting || availableItems.length === 0}
                  style={{ backgroundColor: accentColor }}
                  className="rounded-lg px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                >
                  {submitting ? 'Validando stock...' : 'Enviar pedido'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Request Modal */}
      {selectedReq && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="manage-req-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
        >
          <div className="animate-modal-reveal w-full max-w-md rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-[#111114]">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3 dark:border-zinc-800">
              <h2
                id="manage-req-title"
                className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-50"
              >
                Gestionar {selectedReq.request_number}
              </h2>
              <button
                type="button"
                aria-label="Cerrar gestión de pedido"
                onClick={() => setSelectedReq(null)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateRequest} className="mt-4 space-y-3.5">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {selectedReq.quantity}× {selectedReq.product_name} para {selectedReq.requester_name}
              </p>

              <div>
                <label
                  htmlFor="req-manage-status"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Estado del pedido
                </label>
                <select
                  id="req-manage-status"
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as ResourceRequestStatus)}
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
                >
                  {REQUEST_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="req-condition"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Condición de entrega
                </label>
                <input
                  id="req-condition"
                  type="text"
                  value={deliveryCondition}
                  onChange={(e) => setDeliveryCondition(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
                />
              </div>

              <div>
                <label
                  htmlFor="req-admin-desc"
                  className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Observaciones de entrega / devolución
                </label>
                <textarea
                  id="req-admin-desc"
                  rows={2}
                  value={nextStatus === 'Devuelto' ? returnNotes : adminDesc}
                  onChange={(e) =>
                    nextStatus === 'Devuelto'
                      ? setReturnNotes(e.target.value)
                      : setAdminDesc(e.target.value)
                  }
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
                />
              </div>

              {manageError && <p className="text-xs text-rose-500">{manageError}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedReq(null)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium dark:border-zinc-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  style={{ backgroundColor: accentColor }}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium text-white"
                >
                  <Check className="h-3.5 w-3.5" />
                  Actualizar pedido
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Inventory Item Modal */}
      {invModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="inv-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
        >
          <div className="animate-modal-reveal w-full max-w-md rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-[#111114]">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3 dark:border-zinc-800">
              <h2 id="inv-modal-title" className="font-display text-base font-semibold">
                Equipo de inventario Enlaces
              </h2>
              <button
                type="button"
                aria-label="Cerrar modal inventario"
                onClick={() => setInvModalOpen(false)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveInventory} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="inv-id" className="block text-xs text-zinc-500">
                    Código
                  </label>
                  <input
                    id="inv-id"
                    required
                    value={invId}
                    onChange={(e) => setInvId(e.target.value)}
                    placeholder="ENL-NB-02"
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-mono dark:border-zinc-800 dark:bg-[#18181D]"
                  />
                </div>
                <div>
                  <label htmlFor="inv-avail" className="block text-xs text-zinc-500">
                    Disponibles
                  </label>
                  <input
                    id="inv-avail"
                    type="number"
                    min={0}
                    required
                    value={invAvail}
                    onChange={(e) => setInvAvail(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-mono dark:border-zinc-800 dark:bg-[#18181D]"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="inv-name" className="block text-xs text-zinc-500">
                  Nombre del recurso
                </label>
                <input
                  id="inv-name"
                  required
                  value={invName}
                  onChange={(e) => setInvName(e.target.value)}
                  placeholder="Notebook Docente Lenovo ThinkPad"
                  className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="inv-brand" className="block text-xs text-zinc-500">
                    Marca
                  </label>
                  <input
                    id="inv-brand"
                    value={invBrand}
                    onChange={(e) => setInvBrand(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
                  />
                </div>
                <div>
                  <label htmlFor="inv-model" className="block text-xs text-zinc-500">
                    Modelo
                  </label>
                  <input
                    id="inv-model"
                    value={invModel}
                    onChange={(e) => setInvModel(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
                  />
                </div>
              </div>
              {invError && <p className="text-xs text-rose-500">{invError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setInvModalOpen(false)}
                  className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs dark:border-zinc-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  style={{ backgroundColor: accentColor }}
                  className="rounded-lg px-4 py-2 text-xs font-medium text-white"
                >
                  Guardar equipo
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
