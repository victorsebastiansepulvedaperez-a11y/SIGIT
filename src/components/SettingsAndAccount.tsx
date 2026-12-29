import { useEffect, useState } from 'react';
import {
  Headphones,
  Mail,
  Moon,
  Plus,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import type {
  AuthorizedUser,
  SupportNotificationEmail,
  UserProfile,
  UserRole,
} from '../domain/types';
import {
  UNIQUE_ADMIN_EMAIL,
  isUniqueAdminEmail,
  parseCsvAuthorizedUsers,
} from '../domain/rules';
import { api } from '../lib/api';

interface SettingsViewProps {
  accentColor: string;
  onUsersChanged?: () => Promise<void>;
}

export function SettingsView({ accentColor, onUsersChanged }: SettingsViewProps) {
  const [authorizedUsers, setAuthorizedUsers] = useState<AuthorizedUser[]>([]);
  const [supportEmails, setSupportEmails] = useState<SupportNotificationEmail[]>([]);

  // Single user invite
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('user');
  const [userError, setUserError] = useState<string | null>(null);
  const [userSuccess, setUserSuccess] = useState<string | null>(null);

  // CSV bulk invite
  const [csvText, setCsvText] = useState(
    'email;nombre;rol\ndocente.nuevo@colegiochilenorte.cl;Sofía Navarro;user'
  );
  const [csvResult, setCsvResult] = useState<string | null>(null);

  // Support & Supervisor notification emails
  const [supEmail, setSupEmail] = useState('');
  const [supLabel, setSupLabel] = useState('');
  const [supType, setSupType] = useState<'supervisor' | 'soporte'>('supervisor');

  async function loadOverview() {
    const res = await api.getAdminOverview();
    setAuthorizedUsers(res.authorizedUsers);
    setSupportEmails(res.supportEmails);
  }

  useEffect(() => {
    loadOverview().catch(() => {});
  }, []);

  const csvPreview = parseCsvAuthorizedUsers(csvText);
  const supportRoster = authorizedUsers.filter(
    (u) => u.role === 'support' || isUniqueAdminEmail(u.email)
  );

  async function handleAddUser(e: React.FormEvent) {
    e.preventDefault();
    setUserError(null);
    setUserSuccess(null);
    try {
      await api.addAuthorizedUser({
        email,
        full_name: fullName,
        role,
      });
      setUserSuccess(`Funcionario ${email.trim().toLowerCase()} habilitado en SIGIT.`);
      setEmail('');
      setFullName('');
      await loadOverview();
      if (onUsersChanged) await onUsersChanged();
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'Error al autorizar funcionario.');
    }
  }

  async function handleDeleteUser(targetEmail: string) {
    setUserError(null);
    setUserSuccess(null);
    try {
      await api.deleteAuthorizedUser(targetEmail);
      setUserSuccess(`Usuario ${targetEmail} eliminado de SIGIT.`);
      await loadOverview();
      if (onUsersChanged) await onUsersChanged();
    } catch (err) {
      setUserError(err instanceof Error ? err.message : 'No se pudo eliminar el usuario.');
    }
  }

  async function handleBulkImport() {
    setCsvResult(null);
    try {
      const res = await api.bulkInviteCsv(csvText);
      setCsvResult(
        `Importados: ${res.importedCount} funcionarios. Filas omitidas por error: ${res.errorCount}.`
      );
      await loadOverview();
      if (onUsersChanged) await onUsersChanged();
    } catch (err) {
      setCsvResult(err instanceof Error ? err.message : 'Error al procesar CSV.');
    }
  }

  async function handleAddSupportEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!supEmail.trim() || !supLabel.trim()) return;
    await api.addSupportEmail(supEmail.trim(), supLabel.trim(), supType);
    setSupEmail('');
    setSupLabel('');
    await loadOverview();
  }

  return (
    <div className="space-y-6 animate-view-enter">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
          Configuración y Funcionarios Autorizados
        </h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Administrador Único:{' '}
          <span className="font-mono text-zinc-800 dark:text-zinc-200">{UNIQUE_ADMIN_EMAIL}</span>
          {' · '}Gestión de funcionarios, asignación de Soporte TI y correos de supervisor.
        </p>
      </div>

      {/* Support Team Assignment Summary */}
      <div className="rounded-xl border border-zinc-200 bg-white px-5 py-4 dark:border-zinc-800/90 dark:bg-[#111114] flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5 text-xs">
          <Headphones className="h-4 w-4 shrink-0" style={{ color: accentColor }} />
          <span className="font-medium text-zinc-800 dark:text-zinc-200">
            Personal asignado a Soporte TI ({supportRoster.length}):
          </span>
          <span className="text-zinc-600 dark:text-zinc-400">
            {supportRoster.map((s) => `${s.full_name} (${s.email})`).join(' · ')}
          </span>
        </div>
        <span className="text-[11px] text-zinc-500">
          Cambia el rol a Soporte TI o Docente en la lista inferior
        </span>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Authorized Users */}
        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/90 dark:bg-[#111114] space-y-4">
          <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            <UserPlus className="h-4 w-4 text-zinc-400" />
            Funcionarios Colegio Chile Norte ({authorizedUsers.length})
          </h2>

          <form onSubmit={handleAddUser} className="space-y-2">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="email"
                required
                aria-label="Correo institucional"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="docente@colegiochilenorte.cl"
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
              />
              <input
                type="text"
                required
                aria-label="Nombre completo"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nombre completo"
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
              />
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                aria-label="Rol asignado"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="flex-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
              >
                <option value="user">Docente (user)</option>
                <option value="support">Soporte TI (support)</option>
              </select>
              <button
                type="submit"
                aria-label="Agregar funcionario"
                style={{ backgroundColor: accentColor }}
                className="inline-flex items-center justify-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Cargar
              </button>
            </div>
          </form>

          {userError && <p className="text-xs text-rose-500">{userError}</p>}
          {userSuccess && <p className="text-xs text-emerald-500">{userSuccess}</p>}

          <div className="divide-y divide-zinc-200 dark:divide-zinc-800/70 max-h-72 overflow-y-auto">
            {authorizedUsers.map((u) => {
              const lockedAdmin = isUniqueAdminEmail(u.email);
              return (
                <div key={u.email} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                      {u.full_name}
                    </p>
                    <p className="truncate font-mono text-[11px] text-zinc-500">{u.email}</p>
                  </div>
                  {lockedAdmin ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-500 shrink-0">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Admin Único · Protegido
                    </span>
                  ) : (
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        aria-label={`Cambiar rol de ${u.email}`}
                        value={u.role}
                        onChange={async (e) => {
                          await api.updateAuthorizedUser(u.email, {
                            role: e.target.value as UserRole,
                          });
                          await loadOverview();
                          if (onUsersChanged) await onUsersChanged();
                        }}
                        className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] dark:border-zinc-800 dark:bg-[#18181D]"
                      >
                        <option value="user">Docente</option>
                        <option value="support">Soporte TI</option>
                      </select>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.updateAuthorizedUser(u.email, { is_active: !u.is_active });
                          await loadOverview();
                          if (onUsersChanged) await onUsersChanged();
                        }}
                        className={`text-[11px] font-medium ${
                          u.is_active ? 'text-emerald-500' : 'text-zinc-500'
                        }`}
                      >
                        {u.is_active ? 'Activo' : 'Inactivo'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Eliminar usuario ${u.email}`}
                        title="Eliminar usuario"
                        onClick={() => handleDeleteUser(u.email)}
                        className="text-zinc-400 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Supervisor & Support Notification Emails */}
        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/90 dark:bg-[#111114] space-y-4">
          <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            <Mail className="h-4 w-4 text-zinc-400" />
            Correos de Supervisor y Soporte TI
          </h2>

          <form onSubmit={handleAddSupportEmail} className="space-y-2">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="email"
                required
                aria-label="Correo destinatario soporte o supervisor"
                value={supEmail}
                onChange={(e) => setSupEmail(e.target.value)}
                placeholder="supervisor@colegiochilenorte.cl"
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
              />
              <input
                type="text"
                required
                aria-label="Etiqueta destinatario"
                value={supLabel}
                onChange={(e) => setSupLabel(e.target.value)}
                placeholder="Nombre o cargo (ej. Supervisor UTP)"
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
              />
            </div>

            <div className="flex gap-2">
              <select
                aria-label="Tipo de destinatario"
                value={supType}
                onChange={(e) => setSupType(e.target.value as 'supervisor' | 'soporte')}
                className="flex-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
              >
                <option value="supervisor">Correo de Supervisor</option>
                <option value="soporte">Correo de Soporte TI</option>
              </select>
              <button
                type="submit"
                style={{ backgroundColor: accentColor }}
                className="inline-flex items-center gap-1 rounded-lg px-3.5 py-1.5 text-xs font-medium text-white whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar correo
              </button>
            </div>
          </form>

          <div className="divide-y divide-zinc-200 dark:divide-zinc-800/70 max-h-72 overflow-y-auto">
            {supportEmails.map((se) => (
              <div key={se.id} className="flex items-center justify-between py-2.5 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                    {se.label}{' '}
                    <span className="text-[11px] font-normal text-zinc-500">
                      · {se.recipient_type === 'supervisor' ? 'Supervisor' : 'Soporte TI'}
                    </span>
                  </p>
                  <p className="font-mono text-[11px] text-zinc-500 truncate">{se.email}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await api.toggleSupportEmail(se.id, !se.active);
                      await loadOverview();
                    }}
                    className={se.active ? 'text-emerald-500 font-medium' : 'text-zinc-500'}
                  >
                    {se.active ? 'Activo' : 'Pausado'}
                  </button>
                  <button
                    type="button"
                    aria-label={`Eliminar destinatario ${se.email}`}
                    onClick={async () => {
                      await api.deleteSupportEmail(se.id);
                      await loadOverview();
                    }}
                    className="text-zinc-400 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bulk CSV Invite */}
      <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/90 dark:bg-[#111114] space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            <Upload className="h-4 w-4 text-zinc-400" />
            Carga masiva de funcionarios desde CSV (máx. 50 filas)
          </h2>
          <span className="font-mono text-xs tabular-nums text-zinc-500">
            Válidas: {csvPreview.validRows.length} · Errores: {csvPreview.errorRows.length}
          </span>
        </div>

        <textarea
          rows={4}
          aria-label="Contenido CSV de usuarios"
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          className="w-full rounded-lg border border-zinc-200 bg-white p-3 font-mono text-xs dark:border-zinc-800 dark:bg-[#18181D]"
        />

        {csvPreview.headerError && (
          <p className="text-xs text-rose-500">{csvPreview.headerError}</p>
        )}
        {csvPreview.errorRows.length > 0 && (
          <p className="text-xs text-amber-500">
            {csvPreview.errorRows[0].error} (fila {csvPreview.errorRows[0].rowNumber})
          </p>
        )}
        {csvResult && <p className="text-xs text-emerald-500">{csvResult}</p>}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={Boolean(csvPreview.headerError) || csvPreview.validRows.length === 0}
            onClick={handleBulkImport}
            style={{ backgroundColor: accentColor }}
            className="rounded-lg px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
          >
            Cargar lote CSV
          </button>
        </div>
      </div>
    </div>
  );
}

interface AccountViewProps {
  profile: UserProfile;
  onProfileUpdated: (p: UserProfile) => void;
  isDark: boolean;
  onToggleTheme: (dark: boolean) => void;
  accentColor: string;
  onChangeAccent: (color: string) => void;
}

const ACCENT_PRESETS = [
  { name: 'Turquesa Enlaces', hex: '#14b8a6' },
  { name: 'Índigo Linear', hex: '#6366f1' },
  { name: 'Azul Cobalto', hex: '#3b82f6' },
  { name: 'Esmeralda MK', hex: '#10b981' },
  { name: 'Carmesí', hex: '#e11d48' },
];

export function AccountView({
  profile,
  onProfileUpdated,
  isDark,
  onToggleTheme,
  accentColor,
  onChangeAccent,
}: AccountViewProps) {
  const [fullName, setFullName] = useState(profile.full_name);
  const [phone, setPhone] = useState(profile.phone ?? '');
  const [jobTitle, setJobTitle] = useState(profile.job_title ?? '');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await api.updateAccount({
        full_name: fullName,
        phone,
        job_title: jobTitle,
      });
      onProfileUpdated(res.profile);
      setStatusMsg('Perfil y preferencias actualizados.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al actualizar cuenta.');
    }
  }

  return (
    <div className="space-y-6 animate-view-enter">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
          Mi cuenta y apariencia
        </h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Autogestión de datos personales, credencial de acceso y paleta visual de SIGIT.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <form
          onSubmit={handleSave}
          className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/90 dark:bg-[#111114] space-y-4"
        >
          <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Datos del perfil
          </h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="acc-email" className="block text-xs text-zinc-500">
                Correo (solo lectura)
              </label>
              <input
                id="acc-email"
                readOnly
                value={profile.email}
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-500 dark:border-zinc-800 dark:bg-[#16161B]"
              />
            </div>
            <div>
              <label htmlFor="acc-role" className="block text-xs text-zinc-500">
                Rol asignado
              </label>
              <input
                id="acc-role"
                readOnly
                value={
                  profile.role === 'admin'
                    ? 'Admin Único'
                    : profile.role === 'support'
                    ? 'Soporte TI'
                    : 'Docente'
                }
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-500 dark:border-zinc-800 dark:bg-[#16161B]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="acc-name" className="block text-xs text-zinc-500">
              Nombre completo
            </label>
            <input
              id="acc-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="acc-phone" className="block text-xs text-zinc-500">
                Teléfono
              </label>
              <input
                id="acc-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
              />
            </div>
            <div>
              <label htmlFor="acc-job" className="block text-xs text-zinc-500">
                Cargo / Departamento
              </label>
              <input
                id="acc-job"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-[#18181D]"
              />
            </div>
          </div>

          <div className="border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Acceso protegido mediante Google Workspace / Firebase Authentication.
            </p>
          </div>

          {errorMsg && <p className="text-xs text-rose-500">{errorMsg}</p>}
          {statusMsg && <p className="text-xs text-emerald-500">{statusMsg}</p>}

          <div className="flex justify-end">
            <button
              type="submit"
              style={{ backgroundColor: accentColor }}
              className="rounded-lg px-4 py-2 text-xs font-medium text-white hover:opacity-90"
            >
              Guardar perfil
            </button>
          </div>
        </form>

        {/* Theme & Palette Customizer */}
        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/90 dark:bg-[#111114] space-y-5 self-start">
          <div>
            <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Modo visual y paleta SIGIT
            </h2>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Personaliza el tema local del navegador entre modo oscuro estilo Linear o modo claro.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleTheme(true)}
              className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
                isDark
                  ? 'border-teal-500 bg-teal-500/10 text-zinc-100'
                  : 'border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              Modo Oscuro
            </button>
            <button
              type="button"
              onClick={() => onToggleTheme(false)}
              className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
                !isDark
                  ? 'border-teal-500 bg-teal-500/10 text-zinc-900'
                  : 'border-zinc-200 text-zinc-400 hover:bg-zinc-800 dark:border-zinc-800'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              Modo Claro
            </button>
          </div>

          <div>
            <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Color de acento</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {ACCENT_PRESETS.map((preset) => (
                <button
                  key={preset.hex}
                  type="button"
                  onClick={() => onChangeAccent(preset.hex)}
                  className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                    accentColor === preset.hex
                      ? 'border-zinc-400 bg-zinc-100 dark:border-zinc-500 dark:bg-zinc-800'
                      : 'border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: preset.hex }}
                  />
                  {preset.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
