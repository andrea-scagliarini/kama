import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Booking,
  EnergyAutomationRules,
  HousekeepingStage,
  HvacMode,
  LightingScene,
  LinenStockItem,
  MaintenanceCategory,
  MaintenancePriority,
  MaintenanceTicket,
  Room,
  RoomDomoticsState,
  RoomHousekeepingState,
  RoomStatus,
} from '../types';
import {
  calculateRoomPowerWatts,
  computeHourlyEnergyProfile,
  HOUSEKEEPING_STAFF_LIST,
} from '../services/housekeepingDomoticsService';
import {
  AlertTriangleIcon,
  CheckIcon,
  ClipboardCheckIcon,
  CloseIcon,
  LeafIcon,
  LightbulbIcon,
  LockIcon,
  PlusIcon,
  ThermometerIcon,
  UnlockIcon,
  WrenchIcon,
  ZapIcon,
} from './Icons';

interface HousekeepingDomoticsHubProps {
  rooms: Room[];
  bookings: Booking[];
  housekeepingStates: RoomHousekeepingState[];
  onUpdateHousekeepingStates: React.Dispatch<React.SetStateAction<RoomHousekeepingState[]>>;
  linenStock: LinenStockItem[];
  onUpdateLinenStock: React.Dispatch<React.SetStateAction<LinenStockItem[]>>;
  domoticsStates: RoomDomoticsState[];
  onUpdateDomoticsStates: React.Dispatch<React.SetStateAction<RoomDomoticsState[]>>;
  energyRules: EnergyAutomationRules;
  onUpdateEnergyRules: React.Dispatch<React.SetStateAction<EnergyAutomationRules>>;
  onUpdateRoomStatus: (roomId: string, status: RoomStatus) => void;
  onCreateMaintenanceTicket: (
    ticket: Omit<MaintenanceTicket, 'id' | 'reportedAt'>,
    markRoomMaintenance: boolean
  ) => void;
  onNotify: (msg: string) => void;
}

type HubViewMode = 'housekeeping' | 'domotics' | 'energy';
type HkFilter = 'all' | 'dirty' | 'in-progress' | 'ready';

const STAGE_LABELS: Record<HousekeepingStage, string> = {
  dirty: 'Da Pulire',
  'in-progress': 'In Pulizia',
  inspecting: 'In Ispezione',
  ready: 'Pronta',
};

const STAGE_TEXT_COLORS: Record<HousekeepingStage, string> = {
  dirty: 'text-amber-700 dark:text-amber-400',
  'in-progress': 'text-indigo-700 dark:text-indigo-400',
  inspecting: 'text-sky-700 dark:text-sky-400',
  ready: 'text-emerald-700 dark:text-emerald-400',
};

const HVAC_LABELS: Record<HvacMode, string> = {
  cool: 'Raffrescamento',
  heat: 'Riscaldamento',
  eco: 'Eco Auto',
  fan: 'Ventilazione',
  off: 'Spento',
};

const SCENE_CONFIG: Record<
  LightingScene,
  { label: string; lightsOn: boolean; brightness: number }
> = {
  welcome: { label: 'Benvenuto', lightsOn: true, brightness: 75 },
  relax: { label: 'Relax Sera', lightsOn: true, brightness: 45 },
  cleaning: { label: 'Pulizia 100%', lightsOn: true, brightness: 100 },
  off: { label: 'Tutto Spento', lightsOn: false, brightness: 0 },
};

const formatTimer = (totalSeconds: number): string => {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const nowTimeLabel = () =>
  `Oggi, ${new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;

const HousekeepingDomoticsHub: React.FC<HousekeepingDomoticsHubProps> = ({
  rooms,
  bookings,
  housekeepingStates,
  onUpdateHousekeepingStates,
  linenStock,
  onUpdateLinenStock,
  domoticsStates,
  onUpdateDomoticsStates,
  energyRules,
  onUpdateEnergyRules,
  onUpdateRoomStatus,
  onCreateMaintenanceTicket,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<HubViewMode>('housekeeping');
  const [hkFilter, setHkFilter] = useState<HkFilter>('all');
  const [selectedRoomId, setSelectedRoomId] = useState<string>(rooms[0]?.id ?? '101');

  // Quick Issue Report Modal (for mobile housekeeping staff)
  const [issueRoomId, setIssueRoomId] = useState<string | null>(null);
  const [issueTitle, setIssueTitle] = useState('');
  const [issueCategory, setIssueCategory] = useState<MaintenanceCategory>('hvac');
  const [issuePriority, setIssuePriority] = useState<MaintenancePriority>('high');
  const [issueBlockRoom, setIssueBlockRoom] = useState(false);

  // Live 1-second timer tick for active housekeeping cleanings
  const hasRunningTimer = housekeepingStates.some((h) => h.timerRunning);
  useEffect(() => {
    if (!hasRunningTimer) return;
    const interval = window.setInterval(() => {
      onUpdateHousekeepingStates((prev) =>
        prev.map((item) =>
          item.timerRunning ? { ...item, elapsedSeconds: item.elapsedSeconds + 1 } : item
        )
      );
    }, 1000);
    return () => window.clearInterval(interval);
  }, [hasRunningTimer, onUpdateHousekeepingStates]);

  const hkByRoom = useMemo(
    () => new Map(housekeepingStates.map((h) => [h.roomId, h])),
    [housekeepingStates]
  );
  const domoticsByRoom = useMemo(
    () => new Map(domoticsStates.map((d) => [d.roomId, d])),
    [domoticsStates]
  );

  // Operational stats (strictly PII-free so Housekeeping role stays compliant)
  const hkSummary = useMemo(() => {
    const dirty = housekeepingStates.filter((h) => h.stage === 'dirty').length;
    const inProgress = housekeepingStates.filter(
      (h) => h.stage === 'in-progress' || h.stage === 'inspecting'
    ).length;
    const ready = housekeepingStates.filter((h) => h.stage === 'ready').length;
    return { dirty, inProgress, ready };
  }, [housekeepingStates]);

  const energySummary = useMemo(() => {
    const totalWatts = domoticsStates.reduce((sum, d) => sum + d.currentPowerWatts, 0);
    const totalTodayKwh = domoticsStates.reduce((sum, d) => sum + d.todayKwh, 0);
    const totalBaselineKwh = domoticsStates.reduce((sum, d) => sum + d.baselineKwh, 0);
    const savedKwh = Math.max(0, totalBaselineKwh - totalTodayKwh);
    const savedEurToday = savedKwh * energyRules.tariffEurPerKwh;
    const estimatedMonthlySavingsEur = savedEurToday * 30;
    const co2SavedKg = savedKwh * 0.29; // Italian electricity grid average ~0.29 kg CO2/kWh
    const alertsCount = domoticsStates.filter(
      (d) => (d.windowOpen && d.hvacPower) || d.lockBatteryPct < 40
    ).length;

    return {
      totalKw: totalWatts / 1000,
      totalTodayKwh,
      savedKwh,
      savedEurToday,
      estimatedMonthlySavingsEur,
      co2SavedKg,
      alertsCount,
    };
  }, [domoticsStates, energyRules.tariffEurPerKwh]);

  const hourlyEnergyData = useMemo(
    () => computeHourlyEnergyProfile(domoticsStates),
    [domoticsStates]
  );

  const perRoomEnergyData = useMemo(
    () =>
      rooms.map((room) => {
        const d = domoticsByRoom.get(room.id);
        return {
          name: room.id,
          roomName: room.name,
          oggiKwh: Number((d?.todayKwh ?? 0).toFixed(1)),
          baselineKwh: Number((d?.baselineKwh ?? 0).toFixed(1)),
          potenzaKw: Number(((d?.currentPowerWatts ?? 0) / 1000).toFixed(2)),
        };
      }),
    [rooms, domoticsByRoom]
  );

  const filteredRooms = useMemo(() => {
    return rooms.filter((room) => {
      const hk = hkByRoom.get(room.id);
      if (!hk) return true;
      if (hkFilter === 'all') return true;
      if (hkFilter === 'in-progress') {
        return hk.stage === 'in-progress' || hk.stage === 'inspecting';
      }
      return hk.stage === hkFilter;
    });
  }, [rooms, hkByRoom, hkFilter]);

  const updateRoomDomotics = (
    roomId: string,
    updater: (prev: RoomDomoticsState) => RoomDomoticsState
  ) => {
    onUpdateDomoticsStates((prev) =>
      prev.map((d) => {
        if (d.roomId !== roomId) return d;
        const next = updater(d);
        return {
          ...next,
          currentPowerWatts: calculateRoomPowerWatts(next),
          lastUpdatedAt: nowTimeLabel(),
        };
      })
    );
  };

  const handleSetHousekeepingStage = (roomId: string, nextStage: HousekeepingStage) => {
    onUpdateHousekeepingStates((prev) =>
      prev.map((h) => {
        if (h.roomId !== roomId) return h;
        const completedChecklist =
          nextStage === 'ready'
            ? h.checklist.map((item) => ({ ...item, completed: true }))
            : h.checklist;
        return {
          ...h,
          stage: nextStage,
          timerRunning: nextStage === 'in-progress',
          lastCleanedAt: nextStage === 'ready' ? nowTimeLabel() : h.lastCleanedAt,
          checklist: completedChecklist,
        };
      })
    );

    if (nextStage === 'in-progress') {
      onUpdateRoomStatus(roomId, 'cleaning');
      if (energyRules.cleaningLightBoost) {
        updateRoomDomotics(roomId, (d) => ({
          ...d,
          lightsOn: true,
          lightBrightnessPct: 100,
          lightingScene: 'cleaning',
          ecoModeActive: false,
        }));
      }
    } else if (nextStage === 'ready') {
      onUpdateRoomStatus(roomId, 'available');
      if (energyRules.autoEcoOnCheckout) {
        updateRoomDomotics(roomId, (d) => ({
          ...d,
          hvacPower: false,
          hvacMode: 'eco',
          lightsOn: false,
          lightBrightnessPct: 0,
          lightingScene: 'off',
          ecoModeActive: true,
        }));
      }
      onNotify(`Camera ${roomId} completata, ispezionata e impostata in Eco Standby`);
    }
  };

  const handleToggleChecklistItem = (roomId: string, itemId: string) => {
    onUpdateHousekeepingStates((prev) =>
      prev.map((h) => {
        if (h.roomId !== roomId) return h;
        const updatedChecklist = h.checklist.map((c) =>
          c.id === itemId ? { ...c, completed: !c.completed } : c
        );
        const allChecked = updatedChecklist.every((c) => c.completed);
        return {
          ...h,
          checklist: updatedChecklist,
          stage: allChecked && h.stage !== 'ready' ? 'inspecting' : h.stage,
        };
      })
    );
  };

  const handleToggleTimer = (roomId: string) => {
    onUpdateHousekeepingStates((prev) =>
      prev.map((h) =>
        h.roomId === roomId
          ? {
              ...h,
              timerRunning: !h.timerRunning,
              stage: !h.timerRunning && h.stage === 'dirty' ? 'in-progress' : h.stage,
            }
          : h
      )
    );
  };

  const handleApplyGlobalEcoVacant = () => {
    let count = 0;
    onUpdateDomoticsStates((prev) =>
      prev.map((d) => {
        const room = rooms.find((r) => r.id === d.roomId);
        const isVacant = room?.status === 'available' || !d.presenceDetected;
        if (!isVacant) return d;
        count += 1;
        const next: RoomDomoticsState = {
          ...d,
          hvacPower: false,
          hvacMode: 'eco',
          targetTempC: 20,
          lightsOn: false,
          lightBrightnessPct: 0,
          lightingScene: 'off',
          ecoModeActive: true,
          lastUpdatedAt: nowTimeLabel(),
        };
        return { ...next, currentPowerWatts: calculateRoomPowerWatts(next) };
      })
    );
    onNotify(`Modalità Eco Globale attivata su ${count} camere libere`);
  };

  const handleToggleWindowSensor = (roomId: string) => {
    const current = domoticsByRoom.get(roomId);
    if (!current) return;
    const nextOpen = !current.windowOpen;
    updateRoomDomotics(roomId, (d) => {
      const shouldSuspendHvac = nextOpen && energyRules.suspendHvacOnWindowOpen && d.hvacPower;
      return {
        ...d,
        windowOpen: nextOpen,
        hvacPower: shouldSuspendHvac ? false : d.hvacPower,
        hvacMode: shouldSuspendHvac ? 'off' : d.hvacMode,
      };
    });
    if (nextOpen && energyRules.suspendHvacOnWindowOpen && current.hvacPower) {
      onNotify(`Camera ${roomId}: finestra aperta rilevata · climatizzazione sospesa automaticamente`);
    }
  };

  const handleSubmitQuickIssue = (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueRoomId || !issueTitle.trim()) return;
    onCreateMaintenanceTicket(
      {
        roomId: issueRoomId,
        title: issueTitle.trim(),
        category: issueCategory,
        priority: issuePriority,
        status: 'open',
        assignedTo: 'Manutentore interno',
        estimatedCost: 50,
        notes: 'Segnalato direttamente da Housekeeping Mobile',
      },
      issueBlockRoom
    );
    setIssueRoomId(null);
    setIssueTitle('');
    setIssueBlockRoom(false);
  };

  const activeHkRoom = rooms.find((r) => r.id === selectedRoomId) ?? rooms[0];
  const activeHkState = activeHkRoom ? hkByRoom.get(activeHkRoom.id) : undefined;
  const activeDomotics = activeHkRoom ? domoticsByRoom.get(activeHkRoom.id) : undefined;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Housekeeping Mobile, Domotica &amp; Energia
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Operatività pulizie touch-first per il team ai piani, controllo climatizzazione/accessi IoT e monitoraggio consumi energetici.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleApplyGlobalEcoVacant}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors whitespace-nowrap shrink-0"
          >
            <LeafIcon className="w-4 h-4" />
            <span>Eco Globale Camere Libere</span>
          </button>
        </div>
      </div>

      {/* Unified KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Stato Pulizie Oggi
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-100">
              {hkSummary.ready}/{rooms.length}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              pronte · {hkSummary.dirty + hkSummary.inProgress} in coda
            </span>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Assorbimento Live Struttura
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-100">
              {energySummary.totalKw.toFixed(2)} kW
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {energySummary.totalTodayKwh.toFixed(1)} kWh oggi
            </span>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Risparmio Eco Stimato
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              € {energySummary.estimatedMonthlySavingsEur.toFixed(0)}/mese
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              -{energySummary.co2SavedKg.toFixed(1)} kg CO₂ oggi
            </span>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Avvisi Sensori IoT
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`font-mono tabular-nums text-2xl font-bold ${
                energySummary.alertsCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {energySummary.alertsCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {energySummary.alertsCount > 0
                ? 'finestra/batteria da verificare'
                : 'tutti i sensori nominali'}
            </span>
          </div>
        </div>
      </div>

      {/* Primary Mode Switcher (Touch-friendly ≥44px) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200/70 dark:border-slate-700/70 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setViewMode('housekeeping')}
            className={`flex-1 sm:flex-initial min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              viewMode === 'housekeeping'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ClipboardCheckIcon className="w-4 h-4" />
            <span>Housekeeping Mobile</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('domotics')}
            className={`flex-1 sm:flex-initial min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              viewMode === 'domotics'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ThermometerIcon className="w-4 h-4" />
            <span>Domotica Camere</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('energy')}
            className={`flex-1 sm:flex-initial min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              viewMode === 'energy'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ZapIcon className="w-4 h-4" />
            <span>Consumi &amp; Automazioni</span>
          </button>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          Tariffa energia € {energyRules.tariffEurPerKwh.toFixed(2)}/kWh
        </div>
      </div>

      {/* VIEW 1: HOUSEKEEPING MOBILE (TOUCH-FIRST + MULTI-COLUMN DESKTOP) */}
      {viewMode === 'housekeeping' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Turnaround Queue & Quick Filters */}
          <div className="lg:col-span-5 space-y-4">
            {/* Mobile-Friendly Filter Bar */}
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'all', label: `Tutte (${rooms.length})` },
                  { id: 'dirty', label: `Da Pulire (${hkSummary.dirty})` },
                  { id: 'in-progress', label: `In Corso (${hkSummary.inProgress})` },
                  { id: 'ready', label: `Pronte (${hkSummary.ready})` },
                ] as { id: HkFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setHkFilter(tab.id)}
                  className={`min-h-[44px] px-2 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                    hkFilter === tab.id
                      ? 'bg-slate-900 dark:bg-indigo-600 text-white border-slate-900 dark:border-indigo-600'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Interactive Room List */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
              {filteredRooms.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  Nessuna camera in questo stato.
                </div>
              ) : (
                filteredRooms.map((room) => {
                  const hk = hkByRoom.get(room.id);
                  const dom = domoticsByRoom.get(room.id);
                  if (!hk) return null;
                  const doneTasks = hk.checklist.filter((c) => c.completed).length;
                  const pct = Math.round((doneTasks / hk.checklist.length) * 100);
                  const isSelected = activeHkRoom?.id === room.id;
                  const activeStay = bookings.find(
                    (b) => b.roomId === room.id && (b.status === 'checked-in' || b.status === 'confirmed')
                  );

                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => setSelectedRoomId(room.id)}
                      className={`w-full text-left p-4 min-h-[76px] transition-colors flex flex-col gap-2 ${
                        isSelected
                          ? 'bg-indigo-50/70 dark:bg-indigo-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                              Camera {room.id} · {room.name}
                            </span>
                            {hk.priority === 'urgent' && (
                              <span className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                                Priorità Arrivo
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span>Piano {room.floor ?? 1}</span>
                            <span aria-hidden="true">·</span>
                            <span>{hk.assignedStaff}</span>
                            {activeStay && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {activeStay.guestsCount} ospiti
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className={`text-xs font-semibold ${STAGE_TEXT_COLORS[hk.stage]}`}>
                            {STAGE_LABELS[hk.stage]}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                            {hk.timerRunning ? `${formatTimer(hk.elapsedSeconds)} ●` : `${doneTasks}/${hk.checklist.length} passi`}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              hk.stage === 'ready' ? 'bg-emerald-500' : 'bg-indigo-600'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        {dom?.windowOpen && (
                          <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                            Finestra aperta
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Linen & Amenities Quick Stock Counter */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  Scorte Biancheria &amp; Kit Cortesia
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">Carrello piani</span>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {linenStock.map((item) => {
                  const isLow = item.inStock <= item.minThreshold;
                  return (
                    <div
                      key={item.id}
                      className="px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {item.name}
                        </div>
                        <div
                          className={`text-[11px] mt-0.5 ${
                            isLow
                              ? 'text-amber-600 dark:text-amber-400 font-semibold'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {isLow ? `Sotto soglia minima (${item.minThreshold})` : `Soglia min: ${item.minThreshold} ${item.unit}`}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          aria-label={`Riduci ${item.name}`}
                          onClick={() =>
                            onUpdateLinenStock((prev) =>
                              prev.map((s) =>
                                s.id === item.id
                                  ? { ...s, inStock: Math.max(0, s.inStock - 1) }
                                  : s
                              )
                            )
                          }
                          className="min-w-[40px] min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          −
                        </button>
                        <span className="w-10 text-center font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100">
                          {item.inStock}
                        </span>
                        <button
                          type="button"
                          aria-label={`Aumenta ${item.name}`}
                          onClick={() =>
                            onUpdateLinenStock((prev) =>
                              prev.map((s) =>
                                s.id === item.id ? { ...s, inStock: s.inStock + 1 } : s
                              )
                            )
                          }
                          className="min-w-[40px] min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Right Column: Active Room Mobile Checklist & Live Timer */}
          {activeHkRoom && activeHkState && (
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>Piano {activeHkRoom.floor ?? 1}</span>
                    <span aria-hidden="true">·</span>
                    <span className={`font-semibold ${STAGE_TEXT_COLORS[activeHkState.stage]}`}>
                      {STAGE_LABELS[activeHkState.stage]}
                    </span>
                    {activeHkState.lastCleanedAt && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">Ultimo riassetto: {activeHkState.lastCleanedAt}</span>
                      </>
                    )}
                  </div>
                  <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                    Camera {activeHkRoom.id} · {activeHkRoom.name}
                  </h2>
                </div>

                {/* Live Cleaning Timer & Staff Assignment */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="px-3.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100">
                    {formatTimer(activeHkState.elapsedSeconds)}{' '}
                    <span className="text-[11px] font-normal text-slate-400">
                      / {activeHkState.estimatedMinutes}m
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleTimer(activeHkRoom.id)}
                    className={`min-h-[44px] px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      activeHkState.timerRunning
                        ? 'bg-amber-600 hover:bg-amber-700 text-white'
                        : 'bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 text-white'
                    }`}
                  >
                    {activeHkState.timerRunning ? 'Pausa Timer' : 'Avvia Timer'}
                  </button>
                </div>
              </div>

              <div className="p-5 space-y-5">
                {/* Staff & Notes Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      Addetta/o assegnato
                    </label>
                    <select
                      value={activeHkState.assignedStaff}
                      onChange={(e) => {
                        const staff = e.target.value;
                        onUpdateHousekeepingStates((prev) =>
                          prev.map((h) =>
                            h.roomId === activeHkRoom.id ? { ...h, assignedStaff: staff } : h
                          )
                        );
                      }}
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      {HOUSEKEEPING_STAFF_LIST.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      Priorità operativa
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'urgent', label: 'Urgente' },
                          { id: 'normal', label: 'Normale' },
                          { id: 'low', label: 'Bassa' },
                        ] as const
                      ).map((prio) => (
                        <button
                          key={prio.id}
                          type="button"
                          onClick={() =>
                            onUpdateHousekeepingStates((prev) =>
                              prev.map((h) =>
                                h.roomId === activeHkRoom.id ? { ...h, priority: prio.id } : h
                              )
                            )
                          }
                          className={`min-h-[44px] text-xs font-semibold rounded-lg border transition-colors ${
                            activeHkState.priority === prio.id
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {prio.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {activeHkState.notes && (
                  <div className="px-4 py-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200">
                    <strong>Nota operativa:</strong> {activeHkState.notes}
                  </div>
                )}

                {/* Touch-Friendly Turnaround Checklist */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Checklist Standard Qualità Camera
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {activeHkState.checklist.filter((c) => c.completed).length}/
                      {activeHkState.checklist.length} completati
                    </span>
                  </div>

                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    {activeHkState.checklist.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleToggleChecklistItem(activeHkRoom.id, item.id)}
                        className="w-full min-h-[52px] px-4 py-3 flex items-center gap-3 text-left bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                      >
                        <span
                          className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            item.completed
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                          }`}
                        >
                          {item.completed && <CheckIcon className="w-4 h-4" />}
                        </span>
                        <span
                          className={`text-sm ${
                            item.completed
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-800 dark:text-slate-100 font-medium'
                          }`}
                        >
                          {item.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quick Domotics Shortcut Bar inside Housekeeping */}
                {activeDomotics && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                      <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200 font-semibold">
                        {activeDomotics.ambientTempC.toFixed(1)}°C
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Luci {activeDomotics.lightsOn ? `${activeDomotics.lightBrightnessPct}%` : 'spente'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{activeDomotics.doorLocked ? 'Porta chiusa' : 'Porta sbloccata'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          updateRoomDomotics(activeHkRoom.id, (d) => ({
                            ...d,
                            lightsOn: !d.lightsOn,
                            lightBrightnessPct: !d.lightsOn ? 100 : 0,
                            lightingScene: !d.lightsOn ? 'cleaning' : 'off',
                          }))
                        }
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <LightbulbIcon className="w-4 h-4" />
                        <span>{activeDomotics.lightsOn ? 'Spegni Luci' : 'Luci Pulizia 100%'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateRoomDomotics(activeHkRoom.id, (d) => ({
                            ...d,
                            doorLocked: !d.doorLocked,
                          }))
                        }
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {activeDomotics.doorLocked ? (
                          <UnlockIcon className="w-4 h-4" />
                        ) : (
                          <LockIcon className="w-4 h-4" />
                        )}
                        <span>{activeDomotics.doorLocked ? 'Apri Porta' : 'Chiudi Porta'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Primary Thumb-Zone Action Footer */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleSetHousekeepingStage(activeHkRoom.id, 'in-progress')}
                    className="min-h-[48px] px-4 py-2.5 text-xs font-semibold rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors"
                  >
                    Inizia Pulizia
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetHousekeepingStage(activeHkRoom.id, 'ready')}
                    className="min-h-[48px] px-4 py-2.5 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors"
                  >
                    Segna Camera Pronta
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIssueRoomId(activeHkRoom.id);
                      setIssueTitle('');
                    }}
                    className="min-h-[48px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                  >
                    <WrenchIcon className="w-4 h-4 text-amber-600" />
                    <span>Segnala Guasto</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: CONTROLLO DOMOTICA CAMERE (SMART ROOM IOT) */}
      {viewMode === 'domotics' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {rooms.map((room) => {
            const d = domoticsByRoom.get(room.id);
            if (!d) return null;
            const windowWasteWarning = d.windowOpen && d.hvacPower;

            return (
              <section
                key={room.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                {/* Room Header & Telemetry */}
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                        Camera {room.id} · {room.name}
                      </h2>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span>{d.presenceDetected ? 'Ospite/Staff presente' : 'Camera vuota'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {d.ambientTempC.toFixed(1)}°C / {d.humidityPct}% UR
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100">
                        {(d.currentPowerWatts / 1000).toFixed(2)} kW
                      </div>
                      <div
                        className={`text-[11px] font-semibold ${
                          d.ecoModeActive
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {d.ecoModeActive ? 'Modalità Eco' : 'Comfort attivo'}
                      </div>
                    </div>
                  </div>

                  {windowWasteWarning && (
                    <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 flex items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
                      <span className="flex items-center gap-1.5 font-medium">
                        <AlertTriangleIcon className="w-4 h-4 text-amber-600 shrink-0" />
                        Finestra aperta con clima acceso
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateRoomDomotics(room.id, (prev) => ({
                            ...prev,
                            hvacPower: false,
                            hvacMode: 'off',
                          }))
                        }
                        className="px-2.5 py-1 font-semibold bg-amber-600 text-white rounded-md whitespace-nowrap shrink-0"
                      >
                        Spegni Clima
                      </button>
                    </div>
                  )}
                </div>

                {/* HVAC Climate Control */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <ThermometerIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      Climatizzazione ({HVAC_LABELS[d.hvacMode]})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateRoomDomotics(room.id, (prev) => ({
                          ...prev,
                          hvacPower: !prev.hvacPower,
                          hvacMode: !prev.hvacPower
                            ? prev.hvacMode === 'off'
                              ? 'eco'
                              : prev.hvacMode
                            : 'off',
                          ecoModeActive: !prev.hvacPower ? prev.ecoModeActive : true,
                        }))
                      }
                      className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                        d.hvacPower
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {d.hvacPower ? 'Acceso' : 'Spento'}
                    </button>
                  </div>

                  {/* Temperature Stepper */}
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      aria-label={`Abbassa temperatura Camera ${room.id}`}
                      onClick={() =>
                        updateRoomDomotics(room.id, (prev) => ({
                          ...prev,
                          hvacPower: true,
                          hvacMode: prev.hvacMode === 'off' ? 'cool' : prev.hvacMode,
                          targetTempC: Math.max(17, Number((prev.targetTempC - 0.5).toFixed(1))),
                        }))
                      }
                      className="min-w-[44px] min-h-[44px] rounded-lg border border-slate-200 dark:border-slate-700 text-base font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      −
                    </button>
                    <div className="text-center">
                      <div className="font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-slate-100">
                        {d.targetTempC.toFixed(1)}°C
                      </div>
                      <div className="text-[11px] text-slate-400">Target impostato</div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Alza temperatura Camera ${room.id}`}
                      onClick={() =>
                        updateRoomDomotics(room.id, (prev) => ({
                          ...prev,
                          hvacPower: true,
                          hvacMode: prev.hvacMode === 'off' ? 'heat' : prev.hvacMode,
                          targetTempC: Math.min(27, Number((prev.targetTempC + 0.5).toFixed(1))),
                        }))
                      }
                      className="min-w-[44px] min-h-[44px] rounded-lg border border-slate-200 dark:border-slate-700 text-base font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      +
                    </button>
                  </div>

                  {/* Mode Selector */}
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['heat', 'cool', 'eco'] as HvacMode[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() =>
                          updateRoomDomotics(room.id, (prev) => ({
                            ...prev,
                            hvacPower: true,
                            hvacMode: mode,
                            ecoModeActive: mode === 'eco',
                          }))
                        }
                        className={`min-h-[38px] text-[11px] font-semibold rounded-lg border transition-colors ${
                          d.hvacPower && d.hvacMode === mode
                            ? 'bg-slate-900 dark:bg-indigo-600 text-white border-slate-900 dark:border-indigo-600'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {mode === 'heat' ? 'Caldo' : mode === 'cool' ? 'Fresco' : 'Eco'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Lighting Scenes */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <LightbulbIcon className="w-4 h-4 text-amber-500" />
                      Scenari Luci
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {d.lightsOn ? `${d.lightBrightnessPct}%` : 'Spente'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(Object.keys(SCENE_CONFIG) as LightingScene[]).map((scene) => {
                      const cfg = SCENE_CONFIG[scene];
                      const active = d.lightingScene === scene;
                      return (
                        <button
                          key={scene}
                          type="button"
                          onClick={() =>
                            updateRoomDomotics(room.id, (prev) => ({
                              ...prev,
                              lightsOn: cfg.lightsOn,
                              lightBrightnessPct: cfg.brightness,
                              lightingScene: scene,
                            }))
                          }
                          className={`min-h-[38px] px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                            active
                              ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700'
                              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {cfg.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Smart Lock & Sensors Footer */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      updateRoomDomotics(room.id, (prev) => ({
                        ...prev,
                        doorLocked: !prev.doorLocked,
                      }));
                      onNotify(
                        `Serratura Camera ${room.id} ${d.doorLocked ? 'sbloccata da remoto' : 'bloccata in sicurezza'}`
                      );
                    }}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {d.doorLocked ? (
                      <LockIcon className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <UnlockIcon className="w-3.5 h-3.5 text-amber-600" />
                    )}
                    <span>{d.doorLocked ? 'Chiusa' : 'Aperta'}</span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-400">
                      ({d.lockBatteryPct}%)
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleWindowSensor(room.id)}
                    className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                      d.windowOpen
                        ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    Finestra: {d.windowOpen ? 'Aperta' : 'Chiusa'}
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* VIEW 3: CONSUMI ENERGETICI (RECHARTS) & AUTOMAZIONI ECO */}
      {viewMode === 'energy' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 24h Load Curve vs Eco Baseline */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="mb-4">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Profilo Potenza 24h vs Baseline Senza Domotica
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Confronto carico reale in kW rispetto al profilo medio senza controllo Eco automatico
                </p>
              </div>
              <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={hourlyEnergyData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="hour" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} unit=" kW" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid #334155',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="baselineKw"
                      name="Baseline standard (kW)"
                      stroke="#94a3b8"
                      fill="#94a3b8"
                      fillOpacity={0.14}
                      strokeDasharray="4 4"
                    />
                    <Area
                      type="monotone"
                      dataKey="actualKw"
                      name="Consumo Domotica (kW)"
                      stroke="#10b981"
                      fill="#10b981"
                      fillOpacity={0.22}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Per-Room Energy Breakdown */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <div className="mb-4">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Consumo Giornaliero per Camera (kWh)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Individua subito camere con assorbimenti anomali rispetto al consumo atteso
                </p>
              </div>
              <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={perRoomEnergyData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} unit=" kWh" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid #334155',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="baselineKwh" name="Atteso (kWh)" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="oggiKwh" name="Consumo oggi (kWh)" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Automated Energy Rules & Tariff Configuration */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Regole Automatiche di Risparmio Energetico
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Integrazione attiva tra stato pulizie, check-out, sensori finestra e climatizzazione
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <label
                  htmlFor="tariff-kwh-input"
                  className="text-slate-600 dark:text-slate-300 font-medium whitespace-nowrap"
                >
                  Costo energia (€/kWh):
                </label>
                <input
                  id="tariff-kwh-input"
                  type="number"
                  min={0.05}
                  max={1.5}
                  step={0.01}
                  value={energyRules.tariffEurPerKwh}
                  onChange={(e) => {
                    const val = Math.max(0.05, Math.min(1.5, Number(e.target.value) || 0.28));
                    onUpdateEnergyRules((prev) => ({ ...prev, tariffEurPerKwh: val }));
                  }}
                  className="w-24 px-2.5 py-1.5 font-mono tabular-nums text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {(
                [
                  {
                    key: 'autoEcoOnCheckout',
                    title: 'Auto-Eco a fine pulizia / check-out',
                    desc: 'Imposta automaticamente climatizzatore in standby e spegne tutte le luci quando la camera passa a Pronta.',
                  },
                  {
                    key: 'suspendHvacOnWindowOpen',
                    title: 'Blocco Clima su Finestra Aperta',
                    desc: 'Sospende subito la pompa di calore o l’aria condizionata quando il sensore magnetico rileva una finestra aperta.',
                  },
                  {
                    key: 'preHeatBeforeCheckIn',
                    title: 'Pre-climatizzazione Smart Arrivi',
                    desc: 'Porta la camera a 21°C 2 ore prima dell’orario di arrivo dichiarato nel Portale Ospite.',
                  },
                  {
                    key: 'cleaningLightBoost',
                    title: 'Illuminazione 100% durante Housekeeping',
                    desc: 'Attiva automaticamente lo scenario luce piena quando lo staff avvia la pulizia della camera.',
                  },
                ] as {
                  key: keyof Omit<EnergyAutomationRules, 'tariffEurPerKwh'>;
                  title: string;
                  desc: string;
                }[]
              ).map((rule) => {
                const enabled = energyRules[rule.key];
                return (
                  <div
                    key={rule.key}
                    className="p-4 sm:px-5 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {rule.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {rule.desc}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      onClick={() => {
                        onUpdateEnergyRules((prev) => ({
                          ...prev,
                          [rule.key]: !prev[rule.key],
                        }));
                        onNotify(`Regola "${rule.title}" ${enabled ? 'disattivata' : 'attivata'}`);
                      }}
                      className={`min-h-[40px] px-4 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        enabled
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {enabled ? 'Attiva' : 'Disattiva'}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Quick Maintenance Issue Modal from Mobile Housekeeping */}
      {issueRoomId && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setIssueRoomId(null)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Segnala Guasto — Camera {issueRoomId}
              </h3>
              <button
                type="button"
                onClick={() => setIssueRoomId(null)}
                aria-label="Chiudi"
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitQuickIssue} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Descrizione problema rilevato
                </label>
                <input
                  type="text"
                  required
                  value={issueTitle}
                  onChange={(e) => setIssueTitle(e.target.value)}
                  placeholder="es. Telecomando climatizzatore scarico o perdita lavandino"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Categoria
                  </label>
                  <select
                    value={issueCategory}
                    onChange={(e) => setIssueCategory(e.target.value as MaintenanceCategory)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="hvac">Clima / HVAC</option>
                    <option value="plumbing">Idraulica</option>
                    <option value="electrical">Elettrico / Domotica</option>
                    <option value="furniture">Arredi</option>
                    <option value="deep-clean">Pulizia Straordinaria</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Priorità
                  </label>
                  <select
                    value={issuePriority}
                    onChange={(e) => setIssuePriority(e.target.value as MaintenancePriority)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="urgent">Urgente</option>
                    <option value="high">Alta</option>
                    <option value="medium">Media</option>
                    <option value="low">Bassa</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer min-h-[44px]">
                <input
                  type="checkbox"
                  checked={issueBlockRoom}
                  onChange={(e) => setIssueBlockRoom(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Imposta subito la camera fuori servizio (Manutenzione)</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIssueRoomId(null)}
                  className="min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
                >
                  <PlusIcon className="w-3.5 h-3.5" />
                  <span>Apri Ticket Manutenzione</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default HousekeepingDomoticsHub;
