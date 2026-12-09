import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  COMMON_VEHICLE_TYPES,
  DRIVER_STATUS_OPTIONS,
  type DriverDraft,
  type DriverRecord,
  type DriverStatus,
  todayISODate,
  VALIDATION_LIMITS,
} from '../types/driver';

interface DriverFormModalProps {
  isOpen: boolean;
  editingDriver: DriverRecord | null;
  onClose: () => void;
  onSubmit: (draft: DriverDraft, editingId: string | null) => Promise<void>;
}

export function DriverFormModal({
  isOpen,
  editingDriver,
  onClose,
  onSubmit,
}: DriverFormModalProps) {
  const [name, setName] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [plate, setPlate] = useState('');
  const [submittedDate, setSubmittedDate] = useState(todayISODate());
  const [status, setStatus] = useState<DriverStatus>('enviado');
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingDriver) {
      setName(editingDriver.name);
      setVehicleType(editingDriver.vehicleType);
      setPlate(editingDriver.plate);
      setSubmittedDate(editingDriver.submittedDate || todayISODate());
      setStatus(editingDriver.status);
      setNotes(editingDriver.notes);
    } else {
      setName('');
      setVehicleType('');
      setPlate('');
      setSubmittedDate(todayISODate());
      setStatus('enviado');
      setNotes('');
    }
    setErrorMsg(null);
    setTimeout(() => nameRef.current?.focus(), 20);
  }, [isOpen, editingDriver]);

  if (!isOpen) return null;

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Digite o nome completo do motorista.');
      nameRef.current?.focus();
      return;
    }

    setErrorMsg(null);
    setIsSaving(true);
    try {
      await onSubmit(
        {
          name,
          vehicleType,
          plate,
          submittedDate,
          status,
          notes,
        },
        editingDriver?.id ?? null
      );
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível salvar os dados.'
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="driver-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden shadow-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="driver-modal-title" className="text-base font-semibold text-slate-900">
              {editingDriver ? 'Editar Motorista' : 'Adicionar Motorista'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {editingDriver
                ? 'Atualize os dados, tipo de veículo, status ou observação.'
                : 'Preencha os dados do motorista enviado para cadastro.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Fechar formulário"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit}>
          <div className="p-6 space-y-4">
            <div>
              <label
                htmlFor="modal-driver-name"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Nome do Motorista *
              </label>
              <input
                ref={nameRef}
                id="modal-driver-name"
                type="text"
                value={name}
                maxLength={VALIDATION_LIMITS.nameMax}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Carlos Eduardo Almeida"
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="modal-vehicle-type"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Tipo de Veículo
                </label>
                <input
                  id="modal-vehicle-type"
                  type="text"
                  list="modal-vehicle-options"
                  value={vehicleType}
                  maxLength={VALIDATION_LIMITS.vehicleTypeMax}
                  onChange={(e) => setVehicleType(e.target.value)}
                  placeholder="Ex: Carreta, Truck, Bitrem"
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
                <datalist id="modal-vehicle-options">
                  {COMMON_VEHICLE_TYPES.map((vt) => (
                    <option key={vt} value={vt} />
                  ))}
                </datalist>
              </div>

              <div>
                <label
                  htmlFor="modal-driver-plate"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Placa
                </label>
                <input
                  id="modal-driver-plate"
                  type="text"
                  value={plate}
                  maxLength={VALIDATION_LIMITS.plateMax}
                  onChange={(e) => setPlate(e.target.value.toUpperCase())}
                  placeholder="ABC1D23"
                  className="w-full h-10 px-3 text-sm font-mono uppercase bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="modal-driver-date"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Data de Envio
                </label>
                <input
                  id="modal-driver-date"
                  type="date"
                  value={submittedDate}
                  onChange={(e) => setSubmittedDate(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="modal-driver-status"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Status
                </label>
                <select
                  id="modal-driver-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as DriverStatus)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  {DRIVER_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="modal-driver-notes"
                  className="block text-xs font-medium text-slate-700"
                >
                  Observação
                </label>
                <span className="text-xs text-slate-400 font-mono tabular-nums">
                  {notes.length} / {VALIDATION_LIMITS.notesMax}
                </span>
              </div>
              <textarea
                id="modal-driver-notes"
                rows={3}
                value={notes}
                maxLength={VALIDATION_LIMITS.notesMax}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex: CNH enviada, aguardando retorno da gerenciadora..."
                className="w-full p-3 text-sm bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            {errorMsg && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {errorMsg}
              </p>
            )}
          </div>

          <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {isSaving
                ? 'Salvando...'
                : editingDriver
                  ? 'Salvar Alterações'
                  : 'Adicionar Motorista'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
