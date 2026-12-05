import React, { useMemo, useState } from 'react';
import {
  AutomatedTask,
  AutomationRule,
  AutomationTaskCategory,
  AutomationTrigger,
  Booking,
  GuestReview,
  Room,
} from '../types';
import { CheckIcon, CloseIcon, PlusIcon, ZapIcon } from './Icons';

interface TaskAutomationProps {
  rules: AutomationRule[];
  tasks: AutomatedTask[];
  rooms: Room[];
  bookings: Booking[];
  reviews: GuestReview[];
  onToggleRule: (ruleId: string) => void;
  onRunRuleNow: (ruleId: string) => void;
  onAddRule: (rule: Omit<AutomationRule, 'id' | 'runsCount' | 'lastRunAt'>) => void;
  onDeleteRule: (ruleId: string) => void;
  onToggleTaskStatus: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onClearCompletedTasks: () => void;
}

const TRIGGER_LABELS: Record<AutomationTrigger, string> = {
  'on-checkout': 'Check-out completato',
  'on-booking-confirmed': 'Prenotazione confermata',
  'before-arrival-24h': '24h prima dell’arrivo',
  'on-negative-review': 'Sentiment negativo (< 45/100)',
  'on-low-battery': 'Batteria serratura < 40%',
};

const CATEGORY_META: Record<
  AutomationTaskCategory,
  { label: string; dotColor: string; textColor: string }
> = {
  cleaning: { label: 'Pulizie', dotColor: 'bg-emerald-600', textColor: 'text-emerald-700' },
  communication: { label: 'Comunicazioni', dotColor: 'bg-indigo-600', textColor: 'text-indigo-700' },
  maintenance: { label: 'Manutenzione', dotColor: 'bg-amber-600', textColor: 'text-amber-700' },
  pricing: { label: 'Tariffe', dotColor: 'bg-slate-600', textColor: 'text-slate-700' },
};

const TaskAutomation: React.FC<TaskAutomationProps> = ({
  rules,
  tasks,
  rooms,
  bookings,
  reviews,
  onToggleRule,
  onRunRuleNow,
  onAddRule,
  onDeleteRule,
  onToggleTaskStatus,
  onDeleteTask,
  onClearCompletedTasks,
}) => {
  const [taskStatusFilter, setTaskStatusFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [taskCategoryFilter, setTaskCategoryFilter] = useState<'all' | AutomationTaskCategory>('all');
  const [modalOpen, setModalOpen] = useState(false);

  // New rule modal form
  const [ruleName, setRuleName] = useState('');
  const [ruleDesc, setRuleDesc] = useState('');
  const [ruleTrigger, setRuleTrigger] = useState<AutomationTrigger>('on-checkout');
  const [ruleCategory, setRuleCategory] = useState<AutomationTaskCategory>('cleaning');
  const [ruleAction, setRuleAction] = useState('');

  const kpis = useMemo(() => {
    const activeRules = rules.filter((r) => r.enabled).length;
    const totalRuns = rules.reduce((sum, r) => sum + r.runsCount, 0);
    const pendingTasks = tasks.filter((t) => t.status === 'pending').length;
    const completedTasks = tasks.filter((t) => t.status === 'completed').length;
    return { activeRules, totalRuns, pendingTasks, completedTasks };
  }, [rules, tasks]);

  const liveReadinessSummary = useMemo(() => {
    const cleaningRooms = rooms.filter((r) => r.status === 'cleaning').length;
    const confirmedBookings = bookings.filter((b) => b.status === 'confirmed').length;
    const criticalReviews = reviews.filter((r) => r.sentiment === 'negative' && !r.replied).length;
    return { cleaningRooms, confirmedBookings, criticalReviews };
  }, [rooms, bookings, reviews]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (taskStatusFilter !== 'all' && t.status !== taskStatusFilter) return false;
      if (taskCategoryFilter !== 'all' && t.category !== taskCategoryFilter) return false;
      return true;
    });
  }, [tasks, taskStatusFilter, taskCategoryFilter]);

  const handleCreateRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim() || !ruleAction.trim()) return;
    onAddRule({
      name: ruleName.trim(),
      description:
        ruleDesc.trim() ||
        `Automazione attiva su evento: ${TRIGGER_LABELS[ruleTrigger]}.`,
      trigger: ruleTrigger,
      category: ruleCategory,
      actionSummary: ruleAction.trim(),
      enabled: true,
    });
    setRuleName('');
    setRuleDesc('');
    setRuleAction('');
    setModalOpen(false);
  };

  return (
    <div className="space-y-6 animate-view-enter">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Task Automation e Flussi
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Regole automatiche per pulizie, comunicazioni agli ospiti, codici check-in e segnalazioni tecniche
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
        >
          <PlusIcon className="w-3.5 h-3.5" />
          Nuova Regola
        </button>
      </header>

      {/* KPI Strip */}
      <section aria-label="Riepilogo automazioni" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">Regole Attive</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {kpis.activeRules}
            <span className="text-sm font-medium text-slate-400"> / {rules.length}</span>
          </div>
          <div className="text-xs text-slate-500 mt-1">Workflow operativi abilitati</div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">Esecuzioni Totali</div>
          <div className="text-2xl font-bold text-indigo-700 font-mono tabular-nums">
            {kpis.totalRuns}
          </div>
          <div className="text-xs text-slate-500 mt-1">Azioni generate dal motore</div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">Task da Completare</div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums ${
              kpis.pendingTasks > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {kpis.pendingTasks}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {liveReadinessSummary.cleaningRooms} camere in pulizia · {liveReadinessSummary.confirmedBookings} arrivi
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">Task Completati</div>
          <div className="text-2xl font-bold text-emerald-700 font-mono tabular-nums">
            {kpis.completedTasks}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {liveReadinessSummary.criticalReviews} feedback critici aperti
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Automation Rules Column */}
        <section className="xl:col-span-6 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h3 className="font-display text-base font-bold text-slate-900">
              Regole di Automazione
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Attiva i trigger automatici o esegui un controllo immediato sui dati attuali
            </p>
          </div>

          <div className="divide-y divide-slate-100">
            {rules.map((rule) => {
              const cat = CATEGORY_META[rule.category];
              return (
                <div key={rule.id} className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`inline-flex items-center gap-1.5 font-semibold ${cat.textColor}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${cat.dotColor}`} aria-hidden="true" />
                          {cat.label}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-slate-600 font-medium">
                          Trigger: {TRIGGER_LABELS[rule.trigger]}
                        </span>
                      </div>
                      <h4 className="font-display text-sm font-bold text-slate-900">
                        {rule.name}
                      </h4>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {rule.description}
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={rule.enabled}
                      aria-label={`Attiva regola ${rule.name}`}
                      onClick={() => onToggleRule(rule.id)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                        rule.enabled ? 'bg-indigo-600' : 'bg-slate-200'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
                          rule.enabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-slate-500">
                      <span className="font-medium text-slate-700">{rule.actionSummary}</span>
                      <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {rule.runsCount} esecuzioni
                      </span>
                      {rule.lastRunAt && (
                        <>
                          <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">Ultima: {rule.lastRunAt}</span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onRunRuleNow(rule.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors"
                      >
                        <ZapIcon className="w-3.5 h-3.5" />
                        Esegui ora
                      </button>

                      {rule.id.startsWith('rule-custom-') && (
                        <button
                          type="button"
                          onClick={() => onDeleteRule(rule.id)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                        >
                          Elimina
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Automated Tasks Queue Column */}
        <section className="xl:col-span-6 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Coda Task Generati
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Completa un task di pulizia per rendere subito disponibile la camera
              </p>
            </div>

            <button
              type="button"
              disabled={kpis.completedTasks === 0}
              onClick={onClearCompletedTasks}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-45 self-start sm:self-auto"
            >
              Pulisci completati
            </button>
          </div>

          <div className="px-6 py-3 bg-slate-50/70 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Filtra stato task"
              className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80"
            >
              {[
                { id: 'all' as const, label: 'Tutti' },
                { id: 'pending' as const, label: 'Da fare' },
                { id: 'completed' as const, label: 'Completati' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTaskStatusFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    taskStatusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Filtra categoria task"
              value={taskCategoryFilter}
              onChange={(e) =>
                setTaskCategoryFilter(e.target.value as 'all' | AutomationTaskCategory)
              }
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
            >
              <option value="all">Tutte le categorie</option>
              <option value="cleaning">Pulizie</option>
              <option value="communication">Comunicazioni</option>
              <option value="maintenance">Manutenzione</option>
              <option value="pricing">Tariffe</option>
            </select>
          </div>

          {filteredTasks.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-medium text-slate-900">
                Nessun task nella coda selezionata
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Esegui una regola dal pannello laterale per generare nuove attività automatiche.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredTasks.map((task) => {
                const cat = CATEGORY_META[task.category];
                const isDone = task.status === 'completed';
                return (
                  <div
                    key={task.id}
                    className={`px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                      isDone ? 'bg-slate-50/50' : 'bg-white'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`inline-flex items-center gap-1.5 font-semibold ${cat.textColor}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${cat.dotColor}`} aria-hidden="true" />
                          {cat.label}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="font-medium text-slate-700">{task.targetLabel}</span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-slate-500">{task.dueAt}</span>
                      </div>

                      <p
                        className={`text-sm font-semibold ${
                          isDone ? 'line-through text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {task.title}
                      </p>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        Creato: {task.createdAt}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleTaskStatus(task.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                          isDone
                            ? 'text-slate-600 bg-slate-100 hover:bg-slate-200'
                            : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                        }`}
                      >
                        <CheckIcon className="w-3.5 h-3.5" />
                        {isDone ? 'Riapri' : 'Completa'}
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteTask(task.id)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                      >
                        Elimina
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Create Custom Automation Rule Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-rule-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md animate-modal-in overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 id="new-rule-title" className="font-display text-lg font-bold text-slate-900">
                Nuova Regola Automatica
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Chiudi finestra"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateRule} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nome regola *
                </label>
                <input
                  type="text"
                  required
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder="Es. Controllo kit cortesia pre-arrivo"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Evento trigger
                  </label>
                  <select
                    value={ruleTrigger}
                    onChange={(e) => setRuleTrigger(e.target.value as AutomationTrigger)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    {Object.entries(TRIGGER_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Categoria task
                  </label>
                  <select
                    value={ruleCategory}
                    onChange={(e) =>
                      setRuleCategory(e.target.value as AutomationTaskCategory)
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    {Object.entries(CATEGORY_META).map(([k, meta]) => (
                      <option key={k} value={k}>
                        {meta.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Azione generata *
                </label>
                <input
                  type="text"
                  required
                  value={ruleAction}
                  onChange={(e) => setRuleAction(e.target.value)}
                  placeholder="Es. Assegna verifica biancheria al personale"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Descrizione operativa
                </label>
                <textarea
                  rows={2}
                  value={ruleDesc}
                  onChange={(e) => setRuleDesc(e.target.value)}
                  placeholder="Dettagli facoltativi su cosa controlla questa automazione..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-none"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors"
                >
                  Salva Regola
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default TaskAutomation;
