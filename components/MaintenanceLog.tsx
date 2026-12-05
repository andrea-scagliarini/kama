import React, { useMemo, useState } from 'react';
import {
  MaintenanceCategory,
  MaintenancePriority,
  MaintenanceStatus,
  MaintenanceTicket,
  Room,
} from '../types';
import { CloseIcon, DownloadIcon, PlusIcon, SearchIcon } from './Icons';

interface MaintenanceLogProps {
  tickets: MaintenanceTicket[];
  rooms: Room[];
  onAddTicket: (
    ticket: Omit<MaintenanceTicket, 'id' | 'reportedAt'>,
    markRoomMaintenance: boolean
  ) => void;
  onUpdateTicket: (updated: MaintenanceTicket) => void;
  onDeleteTicket: (ticketId: string) => void;
  onNotify: (message: string) => void;
}

const CATEGORY_LABELS: Record<MaintenanceCategory, string> = {
  plumbing: 'Idraulica',
  electrical: 'Elettrica',
  hvac: 'Climatizzazione',
  furniture: 'Arredo & Infissi',
  'deep-clean': 'Pulizia Straordinaria',
};

const PRIORITY_META: Record<
  MaintenancePriority,
  { label: string; dotColor: string; textColor: string }
> = {
  urgent: { label: 'Urgente', dotColor: 'bg-rose-600', textColor: 'text-rose-700' },
  high: { label: 'Alta', dotColor: 'bg-amber-600', textColor: 'text-amber-700' },
  medium: { label: 'Media', dotColor: 'bg-indigo-600', textColor: 'text-indigo-700' },
  low: { label: 'Bassa', dotColor: 'bg-slate-400', textColor: 'text-slate-600' },
};

const STATUS_META: Record<
  MaintenanceStatus,
  { label: string; dotColor: string; textColor: string }
> = {
  open: { label: 'Aperta', dotColor: 'bg-rose-600', textColor: 'text-rose-700' },
  'in-progress': { label: 'In corso', dotColor: 'bg-amber-600', textColor: 'text-amber-700' },
  resolved: { label: 'Risolta', dotColor: 'bg-emerald-600', textColor: 'text-emerald-700' },
};

const formatCurrency = (val: number): string =>
  new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(val);

const MaintenanceLog: React.FC<MaintenanceLogProps> = ({
  tickets,
  rooms,
  onAddTicket,
  onUpdateTicket,
  onDeleteTicket,
  onNotify,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | MaintenanceStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | MaintenancePriority>('all');
  const [modalOpen, setModalOpen] = useState(false);

  // New ticket form state
  const [roomId, setRoomId] = useState<string>(rooms[0]?.id ?? 'common');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<MaintenanceCategory>('plumbing');
  const [priority, setPriority] = useState<MaintenancePriority>('medium');
  const [assignedTo, setAssignedTo] = useState('');
  const [estimatedCost, setEstimatedCost] = useState<number>(75);
  const [notes, setNotes] = useState('');
  const [markRoomMaintenance, setMarkRoomMaintenance] = useState(false);

  const getRoomLabel = (id: string): string => {
    if (id === 'common') return 'Aree Comuni';
    const r = rooms.find((room) => room.id === id);
    return r ? `${r.id} · ${r.name}` : id;
  };

  const kpis = useMemo(() => {
    const openCount = tickets.filter((t) => t.status !== 'resolved').length;
    const urgentHighCount = tickets.filter(
      (t) =>
        t.status !== 'resolved' &&
        (t.priority === 'urgent' || t.priority === 'high')
    ).length;
    const resolvedCount = tickets.filter((t) => t.status === 'resolved').length;
    const totalCost = tickets.reduce((acc, t) => acc + t.estimatedCost, 0);
    return { openCount, urgentHighCount, resolvedCount, totalCost };
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        getRoomLabel(t.roomId).toLowerCase().includes(q) ||
        t.assignedTo.toLowerCase().includes(q) ||
        (t.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [tickets, rooms, searchQuery, statusFilter, priorityFilter]);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddTicket(
      {
        roomId,
        title: title.trim(),
        category,
        priority,
        status: 'open',
        assignedTo: assignedTo.trim() || 'Manutentore interno',
        estimatedCost: Math.max(0, Number(estimatedCost) || 0),
        notes: notes.trim() || undefined,
      },
      roomId !== 'common' && markRoomMaintenance
    );
    setTitle('');
    setAssignedTo('');
    setNotes('');
    setEstimatedCost(75);
    setMarkRoomMaintenance(false);
    setModalOpen(false);
  };

  const handleAdvanceStatus = (ticket: MaintenanceTicket) => {
    const today = new Date().toISOString().slice(0, 10);
    if (ticket.status === 'open') {
      onUpdateTicket({ ...ticket, status: 'in-progress' });
    } else if (ticket.status === 'in-progress') {
      onUpdateTicket({ ...ticket, status: 'resolved', resolvedAt: today });
    } else {
      onUpdateTicket({ ...ticket, status: 'open', resolvedAt: undefined });
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'ID',
      'Camera / Area',
      'Intervento',
      'Categoria',
      'Priorità',
      'Stato',
      'Data Segnalazione',
      'Data Risoluzione',
      'Tecnico',
      'Costo Stimato (EUR)',
    ];
    const escapeCsv = (v: string | number) => {
      const s = String(v);
      return s.includes(';') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = filteredTickets.map((t) =>
      [
        t.id,
        getRoomLabel(t.roomId),
        t.title,
        CATEGORY_LABELS[t.category],
        PRIORITY_META[t.priority].label,
        STATUS_META[t.status].label,
        t.reportedAt,
        t.resolvedAt ?? '',
        t.assignedTo,
        t.estimatedCost,
      ].map(escapeCsv)
    );
    const csv = '\uFEFF' + [headers.map(escapeCsv), ...rows].map((r) => r.join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `registro-manutenzioni-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify(`Esportati ${filteredTickets.length} interventi in CSV`);
  };

  return (
    <div className="space-y-6 animate-view-enter">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Registro Manutenzioni
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Tracciamento guasti, interventi programmati, tecnici incaricati e costi struttura
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <DownloadIcon className="w-3.5 h-3.5" />
            Esporta Registro
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
          >
            <PlusIcon className="w-3.5 h-3.5" />
            Nuova Segnalazione
          </button>
        </div>
      </header>

      {/* KPI Strip */}
      <section aria-label="Riepilogo manutenzioni" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">Interventi Aperti</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {kpis.openCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">In attesa o in lavorazione</div>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">Priorità Alta / Urgente</div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums ${
              kpis.urgentHighCount > 0 ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {kpis.urgentHighCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">Richiedono attenzione rapida</div>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">Interventi Risolti</div>
          <div className="text-2xl font-bold text-emerald-700 font-mono tabular-nums">
            {kpis.resolvedCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">Completati nel periodo</div>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">Budget / Costi Totali</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatCurrency(kpis.totalCost)}
          </div>
          <div className="text-xs text-slate-500 mt-1">Stima complessiva interventi</div>
        </div>
      </section>

      {/* Table Container */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
            <div className="relative w-full sm:max-w-xs">
              <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cerca guasto, camera o tecnico..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <select
              aria-label="Filtra per priorità"
              value={priorityFilter}
              onChange={(e) =>
                setPriorityFilter(e.target.value as 'all' | MaintenancePriority)
              }
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">Tutte le priorità</option>
              <option value="urgent">Solo Urgente</option>
              <option value="high">Alta</option>
              <option value="medium">Media</option>
              <option value="low">Bassa</option>
            </select>
          </div>

          <div
            role="group"
            aria-label="Filtra stato interventi"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200/80"
          >
            {[
              { id: 'all' as const, label: 'Tutte' },
              { id: 'open' as const, label: 'Aperte' },
              { id: 'in-progress' as const, label: 'In corso' },
              { id: 'resolved' as const, label: 'Risolte' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredTickets.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              Nessun intervento trovato
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Modifica i filtri oppure registra una nuova segnalazione tecnica.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr className="text-xs font-semibold text-slate-600">
                  <th className="px-6 py-3">Segnalazione</th>
                  <th className="px-6 py-3">Camera / Area</th>
                  <th className="px-6 py-3">Tecnico</th>
                  <th className="px-6 py-3">Priorità</th>
                  <th className="px-6 py-3 text-right">Costo</th>
                  <th className="px-6 py-3">Stato</th>
                  <th className="px-6 py-3 text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredTickets.map((ticket) => {
                  const pMeta = PRIORITY_META[ticket.priority];
                  const sMeta = STATUS_META[ticket.status];
                  return (
                    <tr key={ticket.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-6 py-3.5 max-w-xs">
                        <div className="font-semibold text-slate-900">
                          {ticket.title}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {CATEGORY_LABELS[ticket.category]} · Segnalato{' '}
                          <span className="font-mono tabular-nums">{ticket.reportedAt}</span>
                        </div>
                      </td>
                      <td className="px-6 py-3.5 text-slate-700 whitespace-nowrap">
                        {getRoomLabel(ticket.roomId)}
                      </td>
                      <td className="px-6 py-3.5 text-xs text-slate-600">
                        {ticket.assignedTo}
                      </td>
                      <td className="px-6 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${pMeta.textColor}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${pMeta.dotColor}`}
                            aria-hidden="true"
                          />
                          {pMeta.label}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(ticket.estimatedCost)}
                      </td>
                      <td className="px-6 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${sMeta.textColor}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${sMeta.dotColor}`}
                            aria-hidden="true"
                          />
                          {sMeta.label}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleAdvanceStatus(ticket)}
                            className="px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors"
                          >
                            {ticket.status === 'open'
                              ? 'Avvia'
                              : ticket.status === 'in-progress'
                                ? 'Risolvi'
                                : 'Riapri'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteTicket(ticket.id)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                          >
                            Elimina
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* New Maintenance Ticket Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-ticket-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg animate-modal-in overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 id="new-ticket-title" className="font-display text-lg font-bold text-slate-900">
                Nuova Segnalazione Manutenzione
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

            <form onSubmit={handleCreateSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Descrizione problema o intervento *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Es. Perdita rubinetto lavabo o sostituzione lampadina"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Camera / Area
                  </label>
                  <select
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.id} · {r.name}
                      </option>
                    ))}
                    <option value="common">Aree Comuni / Esterni</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Categoria
                  </label>
                  <select
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as MaintenanceCategory)
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Priorità
                  </label>
                  <select
                    value={priority}
                    onChange={(e) =>
                      setPriority(e.target.value as MaintenancePriority)
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    <option value="low">Bassa</option>
                    <option value="medium">Media</option>
                    <option value="high">Alta</option>
                    <option value="urgent">Urgente</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Costo stimato (€)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={estimatedCost}
                    onChange={(e) => setEstimatedCost(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tecnico incaricato
                  </label>
                  <input
                    type="text"
                    value={assignedTo}
                    onChange={(e) => setAssignedTo(e.target.value)}
                    placeholder="Es. Mario Bianchi"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Note aggiuntive
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              {roomId !== 'common' && (
                <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={markRoomMaintenance}
                    onChange={(e) => setMarkRoomMaintenance(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    Imposta automaticamente la camera selezionata in stato &quot;Manutenzione&quot;
                  </span>
                </label>
              )}

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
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
                  Salva Segnalazione
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default MaintenanceLog;
