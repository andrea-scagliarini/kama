import {
  EnergyAutomationRules,
  HousekeepingChecklistItem,
  LinenStockItem,
  Room,
  RoomDomoticsState,
  RoomHousekeepingState,
} from '../types';

export const HOUSEKEEPING_STAFF_LIST = [
  'Maria Esposito',
  'Chiara Rinaldi',
  'Oksana Melnyk',
  'Antonio Greco',
];

export const DEFAULT_ENERGY_RULES: EnergyAutomationRules = {
  autoEcoOnCheckout: true,
  suspendHvacOnWindowOpen: true,
  preHeatBeforeCheckIn: true,
  cleaningLightBoost: true,
  tariffEurPerKwh: 0.28,
};

export const INITIAL_LINEN_STOCK: LinenStockItem[] = [
  { id: 'lin-sheets', name: 'Set lenzuola matrimoniali', unit: 'set', inStock: 18, minThreshold: 8 },
  { id: 'lin-towels', name: 'Set asciugamani spugna 3 pz', unit: 'set', inStock: 24, minThreshold: 12 },
  { id: 'lin-amenity', name: 'Kit cortesia bio olio d’oliva', unit: 'kit', inStock: 9, minThreshold: 10 },
  { id: 'lin-coffee', name: 'Capsule espresso & tisane', unit: 'conf.', inStock: 32, minThreshold: 15 },
];

export function createDefaultChecklist(roomId: string, allDone = false): HousekeepingChecklistItem[] {
  return [
    { id: `${roomId}-chk-1`, label: 'Cambio biancheria letto e federe igienizzate', completed: allDone },
    { id: `${roomId}-chk-2`, label: 'Sanificazione bagno, doccia e kit cortesia', completed: allDone },
    { id: `${roomId}-chk-3`, label: 'Aspirazione pavimenti, terrazza e superfici', completed: allDone },
    { id: `${roomId}-chk-4`, label: 'Rifornimento minibar, acqua e macchina espresso', completed: allDone },
    { id: `${roomId}-chk-5`, label: 'Verifica climatizzatore, luci e telecomandi', completed: allDone },
    { id: `${roomId}-chk-6`, label: 'Ispezione finale qualità e profumazione', completed: allDone },
  ];
}

export function buildInitialHousekeepingStates(rooms: Room[]): RoomHousekeepingState[] {
  return rooms.map((room, index) => {
    const isCleaning = room.status === 'cleaning';
    const isOccupied = room.status === 'occupied';
    const isAvailable = room.status === 'available';

    const checklist = createDefaultChecklist(room.id, isAvailable);
    if (isCleaning) {
      checklist[0].completed = true;
      checklist[1].completed = true;
    }

    return {
      roomId: room.id,
      stage: isCleaning ? 'in-progress' : isOccupied ? 'dirty' : 'ready',
      assignedStaff: HOUSEKEEPING_STAFF_LIST[index % HOUSEKEEPING_STAFF_LIST.length],
      priority: isCleaning ? 'urgent' : isOccupied ? 'normal' : 'low',
      estimatedMinutes: room.type === 'family' ? 45 : room.type === 'suite' ? 40 : room.type === 'single' ? 25 : 30,
      elapsedSeconds: isCleaning ? 740 : 0,
      timerRunning: false,
      lastCleanedAt: isAvailable ? 'Oggi, 07:45' : isOccupied ? 'Ieri, 13:20' : undefined,
      notes: isCleaning
        ? 'Check-in VIP previsto ore 15:00 · preparare cuscini extra'
        : room.id === '102'
          ? 'Riassetto giornaliero richiesto dopo le 11:00'
          : undefined,
      checklist,
    };
  });
}

export function calculateRoomPowerWatts(state: Pick<
  RoomDomoticsState,
  'hvacPower' | 'hvacMode' | 'targetTempC' | 'ambientTempC' | 'lightsOn' | 'lightBrightnessPct' | 'ecoModeActive' | 'windowOpen'
>): number {
  let watts = 38; // standby router, minibar, smart lock gateway
  if (state.lightsOn && state.lightBrightnessPct > 0) {
    watts += Math.round((state.lightBrightnessPct / 100) * 145);
  }
  if (state.hvacPower && state.hvacMode !== 'off') {
    const tempDelta = Math.abs(state.targetTempC - state.ambientTempC);
    if (state.hvacMode === 'fan') {
      watts += 85;
    } else if (state.hvacMode === 'eco' || state.ecoModeActive) {
      watts += 420 + Math.round(tempDelta * 55);
    } else {
      const windowPenalty = state.windowOpen ? 460 : 0;
      watts += 980 + Math.round(tempDelta * 140) + windowPenalty;
    }
  }
  return watts;
}

export function buildInitialDomoticsStates(rooms: Room[]): RoomDomoticsState[] {
  const presets: Record<string, Partial<RoomDomoticsState>> = {
    '101': {
      hvacPower: false,
      hvacMode: 'eco',
      targetTempC: 20,
      ambientTempC: 20.5,
      humidityPct: 48,
      lightsOn: false,
      lightBrightnessPct: 0,
      lightingScene: 'off',
      doorLocked: true,
      lockBatteryPct: 92,
      presenceDetected: false,
      windowOpen: false,
      ecoModeActive: true,
      todayKwh: 1.8,
      baselineKwh: 4.9,
    },
    '102': {
      hvacPower: true,
      hvacMode: 'heat',
      targetTempC: 22.5,
      ambientTempC: 21.8,
      humidityPct: 51,
      lightsOn: true,
      lightBrightnessPct: 65,
      lightingScene: 'relax',
      doorLocked: true,
      lockBatteryPct: 78,
      presenceDetected: true,
      windowOpen: false,
      ecoModeActive: false,
      todayKwh: 6.4,
      baselineKwh: 7.2,
    },
    '201': {
      hvacPower: true,
      hvacMode: 'heat',
      targetTempC: 23,
      ambientTempC: 19.6,
      humidityPct: 54,
      lightsOn: true,
      lightBrightnessPct: 100,
      lightingScene: 'cleaning',
      doorLocked: false,
      lockBatteryPct: 86,
      presenceDetected: true,
      windowOpen: true, // Realistic energy waste alert: window open during cleaning with HVAC on!
      ecoModeActive: false,
      todayKwh: 8.9,
      baselineKwh: 7.5,
    },
    '202': {
      hvacPower: false,
      hvacMode: 'eco',
      targetTempC: 19.5,
      ambientTempC: 20.1,
      humidityPct: 47,
      lightsOn: false,
      lightBrightnessPct: 0,
      lightingScene: 'off',
      doorLocked: true,
      lockBatteryPct: 34,
      presenceDetected: false,
      windowOpen: false,
      ecoModeActive: true,
      todayKwh: 2.1,
      baselineKwh: 6.8,
    },
    '301': {
      hvacPower: true,
      hvacMode: 'eco',
      targetTempC: 20.5,
      ambientTempC: 20.4,
      humidityPct: 49,
      lightsOn: false,
      lightBrightnessPct: 0,
      lightingScene: 'off',
      doorLocked: true,
      lockBatteryPct: 95,
      presenceDetected: false,
      windowOpen: false,
      ecoModeActive: true,
      todayKwh: 3.2,
      baselineKwh: 5.6,
    },
  };

  return rooms.map((room) => {
    const p = presets[room.id] ?? {
      hvacPower: room.status === 'occupied',
      hvacMode: room.status === 'occupied' ? 'heat' : 'eco',
      targetTempC: 21,
      ambientTempC: 20.5,
      humidityPct: 50,
      lightsOn: room.status === 'occupied' || room.status === 'cleaning',
      lightBrightnessPct: room.status === 'cleaning' ? 100 : room.status === 'occupied' ? 60 : 0,
      lightingScene: room.status === 'cleaning' ? 'cleaning' : room.status === 'occupied' ? 'welcome' : 'off',
      doorLocked: room.status !== 'cleaning',
      lockBatteryPct: 88,
      presenceDetected: room.status === 'occupied' || room.status === 'cleaning',
      windowOpen: false,
      ecoModeActive: room.status === 'available',
      todayKwh: room.status === 'occupied' ? 5.2 : 2.0,
      baselineKwh: 5.8,
    };

    const draft: RoomDomoticsState = {
      roomId: room.id,
      hvacPower: Boolean(p.hvacPower),
      hvacMode: p.hvacMode ?? 'eco',
      targetTempC: p.targetTempC ?? 21,
      ambientTempC: p.ambientTempC ?? 20.5,
      humidityPct: p.humidityPct ?? 50,
      lightsOn: Boolean(p.lightsOn),
      lightBrightnessPct: p.lightBrightnessPct ?? 0,
      lightingScene: p.lightingScene ?? 'off',
      doorLocked: p.doorLocked ?? true,
      lockBatteryPct: p.lockBatteryPct ?? 88,
      presenceDetected: Boolean(p.presenceDetected),
      windowOpen: Boolean(p.windowOpen),
      ecoModeActive: Boolean(p.ecoModeActive),
      currentPowerWatts: 0,
      todayKwh: p.todayKwh ?? 2.5,
      baselineKwh: p.baselineKwh ?? 5.5,
      lastUpdatedAt: 'Oggi, 08:25',
    };

    return {
      ...draft,
      currentPowerWatts: calculateRoomPowerWatts(draft),
    };
  });
}

export interface HourlyEnergyPoint {
  hour: string;
  actualKw: number;
  baselineKw: number;
}

export function computeHourlyEnergyProfile(domotics: RoomDomoticsState[]): HourlyEnergyPoint[] {
  const totalLiveKw = domotics.reduce((sum, d) => sum + d.currentPowerWatts, 0) / 1000;
  const ecoActiveRatio =
    domotics.length > 0
      ? domotics.filter((d) => d.ecoModeActive).length / domotics.length
      : 0.5;
  const savingsFactor = 1 + 0.34 * ecoActiveRatio;

  const curve = [
    { hour: '00:00', mult: 0.42 },
    { hour: '03:00', mult: 0.36 },
    { hour: '06:00', mult: 0.62 },
    { hour: '09:00', mult: 0.94 },
    { hour: '12:00', mult: 0.78 },
    { hour: '15:00', mult: 0.88 },
    { hour: '18:00', mult: 1.18 },
    { hour: '21:00', mult: 1.05 },
  ];

  const anchorKw = Math.max(1.2, totalLiveKw);
  return curve.map((slot) => {
    const actualKw = Number((anchorKw * slot.mult).toFixed(2));
    const baselineKw = Number((actualKw * savingsFactor).toFixed(2));
    return {
      hour: slot.hour,
      actualKw,
      baselineKw,
    };
  });
}
