import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Maximize2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  COMMON_VEHICLE_TYPES,
  DRIVER_STATUS_OPTIONS,
  type DriverDraft,
  type DriverRecord,
  type DriverStatus,
  STATUS_MAP,
  todayISODate,
  VALIDATION_LIMITS,
} from '../types/driver';
import {
  addDriver,
  batchAddDrivers,
  batchDeleteDrivers,
  batchUpdateDriverStatus,
  deleteDriverRow,
  UnauthorizedError,
  updateDriverRow,
} from '../services/driversService';
import { exportDriversToExcel } from '../utils/excelExport';
import { DriverFormModal } from './DriverFormModal';
import { ImportBatchModal } from './ImportBatchModal';

interface SpreadsheetViewProps {
  token: string;
  drivers: DriverRecord[];
  isLoading: boolean;
  isImportModalOpen: boolean;
  onOpenImportModal: () => void;
  onCloseImportModal: () => void;
  onDriversChange: (updater: (prev: DriverRecord[]) => DriverRecord[]) => void;
  onSessionExpired: () => void;
  onLockSession: () => void;
  externalExportTrigger: number;
}

type FilterStatus = 'todos' | DriverStatus;
type SortOption = 'data_asc' | 'data_desc' | 'nome_asc' | 'status';

interface EditableCellProps {
  value: string;
  placeholder?: string;
  maxLength: number;
  mono?: boolean;
  uppercase?: boolean;
  listId?: string;
  type?: 'text' | 'date';
  ariaLabel: string;
  onCommit: (nextValue: string) => Promise<void>;
}

function EditableCell({
  value,
  placeholder = '—',
  maxLength,
  mono = false,
  uppercase = false,
  listId,
  type = 'text',
  ariaLabel,
  onCommit,
}: EditableCellProps) {
  const [draft, setDraft] = useState(value);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  async function commitIfChanged() {
    const normalizedNext = uppercase ? draft.trim().toUpperCase() : draft.trim();
    const normalizedCurrent = uppercase ? value.trim().toUpperCase() : value.trim();
    if (normalizedNext === normalizedCurrent) {
      setDraft(value);
      return;
    }
    setIsSaving(true);
    try {
      await onCommit(normalizedNext);
    } catch {
      setDraft(value);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <input
      type={type}
      list={listId}
      value={draft}
      maxLength={maxLength}
      aria-label={ariaLabel}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commitIfChanged}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(value);
          e.currentTarget.blur();
        }
      }}
      className={`w-full h-9 px-2.5 text-sm bg-transparent border border-transparent rounded-md hover:border-slate-300 focus:bg-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 transition-colors truncate ${
        mono ? 'font-mono tabular-nums text-[13px]' : 'text-slate-900'
      } ${uppercase ? 'uppercase' : ''} ${isSaving ? 'opacity-60' : ''}`}
    />
  );
}

export function SpreadsheetView({
  token,
  drivers,
  isLoading,
  isImportModalOpen,
  onOpenImportModal,
  onCloseImportModal,
  onDriversChange,
  onSessionExpired,
  onLockSession,
  externalExportTrigger,
}: SpreadsheetViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('todos');
  const [sortBy, setSortBy] = useState<SortOption>('data_asc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkStatusTarget, setBulkStatusTarget] = useState<DriverStatus>('aprovado');

  // Add/Edit driver modal state
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<DriverRecord | null>(null);

  // Expanded note modal state
  const [expandedNoteDriver, setExpandedNoteDriver] = useState<DriverRecord | null>(null);
  const [expandedNoteDraft, setExpandedNoteDraft] = useState('');

  // Quick-add row state
  const [newName, setNewName] = useState('');
  const [newVehicleType, setNewVehicleType] = useState('');
  const [newPlate, setNewPlate] = useState('');
  const [newDate, setNewDate] = useState(todayISODate());
  const [newStatus, setNewStatus] = useState<DriverStatus>('enviado');
  const [newNotes, setNewNotes] = useState('');
  const [isAdding, setIsAdding] = useState(false);

  // Inline feedback banner
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);

  function showFeedback(type: 'success' | 'error', message: string) {
    setFeedback({ type, message });
  }

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 4000);
    return () => clearTimeout(timer);
  }, [feedback]);

  const statusCounts = useMemo(() => {
    const counts: Record<DriverStatus, number> = {
      enviado: 0,
      em_analise: 0,
      pendente_doc: 0,
      aprovado: 0,
      recusado: 0,
    };
    for (const d of drivers) {
      if (counts[d.status] !== undefined) {
        counts[d.status] += 1;
      }
    }
    return counts;
  }, [drivers]);

  const filteredDrivers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = drivers.filter((d) => {
      if (statusFilter !== 'todos' && d.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.vehicleType.toLowerCase().includes(q) ||
        d.plate.toLowerCase().includes(q) ||
        d.notes.toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    if (sortBy === 'data_asc') {
      sorted.sort((a, b) => {
        const dateCmp = a.submittedDate.localeCompare(b.submittedDate);
        return dateCmp !== 0 ? dateCmp : a.createdAt - b.createdAt;
      });
    } else if (sortBy === 'data_desc') {
      sorted.sort((a, b) => {
        const dateCmp = b.submittedDate.localeCompare(a.submittedDate);
        return dateCmp !== 0 ? dateCmp : b.createdAt - a.createdAt;
      });
    } else if (sortBy === 'nome_asc') {
      sorted.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    } else if (sortBy === 'status') {
      sorted.sort((a, b) => {
        const statusCmp = a.status.localeCompare(b.status);
        if (statusCmp !== 0) return statusCmp;
        const dateCmp = a.submittedDate.localeCompare(b.submittedDate);
        return dateCmp !== 0 ? dateCmp : a.createdAt - b.createdAt;
      });
    }
    return sorted;
  }, [drivers, searchTerm, statusFilter, sortBy]);

  useEffect(() => {
    const validSet = new Set(drivers.map((d) => d.id));
    setSelectedIds((prev) => {
      const next = new Set<string>();
      for (const id of prev) {
        if (validSet.has(id)) next.add(id);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [drivers]);

  const lastExportTriggerRef = useRef(externalExportTrigger);
  useEffect(() => {
    if (externalExportTrigger !== lastExportTriggerRef.current) {
      lastExportTriggerRef.current = externalExportTrigger;
      handleExportExcel(false);
    }
  });

  function handleExportExcel(onlySelected: boolean) {
    const source = onlySelected
      ? filteredDrivers.filter((d) => selectedIds.has(d.id))
      : filteredDrivers;

    if (source.length === 0) {
      showFeedback(
        'error',
        'Não há motoristas na visualização atual para exportar.'
      );
      return;
    }

    const label = onlySelected
      ? 'selecionados'
      : statusFilter === 'todos' && !searchTerm.trim()
        ? 'completo'
        : 'filtrado';

    const file = exportDriversToExcel(source, label);
    showFeedback(
      'success',
      `Planilha exportada (${source.length} ${source.length === 1 ? 'motorista' : 'motoristas'}): ${file}`
    );
  }

  function handleApiError(err: unknown, fallbackMessage: string) {
    if (err instanceof UnauthorizedError) {
      onSessionExpired();
      return;
    }
    showFeedback('error', err instanceof Error ? err.message : fallbackMessage);
  }

  async function handleQuickAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) {
      showFeedback('error', 'Digite o nome do motorista antes de adicionar.');
      nameInputRef.current?.focus();
      return;
    }

    setIsAdding(true);
    try {
      const draft: DriverDraft = {
        name: newName,
        vehicleType: newVehicleType,
        plate: newPlate,
        submittedDate: newDate,
        status: newStatus,
        notes: newNotes,
      };
      const created = await addDriver(token, draft);
      onDriversChange((prev) => [...prev, created]);
      setNewName('');
      setNewVehicleType('');
      setNewPlate('');
      setNewNotes('');
      showFeedback('success', `Motorista "${created.name}" adicionado à planilha.`);
      nameInputRef.current?.focus();
    } catch (err) {
      handleApiError(err, 'Erro ao salvar motorista.');
    } finally {
      setIsAdding(false);
    }
  }

  async function handleModalSubmit(draft: DriverDraft, editingId: string | null) {
    if (editingId) {
      const updated = await updateDriverRow(token, editingId, draft);
      onDriversChange((prev) =>
        prev.map((row) => (row.id === editingId ? updated : row))
      );
      showFeedback('success', `Cadastro de "${updated.name}" atualizado.`);
    } else {
      const created = await addDriver(token, draft);
      onDriversChange((prev) => [...prev, created]);
      showFeedback('success', `Motorista "${created.name}" adicionado à planilha.`);
    }
  }

  async function handleUpdateField(
    driverId: string,
    patch: Partial<DriverDraft>,
    silent = true
  ) {
    try {
      const updated = await updateDriverRow(token, driverId, patch);
      onDriversChange((prev) =>
        prev.map((row) => (row.id === driverId ? updated : row))
      );
      if (!silent) {
        showFeedback('success', 'Registro atualizado.');
      }
    } catch (err) {
      handleApiError(err, 'Não foi possível atualizar o campo.');
      throw err;
    }
  }

  async function handleDeleteSingle(driverId: string) {
    try {
      await deleteDriverRow(token, driverId);
      onDriversChange((prev) => prev.filter((row) => row.id !== driverId));
      setConfirmDeleteId(null);
      showFeedback('success', 'Motorista removido da planilha.');
    } catch (err) {
      handleApiError(err, 'Erro ao excluir registro.');
    }
  }

  async function handleBulkStatusApply() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    try {
      await batchUpdateDriverStatus(token, ids, bulkStatusTarget);
      const idSet = new Set(ids);
      onDriversChange((prev) =>
        prev.map((row) =>
          idSet.has(row.id)
            ? { ...row, status: bulkStatusTarget, updatedAt: Date.now() }
            : row
        )
      );
      showFeedback(
        'success',
        `Status atualizado para "${STATUS_MAP[bulkStatusTarget].shortLabel}" em ${ids.length} registros.`
      );
      setSelectedIds(new Set());
    } catch (err) {
      handleApiError(err, 'Erro ao atualizar em lote.');
    }
  }

  async function handleBulkDeleteConfirm() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    try {
      await batchDeleteDrivers(token, ids);
      const idSet = new Set(ids);
      onDriversChange((prev) => prev.filter((row) => !idSet.has(row.id)));
      setSelectedIds(new Set());
      setConfirmBulkDelete(false);
      showFeedback('success', `${ids.length} registros excluídos.`);
    } catch (err) {
      handleApiError(err, 'Erro ao excluir em lote.');
    }
  }

  async function handleBatchImport(drafts: DriverDraft[]) {
    try {
      const result = await batchAddDrivers(token, drafts);
      if (result.drivers.length > 0) {
        onDriversChange((prev) => [...result.drivers, ...prev]);
      }
      showFeedback(
        'success',
        `${result.count} ${result.count === 1 ? 'motorista importado' : 'motoristas importados'} com sucesso.`
      );
    } catch (err) {
      handleApiError(err, 'Erro ao importar motoristas.');
      throw err;
    }
  }

  function toggleSelectAll() {
    if (
      filteredDrivers.length > 0 &&
      filteredDrivers.every((d) => selectedIds.has(d.id))
    ) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredDrivers.map((d) => d.id)));
    }
  }

  function toggleRowSelection(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  const allVisibleSelected =
    filteredDrivers.length > 0 &&
    filteredDrivers.every((d) => selectedIds.has(d.id));

  const inProgressCount = statusCounts.enviado + statusCounts.em_analise;
  const attentionCount = statusCounts.pendente_doc + statusCounts.recusado;

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Shared datalist for inline Tipo de Veículo cells */}
      <datalist id="vehicle-types-datalist">
        {COMMON_VEHICLE_TYPES.map((vt) => (
          <option key={vt} value={vt} />
        ))}
      </datalist>

      {/* Page Title & Action Buttons */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Planilha de Cadastro de Motoristas
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Controle centralizado de motoristas enviados, tipo de veículo, status e observações
            <button
              type="button"
              onClick={onLockSession}
              className="md:hidden ml-2 text-xs font-medium text-slate-700 underline hover:text-slate-900"
            >
              Bloquear PIN
            </button>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setEditingDriver(null);
              setIsFormModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Adicionar Motorista
          </button>
          <button
            type="button"
            onClick={onOpenImportModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Importar Lista
          </button>
          <button
            type="button"
            onClick={() => handleExportExcel(false)}
            disabled={filteredDrivers.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Exportar Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* Resumo / KPI Strip */}
      <section
        id="resumo"
        aria-label="Resumo quantitativo de motoristas"
        className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200"
      >
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Subidos ao Todo</p>
          <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1.5">
            {drivers.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">Total geral registrado na planilha</p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Aprovados / Liberados</p>
          <p className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-1.5">
            {statusCounts.aprovado}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {drivers.length > 0
              ? `${Math.round((statusCounts.aprovado / drivers.length) * 100)}% do total`
              : '0% do total'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Enviados e Em Análise</p>
          <p className="text-2xl font-bold text-blue-700 font-mono tabular-nums mt-1.5">
            {inProgressCount}
          </p>
          <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {statusCounts.enviado} enviados · {statusCounts.em_analise} em análise
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Pendências e Recusas</p>
          <p className="text-2xl font-bold text-amber-700 font-mono tabular-nums mt-1.5">
            {attentionCount}
          </p>
          <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {statusCounts.pendente_doc} pendente doc. · {statusCounts.recusado} recusados
          </p>
        </div>
      </section>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`px-4 py-2.5 rounded-lg border text-sm flex items-center justify-between gap-4 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded hover:bg-black/5 cursor-pointer"
            aria-label="Fechar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Spreadsheet Container */}
      <section
        id="planilha"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="p-4 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            <button
              type="button"
              onClick={() => setStatusFilter('todos')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === 'todos'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todos ({drivers.length})
            </button>
            {DRIVER_STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatusFilter(opt.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === opt.value
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.shortLabel} ({statusCounts[opt.value]})
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1 sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar nome, veículo, placa ou obs..."
                aria-label="Buscar motoristas"
                className="w-full h-9 pl-9 pr-3 text-sm bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Ordenar planilha"
              className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              <option value="data_asc">Por data (do primeiro ao último)</option>
              <option value="data_desc">Por data (mais recentes primeiro)</option>
              <option value="nome_asc">Nome (A–Z)</option>
              <option value="status">Agrupar por status</option>
            </select>
          </div>
        </div>

        {/* Bulk Actions Bar */}
        {selectedIds.size > 0 && (
          <div className="px-4 py-2.5 bg-blue-50 border-b border-blue-200 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold text-blue-900 font-mono tabular-nums">
              {selectedIds.size}{' '}
              {selectedIds.size === 1 ? 'motorista selecionado' : 'motoristas selecionados'}
            </span>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={bulkStatusTarget}
                onChange={(e) => setBulkStatusTarget(e.target.value as DriverStatus)}
                aria-label="Status para aplicar em lote"
                className="h-8 px-2.5 text-xs bg-white border border-blue-300 rounded-md text-slate-900"
              >
                {DRIVER_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleBulkStatusApply}
                className="px-3 h-8 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Aplicar Status
              </button>

              <button
                type="button"
                onClick={() => handleExportExcel(true)}
                className="inline-flex items-center gap-1.5 px-3 h-8 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Exportar Selecionados
              </button>

              {!confirmBulkDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmBulkDelete(true)}
                  className="inline-flex items-center gap-1.5 px-3 h-8 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Excluir
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleBulkDeleteConfirm}
                    className="px-3 h-8 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Confirmar exclusão ({selectedIds.size})
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmBulkDelete(false)}
                    className="px-2.5 h-8 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Spreadsheet Grid */}
        <form onSubmit={handleQuickAdd}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="w-16 py-3 px-3 border-r border-slate-200">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAll}
                        aria-label="Selecionar todos os motoristas visíveis"
                        className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer"
                      />
                      <span className="font-mono tabular-nums">#</span>
                    </div>
                  </th>
                  <th className="py-3 px-2.5 border-r border-slate-200 min-w-[220px]">
                    Nome do Motorista
                  </th>
                  <th className="py-3 px-2.5 border-r border-slate-200 w-44">
                    Tipo de Veículo
                  </th>
                  <th className="py-3 px-2.5 border-r border-slate-200 w-32">Placa</th>
                  <th className="py-3 px-2.5 border-r border-slate-200 w-36">
                    Data de Envio
                  </th>
                  <th className="py-3 px-2.5 border-r border-slate-200 w-44">Status</th>
                  <th className="py-3 px-2.5 border-r border-slate-200 min-w-[240px]">
                    Observação
                  </th>
                  <th className="py-3 px-3 w-36 text-right">Ações</th>
                </tr>

                {/* Quick-Add Row */}
                <tr className="bg-blue-50/45 border-b border-slate-300">
                  <td className="py-2 px-3 border-r border-slate-200 text-xs font-mono text-blue-700 font-semibold">
                    +
                  </td>
                  <td className="py-1.5 px-1.5 border-r border-slate-200">
                    <input
                      ref={nameInputRef}
                      type="text"
                      value={newName}
                      maxLength={VALIDATION_LIMITS.nameMax}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Nome completo do motorista *"
                      aria-label="Novo nome do motorista"
                      className="w-full h-9 px-2.5 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </td>
                  <td className="py-1.5 px-1.5 border-r border-slate-200">
                    <input
                      type="text"
                      list="vehicle-types-datalist"
                      value={newVehicleType}
                      maxLength={VALIDATION_LIMITS.vehicleTypeMax}
                      onChange={(e) => setNewVehicleType(e.target.value)}
                      placeholder="Ex: Carreta, Truck..."
                      aria-label="Tipo de veículo"
                      className="w-full h-9 px-2.5 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </td>
                  <td className="py-1.5 px-1.5 border-r border-slate-200">
                    <input
                      type="text"
                      value={newPlate}
                      maxLength={VALIDATION_LIMITS.plateMax}
                      onChange={(e) => setNewPlate(e.target.value)}
                      placeholder="ABC1D23"
                      aria-label="Placa do veículo"
                      className="w-full h-9 px-2.5 text-[13px] font-mono uppercase bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </td>
                  <td className="py-1.5 px-1.5 border-r border-slate-200">
                    <input
                      type="date"
                      value={newDate}
                      onChange={(e) => setNewDate(e.target.value)}
                      aria-label="Data de envio para cadastro"
                      className="w-full h-9 px-2 text-[13px] font-mono tabular-nums bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </td>
                  <td className="py-1.5 px-1.5 border-r border-slate-200">
                    <select
                      value={newStatus}
                      onChange={(e) => setNewStatus(e.target.value as DriverStatus)}
                      aria-label="Status inicial"
                      className="w-full h-9 px-2 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    >
                      {DRIVER_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.shortLabel}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-1.5 px-1.5 border-r border-slate-200">
                    <input
                      type="text"
                      value={newNotes}
                      maxLength={VALIDATION_LIMITS.notesMax}
                      onChange={(e) => setNewNotes(e.target.value)}
                      placeholder="Observação ou pendência..."
                      aria-label="Observação inicial"
                      className="w-full h-9 px-2.5 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </td>
                  <td className="py-1.5 px-2 text-right">
                    <button
                      type="submit"
                      disabled={isAdding}
                      className="inline-flex items-center justify-center gap-1.5 w-full h-9 px-3 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {isAdding ? 'Salvando' : 'Adicionar'}
                    </button>
                  </td>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200 text-sm">
                {isLoading ? (
                  Array.from({ length: 5 }).map((_, idx) => (
                    <tr key={`skeleton-${idx}`} className="h-11">
                      <td colSpan={8} className="px-3 py-2">
                        <div className="h-6 bg-slate-100 rounded animate-pulse w-full" />
                      </td>
                    </tr>
                  ))
                ) : filteredDrivers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-14 text-center">
                      {drivers.length === 0 ? (
                        <div className="max-w-md mx-auto space-y-3">
                          <p className="text-sm font-semibold text-slate-900">
                            Nenhum motorista adicionado ainda
                          </p>
                          <p className="text-xs text-slate-500 leading-relaxed">
                            Preencha a linha azul acima, clique em &ldquo;Adicionar Motorista&rdquo;
                            ou importe vários nomes de uma só vez.
                          </p>
                          <div className="pt-1 flex items-center justify-center gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDriver(null);
                                setIsFormModalOpen(true);
                              }}
                              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              Adicionar Primeiro Motorista
                            </button>
                            <button
                              type="button"
                              onClick={onOpenImportModal}
                              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                            >
                              Importar Lista
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="max-w-md mx-auto space-y-3">
                          <p className="text-sm font-semibold text-slate-900">
                            Nenhum motorista encontrado neste filtro
                          </p>
                          <p className="text-xs text-slate-500">
                            Limpe a busca ou troque o filtro de status para ver todos os{' '}
                            {drivers.length} registros.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setSearchTerm('');
                              setStatusFilter('todos');
                            }}
                            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                          >
                            Limpar Filtros
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredDrivers.map((driver, idx) => {
                    const statusStyle = STATUS_MAP[driver.status] ?? STATUS_MAP.enviado;
                    const isSelected = selectedIds.has(driver.id);

                    return (
                      <tr
                        key={driver.id}
                        className={`transition-colors ${
                          isSelected ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-1.5 px-3 border-r border-slate-200">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleRowSelection(driver.id)}
                              aria-label={`Selecionar ${driver.name}`}
                              className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer"
                            />
                            <span className="text-xs font-mono tabular-nums text-slate-500">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                          </div>
                        </td>

                        <td className="py-1 px-1.5 border-r border-slate-200 font-medium">
                          <EditableCell
                            value={driver.name}
                            maxLength={VALIDATION_LIMITS.nameMax}
                            ariaLabel={`Nome de ${driver.name}`}
                            onCommit={(val) =>
                              handleUpdateField(driver.id, { name: val })
                            }
                          />
                        </td>

                        <td className="py-1 px-1.5 border-r border-slate-200">
                          <EditableCell
                            value={driver.vehicleType}
                            placeholder="Selecionar..."
                            listId="vehicle-types-datalist"
                            maxLength={VALIDATION_LIMITS.vehicleTypeMax}
                            ariaLabel={`Tipo de veículo de ${driver.name}`}
                            onCommit={(val) =>
                              handleUpdateField(driver.id, { vehicleType: val })
                            }
                          />
                        </td>

                        <td className="py-1 px-1.5 border-r border-slate-200">
                          <EditableCell
                            value={driver.plate}
                            maxLength={VALIDATION_LIMITS.plateMax}
                            mono
                            uppercase
                            ariaLabel={`Placa de ${driver.name}`}
                            onCommit={(val) =>
                              handleUpdateField(driver.id, { plate: val })
                            }
                          />
                        </td>

                        <td className="py-1 px-1.5 border-r border-slate-200">
                          <EditableCell
                            type="date"
                            value={driver.submittedDate}
                            maxLength={10}
                            mono
                            ariaLabel={`Data de envio de ${driver.name}`}
                            onCommit={(val) =>
                              handleUpdateField(driver.id, { submittedDate: val })
                            }
                          />
                        </td>

                        <td className="py-1 px-1.5 border-r border-slate-200">
                          <select
                            value={driver.status}
                            aria-label={`Status de ${driver.name}`}
                            onChange={(e) =>
                              handleUpdateField(driver.id, {
                                status: e.target.value as DriverStatus,
                              })
                            }
                            className={`w-full h-9 px-2.5 text-xs font-semibold rounded-md border focus:outline-none focus:ring-2 focus:ring-blue-600/20 cursor-pointer ${statusStyle.bgClass} ${statusStyle.textClass} ${statusStyle.borderClass}`}
                          >
                            {DRIVER_STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.shortLabel}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="py-1 px-1.5 border-r border-slate-200">
                          <div className="flex items-center gap-1">
                            <EditableCell
                              value={driver.notes}
                              placeholder="Adicionar observação..."
                              maxLength={VALIDATION_LIMITS.notesMax}
                              ariaLabel={`Observação de ${driver.name}`}
                              onCommit={(val) =>
                                handleUpdateField(driver.id, { notes: val })
                              }
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setExpandedNoteDriver(driver);
                                setExpandedNoteDraft(driver.notes);
                              }}
                              title="Abrir observação completa"
                              aria-label={`Expandir observação de ${driver.name}`}
                              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors shrink-0 cursor-pointer"
                            >
                              <Maximize2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>

                        <td className="py-1 px-2.5 text-right">
                          {confirmDeleteId === driver.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteSingle(driver.id)}
                                title="Confirmar exclusão"
                                aria-label={`Confirmar exclusão de ${driver.name}`}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-white bg-red-600 rounded hover:bg-red-700 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Excluir
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                title="Cancelar exclusão"
                                aria-label="Cancelar exclusão"
                                className="p-1.5 text-slate-600 bg-slate-100 rounded hover:bg-slate-200 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingDriver(driver);
                                  setIsFormModalOpen(true);
                                }}
                                title="Editar motorista"
                                aria-label={`Editar ${driver.name}`}
                                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Editar</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(driver.id)}
                                title="Excluir motorista"
                                aria-label={`Excluir ${driver.name}`}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </form>

        {/* Spreadsheet Footer Meta */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span className="font-mono tabular-nums">
            Exibindo {filteredDrivers.length} de {drivers.length}{' '}
            {drivers.length === 1 ? 'motorista' : 'motoristas'}
          </span>
          <span>
            Edite direto na célula ou clique em &ldquo;Editar&rdquo; · Enter ou sair do
            campo salva automaticamente
          </span>
        </div>
      </section>

      {/* Add / Edit Driver Modal */}
      <DriverFormModal
        isOpen={isFormModalOpen}
        editingDriver={editingDriver}
        onClose={() => {
          setIsFormModalOpen(false);
          setEditingDriver(null);
        }}
        onSubmit={handleModalSubmit}
      />

      {/* Expanded Note Modal */}
      {expandedNoteDriver && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="expanded-note-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden shadow-lg">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2
                  id="expanded-note-title"
                  className="text-sm font-semibold text-slate-900"
                >
                  Observação — {expandedNoteDriver.name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Status atual: {STATUS_MAP[expandedNoteDriver.status]?.label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExpandedNoteDriver(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
                aria-label="Fechar observação"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-2">
              <textarea
                rows={5}
                value={expandedNoteDraft}
                maxLength={VALIDATION_LIMITS.notesMax}
                onChange={(e) => setExpandedNoteDraft(e.target.value)}
                placeholder="Anote pendências de CNH, CRLV, ANTT, retorno da gerenciadora de risco, etc."
                className="w-full p-3 text-sm bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <div className="text-right text-xs text-slate-400 font-mono tabular-nums">
                {expandedNoteDraft.length} / {VALIDATION_LIMITS.notesMax}
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setExpandedNoteDriver(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await handleUpdateField(
                    expandedNoteDriver.id,
                    { notes: expandedNoteDraft },
                    false
                  );
                  setExpandedNoteDriver(null);
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                Salvar Observação
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Batch Import Modal */}
      <ImportBatchModal
        isOpen={isImportModalOpen}
        onClose={onCloseImportModal}
        onImport={handleBatchImport}
      />
    </div>
  );
}
