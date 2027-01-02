import React, {useEffect, useMemo, useState} from 'react';
import {Edit3, Plus, Search, Trash2, X} from 'lucide-react';
import type {Customer, Supplier} from '../types/yabi';
import {formatCOP, genId} from '../utils/format';

interface CustomersViewProps {
  defaultSegment?: 'customers' | 'suppliers';
  customers: Customer[];
  suppliers: Supplier[];
  onSaveCustomer: (customer: Customer) => Promise<void>;
  onSaveSupplier: (supplier: Supplier) => Promise<void>;
  onDeleteCustomer?: (customerId: string) => Promise<void>;
  onDeleteSupplier?: (supplierId: string) => Promise<void>;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  defaultSegment = 'customers',
  customers,
  suppliers,
  onSaveCustomer,
  onSaveSupplier,
  onDeleteCustomer,
  onDeleteSupplier,
}) => {
  const [segment, setSegment] = useState<'customers' | 'suppliers'>(defaultSegment);

  useEffect(() => {
    setSegment(defaultSegment);
  }, [defaultSegment]);

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [cNombre, setCNombre] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cTel, setCTel] = useState('');
  const [cCiudad, setCCiudad] = useState('Medellín');
  const [cDir, setCDir] = useState('');

  const [sEmpresa, setSEmpresa] = useState('');
  const [sNit, setSNit] = useState('');
  const [sContacto, setSContacto] = useState('');
  const [sTel, setSTel] = useState('');
  const [sDir, setSDir] = useState('');
  const [sCat, setSCat] = useState('Ropa');

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.nombre.toLowerCase().includes(q) ||
        c.ciudad.toLowerCase().includes(q) ||
        c.tel.includes(q)
    );
  }, [customers, search]);

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter(
      (s) =>
        s.empresa.toLowerCase().includes(q) ||
        s.nit.includes(q) ||
        s.contacto.toLowerCase().includes(q) ||
        (s.dir || '').toLowerCase().includes(q)
    );
  }, [suppliers, search]);

  const openCreateModal = () => {
    setEditingCustomer(null);
    setEditingSupplier(null);
    setCNombre('');
    setCEmail('');
    setCTel('');
    setCCiudad('Medellín');
    setCDir('');
    setSEmpresa('');
    setSNit('');
    setSContacto('');
    setSTel('');
    setSDir('');
    setSCat('Ropa');
    setModalOpen(true);
  };

  const openEditCustomer = (c: Customer) => {
    setEditingCustomer(c);
    setEditingSupplier(null);
    setCNombre(c.nombre);
    setCEmail(c.email);
    setCTel(c.tel);
    setCCiudad(c.ciudad);
    setCDir(c.dir);
    setModalOpen(true);
  };

  const openEditSupplier = (s: Supplier) => {
    setEditingSupplier(s);
    setEditingCustomer(null);
    setSEmpresa(s.empresa);
    setSNit(s.nit);
    setSContacto(s.contacto);
    setSTel(s.tel);
    setSDir(s.dir || '');
    setSCat(s.cat);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (segment === 'customers') {
      if (!cNombre.trim()) return;
      await onSaveCustomer({
        id: editingCustomer ? editingCustomer.id : genId('C'),
        nombre: cNombre.trim(),
        email: cEmail.trim() || 'sin-correo@cliente.co',
        tel: cTel.trim() || '—',
        ciudad: cCiudad.trim() || 'Colombia',
        dir: cDir.trim() || '—',
        estado: editingCustomer ? editingCustomer.estado : 'Activo',
      });
    } else {
      if (!sEmpresa.trim()) return;
      await onSaveSupplier({
        id: editingSupplier ? editingSupplier.id : genId('PR'),
        empresa: sEmpresa.trim(),
        nit: sNit.trim() || '900.000.000-0',
        contacto: sContacto.trim() || 'Asesor comercial',
        email: editingSupplier ? editingSupplier.email : 'compras@proveedor.co',
        tel: sTel.trim() || '—',
        dir: sDir.trim() || undefined,
        cat: sCat,
        plazo: editingSupplier ? editingSupplier.plazo : '30 días',
        saldo: editingSupplier ? editingSupplier.saldo : 0,
        estado: editingSupplier ? editingSupplier.estado : 'Activo',
      });
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-5 pb-24 lg:pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center p-1 bg-[#F3ECE1] border border-[#DFD4C3] rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setSegment('customers')}
            className={`min-h-[38px] px-4 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              segment === 'customers'
                ? 'bg-[#233345] text-[#FBF8F3] shadow-xs font-semibold'
                : 'text-[#556577] hover:text-[#233345]'
            }`}
          >
            Clientes ({customers.length})
          </button>
          <button
            type="button"
            onClick={() => setSegment('suppliers')}
            className={`min-h-[38px] px-4 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              segment === 'suppliers'
                ? 'bg-[#233345] text-[#FBF8F3] shadow-xs font-semibold'
                : 'text-[#556577] hover:text-[#233345]'
            }`}
          >
            Proveedores ({suppliers.length})
          </button>
        </div>

        <div className="flex items-center gap-2.5 flex-1 sm:max-w-md justify-end">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#556577] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={segment === 'customers' ? 'Buscar cliente…' : 'Buscar proveedor o NIT…'}
              className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8] focus:ring-2 focus:ring-[#E7EEF6]"
            />
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[44px] px-4 rounded-xl bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Agregar
          </button>
        </div>
      </div>

      {segment === 'customers' ? (
        <div className="bg-[#F7F3EC] border border-[#DFD4C3] rounded-2xl overflow-hidden shadow-xs">
          <div className="divide-y divide-[#DFD4C3]/75">
            {filteredCustomers.length === 0 ? (
              <p className="py-12 text-center text-sm text-[#556577]">
                No se encontraron clientes.
              </p>
            ) : (
              filteredCustomers.map((c) => (
                <div
                  key={c.id}
                  className="p-4 flex items-center justify-between gap-3 hover:bg-[#F3ECE1]/55 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#233345] truncate">
                      {c.nombre}
                    </p>
                    <p className="text-xs text-[#556577] truncate mt-0.5">
                      {c.ciudad} · {c.dir}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-xs text-[#233345] font-mono tabular-nums text-right hidden sm:block">
                      <p>{c.tel}</p>
                      <p className="text-[#556577] font-sans">{c.email}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditCustomer(c)}
                      aria-label={`Editar ${c.nombre}`}
                      className="min-h-[38px] min-w-[38px] rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] flex items-center justify-center text-[#556577] hover:text-[#233345] hover:border-[#8AA1B8]"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    {onDeleteCustomer &&
                      (confirmDeleteId === `c:${c.id}` ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={deletingId === `c:${c.id}`}
                            onClick={async () => {
                              setDeletingId(`c:${c.id}`);
                              try {
                                await onDeleteCustomer(c.id);
                                setConfirmDeleteId(null);
                              } finally {
                                setDeletingId(null);
                              }
                            }}
                            className="min-h-[38px] px-2.5 rounded-lg bg-[#BA1A1A] text-[#FBF8F3] text-xs font-bold"
                          >
                            {deletingId === `c:${c.id}` ? '…' : 'Borrar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[38px] px-2 rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] text-xs text-[#556577]"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(`c:${c.id}`)}
                          aria-label={`Eliminar ${c.nombre}`}
                          className="min-h-[38px] min-w-[38px] rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] flex items-center justify-center text-[#556577] hover:text-[#BA1A1A] hover:border-[#BA1A1A]/40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="bg-[#F7F3EC] border border-[#DFD4C3] rounded-2xl overflow-hidden shadow-xs">
          <div className="divide-y divide-[#DFD4C3]/75">
            {filteredSuppliers.length === 0 ? (
              <p className="py-12 text-center text-sm text-[#556577]">
                No se encontraron proveedores.
              </p>
            ) : (
              filteredSuppliers.map((s) => (
                <div
                  key={s.id}
                  className="p-4 flex items-center justify-between gap-3 hover:bg-[#F3ECE1]/55 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#233345] truncate">
                      {s.empresa}
                    </p>
                    <p className="text-xs text-[#556577] mt-0.5">
                      <span className="font-mono">{s.nit}</span> · {s.contacto} · {s.cat}
                      {s.dir ? ` · ${s.dir}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-xs font-mono tabular-nums text-right hidden sm:block">
                      <p className="text-[#233345] font-semibold">
                        Saldo {formatCOP(s.saldo)}
                      </p>
                      <p className="text-[#556577] font-sans">Plazo {s.plazo} · {s.tel}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditSupplier(s)}
                      aria-label={`Editar ${s.empresa}`}
                      className="min-h-[38px] min-w-[38px] rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] flex items-center justify-center text-[#556577] hover:text-[#233345] hover:border-[#8AA1B8]"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    {onDeleteSupplier &&
                      (confirmDeleteId === `s:${s.id}` ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={deletingId === `s:${s.id}`}
                            onClick={async () => {
                              setDeletingId(`s:${s.id}`);
                              try {
                                await onDeleteSupplier(s.id);
                                setConfirmDeleteId(null);
                              } finally {
                                setDeletingId(null);
                              }
                            }}
                            className="min-h-[38px] px-2.5 rounded-lg bg-[#BA1A1A] text-[#FBF8F3] text-xs font-bold"
                          >
                            {deletingId === `s:${s.id}` ? '…' : 'Borrar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[38px] px-2 rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] text-xs text-[#556577]"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(`s:${s.id}`)}
                          aria-label={`Eliminar ${s.empresa}`}
                          className="min-h-[38px] min-w-[38px] rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] flex items-center justify-center text-[#556577] hover:text-[#BA1A1A] hover:border-[#BA1A1A]/40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#233345]/45 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-[#FBF8F3] border border-[#DFD4C3] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#DFD4C3] bg-[#F3ECE1]/60 flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#233345]">
                {segment === 'customers'
                  ? editingCustomer
                    ? 'Editar cliente'
                    : 'Nuevo cliente'
                  : editingSupplier
                  ? 'Editar proveedor'
                  : 'Nuevo proveedor'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#556577] hover:text-[#233345]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-3 pb-safe">
              {segment === 'customers' ? (
                <>
                  <input
                    required
                    value={cNombre}
                    onChange={(e) => setCNombre(e.target.value)}
                    placeholder="Nombre completo"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                  />
                  <input
                    value={cTel}
                    onChange={(e) => setCTel(e.target.value)}
                    placeholder="Teléfono / WhatsApp"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                  />
                  <input
                    type="email"
                    value={cEmail}
                    onChange={(e) => setCEmail(e.target.value)}
                    placeholder="Correo electrónico"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      value={cCiudad}
                      onChange={(e) => setCCiudad(e.target.value)}
                      placeholder="Ciudad"
                      className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                    />
                    <input
                      value={cDir}
                      onChange={(e) => setCDir(e.target.value)}
                      placeholder="Dirección"
                      className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                    />
                  </div>
                </>
              ) : (
                <>
                  <input
                    required
                    value={sEmpresa}
                    onChange={(e) => setSEmpresa(e.target.value)}
                    placeholder="Razón social / Empresa"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      value={sNit}
                      onChange={(e) => setSNit(e.target.value)}
                      placeholder="NIT"
                      className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] font-mono placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                    />
                    <input
                      value={sCat}
                      onChange={(e) => setSCat(e.target.value)}
                      placeholder="Categoría"
                      className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                    />
                  </div>
                  <input
                    value={sContacto}
                    onChange={(e) => setSContacto(e.target.value)}
                    placeholder="Nombre de contacto"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                  />
                  <input
                    value={sTel}
                    onChange={(e) => setSTel(e.target.value)}
                    placeholder="Teléfono"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                  />
                  <input
                    value={sDir}
                    onChange={(e) => setSDir(e.target.value)}
                    placeholder="Dirección"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                  />
                </>
              )}

              <button
                type="submit"
                className="w-full min-h-[46px] rounded-xl bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-sm font-bold mt-2 transition-colors"
              >
                Guardar registro
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
