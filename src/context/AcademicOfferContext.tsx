import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { fetchSessionSiiauSnapshot } from '../features/siiau/api/siiau';
import { fetchOfferCatalog } from '../features/offer/api/offer';
import { useAuth } from './useAuth';
import {
  ACADEMIC_OFFER_IDLE_STATE,
  AcademicOfferContext,
  OFFER_CATALOG_IDLE_STATE,
  type AcademicOfferState,
  type OfferCatalogState,
} from './AcademicOfferContextStore';

const POLL_INTERVAL_MS = 1500;
// Cubre los reintentos del servidor, que pueden tardar hasta 3 minutos.
const MAX_POLL_ATTEMPTS = 120;
// Al entrar, el servidor tarda un momento en empezar a consultar SIIAU.
const MAX_IDLE_ATTEMPTS = 4;
const SIGN_IN_AGAIN_MESSAGE =
  'No se pudieron sincronizar tus datos de SIIAU. Cierra sesión y vuelve a entrar para intentarlo de nuevo.';

function shortToken(token: string | null): string {
  if (!token) return 'null';
  return token.length <= 16 ? token : `${token.slice(0, 8)}...${token.slice(-8)}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export const AcademicOfferProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const { token: authToken } = useAuth();
  const [state, setState] = useState<AcademicOfferState>(ACADEMIC_OFFER_IDLE_STATE);
  const [catalog, setCatalog] = useState<OfferCatalogState>(OFFER_CATALOG_IDLE_STATE);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const sessionVersionRef = useRef(0);

  useEffect(() => {
    // Invalida cualquier polling en vuelo y limpia datos al cambiar de sesion.
    sessionVersionRef.current += 1;
    inFlightRef.current = null;
    setState(ACADEMIC_OFFER_IDLE_STATE);

    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.log('[SIIAU][WEB] token/session cambio detectado', {
        sessionVersion: sessionVersionRef.current,
        token: shortToken(authToken),
      });
    }
  }, [authToken]);

  const loadCatalog = useCallback(async (token: string) => {
    setCatalog((prev) => ({ ...prev, status: 'loading', error: null }));
    try {
      const { materias, ...info } = await fetchOfferCatalog(token);
      setCatalog({ ...info, records: materias, status: 'ready', error: null });
    } catch (error) {
      // Si ya habia una oferta en pantalla se conserva.
      setCatalog((prev) => ({
        ...prev,
        status: 'error',
        error:
          error instanceof Error
            ? error.message
            : 'No fue posible cargar la oferta académica.',
      }));
    }
  }, []);

  useEffect(() => {
    // La oferta es igual para todos: basta cargarla una vez por sesion.
    if (authToken && catalog.status === 'idle') void loadCatalog(authToken);
  }, [authToken, catalog.status, loadCatalog]);

  const resetAcademicOffer = useCallback(() => {
    setState(ACADEMIC_OFFER_IDLE_STATE);
  }, []);

  const loadAcademicOffer = useCallback(
    async (
      token: string,
      options?: { force?: boolean },
    ) => {
      const force = options?.force === true;

      if (!token) {
        setState({
          status: 'error',
          snapshot: null,
          error: 'No hay sesión activa para cargar la oferta académica.',
          requestedAt: null,
          updatedAt: null,
        });
        return;
      }

      if (!force && (state.status === 'loading' || state.status === 'ready')) {
        return;
      }

      if (inFlightRef.current && !force) {
        await inFlightRef.current;
        return;
      }

      const run = async () => {
        const runSessionVersion = sessionVersionRef.current;
        const isStale = () => runSessionVersion !== sessionVersionRef.current;

        if (import.meta.env.DEV) {
          // eslint-disable-next-line no-console
          console.log('[SIIAU][WEB] loadAcademicOffer start', {
            runSessionVersion,
            currentSessionVersion: sessionVersionRef.current,
            force,
            token: shortToken(token),
          });
        }

        if (isStale()) {
          if (import.meta.env.DEV) {
            // eslint-disable-next-line no-console
            console.log('[SIIAU][WEB] loadAcademicOffer abort stale antes de polling', {
              runSessionVersion,
              currentSessionVersion: sessionVersionRef.current,
            });
          }
          return;
        }

        setState((prev) => ({
          ...prev,
          status: 'loading',
          error: null,
        }));

        let lastKnownRequestedAt: string | null = null;
        let lastKnownUpdatedAt: string | null = null;
        let idleAttempts = 0;

        for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt += 1) {
          try {
            if (import.meta.env.DEV) {
              // eslint-disable-next-line no-console
              console.log('[SIIAU][WEB] polling attempt', {
                attempt,
                runSessionVersion,
                currentSessionVersion: sessionVersionRef.current,
              });
            }

            const next = await fetchSessionSiiauSnapshot(token);
            if (isStale()) {
              if (import.meta.env.DEV) {
                // eslint-disable-next-line no-console
                console.log('[SIIAU][WEB] respuesta descartada por stale session', {
                  attempt,
                  runSessionVersion,
                  currentSessionVersion: sessionVersionRef.current,
                });
              }
              return;
            }

            lastKnownRequestedAt = next.requestedAt;
            lastKnownUpdatedAt = next.updatedAt;

            if (next.status === 'ready' && next.snapshot) {
              setState({
                status: 'ready',
                snapshot: next.snapshot,
                error: null,
                requestedAt: next.requestedAt,
                updatedAt: next.updatedAt,
              });
              return;
            }

            if (next.status === 'idle') idleAttempts += 1;

            if (next.status === 'error' || idleAttempts >= MAX_IDLE_ATTEMPTS) {
              setState({
                status: 'error',
                snapshot: null,
                error: SIGN_IN_AGAIN_MESSAGE,
                requestedAt: next.requestedAt,
                updatedAt: next.updatedAt,
              });
              return;
            }

            await sleep(POLL_INTERVAL_MS);
          } catch (error) {
            if (isStale()) {
              return;
            }

            setState({
              status: 'error',
              snapshot: null,
              error:
                error instanceof Error
                  ? error.message
                  : 'No fue posible cargar la oferta académica.',
              requestedAt: lastKnownRequestedAt,
              updatedAt: lastKnownUpdatedAt,
            });
            return;
          }
        }

        if (isStale()) {
          return;
        }

        setState({
          status: 'error',
          snapshot: null,
          error: 'SIIAU está tardando más de lo normal. Intenta de nuevo en unos minutos.',
          requestedAt: lastKnownRequestedAt,
          updatedAt: lastKnownUpdatedAt,
        });
      };

      const promise = run().finally(() => {
        if (inFlightRef.current === promise) {
          inFlightRef.current = null;
        }
      });

      inFlightRef.current = promise;
      await promise;
    },
    [state.status],
  );

  useEffect(() => {
    if (authToken && state.status === 'idle') {
      // Proactive background fetch as soon as user logs in Component
      void loadAcademicOffer(authToken, { force: false });
    }
  }, [authToken, state.status, loadAcademicOffer]);

  const value = useMemo(
    () => ({
      state: { ...state, offerRecords: catalog.records },
      catalog,
      loadCatalog,
      loadAcademicOffer,
      resetAcademicOffer,
    }),
    [state, catalog, loadCatalog, loadAcademicOffer, resetAcademicOffer],
  );

  return (
    <AcademicOfferContext.Provider value={value}>
      {children}
    </AcademicOfferContext.Provider>
  );
};
