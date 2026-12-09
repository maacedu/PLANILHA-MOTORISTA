export type DriverStatus =
  | 'enviado'
  | 'em_analise'
  | 'pendente_doc'
  | 'aprovado'
  | 'recusado';

export interface StatusOption {
  value: DriverStatus;
  label: string;
  shortLabel: string;
  textClass: string;
  bgClass: string;
  borderClass: string;
}

export const DRIVER_STATUS_OPTIONS: StatusOption[] = [
  {
    value: 'enviado',
    label: 'Enviado p/ Cadastro',
    shortLabel: 'Enviado',
    textClass: 'text-blue-700',
    bgClass: 'bg-blue-50',
    borderClass: 'border-blue-200',
  },
  {
    value: 'em_analise',
    label: 'Em Análise',
    shortLabel: 'Em Análise',
    textClass: 'text-amber-700',
    bgClass: 'bg-amber-50',
    borderClass: 'border-amber-200',
  },
  {
    value: 'pendente_doc',
    label: 'Pendente Doc.',
    shortLabel: 'Pendente Doc.',
    textClass: 'text-orange-700',
    bgClass: 'bg-orange-50',
    borderClass: 'border-orange-200',
  },
  {
    value: 'aprovado',
    label: 'Aprovado',
    shortLabel: 'Aprovado',
    textClass: 'text-emerald-700',
    bgClass: 'bg-emerald-50',
    borderClass: 'border-emerald-200',
  },
  {
    value: 'recusado',
    label: 'Recusado',
    shortLabel: 'Recusado',
    textClass: 'text-red-700',
    bgClass: 'bg-red-50',
    borderClass: 'border-red-200',
  },
];

export const COMMON_VEHICLE_TYPES = [
  'Carreta',
  'Bitrem',
  'Rodotrem',
  'Truck',
  'Bitruck',
  'Toco',
  '3/4',
  'VUC',
  'Utilitário / Fiorino',
  'Van',
] as const;

export const STATUS_MAP: Record<DriverStatus, StatusOption> = DRIVER_STATUS_OPTIONS.reduce(
  (acc, item) => {
    acc[item.value] = item;
    return acc;
  },
  {} as Record<DriverStatus, StatusOption>
);

export const VALIDATION_LIMITS = {
  nameMin: 1,
  nameMax: 120,
  vehicleTypeMax: 60,
  plateMax: 40,
  notesMax: 1000,
  datePattern: /^\d{4}-\d{2}-\d{2}$/,
} as const;

export interface DriverRecord {
  id: string;
  name: string;
  vehicleType: string;
  plate: string;
  submittedDate: string;
  status: DriverStatus;
  notes: string;
  createdAt: number;
  updatedAt: number;
}

export interface DriverDraft {
  name: string;
  vehicleType: string;
  plate: string;
  submittedDate: string;
  status: DriverStatus;
  notes: string;
}

export function todayISODate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate || !VALIDATION_LIMITS.datePattern.test(isoDate)) return isoDate || '—';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function sanitizeDriverDraft(draft: DriverDraft): DriverDraft {
  const validStatus: DriverStatus = STATUS_MAP[draft.status] ? draft.status : 'enviado';
  const trimmedDate = draft.submittedDate.trim();
  const validDate = VALIDATION_LIMITS.datePattern.test(trimmedDate)
    ? trimmedDate
    : todayISODate();

  return {
    name: draft.name.trim().slice(0, VALIDATION_LIMITS.nameMax),
    vehicleType: draft.vehicleType.trim().slice(0, VALIDATION_LIMITS.vehicleTypeMax),
    plate: draft.plate.trim().toUpperCase().slice(0, VALIDATION_LIMITS.plateMax),
    submittedDate: validDate,
    status: validStatus,
    notes: draft.notes.trim().slice(0, VALIDATION_LIMITS.notesMax),
  };
}
