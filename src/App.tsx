import { useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { SpreadsheetView } from './components/SpreadsheetView';
import { fetchDrivers, UnauthorizedError } from './services/driversService';
import type { DriverRecord } from './types/driver';

function AppShell() {
  // Token kept strictly in React memory (never persisted to localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [drivers, setDrivers] = useState<DriverRecord[]>([]);
  const [isLoadingDrivers, setIsLoadingDrivers] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [exportTrigger, setExportTrigger] = useState(0);

  const loadAllDrivers = useCallback(async (activeToken: string) => {
    setIsLoadingDrivers(true);
    setLoadError(null);
    try {
      const records = await fetchDrivers(activeToken);
      setDrivers(records);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        setToken(null);
        setDrivers([]);
        return;
      }
      setLoadError(
        err instanceof Error ? err.message : 'Não foi possível carregar os motoristas.'
      );
    } finally {
      setIsLoadingDrivers(false);
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    loadAllDrivers(token);
  }, [token, loadAllDrivers]);

  function handleLockSession() {
    setToken(null);
    setDrivers([]);
    setIsImportModalOpen(false);
  }

  if (!token) {
    return <LoginScreen onAuthenticated={(newToken) => setToken(newToken)} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 sticky top-0 z-30">
        <div className="max-w-[1400px] mx-auto flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <a
            href="#planilha"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            FrotaReg
          </a>

          {/* Zone 2: Concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#planilha"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Planilha
            </a>
            <a
              href="#resumo"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Resumo
            </a>
            <button
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Importar Lista
            </button>
            <button
              type="button"
              onClick={handleLockSession}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Bloquear PIN
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setExportTrigger((n) => n + 1)}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Exportar Excel
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {loadError ? (
          <div className="max-w-lg mx-auto mt-12 p-6 bg-white border border-red-200 rounded-xl space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              Erro ao carregar registros
            </h2>
            <p className="text-sm text-red-700">{loadError}</p>
            <button
              type="button"
              onClick={() => loadAllDrivers(token)}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              Tentar Novamente
            </button>
          </div>
        ) : (
          <SpreadsheetView
            token={token}
            drivers={drivers}
            isLoading={isLoadingDrivers}
            isImportModalOpen={isImportModalOpen}
            onOpenImportModal={() => setIsImportModalOpen(true)}
            onCloseImportModal={() => setIsImportModalOpen(false)}
            onDriversChange={setDrivers}
            onSessionExpired={handleLockSession}
            onLockSession={handleLockSession}
            externalExportTrigger={exportTrigger}
          />
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
