import {
  Bot,
  CalendarDays,
  FileBarChart2,
  Home,
  LogOut,
  MessageSquare,
  PackageCheck,
  Settings,
  Ticket as TicketIcon,
  UserCircle2,
  X,
} from 'lucide-react';
import type { NavModule, UserProfile, UserRole } from '../domain/types';
import { canAccessReports, canAccessSettings } from '../domain/rules';

interface SidebarProps {
  activeModule: NavModule;
  onSelectModule: (mod: NavModule) => void;
  profile: UserProfile;
  onLogout: () => void;
  unreadNotifications: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  accentColor: string;
}

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin Único',
  support: 'Soporte TI',
  user: 'Docente',
};

export function Sidebar({
  activeModule,
  onSelectModule,
  profile,
  onLogout,
  unreadNotifications,
  mobileOpen,
  onCloseMobile,
  accentColor,
}: SidebarProps) {
  const navItems: Array<{
    id: NavModule;
    label: string;
    icon: typeof Home;
    visible: boolean;
  }> = [
    { id: 'inicio', label: 'Inicio', icon: Home, visible: true },
    { id: 'tickets', label: 'Tickets', icon: TicketIcon, visible: true },
    { id: 'recursos', label: 'Recursos Enlaces', icon: PackageCheck, visible: true },
    { id: 'agendas', label: 'Agenda Única', icon: CalendarDays, visible: true },
    { id: 'mensajes', label: 'Mensajes', icon: MessageSquare, visible: true },
    {
      id: 'informes',
      label: 'Informes PDF',
      icon: FileBarChart2,
      visible: canAccessReports(profile.role),
    },
    {
      id: 'configuracion',
      label: 'Configuración',
      icon: Settings,
      visible: canAccessSettings(profile.role),
    },
    { id: 'asistente', label: 'Asistente IA', icon: Bot, visible: true },
  ];

  const sidebarContent = (
    <aside className="flex h-full w-64 flex-col border-r border-zinc-200 bg-zinc-50 dark:border-zinc-800/80 dark:bg-[#0D0D10]">
      <div className="flex h-14 items-center justify-between border-b border-zinc-200 px-5 dark:border-zinc-800/80">
        <button
          type="button"
          onClick={() => {
            onSelectModule('inicio');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 rounded-md"
        >
          <span
            className="flex h-7 w-7 items-center justify-center rounded-md text-sm font-bold text-white shadow-xs"
            style={{ backgroundColor: accentColor }}
          >
            S
          </span>
          <span className="font-display text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 whitespace-nowrap">
            SIGIT
          </span>
        </button>

        <button
          type="button"
          aria-label="Cerrar menú lateral"
          onClick={onCloseMobile}
          className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav aria-label="Navegación principal" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems
          .filter((item) => item.visible)
          .map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectModule(item.id);
                  onCloseMobile();
                }}
                aria-current={active ? 'page' : undefined}
                className={`group flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                  active
                    ? 'bg-zinc-200/80 text-zinc-950 dark:bg-zinc-800/80 dark:text-zinc-50'
                    : 'text-zinc-600 hover:bg-zinc-200/45 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/40 dark:hover:text-zinc-200'
                }`}
              >
                <Icon
                  className="h-4 w-4 shrink-0 transition-colors"
                  style={active ? { color: accentColor } : undefined}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
      </nav>

      <div className="border-t border-zinc-200 p-3 space-y-2 dark:border-zinc-800/80">
        <button
          type="button"
          onClick={() => {
            onSelectModule('cuenta');
            onCloseMobile();
          }}
          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
            activeModule === 'cuenta'
              ? 'bg-zinc-200/80 dark:bg-zinc-800/80'
              : 'hover:bg-zinc-200/50 dark:hover:bg-zinc-800/40'
          }`}
        >
          <UserCircle2 className="h-5 w-5 shrink-0 text-zinc-500 dark:text-zinc-400" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              {profile.full_name}
            </p>
            <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
              {ROLE_LABELS[profile.role]}
              {unreadNotifications > 0 ? ` · ${unreadNotifications} avisos` : ''}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-500 transition-colors hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100"
        >
          <LogOut className="h-3.5 w-3.5" />
          Cerrar sesión
        </button>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block lg:sticky lg:top-0 lg:h-screen lg:shrink-0">
        {sidebarContent}
      </div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
