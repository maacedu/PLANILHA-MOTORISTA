import {
  type DriverDraft,
  type DriverRecord,
  type DriverStatus,
  sanitizeDriverDraft,
} from '../types/driver';

export class UnauthorizedError extends Error {
  constructor(message = 'Sessão expirada. Digite o PIN novamente.') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

async function apiRequest<T>(
  url: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  const response = await fetch(url, {
    ...options,
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  });

  if (response.status === 401) {
    throw new UnauthorizedError();
  }

  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;

  if (!response.ok) {
    throw new Error(data.error || 'Erro ao comunicar com o servidor.');
  }

  return data;
}

export async function loginWithPin(pin: string): Promise<string> {
  const response = await fetch('/api/auth/pin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    token?: string;
    error?: string;
  };

  if (!response.ok || !data.token) {
    throw new Error(data.error || 'PIN incorreto.');
  }

  return data.token;
}

export async function fetchDrivers(token: string): Promise<DriverRecord[]> {
  const data = await apiRequest<{ drivers: DriverRecord[] }>('/api/drivers', token, {
    method: 'GET',
  });
  return data.drivers;
}

export async function addDriver(
  token: string,
  draft: DriverDraft
): Promise<DriverRecord> {
  const clean = sanitizeDriverDraft(draft);
  if (!clean.name) {
    throw new Error('O nome do motorista é obrigatório.');
  }
  const data = await apiRequest<{ driver: DriverRecord }>('/api/drivers', token, {
    method: 'POST',
    body: JSON.stringify(clean),
  });
  return data.driver;
}

export async function batchAddDrivers(
  token: string,
  drafts: DriverDraft[]
): Promise<{ count: number; drivers: DriverRecord[] }> {
  const cleanDrafts = drafts
    .map(sanitizeDriverDraft)
    .filter((d) => d.name.length >= 1);

  if (cleanDrafts.length === 0) {
    return { count: 0, drivers: [] };
  }

  return apiRequest<{ count: number; drivers: DriverRecord[] }>(
    '/api/drivers/batch',
    token,
    {
      method: 'POST',
      body: JSON.stringify({ drivers: cleanDrafts }),
    }
  );
}

export async function updateDriverRow(
  token: string,
  driverId: string,
  patch: Partial<DriverDraft>
): Promise<DriverRecord> {
  const data = await apiRequest<{ driver: DriverRecord }>(
    `/api/drivers/${encodeURIComponent(driverId)}`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
  return data.driver;
}

export async function batchUpdateDriverStatus(
  token: string,
  driverIds: string[],
  status: DriverStatus
): Promise<void> {
  if (driverIds.length === 0) return;
  await apiRequest<{ updated: number }>('/api/drivers/batch-status', token, {
    method: 'POST',
    body: JSON.stringify({ ids: driverIds, status }),
  });
}

export async function deleteDriverRow(
  token: string,
  driverId: string
): Promise<void> {
  await apiRequest<{ deleted: boolean }>(
    `/api/drivers/${encodeURIComponent(driverId)}`,
    token,
    {
      method: 'DELETE',
    }
  );
}

export async function batchDeleteDrivers(
  token: string,
  driverIds: string[]
): Promise<void> {
  if (driverIds.length === 0) return;
  await apiRequest<{ deleted: number }>('/api/drivers/batch-delete', token, {
    method: 'POST',
    body: JSON.stringify({ ids: driverIds }),
  });
}
