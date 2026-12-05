import React, { useMemo, useState } from 'react';
import { composeAiInvoice } from '../services/geminiService';
import { exportAiInvoicePdf } from '../services/pdfReportService';
import {
  AiInvoiceDraft,
  Booking,
  BookingTaxRecord,
  FiscalRegime,
  Guest,
  InvoiceLineItem,
  Room,
  TouristTaxConfig,
} from '../types';
import {
  CopyIcon,
  DownloadIcon,
  FileTextIcon,
  PlusIcon,
  SparklesIcon,
  TrashIcon,
} from './Icons';

interface AIInvoiceExporterProps {
  bookings: Booking[];
  guests: Guest[];
  rooms: Room[];
  taxConfig: TouristTaxConfig;
  taxRecords: Record<string, BookingTaxRecord>;
  propertyAddress: string;
  propertyName: string;
  onNotify?: (message: string) => void;
}

const REGIME_LABELS: Record<FiscalRegime, string> = {
  ordinario_iva_10: 'Ordinario (IVA 10%)',
  forfettario: 'Forfettario (Esente IVA)',
  ricevuta_non_iva: 'Ricevuta Non IVA',
};

const calculateNights = (checkIn: string, checkOut: string): number => {
  const s = new Date(checkIn).getTime();
  const e = new Date(checkOut).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return 1;
  return Math.max(1, Math.round((e - s) / (1000 * 60 * 60 * 24)));
};

const formatCurrency = (val: number): string =>
  new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val);

const AIInvoiceExporter: React.FC<AIInvoiceExporterProps> = ({
  bookings,
  guests,
  rooms,
  taxConfig,
  taxRecords,
  propertyAddress,
  propertyName,
  onNotify,
}) => {
  const activeBookings = useMemo(
    () => bookings.filter((b) => b.status !== 'cancelled'),
    [bookings]
  );
  const guestMap = useMemo(() => new Map(guests.map((g) => [g.id, g])), [guests]);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  const [selectedBookingId, setSelectedBookingId] = useState<string>(
    activeBookings[0]?.id ?? ''
  );
  const [fiscalRegime, setFiscalRegime] =
    useState<FiscalRegime>('ordinario_iva_10');
  const [extraServicesText, setExtraServicesText] = useState(
    'Parcheggio interno riservato e colazione artigianale'
  );
  const [paymentMethod, setPaymentMethod] = useState('Bonifico bancario / POS');

  // Issuer configuration
  const [issuerName, setIssuerName] = useState(propertyName);
  const [issuerVat, setIssuerVat] = useState('IT08419250721');
  const [issuerAddress, setIssuerAddress] = useState(propertyAddress);
  const [issuerIban, setIssuerIban] = useState('IT60X0542811101000000123456');

  const selectedBooking = useMemo(
    () =>
      activeBookings.find((b) => b.id === selectedBookingId) ?? activeBookings[0],
    [activeBookings, selectedBookingId]
  );

  const selectedGuest = selectedBooking
    ? guestMap.get(selectedBooking.guestId)
    : undefined;
  const selectedRoom = selectedBooking
    ? roomMap.get(selectedBooking.roomId)
    : undefined;

  const nights = selectedBooking
    ? calculateNights(selectedBooking.checkIn, selectedBooking.checkOut)
    : 1;

  const calculatedTouristTax = useMemo(() => {
    if (!selectedBooking) return 0;
    const rec = taxRecords[selectedBooking.id];
    const exemptGuests = rec?.exemptGuests ?? 0;
    const payingGuests = Math.max(0, selectedBooking.guestsCount - exemptGuests);
    const chargeableNights = Math.min(nights, taxConfig.maxChargeableNights);
    return Number(
      (payingGuests * chargeableNights * taxConfig.ratePerPersonPerNight).toFixed(2)
    );
  }, [selectedBooking, taxRecords, nights, taxConfig]);

  const buildInitialDraft = (
    booking: Booking | undefined,
    guest: Guest | undefined,
    room: Room | undefined,
    regime: FiscalRegime,
    touristTax: number
  ): AiInvoiceDraft => {
    const today = new Date().toISOString().slice(0, 10);
    const stayNights = booking ? calculateNights(booking.checkIn, booking.checkOut) : 1;
    const vatRate = regime === 'ordinario_iva_10' ? 10 : 0;
    const baseStayTotal = booking?.totalPrice ?? 0;
    const unitNet =
      vatRate === 10
        ? Number((baseStayTotal / 1.1 / stayNights).toFixed(2))
        : Number((baseStayTotal / stayNights).toFixed(2));

    const items: InvoiceLineItem[] = [
      {
        id: 'li-1',
        description: `Soggiorno Camera ${room ? `${room.id} ${room.name}` : booking?.roomId ?? ''} (${booking?.checkIn ?? ''} -> ${booking?.checkOut ?? ''})`,
        quantity: stayNights,
        unitPrice: unitNet,
        vatRatePct: vatRate,
        category: 'stay',
      },
    ];
    if (touristTax > 0) {
      items.push({
        id: 'li-tax',
        description: `Imposta di soggiorno Comune di ${taxConfig.municipality} (Esente Art. 15 DPR 633/72)`,
        quantity: 1,
        unitPrice: touristTax,
        vatRatePct: 0,
        category: 'tourist-tax',
      });
    }

    return {
      invoiceNumber: `FT-2026-${String(Math.floor(100 + Math.random() * 899))}`,
      issueDate: today,
      dueDate: today,
      bookingId: booking?.id ?? '',
      guestId: guest?.id ?? '',
      customerName: guest ? `${guest.firstName} ${guest.lastName}` : 'Ospite',
      customerVatOrCf: guest?.documentId ? `DOC-${guest.documentId}` : '',
      customerAddress: guest?.city ? `${guest.city}, Italia` : 'Italia',
      customerEmail: guest?.email ?? '',
      customerSdiOrPec: '0000000',
      fiscalRegime: regime,
      lineItems: items,
      descriptionNotes: `Soggiorno turistico presso ${propertyName}.`,
      paymentTerms: `Saldo completato tramite ${paymentMethod}.`,
      fiscalSummaryNote:
        regime === 'ordinario_iva_10'
          ? 'Aliquota IVA 10% applicata ai sensi della Tab. A parte III DPR 633/72.'
          : regime === 'forfettario'
            ? 'Operazione effettuata ai sensi dell’art. 1, commi 54-89, L. n. 190/2014 (Regime Forfettario).'
            : 'Ricevuta fuori campo IVA per attività ricettiva occasionale.',
      courtesyEmailBody: `Gentile ${guest?.firstName ?? 'Ospite'},\nin allegato trova la fattura relativa al suo soggiorno presso ${propertyName}.\nCordiali saluti,\nLa Direzione`,
    };
  };

  const [draft, setDraft] = useState<AiInvoiceDraft>(() =>
    buildInitialDraft(
      selectedBooking,
      selectedGuest,
      selectedRoom,
      fiscalRegime,
      calculatedTouristTax
    )
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [history, setHistory] = useState<
    { invoiceNumber: string; customerName: string; total: number; exportedAt: string; format: string }[]
  >([]);

  const handleBookingChange = (bookingId: string) => {
    setSelectedBookingId(bookingId);
    const b = activeBookings.find((x) => x.id === bookingId);
    const g = b ? guestMap.get(b.guestId) : undefined;
    const r = b ? roomMap.get(b.roomId) : undefined;
    const bNights = b ? calculateNights(b.checkIn, b.checkOut) : 1;
    const rec = b ? taxRecords[b.id] : undefined;
    const paying = b ? Math.max(0, b.guestsCount - (rec?.exemptGuests ?? 0)) : 0;
    const tax = Number(
      (
        paying *
        Math.min(bNights, taxConfig.maxChargeableNights) *
        taxConfig.ratePerPersonPerNight
      ).toFixed(2)
    );
    setDraft(buildInitialDraft(b, g, r, fiscalRegime, tax));
  };

  const handleComposeWithAi = async () => {
    if (!selectedBooking || !selectedGuest || !selectedRoom) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const result = await composeAiInvoice({
        guest: selectedGuest,
        booking: selectedBooking,
        room: selectedRoom,
        nights,
        touristTaxAmount: calculatedTouristTax,
        fiscalRegime,
        extraServicesText,
        paymentMethod,
      });

      setDraft((prev) => ({
        ...prev,
        fiscalRegime,
        lineItems: result.lineItems.map((item, idx) => ({
          id: `ai-li-${Date.now()}-${idx}`,
          description: item.description,
          quantity: Number(item.quantity) || 1,
          unitPrice: Number(item.unitPrice) || 0,
          vatRatePct: Number(item.vatRatePct) || 0,
          category: item.category || 'stay',
        })),
        descriptionNotes: result.descriptionNotes || prev.descriptionNotes,
        paymentTerms: result.paymentTerms || prev.paymentTerms,
        fiscalSummaryNote: result.fiscalSummaryNote || prev.fiscalSummaryNote,
        courtesyEmailBody: result.courtesyEmailBody || prev.courtesyEmailBody,
      }));
      onNotify?.('Fattura composta con AI e pronta per revisione ed export');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossibile completare la composizione AI della fattura.';
      setAiError(msg);
    } finally {
      setAiLoading(false);
    }
  };

  const totals = useMemo(() => {
    let subtotal = 0;
    let totalVat = 0;
    draft.lineItems.forEach((item) => {
      const net = item.quantity * item.unitPrice;
      const vat = net * (item.vatRatePct / 100);
      subtotal += net;
      totalVat += vat;
    });
    return {
      subtotal,
      totalVat,
      grandTotal: subtotal + totalVat,
    };
  }, [draft.lineItems]);

  const recordExport = (format: string) => {
    const time = new Date().toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
    });
    setHistory((prev) => [
      {
        invoiceNumber: draft.invoiceNumber,
        customerName: draft.customerName,
        total: totals.grandTotal,
        exportedAt: `Oggi, ${time}`,
        format,
      },
      ...prev.slice(0, 5),
    ]);
  };

  const handleExportPdf = () => {
    exportAiInvoicePdf({
      invoiceNumber: draft.invoiceNumber,
      issueDate: draft.issueDate,
      dueDate: draft.dueDate,
      issuerName,
      issuerVat,
      issuerAddress,
      issuerIban,
      customerName: draft.customerName,
      customerVatOrCf: draft.customerVatOrCf,
      customerAddress: draft.customerAddress,
      customerEmail: draft.customerEmail,
      customerSdiOrPec: draft.customerSdiOrPec,
      fiscalRegimeLabel: REGIME_LABELS[draft.fiscalRegime],
      lineItems: draft.lineItems,
      descriptionNotes: draft.descriptionNotes,
      paymentTerms: draft.paymentTerms,
      fiscalSummaryNote: draft.fiscalSummaryNote,
    });
    recordExport('PDF');
    onNotify?.(`Fattura ${draft.invoiceNumber} esportata in PDF`);
  };

  const handleExportJson = () => {
    const payload = {
      documento: {
        numero: draft.invoiceNumber,
        dataEmissione: draft.issueDate,
        dataScadenza: draft.dueDate,
        regimeFiscale: draft.fiscalRegime,
      },
      cedentePrestatore: {
        denominazione: issuerName,
        partitaIva: issuerVat,
        indirizzo: issuerAddress,
        iban: issuerIban,
      },
      cessionarioCommittente: {
        denominazione: draft.customerName,
        codiceFiscaleOPartitaIva: draft.customerVatOrCf,
        indirizzo: draft.customerAddress,
        email: draft.customerEmail,
        codiceDestinatarioOPec: draft.customerSdiOrPec,
      },
      dettaglioLinee: draft.lineItems.map((li, i) => ({
        numeroLinea: i + 1,
        descrizione: li.description,
        quantita: li.quantity,
        prezzoUnitario: li.unitPrice,
        aliquotaIva: li.vatRatePct,
        prezzoTotaleNetto: Number((li.quantity * li.unitPrice).toFixed(2)),
      })),
      riepilogo: {
        imponibile: Number(totals.subtotal.toFixed(2)),
        impostaIva: Number(totals.totalVat.toFixed(2)),
        totaleDocumento: Number(totals.grandTotal.toFixed(2)),
      },
      note: {
        causale: draft.descriptionNotes,
        terminiPagamento: draft.paymentTerms,
        dicituraFiscale: draft.fiscalSummaryNote,
      },
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${draft.invoiceNumber.toLowerCase()}-fattura.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    recordExport('JSON');
    onNotify?.(`Tracciato JSON ${draft.invoiceNumber} esportato`);
  };

  const handleExportCsv = () => {
    const headers = [
      'Numero Fattura',
      'Data Emissione',
      'Cliente',
      'Descrizione',
      'Quantita',
      'Prezzo Unitario',
      'IVA %',
      'Netto Riga',
      'Totale Riga',
    ];
    const rows = draft.lineItems.map((li) => {
      const net = li.quantity * li.unitPrice;
      const tot = net * (1 + li.vatRatePct / 100);
      return [
        draft.invoiceNumber,
        draft.issueDate,
        draft.customerName.replace(/;/g, ','),
        li.description.replace(/;/g, ','),
        li.quantity,
        li.unitPrice.toFixed(2),
        li.vatRatePct,
        net.toFixed(2),
        tot.toFixed(2),
      ];
    });
    const csv = '\uFEFF' + [headers, ...rows].map((r) => r.join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${draft.invoiceNumber.toLowerCase()}-righe.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    recordExport('CSV');
    onNotify?.(`Righe contabili CSV esportate`);
  };

  const updateLineItem = (
    id: string,
    patch: Partial<Pick<InvoiceLineItem, 'description' | 'quantity' | 'unitPrice' | 'vatRatePct'>>
  ) => {
    setDraft((prev) => ({
      ...prev,
      lineItems: prev.lineItems.map((li) =>
        li.id === id ? { ...li, ...patch } : li
      ),
    }));
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(draft.courtesyEmailBody);
      onNotify?.('Email di invio fattura copiata negli appunti');
    } catch {
      onNotify?.('Testo email pronto nel riquadro sottostante');
    }
  };

  return (
    <div className="space-y-8 animate-view-enter">
      {/* Header */}
      <header className="flex flex-col gap-4 xl:flex-row xl:items-end justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500 mb-1">
            Fatturazione assistita per soggiorni, extra e imposta di soggiorno
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Esportazione Fattura AI
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Genera automaticamente voci contabili, diciture IVA/forfettarie ed esporta la fattura in PDF, JSON o CSV
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <DownloadIcon className="w-3.5 h-3.5" />
            CSV Contabile
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <DownloadIcon className="w-3.5 h-3.5" />
            JSON Fattura
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <FileTextIcon className="w-3.5 h-3.5" />
            Esporta Fattura PDF
          </button>
        </div>
      </header>

      {aiError && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <p className="text-xs text-rose-900">{aiError}</p>
          <button
            type="button"
            onClick={handleComposeWithAi}
            className="text-xs font-semibold text-rose-800 hover:underline shrink-0"
          >
            Riprova Composizione AI
          </button>
        </div>
      )}

      {/* Main 2-Column Layout */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Booking & AI Composer */}
        <article className="xl:col-span-5 bg-white p-6 rounded-xl border border-slate-200 space-y-5">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              1. Dati Soggiorno e Composizione AI
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Seleziona la prenotazione e lascia che l&apos;AI strutturi le righe fiscali
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Prenotazione da Fatturare
            </label>
            <select
              value={selectedBookingId}
              onChange={(e) => handleBookingChange(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              {activeBookings.map((b) => {
                const g = guestMap.get(b.guestId);
                const r = roomMap.get(b.roomId);
                return (
                  <option key={b.id} value={b.id}>
                    {g ? `${g.firstName} ${g.lastName}` : 'Ospite'} ·{' '}
                    {r ? r.name : b.roomId} ({b.checkIn} · € {b.totalPrice})
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Regime Fiscale Applicato
            </label>
            <div
              role="group"
              aria-label="Regime fiscale"
              className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg border border-slate-200/80"
            >
              {(Object.keys(REGIME_LABELS) as FiscalRegime[]).map((reg) => (
                <button
                  key={reg}
                  type="button"
                  onClick={() => setFiscalRegime(reg)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    fiscalRegime === reg
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {REGIME_LABELS[reg]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Servizi Extra o Richieste da Scorporare
            </label>
            <textarea
              rows={2}
              value={extraServicesText}
              onChange={(e) => setExtraServicesText(e.target.value)}
              placeholder="Es. Parcheggio privato, colazione in camera, culla o late check-out..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Metodo di Pagamento
            </label>
            <input
              type="text"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <button
            type="button"
            disabled={aiLoading || !selectedBooking}
            onClick={handleComposeWithAi}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors"
          >
            <SparklesIcon className="w-4 h-4" />
            <span>
              {aiLoading
                ? 'Composizione AI in corso...'
                : 'Componi Righe e Diciture con AI'}
            </span>
          </button>

          {/* Issuer Details */}
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <h4 className="text-xs font-semibold text-slate-700">
              Dati Struttura Emittente (Cedente)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={issuerName}
                onChange={(e) => setIssuerName(e.target.value)}
                aria-label="Nome struttura emittente"
                placeholder="Denominazione"
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                value={issuerVat}
                onChange={(e) => setIssuerVat(e.target.value)}
                aria-label="Partita IVA emittente"
                placeholder="P.IVA"
                className="px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <input
              type="text"
              value={issuerAddress}
              onChange={(e) => setIssuerAddress(e.target.value)}
              aria-label="Indirizzo emittente"
              placeholder="Indirizzo completo"
              className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={issuerIban}
              onChange={(e) => setIssuerIban(e.target.value)}
              aria-label="IBAN emittente"
              placeholder="IBAN"
              className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
            />
          </div>
        </article>

        {/* Right: Editable Invoice Preview & Totals */}
        <article className="xl:col-span-7 bg-white p-6 rounded-xl border border-slate-200 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                2. Anteprima Modificabile &amp; Esportazione
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Verifica i dati anagrafici e modifica le righe prima di generare il documento finale
              </p>
            </div>
            <div className="font-mono tabular-nums text-xs font-semibold text-indigo-700">
              {REGIME_LABELS[draft.fiscalRegime]}
            </div>
          </div>

          {/* Invoice Numbers & Customer Billing */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Numero Fattura
              </label>
              <input
                type="text"
                value={draft.invoiceNumber}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, invoiceNumber: e.target.value }))
                }
                className="w-full px-3 py-1.5 text-xs font-mono font-semibold border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Data Emissione
              </label>
              <input
                type="date"
                value={draft.issueDate}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, issueDate: e.target.value }))
                }
                className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Codice SDI / PEC
              </label>
              <input
                type="text"
                value={draft.customerSdiOrPec}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, customerSdiOrPec: e.target.value }))
                }
                className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Intestatario / Ospite
              </label>
              <input
                type="text"
                value={draft.customerName}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, customerName: e.target.value }))
                }
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Codice Fiscale / P.IVA
              </label>
              <input
                type="text"
                value={draft.customerVatOrCf}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, customerVatOrCf: e.target.value }))
                }
                className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Indirizzo Cliente
              </label>
              <input
                type="text"
                value={draft.customerAddress}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, customerAddress: e.target.value }))
                }
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {/* Line Items Table */}
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-3">Descrizione Servizio</th>
                    <th className="py-2.5 px-2 text-right w-16">Q.tà</th>
                    <th className="py-2.5 px-2 text-right w-24">Unit. €</th>
                    <th className="py-2.5 px-2 text-right w-16">IVA %</th>
                    <th className="py-2.5 px-3 text-right w-24">Totale</th>
                    <th className="py-2.5 px-2 w-9" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {draft.lineItems.map((item) => {
                    const lineTotal =
                      item.quantity * item.unitPrice * (1 + item.vatRatePct / 100);
                    return (
                      <tr key={item.id}>
                        <td className="p-2">
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) =>
                              updateLineItem(item.id, {
                                description: e.target.value,
                              })
                            }
                            className="w-full px-2 py-1 text-xs border border-slate-200 rounded focus:border-indigo-500 focus:outline-none"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min={1}
                            step={1}
                            value={item.quantity}
                            onChange={(e) =>
                              updateLineItem(item.id, {
                                quantity: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums text-right border border-slate-200 rounded"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            step={0.01}
                            value={item.unitPrice}
                            onChange={(e) =>
                              updateLineItem(item.id, {
                                unitPrice: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums text-right border border-slate-200 rounded"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min={0}
                            max={22}
                            value={item.vatRatePct}
                            onChange={(e) =>
                              updateLineItem(item.id, {
                                vatRatePct: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums text-right border border-slate-200 rounded"
                          />
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatCurrency(lineTotal)}
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                lineItems: prev.lineItems.filter(
                                  (li) => li.id !== item.id
                                ),
                              }))
                            }
                            title="Rimuovi riga"
                            className="p-1 text-slate-400 hover:text-rose-700 rounded transition-colors"
                          >
                            <TrashIcon className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex justify-between items-center">
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    lineItems: [
                      ...prev.lineItems,
                      {
                        id: `li-${Date.now()}`,
                        description: 'Servizio extra soggiorno',
                        quantity: 1,
                        unitPrice: 20,
                        vatRatePct:
                          prev.fiscalRegime === 'ordinario_iva_10' ? 10 : 0,
                        category: 'extra',
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-800"
              >
                <PlusIcon className="w-3.5 h-3.5" />
                Aggiungi riga manuale
              </button>
              <span className="font-mono tabular-nums text-xs text-slate-500">
                {draft.lineItems.length} voci
              </span>
            </div>
          </div>

          {/* Totals & Fiscal Notes */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
            <div className="md:col-span-7 space-y-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Causale e Note in Fattura
                </label>
                <textarea
                  rows={2}
                  value={draft.descriptionNotes}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, descriptionNotes: e.target.value }))
                  }
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Dicitura Fiscale
                </label>
                <input
                  type="text"
                  value={draft.fiscalSummaryNote}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, fiscalSummaryNote: e.target.value }))
                  }
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="md:col-span-5 bg-slate-50 p-4 rounded-lg border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Imponibile / Netto</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">
                  {formatCurrency(totals.subtotal)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Totale IVA</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">
                  {formatCurrency(totals.totalVat)}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200 flex justify-between items-center">
                <span className="font-semibold text-slate-900">Totale Fattura</span>
                <span className="font-mono tabular-nums text-base font-bold text-indigo-700">
                  {formatCurrency(totals.grandTotal)}
                </span>
              </div>
            </div>
          </div>

          {/* Courtesy Email Draft */}
          <div className="pt-4 border-t border-slate-100 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700">
                Testo Email di Accompagnamento per l&apos;Ospite
              </label>
              <button
                type="button"
                onClick={handleCopyEmail}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
              >
                <CopyIcon className="w-3.5 h-3.5" />
                Copia testo
              </button>
            </div>
            <textarea
              rows={3}
              value={draft.courtesyEmailBody}
              onChange={(e) =>
                setDraft((p) => ({ ...p, courtesyEmailBody: e.target.value }))
              }
              className="w-full px-3 py-2 text-xs text-slate-700 border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white"
            />
          </div>
        </article>
      </section>

      {/* Export History */}
      {history.length > 0 && (
        <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Ultime Fatture Esportate in Sessione
            </h3>
            <span className="font-mono tabular-nums text-xs text-slate-500">
              {history.length} esportazioni
            </span>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {history.map((h, i) => (
              <div
                key={`${h.invoiceNumber}-${i}`}
                className="px-6 py-3 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-slate-900">
                    {h.invoiceNumber}
                  </span>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-700">{h.customerName}</span>
                </div>
                <div className="flex items-center gap-3 font-mono tabular-nums">
                  <span className="text-slate-500">{h.format}</span>
                  <span className="text-slate-500">{h.exportedAt}</span>
                  <span className="font-semibold text-indigo-700">
                    {formatCurrency(h.total)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export default AIInvoiceExporter;
