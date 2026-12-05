import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { INITIAL_ROOM_PRICING_BOUNDS } from '../constants';
import { DemandLevel, Room, RoomPricingBounds, SeasonPreset } from '../types';
import { CheckIcon } from './Icons';

interface SmartPricingProps {
  rooms: Room[];
  onApplyRoomPrices: (updates: { roomId: string; price: number }[]) => void;
  onNotify: (message: string) => void;
}

const SEASON_FACTORS: Record<SeasonPreset, { label: string; multiplier: number; badge: string }> = {
  low: { label: 'Bassa Stagione', multiplier: 0.85, badge: '-15%' },
  mid: { label: 'Media Stagione', multiplier: 1.0, badge: '0%' },
  high: { label: 'Alta Stagione', multiplier: 1.22, badge: '+22%' },
  holiday: { label: 'Festività / Ponti', multiplier: 1.35, badge: '+35%' },
};

const DEMAND_FACTORS: Record<DemandLevel, { label: string; multiplier: number; badge: string }> = {
  low: { label: 'Domanda Bassa', multiplier: 0.92, badge: '-8%' },
  normal: { label: 'Domanda Normale', multiplier: 1.0, badge: '0%' },
  high: { label: 'Domanda Alta', multiplier: 1.12, badge: '+12%' },
  event: { label: 'Picco / Evento', multiplier: 1.24, badge: '+24%' },
};

const formatCurrency = (val: number): string =>
  new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(val);

const ForecastTooltip: React.FC<{
  active?: boolean;
  payload?: ReadonlyArray<{
    payload?: { day: string; baseAvg: number; smartAvg: number; isWeekend: boolean };
  }>;
}> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-lg text-xs min-w-[180px]">
      <div className="font-semibold text-slate-900 mb-1.5 flex items-center justify-between">
        <span>{row.day}</span>
        <span className="text-slate-500 font-normal">
          {row.isWeekend ? 'Weekend' : 'Feriale'}
        </span>
      </div>
      <div className="flex justify-between gap-4 text-slate-500">
        <span>Tariffa attuale</span>
        <span className="font-mono tabular-nums font-medium text-slate-700">
          {formatCurrency(row.baseAvg)}
        </span>
      </div>
      <div className="flex justify-between gap-4 text-indigo-700 mt-1">
        <span>Tariffa smart</span>
        <span className="font-mono tabular-nums font-semibold">
          {formatCurrency(row.smartAvg)}
        </span>
      </div>
    </div>
  );
};

const SmartPricing: React.FC<SmartPricingProps> = ({
  rooms,
  onApplyRoomPrices,
  onNotify,
}) => {
  const [season, setSeason] = useState<SeasonPreset>('holiday');
  const [demand, setDemand] = useState<DemandLevel>('high');
  const [weekendBoost, setWeekendBoost] = useState<boolean>(true);
  const [stayRule, setStayRule] = useState<'standard' | 'long-stay' | 'last-minute'>('standard');
  const [boundsByRoom, setBoundsByRoom] = useState<Record<string, RoomPricingBounds>>(() => {
    const map: Record<string, RoomPricingBounds> = {};
    INITIAL_ROOM_PRICING_BOUNDS.forEach((b) => {
      map[b.roomId] = b;
    });
    return map;
  });
  const [selectedForecastRoomId, setSelectedForecastRoomId] = useState<string>('all');

  const stayMultiplier =
    stayRule === 'long-stay' ? 0.9 : stayRule === 'last-minute' ? 0.88 : 1.0;

  const computeSmartPrice = (room: Room, includeWeekend: boolean): number => {
    const bounds = boundsByRoom[room.id] ?? {
      roomId: room.id,
      basePrice: room.price,
      minPrice: Math.round(room.price * 0.8),
      maxPrice: Math.round(room.price * 1.6),
    };
    const raw =
      bounds.basePrice *
      SEASON_FACTORS[season].multiplier *
      DEMAND_FACTORS[demand].multiplier *
      (includeWeekend ? 1.12 : 1.0) *
      stayMultiplier;

    const rounded = Math.round(raw);
    return Math.min(bounds.maxPrice, Math.max(bounds.minPrice, rounded));
  };

  const roomCalculations = useMemo(() => {
    return rooms.map((room) => {
      const bounds = boundsByRoom[room.id] ?? {
        roomId: room.id,
        basePrice: room.price,
        minPrice: Math.round(room.price * 0.8),
        maxPrice: Math.round(room.price * 1.6),
      };
      const smartPrice = computeSmartPrice(room, weekendBoost);
      const deltaPct =
        room.price > 0 ? Math.round(((smartPrice - room.price) / room.price) * 100) : 0;
      const estimated30dCurrent = room.price * 22; // ~73% avg occupancy
      const estimated30dSmart = smartPrice * 22;
      return {
        room,
        bounds,
        smartPrice,
        deltaPct,
        estimated30dCurrent,
        estimated30dSmart,
      };
    });
  }, [rooms, boundsByRoom, season, demand, weekendBoost, stayRule]);

  const summary = useMemo(() => {
    const avgCurrent =
      rooms.reduce((acc, r) => acc + r.price, 0) / (rooms.length || 1);
    const avgSmart =
      roomCalculations.reduce((acc, c) => acc + c.smartPrice, 0) /
      (roomCalculations.length || 1);
    const totalRevCurrent = roomCalculations.reduce(
      (acc, c) => acc + c.estimated30dCurrent,
      0
    );
    const totalRevSmart = roomCalculations.reduce(
      (acc, c) => acc + c.estimated30dSmart,
      0
    );
    const revDelta = totalRevSmart - totalRevCurrent;
    return { avgCurrent, avgSmart, totalRevCurrent, totalRevSmart, revDelta };
  }, [rooms, roomCalculations]);

  const sevenDayForecast = useMemo(() => {
    const weekdayNames = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];
    const targetRooms =
      selectedForecastRoomId === 'all'
        ? rooms
        : rooms.filter((r) => r.id === selectedForecastRoomId);

    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(2026, 11, 5 + i); // starting Dec 5, 2026
      const dow = d.getDay();
      const isWeekend = dow === 0 || dow === 5 || dow === 6;
      const dayLabel = `${weekdayNames[dow]} ${d.getDate()}`;

      const baseAvg = Math.round(
        targetRooms.reduce((acc, r) => acc + r.price, 0) / (targetRooms.length || 1)
      );
      const smartAvg = Math.round(
        targetRooms.reduce(
          (acc, r) => acc + computeSmartPrice(r, weekendBoost && isWeekend),
          0
        ) / (targetRooms.length || 1)
      );

      return { day: dayLabel, baseAvg, smartAvg, isWeekend };
    });
  }, [rooms, selectedForecastRoomId, season, demand, weekendBoost, stayRule, boundsByRoom]);

  const handleUpdateBound = (
    roomId: string,
    field: 'minPrice' | 'maxPrice',
    value: number
  ) => {
    setBoundsByRoom((prev) => {
      const current = prev[roomId];
      if (!current) return prev;
      return {
        ...prev,
        [roomId]: {
          ...current,
          [field]: Math.max(20, value),
        },
      };
    });
  };

  const handleApplyAll = () => {
    const updates = roomCalculations.map((c) => ({
      roomId: c.room.id,
      price: c.smartPrice,
    }));
    onApplyRoomPrices(updates);
  };

  const handleResetBasePrices = () => {
    const updates = INITIAL_ROOM_PRICING_BOUNDS.map((b) => ({
      roomId: b.roomId,
      price: b.basePrice,
    }));
    onApplyRoomPrices(updates);
    onNotify('Ripristinate tutte le tariffe base di listino');
  };

  return (
    <div className="space-y-6 animate-view-enter">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Smart Room Pricing
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Motore di tariffazione dinamica basato su stagionalità, domanda, weekend e soglie min/max
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleResetBasePrices}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            Ripristina listino base
          </button>
          <button
            type="button"
            onClick={handleApplyAll}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
          >
            <CheckIcon className="w-3.5 h-3.5" />
            Applica tutte le tariffe smart
          </button>
        </div>
      </header>

      {/* Summary KPIs */}
      <section aria-label="Impatto tariffe smart" className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">ADR Attuale vs Smart</div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-2xl font-bold text-indigo-700 font-mono tabular-nums">
              {formatCurrency(Math.round(summary.avgSmart))}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              da {formatCurrency(Math.round(summary.avgCurrent))}
            </span>
          </div>
          <div className="text-xs text-slate-500 mt-1">Tariffa media per notte</div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">Proiezione Ricavi 30 gg</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatCurrency(summary.totalRevSmart)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Stima su occupazione media 73%
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">Variazione Ricavo Stimato</div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums ${
              summary.revDelta >= 0 ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {summary.revDelta >= 0 ? '+' : ''}
            {formatCurrency(summary.revDelta)}
          </div>
          <div className="text-xs text-slate-500 mt-1">Rispetto alle tariffe attuali</div>
        </div>
      </section>

      {/* Pricing Rules Simulator & 7-Day Forecast Chart */}
      <section className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        <article className="xl:col-span-2 bg-white p-6 rounded-xl border border-slate-200 space-y-5">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Parametri di Tariffazione
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Simula l&apos;impatto dei moltiplicatori sulle camere
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Stagionalità
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(Object.entries(SEASON_FACTORS) as [SeasonPreset, typeof SEASON_FACTORS.low][]).map(
                ([key, info]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSeason(key)}
                    className={`px-3 py-2 text-xs rounded-lg border text-left flex items-center justify-between transition-colors ${
                      season === key
                        ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">{info.label}</span>
                    <span className="font-mono tabular-nums text-[11px] opacity-80 ml-1">
                      {info.badge}
                    </span>
                  </button>
                )
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Livello Domanda Locale
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(Object.entries(DEMAND_FACTORS) as [DemandLevel, typeof DEMAND_FACTORS.low][]).map(
                ([key, info]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDemand(key)}
                    className={`px-3 py-2 text-xs rounded-lg border text-left flex items-center justify-between transition-colors ${
                      demand === key
                        ? 'bg-indigo-600 text-white border-indigo-600 font-semibold'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">{info.label}</span>
                    <span className="font-mono tabular-nums text-[11px] opacity-85 ml-1">
                      {info.badge}
                    </span>
                  </button>
                )
              )}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-3">
            <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
              <div>
                <div className="font-semibold text-slate-800">
                  Maggiorazione Weekend (+12%)
                </div>
                <div className="text-slate-500">
                  Applicata automaticamente su Venerdì, Sabato e Domenica
                </div>
              </div>
              <input
                type="checkbox"
                checked={weekendBoost}
                onChange={(e) => setWeekendBoost(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Regola Durata / Anticipo
              </label>
              <div className="inline-flex w-full p-1 bg-slate-100 rounded-lg border border-slate-200/80">
                {[
                  { id: 'standard' as const, label: 'Standard' },
                  { id: 'long-stay' as const, label: '4+ Notti (-10%)' },
                  { id: 'last-minute' as const, label: 'Last Min (-12%)' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStayRule(opt.id)}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      stayRule === opt.id
                        ? 'bg-white text-slate-900 shadow-sm font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </article>

        <article className="xl:col-span-3 bg-white p-6 rounded-xl border border-slate-200 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Proiezione Tariffe Prossimi 7 Giorni
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Confronto tra tariffa attuale e suggerimento dinamico giornaliero
              </p>
            </div>

            <select
              aria-label="Seleziona camera per previsione"
              value={selectedForecastRoomId}
              onChange={(e) => setSelectedForecastRoomId(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">Media tutte le camere</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id} · {r.name}
                </option>
              ))}
            </select>
          </div>

          <div className="h-[280px] w-full flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sevenDayForecast}
                margin={{ top: 10, right: 12, left: -8, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="day"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 12 }}
                  dy={8}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 12 }}
                  tickFormatter={(val: number) => `€${val}`}
                />
                <Tooltip cursor={{ fill: '#f8fafc' }} content={<ForecastTooltip />} />
                <Bar
                  dataKey="baseAvg"
                  name="Tariffa attuale"
                  fill="#cbd5e1"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={26}
                />
                <Bar
                  dataKey="smartAvg"
                  name="Tariffa smart"
                  fill="#4f46e5"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={26}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-100 flex items-center gap-5 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm bg-slate-300 inline-block" aria-hidden="true" />
              <span>Tariffa attuale</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm bg-indigo-600 inline-block" aria-hidden="true" />
              <span>Tariffa smart dinamica</span>
            </div>
          </div>
        </article>
      </section>

      {/* Per-Room Pricing Matrix */}
      <section aria-label="Matrice tariffe per camera" className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Matrice Tariffe e Limiti per Camera
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Imposta i limiti minimi e massimi di sicurezza e applica la tariffa smart singolarmente
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr className="text-xs font-semibold text-slate-600">
                <th className="px-6 py-3">Camera</th>
                <th className="px-6 py-3 text-right">Attuale</th>
                <th className="px-6 py-3 text-right">Min (€)</th>
                <th className="px-6 py-3 text-right">Max (€)</th>
                <th className="px-6 py-3 text-right">Suggerita Smart</th>
                <th className="px-6 py-3 text-right">Variazione</th>
                <th className="px-6 py-3 text-right">Azione</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {roomCalculations.map(({ room, bounds, smartPrice, deltaPct }) => {
                const isAlreadyApplied = room.price === smartPrice;
                return (
                  <tr key={room.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-6 py-3.5">
                      <div className="font-semibold text-slate-900">
                        {room.id} · {room.name}
                      </div>
                      <div className="text-xs text-slate-500">
                        Listino base € {bounds.basePrice}
                      </div>
                    </td>
                    <td className="px-6 py-3.5 text-right font-mono tabular-nums font-semibold text-slate-700">
                      {formatCurrency(room.price)}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <input
                        type="number"
                        aria-label={`Prezzo minimo ${room.name}`}
                        min={20}
                        max={bounds.maxPrice}
                        value={bounds.minPrice}
                        onChange={(e) =>
                          handleUpdateBound(room.id, 'minPrice', Number(e.target.value) || 20)
                        }
                        className="w-20 px-2.5 py-1 text-right text-xs font-mono tabular-nums border border-slate-200 rounded-md focus:border-indigo-500 focus:outline-none"
                      />
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <input
                        type="number"
                        aria-label={`Prezzo massimo ${room.name}`}
                        min={bounds.minPrice}
                        value={bounds.maxPrice}
                        onChange={(e) =>
                          handleUpdateBound(room.id, 'maxPrice', Number(e.target.value) || bounds.minPrice)
                        }
                        className="w-20 px-2.5 py-1 text-right text-xs font-mono tabular-nums border border-slate-200 rounded-md focus:border-indigo-500 focus:outline-none"
                      />
                    </td>
                    <td className="px-6 py-3.5 text-right font-mono tabular-nums font-bold text-indigo-700">
                      {formatCurrency(smartPrice)}
                    </td>
                    <td
                      className={`px-6 py-3.5 text-right font-mono tabular-nums text-xs font-semibold ${
                        deltaPct > 0
                          ? 'text-emerald-700'
                          : deltaPct < 0
                            ? 'text-amber-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {deltaPct > 0 ? `+${deltaPct}%` : `${deltaPct}%`}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <button
                        type="button"
                        disabled={isAlreadyApplied}
                        onClick={() =>
                          onApplyRoomPrices([{ roomId: room.id, price: smartPrice }])
                        }
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                          isAlreadyApplied
                            ? 'bg-slate-100 text-slate-400 cursor-default'
                            : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                        }`}
                      >
                        {isAlreadyApplied ? 'Applicata' : 'Applica'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

export default SmartPricing;
