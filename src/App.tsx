import { useCallback, useEffect, useState } from 'react';
import { Bell, Menu, Plus } from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import type {
  AgendaBlock,
  DashboardMetrics,
  EnlacesBooking,
  InventoryItem,
  NavModule,
  ResourceRequest,
  StoredReport,
  Ticket,
  TicketPriority,
  UserNotification,
  UserProfile,
} from './domain/types';
import {
  canAccessReports,
  canAccessSettings,
  type MonthlyActivationStatus,
} from './domain/rules';
import { api } from './lib/api';
import { auth, getFreshIdToken, logOut } from './lib/firebase';
import { Sidebar } from './components/Sidebar';
import { LoginView } from './components/LoginView';
import { DashboardView } from './components/DashboardView';
import { TicketsView } from './components/TicketsView';
import { ResourcesView } from './components/ResourcesView';
import { AgendasView } from './components/AgendasView';
import { ReportsView } from './components/ReportsView';
import { MessagesView, NotificationsDrawer } from './components/MessagesAndNotifications';
import { AccountView, SettingsView } from './components/SettingsAndAccount';
import { AiAssistantView } from './components/AiAssistantView';

const MODULE_TITLES: Record<NavModule, string> = {
  inicio: 'Inicio',
  tickets: 'Tickets de soporte',
  recursos: 'Recursos e inventario Enlaces',
  agendas: 'Agenda Única',
  mensajes: 'Mensajes',
  informes: 'Informes PDF',
  configuracion: 'Configuración',
  cuenta: 'Mi cuenta',
  asistente: 'Asistente IA',
};

const EMPTY_METRICS: DashboardMetrics = {
  totalTickets: 0,
  openTickets: 0,
  inProgressTickets: 0,
  resolvedTickets: 0,
  urgentTickets: 0,
  pendingRequests: 0,
  deliveredRequests: 0,
  availableUnitsTotal: 0,
  borrowedUnitsTotal: 0,
  bookingsToday: 0,
  totalBookings: 0,
  resolutionRatePercent: 0,
  byCategory: [],
  byPriority: [],
  weeklyActivity: [],
};

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeModule, setActiveModule] = useState<NavModule>('inicio');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const [metrics, setMetrics] = useState<DashboardMetrics>(EMPTY_METRICS);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [requests, setRequests] = useState<ResourceRequest[]>([]);
  const [bookings, setBookings] = useState<EnlacesBooking[]>([]);
  const [agendaBlocks, setAgendaBlocks] = useState<AgendaBlock[]>([]);
  const [activationStatus, setActivationStatus] = useState<MonthlyActivationStatus | null>(null);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [reports, setReports] = useState<StoredReport[]>([]);
  const [staffProfiles, setStaffProfiles] = useState<UserProfile[]>([]);

  const [newTicketModalOpen, setNewTicketModalOpen] = useState(false);
  const [newRequestModalOpen, setNewRequestModalOpen] = useState(false);
  const [ticketDraft, setTicketDraft] = useState<{
    detail?: string;
    category?: string;
    priority?: TicketPriority;
  } | null>(null);

  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('sigit_theme');
    return saved !== 'light';
  });
  const [accentColor, setAccentColor] = useState<string>(() => {
    return localStorage.getItem('sigit_accent') || '#14b8a6';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      localStorage.setItem('sigit_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('sigit_theme', 'light');
    }
  }, [isDark]);

  useEffect(() => {
    localStorage.setItem('sigit_accent', accentColor);
    document.documentElement.style.setProperty('--accent-primary', accentColor);
  }, [accentColor]);

  const loadWorkspaceData = useCallback(async (currentProfile: UserProfile) => {
    const [dashRes, tktRes, invRes, reqRes, bkgRes, notRes] = await Promise.all([
      api.getDashboard(),
      api.getTickets(),
      api.getInventory(),
      api.getRequests(),
      api.getBookings(),
      api.getNotifications(),
    ]);

    setMetrics(dashRes.metrics);
    setTickets(tktRes.tickets ?? []);
    setInventory(invRes.inventory);
    setRequests(reqRes.requests);
    setBookings(bkgRes.bookings);
    setAgendaBlocks(bkgRes.agendaBlocks);
    setActivationStatus(bkgRes.activationStatus);
    setNotifications(notRes.notifications);

    if (canAccessReports(currentProfile.role)) {
      const repRes = await api.getReports();
      setReports(repRes.reports);
    } else {
      setReports([]);
    }

    if (canAccessSettings(currentProfile.role)) {
      const admRes = await api.getAdminOverview();
      setStaffProfiles(
        admRes.profiles.filter((p) => p.role === 'admin' || p.role === 'support')
      );
    } else {
      setStaffProfiles([]);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!active) return;
      if (!firebaseUser) {
        setProfile(null);
        setAuthReady(true);
        return;
      }

      try {
        const res = await api.getMe();
        if (!active) return;
        setAuthError(null);
        setProfile(res.profile);
        await loadWorkspaceData(res.profile);
      } catch (err) {
        if (!active) return;
        await logOut().catch(() => {});
        setProfile(null);
        setAuthError(err instanceof Error ? err.message : 'No autorizado para ingresar a SIGIT.');
      } finally {
        if (active) setAuthReady(true);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadWorkspaceData]);

  // Real-time Server-Sent Events subscription
  useEffect(() => {
    if (!profile) return;
    let closed = false;
    let evtSource: EventSource | null = null;

    getFreshIdToken()
      .then((token) => {
        if (!token || closed) return;
        evtSource = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
        evtSource.addEventListener('sigit_update', () => {
          loadWorkspaceData(profile).catch(() => {});
        });
      })
      .catch(() => {});

    return () => {
      closed = true;
      evtSource?.close();
    };
  }, [profile, loadWorkspaceData]);

  // Guard restricted routes by role
  useEffect(() => {
    if (!profile) return;
    if (activeModule === 'informes' && !canAccessReports(profile.role)) {
      setActiveModule('inicio');
    }
    if (activeModule === 'configuracion' && !canAccessSettings(profile.role)) {
      setActiveModule('inicio');
    }
  }, [profile, activeModule]);

  async function handleAuthenticated(loggedProfile: UserProfile) {
    setAuthError(null);
    setProfile(loggedProfile);
    setActiveModule('inicio');
    await loadWorkspaceData(loggedProfile);
  }

  async function handleLogout() {
    await api.logout().catch(() => {});
    setProfile(null);
    setActiveModule('inicio');
    setAuthError(null);
  }

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090B] text-zinc-400 text-xs">
        Conectando con SIGIT Colegio Chile Norte...
      </div>
    );
  }

  if (!profile) {
    return (
      <LoginView
        onAuthenticated={handleAuthenticated}
        externalError={authError}
        isDark={isDark}
        onToggleTheme={setIsDark}
        accentColor={accentColor}
      />
    );
  }

  const unreadNotifications = notifications.filter((n) => !n.read_at).length;

  return (
    <div className="flex min-h-screen bg-zinc-50 text-zinc-900 dark:bg-[#09090B] dark:text-[#FAFAFA]">
      <Sidebar
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        profile={profile}
        onLogout={handleLogout}
        unreadNotifications={unreadNotifications}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        accentColor={accentColor}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar Contract: Breadcrumb | Actions */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-zinc-200 bg-white/85 px-4 backdrop-blur-md dark:border-zinc-800/80 dark:bg-[#09090B]/85 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Abrir navegación"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-xs truncate">
              <span className="font-medium text-zinc-500 dark:text-zinc-400">SIGIT</span>
              <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-600">
                /
              </span>
              <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                {MODULE_TITLES[activeModule]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              aria-label={`Notificaciones (${unreadNotifications} sin leer)`}
              onClick={() => setNotificationsOpen(true)}
              className="relative inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-300 dark:hover:bg-zinc-800 whitespace-nowrap"
            >
              <Bell className="h-3.5 w-3.5" />
              {unreadNotifications > 0 && (
                <span className="font-mono tabular-nums text-[11px]" style={{ color: accentColor }}>
                  {unreadNotifications}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveModule('tickets');
                setNewTicketModalOpen(true);
              }}
              style={{ backgroundColor: accentColor }}
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Nuevo ticket
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          {activeModule === 'inicio' && (
            <DashboardView
              profile={profile}
              metrics={metrics}
              tickets={tickets}
              requests={requests}
              bookings={bookings}
              onNavigate={setActiveModule}
              onNewTicket={() => {
                setActiveModule('tickets');
                setNewTicketModalOpen(true);
              }}
              onNewRequest={() => {
                setActiveModule('recursos');
                setNewRequestModalOpen(true);
              }}
              accentColor={accentColor}
            />
          )}

          {activeModule === 'tickets' && (
            <TicketsView
              profile={profile}
              tickets={tickets}
              staffProfiles={staffProfiles}
              onRefresh={() => loadWorkspaceData(profile)}
              openNewModal={newTicketModalOpen}
              onSetOpenNewModal={(open) => {
                setNewTicketModalOpen(open);
                if (!open) setTicketDraft(null);
              }}
              initialDraft={ticketDraft}
              accentColor={accentColor}
            />
          )}

          {activeModule === 'recursos' && (
            <ResourcesView
              profile={profile}
              inventory={inventory}
              requests={requests}
              onRefresh={() => loadWorkspaceData(profile)}
              openNewModal={newRequestModalOpen}
              onSetOpenNewModal={setNewRequestModalOpen}
              accentColor={accentColor}
            />
          )}

          {activeModule === 'agendas' && (
            <AgendasView
              profile={profile}
              bookings={bookings}
              agendaBlocks={agendaBlocks}
              activationStatus={activationStatus}
              onRefresh={() => loadWorkspaceData(profile)}
              accentColor={accentColor}
            />
          )}

          {activeModule === 'mensajes' && (
            <MessagesView profile={profile} accentColor={accentColor} />
          )}

          {activeModule === 'informes' && canAccessReports(profile.role) && (
            <ReportsView
              profile={profile}
              metrics={metrics}
              tickets={tickets}
              inventory={inventory}
              requests={requests}
              bookings={bookings}
              reports={reports}
              onRefreshReports={async () => {
                const res = await api.getReports();
                setReports(res.reports);
              }}
              accentColor={accentColor}
            />
          )}

          {activeModule === 'configuracion' && canAccessSettings(profile.role) && (
            <SettingsView
              accentColor={accentColor}
              onUsersChanged={() => loadWorkspaceData(profile)}
            />
          )}

          {activeModule === 'cuenta' && (
            <AccountView
              profile={profile}
              onProfileUpdated={(updated) => setProfile(updated)}
              isDark={isDark}
              onToggleTheme={setIsDark}
              accentColor={accentColor}
              onChangeAccent={setAccentColor}
            />
          )}

          {activeModule === 'asistente' && (
            <AiAssistantView
              accentColor={accentColor}
              onCreateTicketFromDraft={(draft) => {
                setTicketDraft(draft);
                setActiveModule('tickets');
                setNewTicketModalOpen(true);
              }}
            />
          )}
        </main>
      </div>

      <NotificationsDrawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        notifications={notifications}
        onRefresh={() => loadWorkspaceData(profile)}
        onNavigate={setActiveModule}
      />
    </div>
  );
}
