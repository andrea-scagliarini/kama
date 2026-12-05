import React, { useEffect, useState } from 'react';
import {
  AiServerStatusResponse,
  DEFAULT_AI_API_CONFIG,
  getAiServerStatus,
  testAiConnection,
} from '../services/geminiService';
import {
  AIApiConfig,
  AIDetailLevel,
  AIEnabledModules,
  AIResponseLanguage,
  AIToneOfVoice,
} from '../types';
import {
  CheckIcon,
  ShieldCheckIcon,
  SlidersIcon,
  SparklesIcon,
  ZapIcon,
} from './Icons';

interface AIApiSettingsProps {
  config: AIApiConfig;
  onUpdateConfig: (next: AIApiConfig) => void;
  onNavigateTab: (tab: string) => void;
  onNotify: (message: string) => void;
}

const TONE_OPTIONS: { id: AIToneOfVoice; label: string; desc: string }[] = [
  {
    id: 'cordiale_boutique',
    label: 'Cordiale Boutique',
    desc: 'Caloroso, curato e accogliente nello stile B&B italiano',
  },
  {
    id: 'formale_luxury',
    label: 'Formale Luxury',
    desc: 'Raffinato e istituzionale, ideale per clientela executive',
  },
  {
    id: 'informale_mediterraneo',
    label: 'Informale Mediterraneo',
    desc: 'Diretto, spontaneo e vicino all\'ospite',
  },
  {
    id: 'conciso_operativo',
    label: 'Conciso Operativo',
    desc: 'Sintetico e orientato ai numeri e alle azioni rapide',
  },
];

const LANGUAGE_OPTIONS: AIResponseLanguage[] = [
  'Italiano',
  'Inglese',
  'Bilingue IT/EN',
];

const DETAIL_OPTIONS: { id: AIDetailLevel; label: string }[] = [
  { id: 'sintetico', label: 'Sintetico' },
  { id: 'bilanciato', label: 'Bilanciato' },
  { id: 'approfondito', label: 'Approfondito' },
];

const MODULE_META: {
  key: keyof AIEnabledModules;
  label: string;
  desc: string;
  targetTab: string;
}[] = [
  {
    key: 'welcomeEmail',
    label: 'Email di Benvenuto Ospiti',
    desc: 'Generazione personalizzata messaggi pre-arrivo con check-in e colazione',
    targetTab: 'ai-assistant',
  },
  {
    key: 'requestConcierge',
    label: 'Concierge & Analisi Richieste',
    desc: 'Suggerimenti di risposta per richieste speciali degli ospiti',
    targetTab: 'ai-assistant',
  },
  {
    key: 'sentimentAnalysis',
    label: 'Analisi Sentiment Recensioni',
    desc: 'Valutazione automatica recensioni, topic e risposte suggerite',
    targetTab: 'sentiment',
  },
  {
    key: 'executiveInsights',
    label: 'Dashboard AI Insight',
    desc: 'Brief esecutivi strategici su ricavi, qualità e operatività',
    targetTab: 'ai-insights',
  },
  {
    key: 'invoiceComposer',
    label: 'Composizione Fattura AI',
    desc: 'Scomposizione voci fiscali, note di legge e email cortesia',
    targetTab: 'ai-invoice',
  },
  {
    key: 'occupancyForecast',
    label: 'Previsione Occupazione AI',
    desc: 'Simulazione curva domanda, range confidenza e ADR per camera',
    targetTab: 'occupancy-forecast',
  },
];

const TEST_PROMPTS = [
  'Scrivi un messaggio di benvenuto di 2 frasi per una coppia in arrivo venerdì nella Suite Tramonto.',
  'Riassumi in 2 punti come incentivare prenotazioni dirette rispetto alle OTA.',
  'Prepara una risposta breve e cortese a un ospite che chiede un late check-out alle 13:00.',
];

const AIApiSettings: React.FC<AIApiSettingsProps> = ({
  config,
  onUpdateConfig,
  onNavigateTab,
  onNotify,
}) => {
  const [draft, setDraft] = useState<AIApiConfig>(config);
  const [serverStatus, setServerStatus] = useState<AiServerStatusResponse | null>(
    null
  );
  const [statusError, setStatusError] = useState<string | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);

  const [testPrompt, setTestPrompt] = useState(TEST_PROMPTS[0]);
  const [testing, setTesting] = useState(false);
  const [testReply, setTestReply] = useState<string | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  const checkStatus = async () => {
    setLoadingStatus(true);
    setStatusError(null);
    try {
      const res = await getAiServerStatus();
      setServerStatus(res);
    } catch (err) {
      setStatusError(
        err instanceof Error
          ? err.message
          : 'Impossibile verificare il proxy server AI.'
      );
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    checkStatus();
  }, []);

  const hasUnsavedChanges = JSON.stringify(draft) !== JSON.stringify(config);
  const activeModulesCount = Object.values(draft.enabledModules).filter(Boolean).length;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateConfig(draft);
    onNotify('Configurazione API AI salvata e applicata a tutti i moduli');
  };

  const handleReset = () => {
    setDraft(DEFAULT_AI_API_CONFIG);
    onUpdateConfig(DEFAULT_AI_API_CONFIG);
    onNotify('Configurazione AI ripristinata ai valori predefiniti');
  };

  const handleToggleModule = (key: keyof AIEnabledModules) => {
    const next: AIApiConfig = {
      ...draft,
      enabledModules: {
        ...draft.enabledModules,
        [key]: !draft.enabledModules[key],
      },
    };
    setDraft(next);
    onUpdateConfig(next);
  };

  const handleRunLiveTest = async () => {
    setTesting(true);
    setTestError(null);
    setTestReply(null);
    try {
      const result = await testAiConnection(testPrompt, draft);
      setTestReply(result.reply);
      onNotify('Test proxy AI completato con successo');
    } catch (err) {
      setTestError(
        err instanceof Error ? err.message : 'Test di connessione AI fallito.'
      );
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-6 animate-view-enter">
      {/* Header */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Configura API AI
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Gestione centralizzata del proxy server-side, stile comunicativo, moduli attivi e verifica live
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleReset}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Ripristina predefiniti
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!hasUnsavedChanges}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors"
          >
            <CheckIcon className="w-3.5 h-3.5" />
            {hasUnsavedChanges ? 'Salva configurazione' : 'Configurazione salvata'}
          </button>
        </div>
      </header>

      {/* Server-side Proxy Security & Readiness Banner */}
      <section className="bg-white rounded-xl border border-slate-200 p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <span className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
              <ShieldCheckIcon className="w-5 h-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Architettura Proxy Server-Side Protetta
                </h3>
                {!loadingStatus && serverStatus && (
                  <span
                    className={`text-xs font-semibold ${
                      serverStatus.serverKeyConfigured
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}
                  >
                    ·{' '}
                    {serverStatus.serverKeyConfigured
                      ? 'Credenziali ambiente attive sul server'
                      : 'Variabile ambiente server da configurare'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed max-w-2xl">
                Le chiavi API restano esclusivamente nelle variabili d&apos;ambiente del server (<span className="font-mono text-slate-700">/api/gemini/*</span>) e non vengono mai esposte nel browser. Qui personalizzi comportamento, tono e attivazione di ogni modulo AI della struttura.
              </p>
              {statusError && (
                <p className="text-xs text-rose-700 font-medium mt-1.5">
                  {statusError}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0 border-t md:border-t-0 pt-3 md:pt-0 border-slate-100">
            <div className="text-right">
              <div className="text-[11px] text-slate-500">Moduli attivi</div>
              <div className="font-mono tabular-nums text-lg font-bold text-slate-900">
                {activeModulesCount} / {MODULE_META.length}
              </div>
            </div>
            <button
              type="button"
              onClick={checkStatus}
              disabled={loadingStatus}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors"
            >
              {loadingStatus ? 'Verifica...' : 'Ricontrolla proxy'}
            </button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left Column: AI Profile & Prompt Governance Form */}
        <form onSubmit={handleSave} className="xl:col-span-7 space-y-6">
          <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
            <div className="flex items-center gap-2.5">
              <SlidersIcon className="w-4 h-4 text-indigo-600" />
              <h3 className="font-display text-base font-bold text-slate-900">
                Profilo Comunicativo &amp; Parametri Prompt
              </h3>
            </div>

            {/* Tone of Voice */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Tono di voce ospitalità
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {TONE_OPTIONS.map((tone) => {
                  const selected = draft.tone === tone.id;
                  return (
                    <button
                      key={tone.id}
                      type="button"
                      onClick={() => setDraft({ ...draft, tone: tone.id })}
                      className={`text-left p-3.5 rounded-xl border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                        selected
                          ? 'border-indigo-600 bg-indigo-50/50 ring-1 ring-indigo-600/20'
                          : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50/60'
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-900">
                        {tone.label}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                        {tone.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Language & Detail Level */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Lingua predefinita output AI
                </label>
                <div className="inline-flex w-full p-1 bg-slate-100 rounded-lg border border-slate-200/80">
                  {LANGUAGE_OPTIONS.map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setDraft({ ...draft, responseLanguage: lang })}
                      className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        draft.responseLanguage === lang
                          ? 'bg-white text-slate-900 shadow-sm font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {lang}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Livello di dettaglio risposte
                </label>
                <div className="inline-flex w-full p-1 bg-slate-100 rounded-lg border border-slate-200/80">
                  {DETAIL_OPTIONS.map((det) => (
                    <button
                      key={det.id}
                      type="button"
                      onClick={() => setDraft({ ...draft, detailLevel: det.id })}
                      className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        draft.detailLevel === det.id
                          ? 'bg-white text-slate-900 shadow-sm font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {det.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Property Signature & Breakfast Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="ai-property-signature"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Firma / Intestazione Struttura
                </label>
                <input
                  id="ai-property-signature"
                  type="text"
                  maxLength={140}
                  value={draft.propertySignature}
                  onChange={(e) =>
                    setDraft({ ...draft, propertySignature: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div>
                <label
                  htmlFor="ai-ota-commission"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Commissione OTA di riferimento (%)
                </label>
                <input
                  id="ai-ota-commission"
                  type="number"
                  min={0}
                  max={35}
                  step={0.5}
                  value={draft.defaultOtaCommissionPct}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      defaultOtaCommissionPct: Math.min(
                        35,
                        Math.max(0, Number(e.target.value) || 0)
                      ),
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="ai-breakfast-info"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Dettagli Colazione &amp; Accoglienza (iniettati nelle email AI)
              </label>
              <input
                id="ai-breakfast-info"
                type="text"
                maxLength={140}
                value={draft.breakfastInfo}
                onChange={(e) =>
                  setDraft({ ...draft, breakfastInfo: e.target.value })
                }
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="ai-brand-context"
                  className="text-xs font-semibold text-slate-700"
                >
                  Contesto Struttura &amp; Regole Personalizzate
                </label>
                <span className="font-mono text-[11px] text-slate-400">
                  {draft.customBrandContext.length}/450
                </span>
              </div>
              <textarea
                id="ai-brand-context"
                rows={3}
                maxLength={450}
                value={draft.customBrandContext}
                onChange={(e) =>
                  setDraft({ ...draft, customBrandContext: e.target.value })
                }
                placeholder="Descrivi punti di forza del B&B, politiche check-in, transfer, parcheggio o linee guida tariffarie..."
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-none"
              />
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                Le direttive vengono applicate lato server a ogni chiamata AI.
              </span>
              <button
                type="submit"
                disabled={!hasUnsavedChanges}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors"
              >
                <CheckIcon className="w-3.5 h-3.5" />
                Salva modifiche
              </button>
            </div>
          </section>

          {/* Live Connection & Prompt Testbench */}
          <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ZapIcon className="w-4 h-4 text-indigo-600" />
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Test Live Connessione &amp; Stile AI
                  </h3>
                  <p className="text-xs text-slate-500">
                    Invia una richiesta reale al proxy server per verificare risposta e tono configurati
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <textarea
                rows={2}
                value={testPrompt}
                onChange={(e) => setTestPrompt(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="text-slate-400 font-medium">Esempi:</span>
                  {TEST_PROMPTS.map((p, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setTestPrompt(p)}
                      className="text-slate-600 hover:text-indigo-700 underline underline-offset-2 decoration-slate-300"
                    >
                      Test {idx + 1}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={testing}
                  onClick={handleRunLiveTest}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors"
                >
                  <SparklesIcon className="w-3.5 h-3.5" />
                  {testing ? 'Invio test in corso...' : 'Esegui Test Live'}
                </button>
              </div>
            </div>

            {testError && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
              >
                <span className="font-semibold">Errore risposta server: </span>
                {testError}
              </div>
            )}

            {testReply && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                <div className="text-[11px] font-semibold text-emerald-700">
                  Risposta live ricevuta con il profilo configurato
                </div>
                <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {testReply}
                </p>
              </div>
            )}
          </section>
        </form>

        {/* Right Column: Module Activation Matrix & Endpoint Catalog */}
        <section className="xl:col-span-5 bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-100">
            <h3 className="font-display text-base font-bold text-slate-900">
              Moduli &amp; Endpoint AI Collegati
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Abilita o sospendi singole automazioni AI con effetto immediato
            </p>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {MODULE_META.map((mod) => {
              const enabled = draft.enabledModules[mod.key];
              const endpointInfo = serverStatus?.endpoints.find(
                (ep) => ep.id === mod.key
              );
              return (
                <div
                  key={mod.key}
                  className="px-6 py-4 flex items-start justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {mod.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                      {mod.desc}
                    </p>
                    <div className="mt-2 flex items-center gap-3 text-[11px]">
                      <span className="font-mono text-slate-400">
                        {endpointInfo?.path ?? '/api/gemini/*'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigateTab(mod.targetTab)}
                        className="font-semibold text-indigo-700 hover:text-indigo-800"
                      >
                        Apri modulo →
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    aria-label={`Attiva o disattiva ${mod.label}`}
                    onClick={() => handleToggleModule(mod.key)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      enabled ? 'bg-indigo-600' : 'bg-slate-200'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                        enabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};

export default AIApiSettings;
