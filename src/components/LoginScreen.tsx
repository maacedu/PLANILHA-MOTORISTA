import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Lock, ArrowRight, FileSpreadsheet, CheckSquare, FileDown } from 'lucide-react';
import { loginWithPin } from '../services/driversService';

interface LoginScreenProps {
  onAuthenticated: (token: string) => void;
}

export function LoginScreen({ onAuthenticated }: LoginScreenProps) {
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  async function handlePinSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = pin.trim();
    if (!cleaned) {
      setAuthError('Digite o PIN para acessar a planilha.');
      inputRef.current?.focus();
      return;
    }

    setIsLoading(true);
    setAuthError(null);
    try {
      const token = await loginWithPin(cleaned);
      onAuthenticated(token);
    } catch (error) {
      setAuthError(
        error instanceof Error
          ? error.message
          : 'Não foi possível validar o PIN. Tente novamente.'
      );
      setPin('');
      inputRef.current?.focus();
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            FrotaReg
          </span>
          <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
            Acesso Restrito por PIN
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-between">
            <div className="space-y-3">
              <p className="text-xs font-medium text-blue-700">
                Planilha de Cadastro de Motoristas
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                Digite o PIN para acessar a planilha
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                Gerencie os motoristas enviados para cadastro, atualize status e
                observações em tempo real e exporte relatórios completos em Excel.
              </p>
            </div>

            <form onSubmit={handlePinSubmit} className="pt-8 mt-6 border-t border-slate-200 space-y-4">
              <div>
                <label
                  htmlFor="access-pin-input"
                  className="block text-xs font-semibold text-slate-700 mb-2"
                >
                  PIN de Acesso
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 max-w-xs">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={inputRef}
                      id="access-pin-input"
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={12}
                      value={pin}
                      onChange={(e) => {
                        setPin(e.target.value.replace(/\s+/g, ''));
                        if (authError) setAuthError(null);
                      }}
                      placeholder="••••"
                      className="w-full h-11 pl-10 pr-10 text-lg font-mono tracking-[0.35em] bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin((v) => !v)}
                      aria-label={showPin ? 'Ocultar PIN' : 'Mostrar PIN'}
                      className="p-1.5 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2 rounded cursor-pointer"
                    >
                      {showPin ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading || pin.length === 0}
                    className="inline-flex items-center justify-center gap-2 h-11 px-5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{isLoading ? 'Verificando...' : 'Entrar'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {authError && (
                <p
                  role="alert"
                  className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 max-w-sm"
                >
                  {authError}
                </p>
              )}
            </form>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
            <h2 className="text-sm font-semibold text-slate-900">
              Recursos da planilha
            </h2>
            <ul className="space-y-4 text-sm text-slate-600">
              <li className="flex items-start gap-3">
                <FileSpreadsheet className="w-4 h-4 text-slate-700 mt-0.5 shrink-0" />
                <div>
                  <p className="font-medium text-slate-900">Edição direta na grade</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Adicione motoristas um a um ou cole uma lista inteira de uma vez.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <CheckSquare className="w-4 h-4 text-slate-700 mt-0.5 shrink-0" />
                <div>
                  <p className="font-medium text-slate-900">Status e observações</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Controle entre Enviado, Em Análise, Pendente Doc., Aprovado e Recusado.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <FileDown className="w-4 h-4 text-slate-700 mt-0.5 shrink-0" />
                <div>
                  <p className="font-medium text-slate-900">Exportação real para Excel</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Baixe um arquivo .xlsx com aba de motoristas e aba de resumo por status.
                  </p>
                </div>
              </li>
            </ul>
            <p className="text-xs text-slate-400 pt-3 border-t border-slate-100">
              Sem login Google · Acesso direto por PIN
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
