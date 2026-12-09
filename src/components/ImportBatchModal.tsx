import { useMemo, useState } from 'react';
import { X, Upload } from 'lucide-react';
import {
  DRIVER_STATUS_OPTIONS,
  type DriverDraft,
  type DriverStatus,
  todayISODate,
} from '../types/driver';

interface ImportBatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (drafts: DriverDraft[]) => Promise<void>;
}

function parseLinesToDrafts(
  rawText: string,
  defaultStatus: DriverStatus,
  defaultDate: string
): DriverDraft[] {
  return rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const separator = line.includes('\t')
        ? '\t'
        : line.includes(';')
          ? ';'
          : line.includes('|')
            ? '|'
            : line.includes(',')
              ? ','
              : null;

      if (!separator) {
        return {
          name: line.slice(0, 120),
          vehicleType: '',
          plate: '',
          submittedDate: defaultDate,
          status: defaultStatus,
          notes: '',
        };
      }

      const parts = line.split(separator).map((p) => p.trim());
      return {
        name: (parts[0] || '').slice(0, 120),
        vehicleType: (parts[1] || '').slice(0, 60),
        plate: (parts[2] || '').toUpperCase().slice(0, 40),
        submittedDate: defaultDate,
        status: defaultStatus,
        notes: (parts[3] || '').slice(0, 1000),
      };
    })
    .filter((item) => item.name.length > 0);
}

export function ImportBatchModal({
  isOpen,
  onClose,
  onImport,
}: ImportBatchModalProps) {
  const [rawText, setRawText] = useState('');
  const [defaultStatus, setDefaultStatus] = useState<DriverStatus>('enviado');
  const [defaultDate, setDefaultDate] = useState(todayISODate());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const parsedDrafts = useMemo(
    () => parseLinesToDrafts(rawText, defaultStatus, defaultDate),
    [rawText, defaultStatus, defaultDate]
  );

  if (!isOpen) return null;

  async function handleConfirm() {
    if (parsedDrafts.length === 0) {
      setErrorMsg('Cole pelo menos um nome de motorista para importar.');
      return;
    }
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      await onImport(parsedDrafts);
      setRawText('');
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível importar os registros.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden shadow-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="import-modal-title" className="text-base font-semibold text-slate-900">
              Importar Lista de Motoristas em Lote
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cole um nome por linha ou completo separado por ponto e vírgula / tabulação do Excel.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Fechar janela de importação"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="batch-status"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Status inicial do lote
              </label>
              <select
                id="batch-status"
                value={defaultStatus}
                onChange={(e) => setDefaultStatus(e.target.value as DriverStatus)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                {DRIVER_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="batch-date"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Data de envio para o lote
              </label>
              <input
                id="batch-date"
                type="date"
                value={defaultDate}
                onChange={(e) => setDefaultDate(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="batch-textarea"
                className="block text-xs font-medium text-slate-700"
              >
                Lista de motoristas (um por linha)
              </label>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {parsedDrafts.length} {parsedDrafts.length === 1 ? 'motorista' : 'motoristas'}
              </span>
            </div>
            <textarea
              id="batch-textarea"
              rows={7}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={
                'Exemplo simples (um nome por linha):\nCarlos Eduardo Almeida\nMarcos Vinícius Souza\n\nOu completo (Nome; Tipo de Veículo; Placa; Observação):\nJosé Pereira; Carreta; ABC1D23; Falta CNH frente e verso'
              }
              className="w-full p-3 text-sm bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 font-sans"
            />
          </div>

          {parsedDrafts.length > 0 && (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                Pré-visualização (primeiros {Math.min(parsedDrafts.length, 4)} de{' '}
                {parsedDrafts.length})
              </div>
              <div className="divide-y divide-slate-100">
                {parsedDrafts.slice(0, 4).map((row, idx) => (
                  <div
                    key={`${row.name}-${idx}`}
                    className="px-3 py-2 text-xs flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700"
                  >
                    <span className="font-medium text-slate-900">{row.name}</span>
                    {row.vehicleType && (
                      <span className="text-slate-600">Veículo: {row.vehicleType}</span>
                    )}
                    {row.plate && (
                      <span className="font-mono text-slate-500">Placa: {row.plate}</span>
                    )}
                    {row.notes && <span className="text-slate-500">Obs: {row.notes}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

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
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isSubmitting || parsedDrafts.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            {isSubmitting
              ? 'Salvando...'
              : `Subir ${parsedDrafts.length || ''} na Planilha`}
          </button>
        </div>
      </div>
    </div>
  );
}
