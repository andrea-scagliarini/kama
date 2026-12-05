import React, { useMemo, useRef, useState } from 'react';
import { exportPropertyDocumentPdf } from '../services/pdfReportService';
import {
  Booking,
  DocumentCategory,
  DocumentStatus,
  Guest,
  PropertyDocument,
  Room,
} from '../types';
import {
  CheckIcon,
  CloseIcon,
  DownloadIcon,
  EyeIcon,
  FileTextIcon,
  PlusIcon,
  SearchIcon,
  ShieldCheckIcon,
  TrashIcon,
  UploadIcon,
} from './Icons';

interface DocumentManagerProps {
  documents: PropertyDocument[];
  guests: Guest[];
  rooms: Room[];
  bookings: Booking[];
  onAddDocument: (doc: Omit<PropertyDocument, 'id'>) => void;
  onUpdateDocument: (doc: PropertyDocument) => void;
  onDeleteDocument: (docId: string) => void;
  onNotify?: (message: string) => void;
}

const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  alloggiati: 'Alloggiati Web & ID',
  contracts: 'Contratti & Ricevute',
  compliance: 'Conformità Struttura',
  operations: 'Fatture & Manuali',
};

const STATUS_LABELS: Record<DocumentStatus, string> = {
  verified: 'Verificato',
  pending: 'Da verificare',
  expiring: 'In scadenza',
  archived: 'Archiviato',
};

const STATUS_TEXT_COLORS: Record<DocumentStatus, string> = {
  verified: 'text-emerald-700',
  pending: 'text-amber-700',
  expiring: 'text-rose-700',
  archived: 'text-slate-500',
};

const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const DocumentManager: React.FC<DocumentManagerProps> = ({
  documents,
  guests,
  rooms,
  bookings,
  onAddDocument,
  onUpdateDocument,
  onDeleteDocument,
  onNotify,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | DocumentCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | DocumentStatus>('all');
  const [previewDoc, setPreviewDoc] = useState<PropertyDocument | null>(null);

  // Add/Upload modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('alloggiati');
  const [status, setStatus] = useState<DocumentStatus>('verified');
  const [referenceCode, setReferenceCode] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [guestId, setGuestId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [bookingId, setBookingId] = useState('');
  const [questuraSent, setQuesturaSent] = useState(false);
  const [notes, setNotes] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileSizeLabel, setFileSizeLabel] = useState('—');
  const [mimeType, setMimeType] = useState('application/pdf');
  const [fileDataUrl, setFileDataUrl] = useState<string | undefined>(undefined);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const guestMap = useMemo(() => new Map(guests.map((g) => [g.id, g])), [guests]);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  const kpis = useMemo(() => {
    const verifiedCount = documents.filter((d) => d.status === 'verified').length;
    const alloggiatiDocs = documents.filter((d) => d.category === 'alloggiati');
    const questuraTransmitted = alloggiatiDocs.filter((d) => d.questuraSent).length;
    const attentionCount = documents.filter(
      (d) => d.status === 'pending' || d.status === 'expiring'
    ).length;
    const complianceVerified = documents.filter(
      (d) => d.category === 'compliance' && d.status === 'verified'
    ).length;

    return {
      total: documents.length,
      verifiedCount,
      alloggiatiTotal: alloggiatiDocs.length,
      questuraTransmitted,
      attentionCount,
      complianceVerified,
    };
  }, [documents]);

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      if (categoryFilter !== 'all' && doc.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && doc.status !== statusFilter) return false;
      if (!q) return true;
      const guest = doc.guestId ? guestMap.get(doc.guestId) : undefined;
      const guestName = guest ? `${guest.firstName} ${guest.lastName}`.toLowerCase() : '';
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.referenceCode.toLowerCase().includes(q) ||
        doc.fileName.toLowerCase().includes(q) ||
        guestName.includes(q)
      );
    });
  }, [documents, categoryFilter, statusFilter, searchQuery, guestMap]);

  const activeStaysCompliance = useMemo(() => {
    return bookings
      .filter((b) => b.status === 'checked-in' || b.status === 'confirmed' || b.status === 'pending')
      .slice(0, 6)
      .map((booking) => {
        const guest = guestMap.get(booking.guestId);
        const room = roomMap.get(booking.roomId);
        const linkedDoc = documents.find(
          (d) =>
            d.category === 'alloggiati' &&
            (d.bookingId === booking.id || d.guestId === booking.guestId)
        );
        return {
          booking,
          guest,
          room,
          linkedDoc,
        };
      });
  }, [bookings, guestMap, roomMap, documents]);

  const openModalWithPreset = (preset?: {
    guestId?: string;
    bookingId?: string;
    roomId?: string;
    category?: DocumentCategory;
    title?: string;
  }) => {
    const todayPrefix = new Date().toISOString().slice(0, 10).replace(/-/g, '').slice(2);
    setTitle(preset?.title ?? '');
    setCategory(preset?.category ?? 'alloggiati');
    setStatus('pending');
    setReferenceCode(`DOC-${todayPrefix}-${Math.floor(100 + Math.random() * 899)}`);
    setExpiresAt('');
    setGuestId(preset?.guestId ?? '');
    setBookingId(preset?.bookingId ?? '');
    setRoomId(preset?.roomId ?? '');
    setQuesturaSent(false);
    setNotes('');
    setFileName('');
    setFileSizeLabel('—');
    setMimeType('application/pdf');
    setFileDataUrl(undefined);
    setModalOpen(true);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setFileSizeLabel(formatFileSize(file.size));
    setMimeType(file.type || 'application/octet-stream');
    if (!title.trim()) {
      const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      setTitle(cleanName);
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFileDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitDocument = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const today = new Date().toISOString().slice(0, 10);
    const resolvedFileName =
      fileName.trim() ||
      `${title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pdf`;

    onAddDocument({
      title: title.trim(),
      category,
      status,
      referenceCode: referenceCode.trim() || `REF-${Date.now().toString().slice(-6)}`,
      uploadedAt: today,
      expiresAt: expiresAt.trim() || undefined,
      guestId: guestId || undefined,
      bookingId: bookingId || undefined,
      roomId: roomId || undefined,
      fileName: resolvedFileName,
      fileSizeLabel: fileSizeLabel === '—' ? '120 KB' : fileSizeLabel,
      mimeType,
      fileDataUrl,
      questuraSent: category === 'alloggiati' ? questuraSent : undefined,
      notes: notes.trim() || undefined,
    });
    setModalOpen(false);
  };

  const handleDownloadDocument = (doc: PropertyDocument) => {
    if (doc.fileDataUrl) {
      const link = document.createElement('a');
      link.href = doc.fileDataUrl;
      link.download = doc.fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      onNotify?.(`Allegato "${doc.fileName}" scaricato`);
      return;
    }

    const guest = doc.guestId ? guestMap.get(doc.guestId) : undefined;
    const room = doc.roomId ? roomMap.get(doc.roomId) : undefined;
    exportPropertyDocumentPdf({
      title: doc.title,
      categoryLabel: CATEGORY_LABELS[doc.category],
      statusLabel: STATUS_LABELS[doc.status],
      referenceCode: doc.referenceCode,
      uploadedAt: doc.uploadedAt,
      expiresAt: doc.expiresAt,
      guestName: guest ? `${guest.firstName} ${guest.lastName}` : undefined,
      roomLabel: room ? `${room.id} · ${room.name}` : undefined,
      fileName: doc.fileName,
      questuraSent: doc.questuraSent,
      notes: doc.notes,
    });
    onNotify?.(`Scheda PDF di "${doc.referenceCode}" esportata`);
  };

  const handleExportRegistryCsv = () => {
    const headers = [
      'Protocollo',
      'Titolo',
      'Categoria',
      'Stato',
      'Data Registrazione',
      'Scadenza',
      'Ospite',
      'Camera',
      'Alloggiati Web',
      'Nome File',
    ];
    const rows = filteredDocuments.map((doc) => {
      const g = doc.guestId ? guestMap.get(doc.guestId) : undefined;
      const r = doc.roomId ? roomMap.get(doc.roomId) : undefined;
      return [
        doc.referenceCode,
        doc.title.replace(/;/g, ','),
        CATEGORY_LABELS[doc.category],
        STATUS_LABELS[doc.status],
        doc.uploadedAt,
        doc.expiresAt || '',
        g ? `${g.firstName} ${g.lastName}` : '',
        r ? `${r.id} ${r.name}` : '',
        doc.category === 'alloggiati' ? (doc.questuraSent ? 'Trasmesso' : 'Da trasmettere') : 'N/A',
        doc.fileName,
      ];
    });
    const csvContent = '\uFEFF' + [headers, ...rows].map((r) => r.join(';')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `archivio-documenti-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify?.('Registro documenti esportato in CSV');
  };

  return (
    <div className="space-y-8 animate-view-enter">
      {/* Header */}
      <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500 mb-1">
            Archivio digitale struttura, contratti e schedine Questura
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Gestione Documenti
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Archivia, verifica ed esporta documenti d&apos;identità ospiti, ricevute Alloggiati Web, CIN/SCIA e polizze
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportRegistryCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <DownloadIcon className="w-3.5 h-3.5" />
            Esporta Registro CSV
          </button>
          <button
            type="button"
            onClick={() => openModalWithPreset()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <PlusIcon className="w-3.5 h-3.5" />
            Carica Documento
          </button>
        </div>
      </header>

      {/* KPI Summary */}
      <section
        aria-label="Riepilogo archivio documenti"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5"
      >
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">Documenti in Archivio</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-2">
            {kpis.total}
          </div>
          <div className="text-xs text-slate-500 mt-2">
            <span className="font-mono tabular-nums font-semibold text-emerald-700">
              {kpis.verifiedCount}
            </span>{' '}
            verificati e conformi
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">Alloggiati Web (Questura)</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-2">
            {kpis.questuraTransmitted} / {kpis.alloggiatiTotal}
          </div>
          <div className="text-xs text-slate-500 mt-2">
            Schedine trasmesse entro le 24 ore
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">Da Verificare / In Scadenza</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-2">
            {kpis.attentionCount}
          </div>
          <div className="text-xs text-amber-700 mt-2 font-medium">
            {kpis.attentionCount > 0 ? 'Richiede controllo o rinnovo' : 'Nessuna urgenza attiva'}
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">Conformità Struttura</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-2">
            {kpis.complianceVerified} atti
          </div>
          <div className="text-xs text-slate-500 mt-2">
            CIN · SCIA · HACCP · Assicurazione RC
          </div>
        </div>
      </section>

      {/* Active Guest Alloggiati Quick Check */}
      <section
        aria-label="Verifica documenti arrivi e ospiti in casa"
        className="bg-white rounded-xl border border-slate-200 overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Verifica Identità Arrivi e Soggiorni Attivi
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Allineamento rapido tra prenotazioni correnti, documenti d&apos;identità e invio Alloggiati Web
            </p>
          </div>
          <span className="font-mono tabular-nums text-xs text-slate-500">
            {activeStaysCompliance.length} soggiorni monitorati
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 divide-y md:divide-y-0 md:gap-px bg-slate-100">
          {activeStaysCompliance.map(({ booking, guest, room, linkedDoc }) => {
            const guestName = guest ? `${guest.firstName} ${guest.lastName}` : 'Ospite';
            const docReady = Boolean(linkedDoc);
            const questuraOk = Boolean(linkedDoc?.questuraSent);

            return (
              <div
                key={booking.id}
                className="bg-white p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate">
                    {guestName}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5 truncate">
                    <span className="font-mono tabular-nums">
                      {room ? `${room.id} ${room.name}` : booking.roomId}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{booking.checkIn}</span>
                  </div>
                  <div className="text-xs mt-1.5 flex items-center gap-1.5">
                    {guest?.documentId && (
                      <>
                        <span className="font-mono text-slate-600">{guest.documentId}</span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                      </>
                    )}
                    <span
                      className={`font-semibold ${
                        questuraOk
                          ? 'text-emerald-700'
                          : docReady
                            ? 'text-amber-700'
                            : 'text-rose-700'
                      }`}
                    >
                      {questuraOk
                        ? 'Alloggiati inviato'
                        : docReady
                          ? 'Documento caricato'
                          : 'Documento mancante'}
                    </span>
                  </div>
                </div>

                {linkedDoc ? (
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(linkedDoc)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Apri
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      openModalWithPreset({
                        guestId: booking.guestId,
                        bookingId: booking.id,
                        roomId: booking.roomId,
                        category: 'alloggiati',
                        title: `Documento & Alloggiati — ${guestName}`,
                      })
                    }
                    className="px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    + Registra
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Main Archive Filter & Table */}
      <section
        aria-label="Elenco documenti archiviati"
        className="bg-white rounded-xl border border-slate-200 overflow-hidden"
      >
        <div className="p-5 border-b border-slate-100 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cerca titolo, codice protocollo, file o ospite..."
                aria-label="Cerca documenti"
                className="w-full pl-10 pr-4 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50/70 focus:bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div
              role="group"
              aria-label="Filtra per stato"
              className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200/80"
            >
              {[
                { id: 'all' as const, label: 'Tutti' },
                { id: 'verified' as const, label: 'Verificati' },
                { id: 'pending' as const, label: 'Da verificare' },
                { id: 'expiring' as const, label: 'In scadenza' },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStatusFilter(s.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === s.id
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div
            role="group"
            aria-label="Filtra per categoria"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200/80"
          >
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tutte le categorie
            </button>
            {(Object.keys(CATEGORY_LABELS) as DocumentCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  categoryFilter === cat
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
        </div>

        {filteredDocuments.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-slate-900">
              Nessun documento trovato con i filtri attuali
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Modifica i filtri di ricerca o carica un nuovo documento nell&apos;archivio digitale.
            </p>
            <button
              type="button"
              onClick={() => openModalWithPreset()}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors"
            >
              <PlusIcon className="w-3.5 h-3.5" />
              Carica Nuovo Documento
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 bg-slate-50/70">
                  <th className="py-3 px-5">Documento</th>
                  <th className="py-3 px-4">Categoria</th>
                  <th className="py-3 px-4">Protocollo</th>
                  <th className="py-3 px-4">Collegamento</th>
                  <th className="py-3 px-4">Data / Scadenza</th>
                  <th className="py-3 px-4">Stato</th>
                  <th className="py-3 px-5 text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredDocuments.map((doc) => {
                  const guest = doc.guestId ? guestMap.get(doc.guestId) : undefined;
                  const room = doc.roomId ? roomMap.get(doc.roomId) : undefined;

                  return (
                    <tr
                      key={doc.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3.5 px-5 min-w-[230px]">
                        <div className="font-semibold text-slate-900 text-sm">
                          {doc.title}
                        </div>
                        <div className="text-slate-500 mt-0.5 flex items-center gap-1.5">
                          <span className="truncate max-w-[200px]">{doc.fileName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{doc.fileSizeLabel}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-slate-700 whitespace-nowrap">
                        {CATEGORY_LABELS[doc.category]}
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {doc.referenceCode}
                      </td>

                      <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">
                        {guest ? (
                          <span>
                            {guest.firstName} {guest.lastName}
                            {room ? ` · ${room.id}` : ''}
                          </span>
                        ) : room ? (
                          <span>
                            {room.id} · {room.name}
                          </span>
                        ) : (
                          <span className="text-slate-400">Struttura generale</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        <div>{doc.uploadedAt}</div>
                        {doc.expiresAt && (
                          <div className="text-[11px] text-amber-700">
                            Scad. {doc.expiresAt}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className={`font-semibold ${STATUS_TEXT_COLORS[doc.status]}`}>
                          {STATUS_LABELS[doc.status]}
                        </div>
                        {doc.category === 'alloggiati' && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {doc.questuraSent ? 'Questura inviata' : 'Questura in attesa'}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {doc.status !== 'verified' && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateDocument({
                                  ...doc,
                                  status: 'verified',
                                  questuraSent:
                                    doc.category === 'alloggiati' ? true : doc.questuraSent,
                                })
                              }
                              title="Segna come verificato"
                              className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                            >
                              <CheckIcon className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPreviewDoc(doc)}
                            title="Anteprima e dettagli"
                            className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors"
                          >
                            <EyeIcon className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadDocument(doc)}
                            title="Scarica allegato o scheda PDF"
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                          >
                            <DownloadIcon className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteDocument(doc.id)}
                            title="Rimuovi documento"
                            className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                          >
                            <TrashIcon className="w-4 h-4" />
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
      </section>

      {/* Preview Document Modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-doc-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl animate-modal-in overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs text-slate-500 flex items-center gap-2">
                  <span>{CATEGORY_LABELS[previewDoc.category]}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{previewDoc.referenceCode}</span>
                </div>
                <h3
                  id="preview-doc-title"
                  className="font-display text-lg font-bold text-slate-900 truncate mt-0.5"
                >
                  {previewDoc.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                aria-label="Chiudi anteprima"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
              {previewDoc.fileDataUrl && previewDoc.mimeType.startsWith('image/') ? (
                <div className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50 flex items-center justify-center max-h-72">
                  <img
                    src={previewDoc.fileDataUrl}
                    alt={previewDoc.title}
                    className="max-h-72 object-contain"
                  />
                </div>
              ) : (
                <div className="p-5 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-indigo-600 shrink-0">
                      <FileTextIcon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {previewDoc.fileName}
                      </div>
                      <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                        {previewDoc.mimeType} · {previewDoc.fileSizeLabel}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadDocument(previewDoc)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <DownloadIcon className="w-3.5 h-3.5" />
                    Scarica
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <div className="text-slate-500">Stato Verifica</div>
                  <div className={`font-semibold mt-1 ${STATUS_TEXT_COLORS[previewDoc.status]}`}>
                    {STATUS_LABELS[previewDoc.status]}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Data Registrazione</div>
                  <div className="font-mono tabular-nums text-slate-900 font-medium mt-1">
                    {previewDoc.uploadedAt}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Scadenza</div>
                  <div className="font-mono tabular-nums text-slate-900 font-medium mt-1">
                    {previewDoc.expiresAt || 'Non prevista'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Ospite Associato</div>
                  <div className="text-slate-900 font-medium mt-1">
                    {previewDoc.guestId && guestMap.get(previewDoc.guestId)
                      ? `${guestMap.get(previewDoc.guestId)!.firstName} ${guestMap.get(previewDoc.guestId)!.lastName}`
                      : 'Documento struttura'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Camera</div>
                  <div className="text-slate-900 font-medium mt-1">
                    {previewDoc.roomId && roomMap.get(previewDoc.roomId)
                      ? `${previewDoc.roomId} · ${roomMap.get(previewDoc.roomId)!.name}`
                      : 'Generale'}
                  </div>
                </div>
                {previewDoc.category === 'alloggiati' && (
                  <div>
                    <div className="text-slate-500">Alloggiati Web</div>
                    <div className="text-slate-900 font-medium mt-1">
                      {previewDoc.questuraSent ? 'Trasmesso' : 'In attesa invio'}
                    </div>
                  </div>
                )}
              </div>

              {previewDoc.notes && (
                <div className="pt-3 border-t border-slate-100">
                  <div className="text-xs font-medium text-slate-500 mb-1">Note</div>
                  <p className="text-sm text-slate-700 leading-relaxed">{previewDoc.notes}</p>
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {previewDoc.status !== 'verified' && (
                  <button
                    type="button"
                    onClick={() => {
                      const updated: PropertyDocument = {
                        ...previewDoc,
                        status: 'verified',
                        questuraSent:
                          previewDoc.category === 'alloggiati'
                            ? true
                            : previewDoc.questuraSent,
                      };
                      onUpdateDocument(updated);
                      setPreviewDoc(updated);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors"
                  >
                    <ShieldCheckIcon className="w-3.5 h-3.5" />
                    Approva e Verifica
                  </button>
                )}
                {previewDoc.category === 'alloggiati' && !previewDoc.questuraSent && (
                  <button
                    type="button"
                    onClick={() => {
                      const updated: PropertyDocument = {
                        ...previewDoc,
                        status: 'verified',
                        questuraSent: true,
                      };
                      onUpdateDocument(updated);
                      setPreviewDoc(updated);
                    }}
                    className="px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors"
                  >
                    Segna Trasmesso Questura
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-200/70 transition-colors"
              >
                Chiudi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload / Register Document Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-doc-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg animate-modal-in overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3
                id="upload-doc-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                Registra Documento in Archivio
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

            <form
              onSubmit={handleSubmitDocument}
              className="p-6 space-y-4 max-h-[80vh] overflow-y-auto"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  File Allegato (PDF, Immagine, CSV)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full px-4 py-3 border border-dashed border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100/80 transition-colors flex items-center justify-between gap-3 text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <UploadIcon className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span className="text-xs font-medium text-slate-700 truncate">
                      {fileName || 'Seleziona file dal dispositivo (opzionale)...'}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 shrink-0">
                    {fileSizeLabel}
                  </span>
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Titolo Documento
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Es. Carta d'Identità Ospite o Attestato Antincendio"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Categoria
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    {(Object.keys(CATEGORY_LABELS) as DocumentCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Stato
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as DocumentStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    {(Object.keys(STATUS_LABELS) as DocumentStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Codice Protocollo / Rif.
                  </label>
                  <input
                    type="text"
                    value={referenceCode}
                    onChange={(e) => setReferenceCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Scadenza (opzionale)
                  </label>
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Ospite Collegato
                  </label>
                  <select
                    value={guestId}
                    onChange={(e) => setGuestId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    <option value="">Nessun ospite (Struttura)</option>
                    {guests.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.firstName} {g.lastName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Camera Collegata
                  </label>
                  <select
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    <option value="">Generale / Tutte</option>
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.id} · {r.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {category === 'alloggiati' && (
                <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 pt-1">
                  <input
                    type="checkbox"
                    checked={questuraSent}
                    onChange={(e) => setQuesturaSent(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Schedina già trasmessa al Portale Alloggiati Web</span>
                </label>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Note (opzionale)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Annotazioni operative, numero documento o riferimento pratica..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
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
                  Salva Documento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default DocumentManager;
