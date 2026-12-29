import { useState } from 'react';
import { LogIn, Moon, ShieldCheck, Sun } from 'lucide-react';
import type { UserProfile } from '../domain/types';
import { UNIQUE_ADMIN_EMAIL } from '../domain/rules';
import { api } from '../lib/api';
import { logOut, signInWithGoogle } from '../lib/firebase';

interface LoginViewProps {
  onAuthenticated: (profile: UserProfile) => void;
  externalError?: string | null;
  isDark: boolean;
  onToggleTheme: (dark: boolean) => void;
  accentColor: string;
}

export function LoginView({
  onAuthenticated,
  externalError,
  isDark,
  onToggleTheme,
  accentColor,
}: LoginViewProps) {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleGoogleLogin() {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
      const res = await api.getMe();
      onAuthenticated(res.profile);
    } catch (err) {
      await logOut().catch(() => {});
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo completar el inicio de sesión con Google.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  const displayError = errorMsg || externalError;

  return (
    <div className="flex min-h-screen flex-col justify-between bg-zinc-50 px-4 py-8 text-zinc-900 dark:bg-[#09090B] dark:text-[#FAFAFA]">
      <div className="mx-auto flex w-full max-w-md items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-8 w-8 items-center justify-center rounded-lg text-sm font-bold text-white"
            style={{ backgroundColor: accentColor }}
          >
            S
          </span>
          <span className="font-display text-base font-semibold tracking-tight">
            SIGIT · Colegio Chile Norte
          </span>
        </div>

        <button
          type="button"
          aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
          onClick={() => onToggleTheme(!isDark)}
          className="rounded-lg border border-zinc-200 bg-white p-2 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>

      <main className="mx-auto my-8 w-full max-w-md">
        <div className="rounded-xl border border-zinc-200 bg-white p-7 dark:border-zinc-800/90 dark:bg-[#111114] space-y-5">
          <div className="space-y-2">
            <h1 className="font-display text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              Acceso institucional SIGIT
            </h1>
            <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              Inicia sesión con tu cuenta de Google autorizada del Colegio Chile Norte para
              acceder a soporte TI, pedidos de Enlaces y Agenda Única.
            </p>
          </div>

          <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3.5 text-xs dark:border-zinc-800 dark:bg-[#16161B] space-y-1.5">
            <div className="flex items-center gap-2 font-medium text-zinc-800 dark:text-zinc-200">
              <ShieldCheck className="h-4 w-4 shrink-0" style={{ color: accentColor }} />
              Control de acceso institucional
            </div>
            <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
              Solo los correos habilitados por el administrador único{' '}
              <span className="font-mono text-zinc-700 dark:text-zinc-300">
                {UNIQUE_ADMIN_EMAIL}
              </span>{' '}
              pueden ingresar a la plataforma.
            </p>
          </div>

          {displayError && (
            <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-500 dark:text-rose-400">
              {displayError}
            </p>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={handleGoogleLogin}
            style={{ backgroundColor: accentColor }}
            className="inline-flex w-full items-center justify-center gap-2.5 rounded-lg px-4 py-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <LogIn className="h-4 w-4" />
            {submitting ? 'Verificando cuenta Google...' : 'Continuar con Google'}
          </button>

          <p className="border-t border-zinc-200 pt-4 text-[11px] leading-relaxed text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            Al ingresar, tus tickets, pedidos de equipo y reservas de bloques quedan vinculados a
            tu correo institucional.
          </p>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-md text-center text-[11px] text-zinc-500">
        Colegio Chile Norte · Soporte TI, Inventario Enlaces y Agenda Única
      </footer>
    </div>
  );
}
