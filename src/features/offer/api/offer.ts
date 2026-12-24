import type { AcademicOfferRecord } from '../../../context/AcademicOfferContextStore';

const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:3001';

const REQUEST_TIMEOUT_MS = 20_000;
const POLL_INTERVAL_MS = 3_000;

export type OfferCatalog = {
  /** Formato de SIIAU: 202610 es el calendario 2026-A. */
  ciclo: string | null;
  cicloActual: string | null;
  updatedAt: string | null;
  materias: AcademicOfferRecord[];
};

async function request<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/offer${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new Error('No fue posible conectar con el servidor de la oferta académica.');
  }

  const data = (await response.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!response.ok || !data) {
    throw new Error(data?.message ?? `Error al consultar la oferta (${response.status})`);
  }
  return data;
}

export function fetchOfferCatalog(token: string): Promise<OfferCatalog> {
  return request<OfferCatalog>(token, '');
}

/** Pide a SIIAU la oferta mas reciente y espera a que termine de bajar. */
export async function reloadOfferFromSiiau(token: string): Promise<void> {
  await request(token, '/reload', { method: 'POST', body: '{}' });

  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    const status = await request<{ running: boolean; lastError?: string | null }>(
      token,
      '/reload/status',
    );
    if (status.lastError) throw new Error(status.lastError);
    if (!status.running) return;
  }
}

/** 202610 -> "2026-A" */
export function formatCiclo(ciclo: string | null): string | null {
  const match = /^(\d{4})(10|20)$/.exec(ciclo ?? '');
  return match ? `${match[1]}-${match[2] === '10' ? 'A' : 'B'}` : null;
}
