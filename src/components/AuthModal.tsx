import React, {useEffect, useState} from 'react';
import {Check, Copy, KeyRound, LogIn, LogOut, Mail, UserPlus, X} from 'lucide-react';
import {isSupabaseConfigured, yabiAuth} from '../services/yabiDb';
import type {EmpresaConfig, UserProfile} from '../types/yabi';
import {addDaysIso, TRIAL_DAYS} from '../utils/subscriptionTrial';

interface AuthModalProps {
  open: boolean;
  defaultEmpresa?: EmpresaConfig;
  currentUser?: UserProfile | null;
  initialMode?: 'login' | 'register';
  forceRecoveryMode?: boolean;
  onRecoveryComplete?: () => void;
  onLogout?: () => Promise<void>;
  onSaveLocalEmpresa?: (updated: EmpresaConfig) => Promise<void>;
  onEnterLocalPanel?: () => void;
  onClose: () => void;
  onSuccess: () => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

const PLAN_SUMMARIES: Record<NonNullable<EmpresaConfig['plan']>, string> = {
  Básico: 'Hasta 150 productos · 1 usuario / caja · Recibos térmicos 80mm.',
  Plata: 'Hasta 600 productos · 3 empleados · Tienda Online + Banners.',
  Pro: 'Productos ilimitados · Hasta 10 empleados · Sincronización nube + App.',
  Oro: 'Todo lo del Plan Pro · Empleados ilimitados · Multi-bodega y respaldo.',
};

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  defaultEmpresa,
  currentUser,
  initialMode = 'login',
  forceRecoveryMode = false,
  onRecoveryComplete,
  onLogout,
  onSaveLocalEmpresa,
  onEnterLocalPanel,
  onClose,
  onSuccess,
  onNotify,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [selectedPlan, setSelectedPlan] = useState<NonNullable<EmpresaConfig['plan']>>('Pro');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [storeName, setStoreName] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [needsConfirmHelp, setNeedsConfirmHelp] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [acceptedDataPolicy, setAcceptedDataPolicy] = useState(false);

  const currentOrigin =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setStoreName('');
      setNewPassword('');
      setConfirmPassword('');
      setError('');
      setInfoMsg('');
      setNeedsConfirmHelp(false);
      setAcceptedDataPolicy(false);
    }
  }, [open, initialMode, forceRecoveryMode]);

  if (!open) return null;

  const backendLabel = 'Supabase + Render';

  const handleCopyOrigin = async () => {
    if (!currentOrigin) return;
    try {
      await navigator.clipboard.writeText(currentOrigin);
      setCopiedUrl(true);
      onNotify('URL de la app copiada para Supabase', 'success');
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      onNotify('Copia la URL manualmente desde la barra', 'info');
    }
  };

  const handleResendConfirmation = async () => {
    if (!email.trim()) {
      setError('Escribe tu correo primero para reenviar el enlace de confirmación.');
      return;
    }
    setResending(true);
    setError('');
    try {
      await yabiAuth.resendConfirmation(email);
      setInfoMsg(
        'Nuevo correo de confirmación enviado. Si al abrirlo te envía a localhost, recuerda pegar la URL de esta app en Supabase → Authentication → URL Configuration.'
      );
      onNotify('Correo de confirmación reenviado', 'success');
    } catch (err: unknown) {
      const msg = (err as {message?: string})?.message || '';
      setError(msg || 'No se pudo reenviar el correo. Espera unos segundos e intenta de nuevo.');
    } finally {
      setResending(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setNeedsConfirmHelp(false);

    if (mode === 'register') {
      if (!storeName.trim() || !ownerName.trim() || !email.trim() || password.length < 6) {
        setError('Completa tienda, nombre completo, correo y una contraseña de al menos 6 caracteres.');
        return;
      }
      if (!acceptedDataPolicy) {
        setError('Debes autorizar el tratamiento de datos personales (Ley 1581 de 2012) para crear tu cuenta.');
        return;
      }
      setLoading(true);
      try {
        if (!isSupabaseConfigured) {
          if (onSaveLocalEmpresa && defaultEmpresa) {
            await onSaveLocalEmpresa({
              ...defaultEmpresa,
              nombre: storeName.trim(),
              plan: selectedPlan,
              activa: true,
              suscripcionEstado: 'prueba',
              pruebaFin: addDaysIso(TRIAL_DAYS),
            });
          }
          onNotify(
            `${storeName.trim()} activada localmente con 7 días de prueba gratis en Plan ${selectedPlan}.`,
            'info'
          );
          onClose();
          return;
        }
        const res = await yabiAuth.registerSubscriber({
          email: email.trim(),
          password,
          nombreAdmin: ownerName.trim(),
          nombreTienda: storeName.trim(),
          plan: selectedPlan,
        });
        if (res.needsEmailConfirmation) {
          setNeedsConfirmHelp(true);
          setInfoMsg(
            `Cuenta creada para ${storeName.trim()}. Revisa tu correo y confirma el enlace (recuerda tener la URL de tu app en Supabase → URL Configuration) y luego inicia sesión.`
          );
          setMode('login');
          onNotify('Revisa tu correo para confirmar tu cuenta', 'info');
        } else {
          onNotify(
            `${storeName.trim()} activada con 7 días de prueba gratis en Plan ${selectedPlan}`,
            'success'
          );
          onSuccess();
          onClose();
        }
      } catch (err: unknown) {
        const msg = (err as {message?: string})?.message || '';
        const lower = msg.toLowerCase();
        if (lower.includes('already registered') || lower.includes('user already')) {
          setError('Este correo ya está registrado. Cambia a "Iniciar sesión" e ingresa con tu contraseña.');
          setMode('login');
        } else if (lower.includes('rate limit') || lower.includes('security purposes')) {
          setError('Demasiados intentos seguidos en Supabase. Espera 60 segundos e intenta de nuevo.');
        } else {
          setError(msg || 'No fue posible completar el registro en Supabase.');
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!isSupabaseConfigured) {
      setError('Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY para iniciar sesión en la nube.');
      return;
    }
    if (!email.trim() || !password) {
      setError('Ingresa tu correo y contraseña de YA’BI Store.');
      return;
    }
    setLoading(true);
    try {
      await yabiAuth.login(email, password);
      onNotify(`Conectado a tu cuenta YA’BI Store (${backendLabel})`, 'success');
      onSuccess();
      onClose();
    } catch (err: unknown) {
      const msg = (err as {message?: string})?.message || '';
      const lower = msg.toLowerCase();
      if (lower.includes('email not confirmed')) {
        setNeedsConfirmHelp(true);
        setError(
          'Tu correo aún no aparece confirmado en Supabase. Confirma el último enlace que llegó a tu correo (o desactiva "Confirm email" en Supabase) y vuelve a intentar.'
        );
      } else if (lower.includes('invalid login credentials')) {
        setError('Credenciales incorrectas. Verifica tu correo o contraseña.');
      } else {
        setError(msg || `No se pudo iniciar sesión en ${backendLabel}. Verifica tu conexión.`);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async () => {
    if (!email.trim()) {
      setError('Escribe tu correo primero para enviar el enlace de recuperación.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await yabiAuth.resetPassword(email);
      setInfoMsg(
        'Te enviamos el enlace de recuperación a tu correo. Al abrirlo regresarás a esta app para crear tu nueva contraseña.'
      );
      onNotify('Correo de recuperación enviado', 'info');
    } catch {
      setError('No pudimos enviar el correo de recuperación.');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateRecoveredPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 6) {
      setError('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setLoading(true);
    try {
      await yabiAuth.updatePassword(newPassword);
      if (typeof window !== 'undefined' && /access_token|type=recovery/i.test(window.location.hash)) {
        window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
      }
      onNotify('Contraseña actualizada correctamente. Ya puedes operar tu cuenta.', 'success');
      onRecoveryComplete?.();
      onSuccess();
      onClose();
    } catch (err: unknown) {
      const msg = (err as {message?: string})?.message || '';
      setError(
        msg ||
          'No pudimos guardar la nueva contraseña. Solicita un nuevo enlace de recuperación e inténtalo de nuevo.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-white dark:bg-[#0B1525] border border-slate-200 dark:border-[#0D1E35] rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-[#0D1E35] gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/aistudio/image_090fd411.png"
              alt="YA'BI Store"
              className="h-10 w-auto rounded-xl border border-[#BCE3FA] bg-white px-2 py-1 object-contain shrink-0 shadow-sm brightness-[1.03] contrast-[1.02]"
            />
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                {forceRecoveryMode ? 'Crear nueva contraseña' : "Conectar cuenta YA'BI Store"}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {forceRecoveryMode
                  ? 'Recuperación segura de acceso'
                  : `Motor activo: ${backendLabel}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (forceRecoveryMode) onRecoveryComplete?.();
              onClose();
            }}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#0E1A2E]"
            aria-label="Cerrar inicio de sesión"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {forceRecoveryMode ? (
          <form onSubmit={handleUpdateRecoveredPassword} className="p-5 space-y-4">
            <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/25 text-xs text-sky-900 dark:text-sky-200">
              Verificamos tu enlace de recuperación. Escribe tu nueva contraseña para recuperar el acceso completo a tu negocio.
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-600 dark:text-red-400">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nueva contraseña (mínimo 6 caracteres)
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
                autoFocus
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Confirmar nueva contraseña
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="pt-2 flex gap-3 pb-safe">
              <button
                type="button"
                onClick={() => {
                  onRecoveryComplete?.();
                  onClose();
                }}
                className="flex-1 min-h-[46px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                <KeyRound className="w-4 h-4" />
                {loading ? 'Guardando…' : 'Guardar contraseña'}
              </button>
            </div>
          </form>
        ) : (
          <>
        {currentUser && (
          <div className="mx-5 mt-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between gap-3">
            <div className="min-w-0 text-xs">
              <p className="font-semibold text-emerald-700 dark:text-[#00E87C] truncate">
                Sesión conectada: {currentUser.email || currentUser.nombre}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Rol: <span className="font-mono">{currentUser.rol}</span> · Empresa {currentUser.empresaId}
              </p>
            </div>
            {onLogout && (
              <button
                type="button"
                onClick={async () => {
                  await onLogout();
                  setError('');
                  setInfoMsg('');
                }}
                className="shrink-0 min-h-[34px] px-3 rounded-lg border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 text-xs font-semibold flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                Cerrar sesión
              </button>
            )}
          </div>
        )}

        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-[#070E1A] border border-slate-200 dark:border-[#0D1E35]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                mode === 'login'
                  ? 'bg-white dark:bg-[#0B1525] text-sky-600 dark:text-[#00C8FF] shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                mode === 'register'
                  ? 'bg-white dark:bg-[#0B1525] text-sky-600 dark:text-[#00C8FF] shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Crear cuenta / Tienda
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-600 dark:text-red-400 space-y-2">
              <p>{error}</p>
            </div>
          )}
          {infoMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-700 dark:text-emerald-300">
              {infoMsg}
            </div>
          )}

          {needsConfirmHelp && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-300 space-y-2">
              <p className="font-semibold">
                ¿El correo te mandó a <span className="font-mono">localhost</span> o sigue pidiendo confirmar?
              </p>
              <p>
                En Supabase → <strong>Authentication → URL Configuration</strong> cambia <strong>Site URL</strong> a tu URL real (y agrégala en <strong>Redirect URLs</strong>), o en <strong>Providers → Email</strong> desactiva <em>Confirm email</em>:
              </p>
              {currentOrigin && (
                <div className="flex items-center gap-1.5 bg-slate-900/80 text-slate-100 rounded-lg px-2.5 py-1.5">
                  <span className="font-mono text-[10px] truncate flex-1">{currentOrigin}</span>
                  <button
                    type="button"
                    onClick={handleCopyOrigin}
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-600 text-white text-[10px] font-semibold"
                  >
                    {copiedUrl ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedUrl ? 'Copiada' : 'Copiar'}
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={handleResendConfirmation}
                disabled={resending}
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-sky-700 dark:text-[#00C8FF] hover:underline disabled:opacity-50"
              >
                <Mail className="w-3.5 h-3.5" />
                {resending ? 'Reenviando correo…' : 'Reenviar correo de confirmación'}
              </button>
            </div>
          )}

          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Plan de suscripción
                </label>
                <select
                  value={selectedPlan}
                  onChange={(e) =>
                    setSelectedPlan(e.target.value as NonNullable<EmpresaConfig['plan']>)
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="Básico">Básico ($49.000/mes)</option>
                  <option value="Plata">Plata ($89.000/mes)</option>
                  <option value="Pro">Pro ($149.000/mes)</option>
                  <option value="Oro">Oro ($249.000/mes)</option>
                </select>
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {PLAN_SUMMARIES[selectedPlan]}
                </p>
                <p className="mt-1 text-[11px] font-semibold text-emerald-700 dark:text-[#00E87C]">
                  Incluye 7 días de prueba gratis. Si no se confirma el pago al vencer, tu tienda se pausa sin perder tus datos.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nombre de tu tienda
                </label>
                <input
                  type="text"
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  placeholder="Ej. Mi Tienda o Comercializadora"
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nombre completo del responsable
                </label>
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Nombre completo"
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Correo electrónico
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tu@correo.com"
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Contraseña
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          {mode === 'login' && (
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={handleReset}
                className="text-xs text-slate-500 hover:text-sky-600 dark:hover:text-sky-400 flex items-center gap-1.5 min-h-[36px]"
              >
                <KeyRound className="w-3.5 h-3.5" />
                ¿Olvidaste tu contraseña?
              </button>
            </div>
          )}

          {mode === 'register' && (
            <label className="flex items-start gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptedDataPolicy}
                onChange={(e) => setAcceptedDataPolicy(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 shrink-0"
              />
              <span className="text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                Autorizo el tratamiento de mis datos personales para gestionar mi cuenta y suscripción en Digital Ya’bi · YA’BI Store conforme a la{' '}
                <strong className="text-slate-900 dark:text-white">Ley 1581 de 2012</strong>.
              </span>
            </label>
          )}

          <div className="pt-2 flex gap-3 pb-safe">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[46px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cerrar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 min-h-[46px] px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              {mode === 'register' ? <UserPlus className="w-4 h-4" /> : <LogIn className="w-4 h-4" />}
              {loading
                ? 'Verificando…'
                : mode === 'register'
                ? `Iniciar 7 días gratis (${selectedPlan})`
                : 'Iniciar sesión'}
            </button>
          </div>
          {!isSupabaseConfigured && onEnterLocalPanel && (
            <button
              type="button"
              onClick={onEnterLocalPanel}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50 dark:bg-[#070E1A] text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-[#00C8FF]"
            >
              Entrar al panel en modo local (sin Supabase)
            </button>
          )}
        </form>
          </>
        )}
      </div>
    </div>
  );
};
