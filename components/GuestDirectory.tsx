import React, { useMemo, useState } from 'react';
import {
  computeGuestLoyaltyProfiles,
  exportGuestsCsv,
  exportGuestsJson,
  exportGuestsPdfReport,
} from '../services/loyaltyService';
import {
  Booking,
  Guest,
  GuestExportColumns,
  LoyaltyConfig,
  LoyaltyTierId,
  LoyaltyTransaction,
} from '../types';
import {
  AwardIcon,
  CloseIcon,
  DownloadIcon,
  FileTextIcon,
  MailIcon,
  PlusIcon,
  SearchIcon,
} from './Icons';

interface GuestDirectoryProps {
  guests: Guest[];
  bookings: Booking[];
  loyaltyConfig: LoyaltyConfig;
  loyaltyTransactions: LoyaltyTransaction[];
  onAddGuest: (guest: Omit<Guest, 'id'>) => void;
  onWriteEmailForGuest: (guestId: string) => void;
  onOpenLoyaltyTab: () => void;
  onNotify: (msg: string) => void;
}

const DEFAULT_EXPORT_COLUMNS: GuestExportColumns = {
  identity: true,
  contact: true,
  document: true,
  staysAndSpend: true,
  loyalty: true,
  notes: true,
};

const formatEur = (v: number) =>
  `€ ${new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 }).format(v)}`;

const GuestDirectory: React.FC<GuestDirectoryProps> = ({
  guests,
  bookings,
  loyaltyConfig,
  loyaltyTransactions,
  onAddGuest,
  onWriteEmailForGuest,
  onOpenLoyaltyTab,
  onNotify,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [tierFilter, setTierFilter] = useState<'all' | LoyaltyTierId>('all');
  const [modalOpen, setModalOpen] = useState(false);

  // Export Modal State
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<'csv' | 'json' | 'pdf'>('csv');
  const [exportScope, setExportScope] = useState<'filtered' | 'all'>('filtered');
  const [exportColumns, setExportColumns] = useState<GuestExportColumns>(
    DEFAULT_EXPORT_COLUMNS
  );

  // New Guest Form State
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [notes, setNotes] = useState('');

  const profiles = useMemo(
    () =>
      computeGuestLoyaltyProfiles(
        guests,
        bookings,
        loyaltyConfig,
        loyaltyTransactions
      ),
    [guests, bookings, loyaltyConfig, loyaltyTransactions]
  );

  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return profiles
      .filter((p) => (tierFilter === 'all' ? true : p.tier.id === tierFilter))
      .filter((p) => {
        if (!q) return true;
        return `${p.guest.firstName} ${p.guest.lastName} ${p.guest.email} ${p.guest.phone} ${p.guest.city ?? ''} ${p.tier.label}`
          .toLowerCase()
          .includes(q);
      });
  }, [profiles, tierFilter, searchQuery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() || !lastName.trim() || !email.trim()) return;
    onAddGuest({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim(),
      phone: phone.trim() || 'Non specificato',
      city: city.trim() || undefined,
      documentId: documentId.trim() || undefined,
      notes: notes.trim() || undefined,
      totalStays: 1,
    });
    setFirstName('');
    setLastName('');
    setEmail('');
    setPhone('');
    setCity('');
    setDocumentId('');
    setNotes('');
    setModalOpen(false);
  };

  const hasAnySelectedField = Object.values(exportColumns).some(Boolean);

  const handleRunExport = (
    formatOverride?: 'csv' | 'json' | 'pdf',
    scopeOverride?: 'filtered' | 'all',
    colsOverride?: GuestExportColumns
  ) => {
    const fmt = formatOverride ?? exportFormat;
    const scope = scopeOverride ?? exportScope;
    const cols = colsOverride ?? exportColumns;
    const target = scope === 'filtered' ? filteredProfiles : profiles;

    if (target.length === 0) {
      onNotify('Nessun ospite da esportare con i filtri correnti');
      return;
    }

    if (fmt === 'csv') {
      exportGuestsCsv(target, cols);
      onNotify(`Esportati ${target.length} ospiti in CSV`);
    } else if (fmt === 'json') {
      exportGuestsJson(target, cols);
      onNotify(`Esportati ${target.length} ospiti in JSON`);
    } else {
      exportGuestsPdfReport(
        target,
        cols,
        scope === 'filtered'
          ? `Selezione corrente (${target.length} ospiti)`
          : `Anagrafica completa (${target.length} ospiti)`
      );
      onNotify(`Report PDF generato (${target.length} ospiti)`);
    }
    setExportModalOpen(false);
  };

  return (
    <div className="space-y-6 animate-view-enter">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Anagrafica Ospiti
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Storico soggiorni, livello programma fedeltà ed esportazione dati clienti
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleRunExport('csv', 'filtered', DEFAULT_EXPORT_COLUMNS)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <DownloadIcon className="w-3.5 h-3.5" />
            <span>Esporta CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FileTextIcon className="w-3.5 h-3.5" />
            <span>Esportazione Avanzata</span>
          </button>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <PlusIcon className="w-3.5 h-3.5" />
            <span>Nuovo Ospite</span>
          </button>
        </div>
      </header>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-64">
              <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cerca per nome, email o città..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition-all"
              />
            </div>

            <div className="inline-flex bg-slate-100 p-1 rounded-lg text-xs font-semibold">
              {(['all', 'bronze', 'silver', 'gold', 'platinum'] as const).map(
                (tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setTierFilter(tier)}
                    className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                      tierFilter === tier
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tier === 'all'
                      ? 'Tutti'
                      : tier.charAt(0).toUpperCase() + tier.slice(1)}
                  </button>
                )
              )}
            </div>
          </div>

          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {filteredProfiles.length} di {guests.length} ospiti
          </span>
        </div>

        {filteredProfiles.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-900">Nessun ospite trovato</p>
            <p className="text-xs text-slate-500 mt-1">
              Modifica i criteri di ricerca o il filtro livello oppure registra un nuovo profilo ospite.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr className="text-xs font-semibold text-slate-600">
                  <th className="px-6 py-3">Ospite</th>
                  <th className="px-6 py-3">Contatti</th>
                  <th className="px-6 py-3">Documento</th>
                  <th className="px-6 py-3 text-right">Sogg. / Spesa</th>
                  <th className="px-6 py-3">Fedeltà</th>
                  <th className="px-6 py-3">Note</th>
                  <th className="px-6 py-3 text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredProfiles.map((profile) => {
                  const { guest } = profile;
                  return (
                    <tr key={guest.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-6 py-3.5">
                        <div className="font-semibold text-slate-900">
                          {guest.firstName} {guest.lastName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {guest.city || 'Italia'}
                        </div>
                      </td>
                      <td className="px-6 py-3.5">
                        <div className="text-slate-700">{guest.email}</div>
                        <div className="text-xs font-mono tabular-nums text-slate-500">
                          {guest.phone}
                        </div>
                      </td>
                      <td className="px-6 py-3.5 font-mono tabular-nums text-xs text-slate-600">
                        {guest.documentId || 'In attesa'}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900">
                          {profile.staysCount} sogg.
                        </div>
                        <div className="text-xs text-slate-500">
                          {formatEur(profile.totalSpend)}
                        </div>
                      </td>
                      <td className="px-6 py-3.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={onOpenLoyaltyTab}
                          className="text-left group"
                        >
                          <div className={`text-xs font-semibold ${profile.tier.textColor} group-hover:underline`}>
                            {profile.tier.label}
                          </div>
                          <div className="text-xs font-mono tabular-nums text-slate-500">
                            {profile.pointsBalance} pt
                          </div>
                        </button>
                      </td>
                      <td className="px-6 py-3.5 text-xs text-slate-500 max-w-xs truncate">
                        {guest.notes || '—'}
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={onOpenLoyaltyTab}
                            title="Gestisci punti fedeltà"
                            aria-label={`Punti fedeltà di ${guest.firstName}`}
                            className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors"
                          >
                            <AwardIcon className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onWriteEmailForGuest(guest.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap"
                          >
                            <MailIcon className="w-3.5 h-3.5" />
                            <span>Email AI</span>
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

      {/* Advanced Export Modal */}
      {exportModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-guests-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md animate-modal-in overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 id="export-guests-title" className="font-display text-lg font-bold text-slate-900">
                Esporta Dati Ospiti
              </h3>
              <button
                type="button"
                onClick={() => setExportModalOpen(false)}
                aria-label="Chiudi finestra esportazione"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Formato file
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'csv', label: 'CSV (Excel)' },
                      { id: 'json', label: 'JSON (CRM)' },
                      { id: 'pdf', label: 'PDF Report' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setExportFormat(opt.id)}
                      className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                        exportFormat === opt.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Ambito ospiti
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setExportScope('filtered')}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                      exportScope === 'filtered'
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Filtro attivo ({filteredProfiles.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportScope('all')}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                      exportScope === 'all'
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Tutti gli ospiti ({profiles.length})
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Campi da includere (selezione GDPR)
                </label>
                <div className="space-y-2 rounded-lg border border-slate-200 p-3 bg-slate-50/70">
                  {(
                    [
                      { key: 'identity', label: 'Anagrafica (Nome, Cognome, Città)' },
                      { key: 'contact', label: 'Contatti diretti (Email, Telefono)' },
                      { key: 'document', label: 'Estremi Documento Identità' },
                      { key: 'staysAndSpend', label: 'Storico soggiorni e spesa' },
                      { key: 'loyalty', label: 'Livello Fedeltà, Punti e Codice Promo' },
                      { key: 'notes', label: 'Preferenze e note di accoglienza' },
                    ] as const
                  ).map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center justify-between text-xs text-slate-700 cursor-pointer"
                    >
                      <span>{item.label}</span>
                      <input
                        type="checkbox"
                        checked={exportColumns[item.key]}
                        onChange={(e) =>
                          setExportColumns((prev) => ({
                            ...prev,
                            [item.key]: e.target.checked,
                          }))
                        }
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setExportModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  Annulla
                </button>
                <button
                  type="button"
                  disabled={!hasAnySelectedField}
                  onClick={() => handleRunExport()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:bg-slate-300 transition-colors"
                >
                  <DownloadIcon className="w-3.5 h-3.5" />
                  <span>Scarica {exportFormat.toUpperCase()}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Guest Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-guest-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg animate-modal-in overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 id="new-guest-title" className="font-display text-lg font-bold text-slate-900">
                Registra Nuovo Ospite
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

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nome *
                  </label>
                  <input
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Cognome *
                  </label>
                  <input
                    type="text"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Telefono
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+39 333 0000000"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Città di provenienza
                  </label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Documento ID
                  </label>
                  <input
                    type="text"
                    value={documentId}
                    onChange={(e) => setDocumentId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Preferenze o note
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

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
                  Salva Ospite
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default GuestDirectory;
