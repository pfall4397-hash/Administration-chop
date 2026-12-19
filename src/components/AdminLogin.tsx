import React, { useState } from 'react';
import { Lock, LogOut, Mail, Moon, ShieldAlert, Sun } from 'lucide-react';
import { useAdmin } from '../context/AdminContext';
import { FIREBASE_CONFIG_META } from '../firebase';

export function ChopLogoMark({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      <rect width="36" height="36" rx="9" fill="#059669" />
      <path d="M11 14.5C11 12.0147 13.0147 10 15.5 10H20.5C22.9853 10 25 12.0147 25 14.5" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M9.5 15.5H26.5L25.2 24.4C24.98 25.89 23.7 27 22.19 27H13.81C12.3 27 11.02 25.89 10.8 24.4L9.5 15.5Z" stroke="white" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M15 20.5L17.2 22.7L21.5 18.2" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function AdminLogin() {
  const {
    theme,
    toggleTheme,
    authLoading,
    firebaseUser,
    authError,
    accessDeniedReason,
    signInWithGoogle,
    signInWithEmail,
    resendVerificationEmail,
    logout,
  } = useAdmin();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedHost, setCopiedHost] = useState(false);

  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const isUnauthorizedDomain = Boolean(authError && authError.includes('Domaines autorisés'));

  const handleCopyHost = async () => {
    if (!currentHost) return;
    try {
      await navigator.clipboard.writeText(currentHost);
      setCopiedHost(true);
      window.setTimeout(() => setCopiedHost(false), 2000);
    } catch {
      // ignore clipboard errors inside restricted iframes
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setSubmitting(true);
    try {
      await signInWithEmail(email, password);
    } catch {
      // handled in context
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
        <div className="flex items-center gap-2.5">
          <ChopLogoMark className="w-7 h-7" />
          <span className="font-display text-sm font-semibold tracking-tight whitespace-nowrap">
            CHOP CONNECT ADMIN
          </span>
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Changer de thème"
          className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          {accessDeniedReason === 'unverified_email' ? (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-7">
              <div className="w-10 h-10 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 flex items-center justify-center mb-4">
                <Mail className="w-5 h-5" />
              </div>
              <h1 className="text-xl font-semibold tracking-tight">Adresse e-mail non vérifiée</h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Le compte <span className="font-medium text-slate-900 dark:text-slate-100">{firebaseUser?.email}</span> doit être vérifié avant d’accéder au panneau d’administration.
              </p>
              <div className="mt-6 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={resendVerificationEmail}
                  className="w-full py-2.5 px-4 text-sm font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer transition-colors"
                >
                  Renvoyer l’e-mail de vérification
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="w-full py-2.5 px-4 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer flex items-center justify-center gap-2 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  Se déconnecter
                </button>
              </div>
            </div>
          ) : accessDeniedReason === 'not_admin' ? (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-7">
              <div className="w-10 h-10 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 flex items-center justify-center mb-4">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <h1 className="text-xl font-semibold tracking-tight">Accès administrateur refusé</h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Le compte <span className="font-medium text-slate-900 dark:text-slate-100">{firebaseUser?.email}</span> n’est pas inscrit dans le registre des administrateurs autorisés de CHOP CONNECT.
              </p>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Contactez le super-administrateur pour obtenir une habilitation. Les comptes client, commerçant et livreur ne peuvent pas accéder à cette console.
              </p>
              <button
                type="button"
                onClick={logout}
                className="mt-6 w-full py-2.5 px-4 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer flex items-center justify-center gap-2 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Changer de compte
              </button>
            </div>
          ) : (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-7">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mb-4">
                <Lock className="w-5 h-5" />
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-balance">
                Connexion administrateur
              </h1>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Accès réservé à l’équipe autorisée de CHOP CONNECT. Authentification sécurisée via Firebase.
              </p>

              {authError && (
                <div className="mt-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 space-y-2">
                  <p>{authError}</p>
                  {isUnauthorizedDomain && currentHost && (
                    <div className="pt-2 border-t border-rose-200/70 dark:border-rose-800/70 space-y-2">
                      <div className="flex items-center justify-between gap-2 bg-white/80 dark:bg-slate-900/60 px-2.5 py-1.5 rounded border border-rose-200 dark:border-rose-900">
                        <code className="text-[11px] truncate text-slate-800 dark:text-slate-200">{currentHost}</code>
                        <button
                          type="button"
                          onClick={handleCopyHost}
                          className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {copiedHost ? 'Copié' : 'Copier'}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        En attendant l’ajout de ce domaine dans la console Firebase, vous pouvez vous connecter ci-dessous par <span className="font-medium">e-mail et mot de passe</span>.
                      </p>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={authLoading || submitting}
                onClick={signInWithGoogle}
                className="mt-5 w-full h-11 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 transition-colors"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="currentColor" d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.24-.92 2.29-1.97 2.99v2.48h3.18c1.86-1.71 2.94-4.24 2.94-7.25 0-.69-.06-1.36-.18-2.01z" opacity="0.9" />
                  <path fill="currentColor" d="M12.17 21.5c2.66 0 4.89-.88 6.52-2.38l-3.18-2.48c-.88.59-2.01.94-3.34.94-2.57 0-4.74-1.73-5.52-4.06H3.38v2.56C5.01 19.31 8.33 21.5 12.17 21.5z" />
                  <path fill="currentColor" d="M6.65 13.52a5.73 5.73 0 0 1 0-3.64V7.32H3.38a9.5 9.5 0 0 0 0 8.76l3.27-2.56z" opacity="0.85" />
                  <path fill="currentColor" d="M12.17 5.82c1.45 0 2.75.5 3.77 1.47l2.83-2.83C17.06 2.86 14.83 1.9 12.17 1.9c-3.84 0-7.16 2.19-8.79 5.42l3.27 2.56c.78-2.33 2.95-4.06 5.52-4.06z" />
                </svg>
                {authLoading ? 'Vérification…' : 'Continuer avec Google'}
              </button>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span className="text-xs text-slate-400">ou par e-mail</span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>

              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div>
                  <label htmlFor="admin-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Adresse e-mail administrateur
                  </label>
                  <input
                    id="admin-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nom@domaine.com"
                    className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="admin-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Mot de passe
                  </label>
                  <input
                    id="admin-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authLoading || submitting}
                  className="w-full h-10 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white text-sm font-medium cursor-pointer disabled:opacity-60 transition-colors"
                >
                  {submitting ? 'Connexion…' : 'Se connecter'}
                </button>
              </form>

              <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                <div>Projet Firebase : <span className="font-mono">{FIREBASE_CONFIG_META.projectId}</span></div>
                <div>Stockage média : <span className="font-mono">Supabase · {FIREBASE_CONFIG_META.supabaseProjectRef}</span></div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
