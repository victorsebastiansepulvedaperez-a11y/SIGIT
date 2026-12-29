import { useEffect, useState } from 'react';
import { Bell, CheckCheck, Send, X } from 'lucide-react';
import type { ChatMessage, NavModule, UserNotification, UserProfile, UserRole } from '../domain/types';
import { api } from '../lib/api';

interface MessagesViewProps {
  profile: UserProfile;
  accentColor: string;
}

export function MessagesView({ profile, accentColor }: MessagesViewProps) {
  const [contacts, setContacts] = useState<
    Array<{ id: string; email: string; full_name: string; role: UserRole; job_title: string | null }>
  >([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeContactId, setActiveContactId] = useState<string>('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  async function loadMessages() {
    const res = await api.getMessages();
    setContacts(res.contacts);
    setMessages(res.messages);
    if (!activeContactId && res.contacts.length > 0) {
      setActiveContactId(res.contacts[0].id);
    }
  }

  useEffect(() => {
    loadMessages().catch(() => {});
  }, [profile.id]);

  const activeContact = contacts.find((c) => c.id === activeContactId) ?? null;
  const thread = messages.filter(
    (m) =>
      (m.sender_id === profile.id && m.recipient_id === activeContactId) ||
      (m.sender_id === activeContactId && m.recipient_id === profile.id)
  );

  async function handleSelectContact(contactId: string) {
    setActiveContactId(contactId);
    await api.markMessagesRead(contactId);
    await loadMessages();
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!activeContactId || !draft.trim()) return;
    setSending(true);
    try {
      await api.sendMessage(activeContactId, draft.trim());
      setDraft('');
      await loadMessages();
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-4 animate-view-enter">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
          Mensajes internos
        </h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Comunicación directa entre docentes, equipo de soporte TI y coordinación de Enlaces.
        </p>
      </div>

      <div className="grid grid-cols-1 overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/90 dark:bg-[#111114] md:grid-cols-3 min-h-[460px]">
        <div className="border-b border-zinc-200 dark:border-zinc-800 md:border-b-0 md:border-r">
          <div className="border-b border-zinc-200 px-4 py-3 text-xs font-semibold text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            Contactos institucionales
          </div>
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800/70">
            {contacts.map((c) => {
              const unread = messages.filter(
                (m) => m.sender_id === c.id && m.recipient_id === profile.id && !m.read_at
              ).length;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelectContact(c.id)}
                  className={`flex w-full items-center justify-between px-4 py-3 text-left transition-colors ${
                    activeContactId === c.id
                      ? 'bg-zinc-100 dark:bg-zinc-800/70'
                      : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/50'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {c.full_name}
                    </p>
                    <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                      {c.job_title ?? c.role}
                    </p>
                  </div>
                  {unread > 0 && (
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-teal-500">
                      {unread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col md:col-span-2">
          <div className="border-b border-zinc-200 px-5 py-3 dark:border-zinc-800">
            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              {activeContact ? activeContact.full_name : 'Selecciona un contacto'}
            </p>
            {activeContact && (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{activeContact.email}</p>
            )}
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-5 max-h-[340px]">
            {thread.length === 0 ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                No hay mensajes previos en esta conversación.
              </p>
            ) : (
              thread.map((msg) => {
                const mine = msg.sender_id === profile.id;
                return (
                  <div key={msg.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[80%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                        mine
                          ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                          : 'border border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-800 dark:bg-[#17171C] dark:text-zinc-200'
                      }`}
                    >
                      <p>{msg.message}</p>
                      <p className="mt-1 font-mono text-[10px] opacity-60 tabular-nums">
                        {msg.created_at.slice(11, 16)}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <form
            onSubmit={handleSend}
            className="flex items-center gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800"
          >
            <input
              type="text"
              aria-label="Escribir mensaje"
              maxLength={5000}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Escribe un mensaje privado..."
              className="flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs focus:border-teal-500 focus:outline-none dark:border-zinc-800 dark:bg-[#18181D]"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim() || !activeContactId}
              style={{ backgroundColor: accentColor }}
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium text-white disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Enviar
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: UserNotification[];
  onRefresh: () => Promise<void>;
  onNavigate: (mod: NavModule) => void;
}

export function NotificationsDrawer({
  open,
  onClose,
  notifications,
  onRefresh,
  onNavigate,
}: NotificationsDrawerProps) {
  if (!open) return null;

  const targetMap: Record<UserNotification['target_page'], NavModule> = {
    tickets: 'tickets',
    resources: 'recursos',
    agendas: 'agendas',
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Centro de notificaciones"
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[1px]"
    >
      <div className="h-full w-full max-w-md overflow-y-auto border-l border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#0D0D10]">
        <div className="flex items-center justify-between border-b border-zinc-200 pb-3 dark:border-zinc-800">
          <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-zinc-900 dark:text-zinc-50">
            <Bell className="h-4 w-4 text-zinc-400" />
            Notificaciones
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await api.markAllNotificationsRead();
                await onRefresh();
              }}
              className="inline-flex items-center gap-1 text-xs text-teal-500 hover:text-teal-400"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Marcar todas
            </button>
            <button
              type="button"
              aria-label="Cerrar notificaciones"
              onClick={onClose}
              className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mt-3 divide-y divide-zinc-200 dark:divide-zinc-800/70">
          {notifications.length === 0 ? (
            <p className="py-8 text-center text-xs text-zinc-500">
              No tienes notificaciones recientes.
            </p>
          ) : (
            notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={async () => {
                  await api.markNotificationRead(n.id);
                  await onRefresh();
                  onNavigate(targetMap[n.target_page]);
                  onClose();
                }}
                className={`block w-full py-3 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/40 px-2 rounded-lg ${
                  !n.read_at ? 'font-medium' : 'opacity-70'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-900 dark:text-zinc-100">{n.title}</span>
                  <span className="font-mono text-[10px] tabular-nums text-zinc-500">
                    {n.created_at.slice(0, 10)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{n.body}</p>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
