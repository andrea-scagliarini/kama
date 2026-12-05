import React, { useMemo, useState } from 'react';
import { Room, RoomStatus } from '../types';
import { BedIcon } from './Icons';

interface RoomGridProps {
  rooms: Room[];
  onUpdateRoomStatus: (roomId: string, status: RoomStatus) => void;
  onQuickBookRoom?: (roomId: string) => void;
}

const ROOM_TYPE_LABELS: Record<Room['type'], string> = {
  single: 'Singola',
  double: 'Doppia',
  suite: 'Suite',
  family: 'Family Suite',
};

const STATUS_OPTIONS: { id: RoomStatus; label: string; dotColor: string; textColor: string }[] = [
  { id: 'available', label: 'Libera', dotColor: 'bg-emerald-600', textColor: 'text-emerald-700' },
  { id: 'occupied', label: 'Occupata', dotColor: 'bg-indigo-600', textColor: 'text-indigo-700' },
  { id: 'cleaning', label: 'In pulizia', dotColor: 'bg-amber-600', textColor: 'text-amber-700' },
  { id: 'maintenance', label: 'Manutenzione', dotColor: 'bg-rose-600', textColor: 'text-rose-700' },
];

const RoomGrid: React.FC<RoomGridProps> = ({
  rooms,
  onUpdateRoomStatus,
  onQuickBookRoom,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | RoomStatus>('all');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const filteredRooms = useMemo(() => {
    if (statusFilter === 'all') return rooms;
    return rooms.filter((r) => r.status === statusFilter);
  }, [rooms, statusFilter]);

  const counts = useMemo(() => {
    return {
      all: rooms.length,
      available: rooms.filter((r) => r.status === 'available').length,
      occupied: rooms.filter((r) => r.status === 'occupied').length,
      cleaning: rooms.filter((r) => r.status === 'cleaning').length,
      maintenance: rooms.filter((r) => r.status === 'maintenance').length,
    };
  }, [rooms]);

  const getStatusMeta = (status: RoomStatus) =>
    STATUS_OPTIONS.find((s) => s.id === status) ?? STATUS_OPTIONS[0];

  return (
    <div className="space-y-6 animate-view-enter">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Camere e Suite
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Stato operativo in tempo reale, tariffe giornaliere e gestione pulizie
          </p>
        </div>

        <div
          role="group"
          aria-label="Filtra stato camere"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200/80"
        >
          {[
            { id: 'all' as const, label: `Tutte (${counts.all})` },
            { id: 'available' as const, label: `Libere (${counts.available})` },
            { id: 'occupied' as const, label: `Occupate (${counts.occupied})` },
            { id: 'cleaning' as const, label: `Pulizia (${counts.cleaning})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                statusFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      {filteredRooms.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <p className="text-sm font-medium text-slate-900">
            Nessuna camera corrisponde al filtro selezionato
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Seleziona un altro stato per visualizzare tutte le sistemazioni disponibili.
          </p>
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
          >
            Mostra tutte le camere
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredRooms.map((room) => {
            const statusMeta = getStatusMeta(room.status);
            const hasImageError = !room.imageUrl || failedImages[room.id];

            return (
              <article
                key={room.id}
                className="group surface-card surface-card-interactive rounded-xl overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100 relative">
                  {hasImageError ? (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-500 p-6">
                      <BedIcon className="w-8 h-8 mb-2 text-slate-400" />
                      <span className="text-xs font-medium text-slate-600">
                        Camera {room.id} · {room.name}
                      </span>
                    </div>
                  ) : (
                    <>
                      <img
                        src={room.imageUrl}
                        alt={`Camera ${room.name} - ${ROOM_TYPE_LABELS[room.type]}`}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [room.id]: true }))
                        }
                        className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                      />
                      <div
                        className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-slate-950/75 via-slate-950/25 to-transparent pointer-events-none"
                        aria-hidden="true"
                      />
                      <div className="absolute inset-x-4 bottom-3 flex items-center justify-between text-[11px] font-medium text-white/95">
                        <span className="font-mono tabular-nums">
                          Piano {room.floor ?? 1} · {room.sizeSqm ?? 24} m² · max{' '}
                          {room.maxGuests ?? 2} ospiti
                        </span>
                        <span className="font-mono tabular-nums font-semibold">
                          #{room.id}
                        </span>
                      </div>
                    </>
                  )}
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1.5">
                      <span>{ROOM_TYPE_LABELS[room.type]}</span>
                      <span className={`font-semibold ${statusMeta.textColor}`}>
                        {statusMeta.label}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="font-display text-lg font-bold text-slate-900 truncate">
                        {room.name}
                      </h3>
                      <div className="font-mono tabular-nums text-base font-semibold text-slate-900 whitespace-nowrap shrink-0">
                        € {room.price}
                        <span className="text-xs font-normal text-slate-500"> / notte</span>
                      </div>
                    </div>

                    {room.features && room.features.length > 0 && (
                      <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                        {room.features.join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="pt-4 border-t border-slate-100 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-500">
                        Aggiorna stato operativo
                      </span>
                      {room.status === 'available' && onQuickBookRoom && (
                        <button
                          type="button"
                          onClick={() => onQuickBookRoom(room.id)}
                          className="text-xs font-semibold text-indigo-700 hover:text-indigo-800 transition-colors whitespace-nowrap"
                        >
                          Prenota camera →
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {STATUS_OPTIONS.map((option) => {
                        const active = room.status === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() => onUpdateRoomStatus(room.id, option.id)}
                            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors text-left flex items-center justify-between gap-2 whitespace-nowrap btn-tactile focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                              active
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                            }`}
                          >
                            <span className="truncate">{option.label}</span>
                            {active && (
                              <span className="text-[10px] font-mono text-indigo-300">
                                Attivo
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default RoomGrid;
