import { createContext } from 'react';
import type { SiiauSnapshot } from '../features/siiau/api/siiau';

export type AcademicOfferStatus = 'idle' | 'loading' | 'ready' | 'error';

export type AcademicOfferRecord = {
  NRC: number;
  Clave: string;
  Materia: string;
  CR: number;
  Hora: string | number;
  Dias: string;
  Edificio: string | number;
  Aula: string | number;
  Profesor: string;
};

export type AcademicOfferState = {
  status: AcademicOfferStatus;
  snapshot: SiiauSnapshot | null;
  error: string | null;
  requestedAt: string | null;
  updatedAt: string | null;
};

/** Oferta de toda la escuela. Se carga aparte de los datos del alumno. */
export type OfferCatalogState = {
  status: AcademicOfferStatus;
  records: AcademicOfferRecord[];
  ciclo: string | null;
  cicloActual: string | null;
  updatedAt: string | null;
  error: string | null;
};

export const OFFER_CATALOG_IDLE_STATE: OfferCatalogState = {
  status: 'idle',
  records: [],
  ciclo: null,
  cicloActual: null,
  updatedAt: null,
  error: null,
};

export type AcademicOfferContextType = {
  state: AcademicOfferState & { offerRecords: AcademicOfferRecord[] };
  catalog: OfferCatalogState;
  loadCatalog: (token: string) => Promise<void>;
  loadAcademicOffer: (
    token: string,
    options?: { force?: boolean },
  ) => Promise<void>;
  resetAcademicOffer: () => void;
};

export const ACADEMIC_OFFER_IDLE_STATE: AcademicOfferState = {
  status: 'idle',
  snapshot: null,
  error: null,
  requestedAt: null,
  updatedAt: null,
};

export const AcademicOfferContext = createContext<AcademicOfferContextType | undefined>(
  undefined,
);
