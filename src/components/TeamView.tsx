import React, {useEffect, useState} from 'react';
import {Edit3, Eye, EyeOff, Plus, Save, ShieldCheck, Trash2, UserPlus, X} from 'lucide-react';
import {warmUpBackendCloud} from '../services/yabiDb';
import type {UserProfile} from '../types/yabi';

interface TeamViewProps {
  employees: UserProfile[];
  activeEmpresaId?: string;
  activeEmpresaNombre?: string;
  isSuperAdmin?: boolean;
  currentUserUid?: string;
  isCloudConnected: boolean;
  unlinkedAccount?: boolean;
  onClaimOwner?: () => Promise<void>;
  onCreateEmployee: (payload: {
    nombre: string;
    email: string;
    pass: string;
    rol: 'admin' | 'vendedor' | 'bodega';
  }) => Promise<void>;
  onUpdateEmployee: (payload: {
    uid: string;
    nombre: string;
    email: string;
    rol: UserProfile['rol'];
    pass?: string;
  }) => Promise<void>;
  onDeleteEmployee: (uid: string) => Promise<void>;
}

const ROLE_LABELS: Record<UserProfile['rol'], string> = {
  superadmin: 'Super Admin · Acceso total plataforma',
  admin: 'Administrador · Ventas, inventario, compras y equipo',
  vendedor: 'Vendedor · Caja POS, clientes y tienda',
  bodega: 'Bodega · Inventario, compras y recepción',
};

export const TeamView: React.FC<TeamViewProps> = ({
  employees,
  activeEmpresaId,
  activeEmpresaNombre,
  isSuperAdmin,
  currentUserUid,
  isCloudConnected,
  unlinkedAccount = false,
  onClaimOwner,
  onCreateEmployee,
  onUpdateEmployee,
  onDeleteEmployee,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<UserProfile | null>(null);
  const [showAllEmpresas, setShowAllEmpresas] = useState(false);
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [rol, setRol] = useState<UserProfile['rol']>('vendedor');
  const [submitting, setSubmitting] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (isCloudConnected) {
      warmUpBackendCloud();
    }
  }, [isCloudConnected]);

  const visibleEmployees =
    activeEmpresaId && !showAllEmpresas
      ? employees.filter(
          (emp) => emp.empresaId === activeEmpresaId || emp.rol === 'superadmin'
        )
      : employees;

  const openCreateModal = () => {
    setEditingEmployee(null);
    setNombre('');
    setEmail('');
    setPass('');
    setShowPass(false);
    setRol('vendedor');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (emp: UserProfile) => {
    setEditingEmployee(emp);
    setNombre(emp.nombre || '');
    setEmail(emp.email || '');
    setPass('');
    setShowPass(false);
    setRol(emp.rol);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!nombre.trim()) {
      setFormError('Ingresa el nombre completo del empleado.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setFormError('Ingresa un correo electrónico válido.');
      return;
    }
    if (!editingEmployee && pass.length < 6) {
      setFormError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (editingEmployee && pass.length > 0 && pass.length < 6) {
      setFormError('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }
    setSubmitting(true);
    try {
      if (editingEmployee) {
        await onUpdateEmployee({
          uid: editingEmployee.uid,
          nombre: nombre.trim(),
          email: email.trim(),
          rol,
          ...(pass.length > 0 ? {pass} : {}),
        });
      } else {
        await onCreateEmployee({
          nombre: nombre.trim(),
          email: email.trim(),
          pass,
          rol: rol === 'superadmin' ? 'admin' : rol,
        });
      }
      setEditingEmployee(null);
      setNombre('');
      setEmail('');
      setPass('');
      setRol('vendedor');
      setFormError(null);
      setModalOpen(false);
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : 'No se pudo guardar el empleado. Intenta de nuevo.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 pb-24 lg:pb-8 max-w-4xl">
      <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Equipo y accesos ({visibleEmployees.length})
            {activeEmpresaNombre ? ` · ${activeEmpresaNombre}` : ''}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isCloudConnected
              ? 'Conectado a Supabase · Creación directa de cuentas de equipo sin límite de correos.'
              : 'Operando en almacenamiento local. Inicia sesión como administrador para crear y gestionar cuentas en Supabase.'}
          </p>
          {isSuperAdmin && employees.length > visibleEmployees.length && (
            <button
              type="button"
              onClick={() => setShowAllEmpresas((v) => !v)}
              className="mt-2 text-xs font-semibold text-sky-600 dark:text-[#00C8FF] hover:underline"
            >
              {showAllEmpresas
                ? `Ver solo equipo de ${activeEmpresaId}`
                : `Ver equipo de todas las empresas (${employees.length})`}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="min-h-[44px] px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold flex items-center justify-center gap-2 shrink-0 whitespace-nowrap"
        >
          <UserPlus className="w-4 h-4" />
          Nuevo empleado
        </button>
      </div>

      {unlinkedAccount && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-amber-800 dark:text-amber-200 space-y-1">
            <p className="font-bold">Tu cuenta aún no está vinculada como administrador en Supabase</p>
            <p>
              Para poder crear empleados en la nube, primero ejecuta el SQL de{' '}
              <strong>Configuración → Copiar Solo Tablas (20 KB)</strong> y vincula tu cuenta principal.
            </p>
          </div>
          {onClaimOwner && (
            <button
              type="button"
              disabled={claiming}
              onClick={async () => {
                setClaiming(true);
                try {
                  await onClaimOwner();
                } finally {
                  setClaiming(false);
                }
              }}
              className="min-h-[40px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-[#050A14] text-xs font-bold shrink-0 whitespace-nowrap"
            >
              {claiming ? 'Activando…' : 'Activar cuenta ahora'}
            </button>
          )}
        </div>
      )}

      {/* Team List */}
      <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl overflow-hidden">
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {visibleEmployees.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">
              No hay cuentas de equipo asignadas a {activeEmpresaNombre || 'esta empresa'}.
            </p>
          ) : (
            visibleEmployees.map((emp) => {
              const isSelf = emp.uid === currentUserUid;
              return (
                <div
                  key={emp.uid}
                  className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50/60 dark:hover:bg-[#0E1A2E]/40"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {emp.nombre}
                      </p>
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#070E1A] border border-slate-200 dark:border-[#0D1E35] font-mono text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                        {emp.empresaId}
                      </span>
                      {isSelf && (
                        <span className="text-[11px] font-medium text-sky-600 dark:text-sky-400">
                          (Tú)
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {emp.email} · {ROLE_LABELS[emp.rol] || emp.rol}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {(isSelf || emp.rol !== 'superadmin') && (
                      <button
                        type="button"
                        onClick={() => openEditModal(emp)}
                        className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:text-sky-600 dark:hover:text-[#00C8FF] hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                        aria-label={`Editar cuenta de ${emp.nombre}`}
                        title="Editar empleado"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    )}

                    {!isSelf && emp.rol !== 'superadmin' && (
                      <button
                        type="button"
                        onClick={() => onDeleteEmployee(emp.uid)}
                        className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-400 hover:text-red-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                        aria-label={`Eliminar cuenta de ${emp.nombre}`}
                        title="Eliminar empleado"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Role Summary */}
      <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl p-5 space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
          <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          Permisos por rol en YA&apos;BI Store
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-600 dark:text-slate-400 pt-1">
          <div className="p-3 rounded-xl bg-slate-50/65 dark:bg-[#070E1A]/45 border border-slate-200/80 dark:border-[#0D1E35]">
            <p className="font-semibold text-slate-900 dark:text-white">Administrador</p>
            <p className="mt-1">Control total de POS, inventario, compras, reportes y equipo.</p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50/65 dark:bg-[#070E1A]/45 border border-slate-200/80 dark:border-[#0D1E35]">
            <p className="font-semibold text-slate-900 dark:text-white">Vendedor</p>
            <p className="mt-1">Opera caja POS, consulta catálogo y atiende clientes.</p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50/65 dark:bg-[#070E1A]/45 border border-slate-200/80 dark:border-[#0D1E35]">
            <p className="font-semibold text-slate-900 dark:text-white">Bodega</p>
            <p className="mt-1">Gestiona existencias, recepciones de compra y conteos.</p>
          </div>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white dark:bg-[#0B1525] border border-slate-200 dark:border-[#0D1E35] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {editingEmployee ? 'Editar empleado' : 'Crear cuenta de empleado'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingEmployee(null);
                  setModalOpen(false);
                }}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-3.5 pb-safe">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-400 leading-relaxed">
                  {formError}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nombre completo
                </label>
                <input
                  required
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Ej. María Fernanda Ortiz"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Correo de acceso
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="vendedor@tunegocio.co"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {editingEmployee ? 'Nueva contraseña (opcional)' : 'Contraseña (mín. 6)'}
                  </label>
                  <div className="relative">
                    <input
                      required={!editingEmployee}
                      minLength={editingEmployee ? undefined : 6}
                      type={showPass ? 'text' : 'password'}
                      value={pass}
                      onChange={(e) => setPass(e.target.value)}
                      placeholder={editingEmployee ? 'Dejar igual' : '••••••'}
                      className="w-full h-11 pl-3.5 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      aria-label={showPass ? 'Ocultar contraseña' : 'Ver contraseña'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Rol
                  </label>
                  <select
                    disabled={Boolean(
                      editingEmployee &&
                        (editingEmployee.uid === currentUserUid || editingEmployee.rol === 'superadmin')
                    )}
                    value={rol}
                    onChange={(e) => setRol(e.target.value as UserProfile['rol'])}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 disabled:opacity-60 text-sm text-slate-900 dark:text-white"
                  >
                    {editingEmployee?.rol === 'superadmin' && (
                      <option value="superadmin">Super Admin</option>
                    )}
                    <option value="vendedor">Vendedor (POS)</option>
                    <option value="bodega">Bodega (Stock)</option>
                    <option value="admin">Administrador</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                {editingEmployee ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                {editingEmployee
                  ? submitting
                    ? 'Guardando cambios…'
                    : 'Guardar cambios'
                  : submitting
                  ? 'Creando usuario…'
                  : 'Crear cuenta'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
