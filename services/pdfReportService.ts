import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { MonthlyMetrics } from '../types';

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: { finalY?: number };
};

const formatEurPdf = (value: number): string => {
  const formatted = new Intl.NumberFormat('it-IT', {
    maximumFractionDigits: 0,
  }).format(Math.round(value));
  return `EUR ${formatted}`;
};

const formatPctPdf = (value: number): string =>
  `${value.toFixed(1).replace('.', ',')}%`;

const drawHeaderBanner = (
  doc: jsPDF,
  title: string,
  subtitle: string,
  periodLabel: string
) => {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 32, 'F');

  doc.setFillColor(79, 70, 229); // indigo-600
  doc.rect(0, 32, pageWidth, 1.5, 'F');

  doc.setTextColor(165, 180, 252);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('B&B MANAGER PRO  |  REPORT GESTIONALE', 14, 11);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(title, 14, 20);

  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(subtitle, 14, 26.5);

  const generatedAt = new Date().toLocaleDateString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  doc.setTextColor(226, 232, 240);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(periodLabel, pageWidth - 14, 18, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Generato il ${generatedAt}`, pageWidth - 14, 25, { align: 'right' });
};

const drawKpiRow = (
  doc: jsPDF,
  startY: number,
  items: { label: string; value: string; hint: string }[]
): number => {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const gap = 4;
  const cols = items.length;
  const boxWidth = (pageWidth - marginX * 2 - gap * (cols - 1)) / cols;
  const boxHeight = 22;

  items.forEach((item, idx) => {
    const x = marginX + idx * (boxWidth + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, startY, boxWidth, boxHeight, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(item.label.toUpperCase(), x + 3.5, startY + 6.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(15, 23, 42);
    doc.text(item.value, x + 3.5, startY + 13.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text(item.hint, x + 3.5, startY + 19, { maxWidth: boxWidth - 7 });
  });

  return startY + boxHeight + 8;
};

const addPageFooters = (doc: jsPDF) => {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(14, pageHeight - 13, pageWidth - 14, pageHeight - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'B&B Manager Pro - Documento ad uso gestionale interno',
      14,
      pageHeight - 8
    );
    doc.text(`Pagina ${i} di ${pageCount}`, pageWidth - 14, pageHeight - 8, {
      align: 'right',
    });
  }
};

export interface DashboardPdfPayload {
  year: string;
  periodLabel: string;
  avgOccupancy: number;
  occupancyDelta: number;
  totalEstimatedRevenue: number;
  totalConfirmedRevenue: number;
  avgRevpar: number;
  weightedAdr: number;
  totalNightsSold: number;
  avgSentimentScore: number | null;
  openMaintenanceCount: number;
  maintenanceCostTotal: number;
  monthlyRows: MonthlyMetrics[];
  roomPerformance: {
    id: string;
    name: string;
    typeLabel: string;
    basePrice: number;
    bookingsCount: number;
    nights: number;
    revenue: number;
    statusLabel: string;
  }[];
  channelRows: {
    channel: string;
    sharePct: number;
    gross: number;
    fees: number;
    net: number;
  }[];
}

export const exportExecutiveDashboardPdf = (payload: DashboardPdfPayload): void => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  drawHeaderBanner(
    doc,
    'Dashboard Analitico Avanzato',
    'Occupazione, RevPAR, performance camere, canali di vendita e qualita ospiti',
    `Anno ${payload.year} - ${payload.periodLabel}`
  );

  let cursorY = drawKpiRow(doc, 40, [
    {
      label: 'Occupazione Media',
      value: formatPctPdf(payload.avgOccupancy),
      hint: `${payload.occupancyDelta >= 0 ? '+' : ''}${payload.occupancyDelta.toFixed(1).replace('.', ',')} pt YoY (${payload.totalNightsSold} notti)`,
    },
    {
      label: 'Fatturato Stimato',
      value: formatEurPdf(payload.totalEstimatedRevenue),
      hint: `Confermato: ${formatEurPdf(payload.totalConfirmedRevenue)}`,
    },
    {
      label: 'RevPAR / ADR',
      value: `${formatEurPdf(payload.avgRevpar)}`,
      hint: `ADR medio: ${formatEurPdf(payload.weightedAdr)}`,
    },
    {
      label: 'Qualita & Tecnica',
      value:
        payload.avgSentimentScore !== null
          ? `${payload.avgSentimentScore}/100`
          : 'N/D',
      hint: `${payload.openMaintenanceCount} ticket aperti (${formatEurPdf(payload.maintenanceCostTotal)})`,
    },
  ]);

  // Section 1: Monthly Breakdown
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`1. Andamento Mensile (${payload.year})`, 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [30, 41, 59],
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right', fontStyle: 'bold' },
    },
    head: [
      [
        'Mese',
        'Notti',
        'Occup.',
        'Var. YoY',
        'ADR',
        'RevPAR',
        'Confermato',
        'Stimato',
      ],
    ],
    body: payload.monthlyRows.map((m) => {
      const yoy = m.occupancyRate - m.prevYearOccupancyRate;
      const revpar =
        m.totalAvailableNights > 0
          ? Math.round(m.estimatedRevenue / m.totalAvailableNights)
          : 0;
      return [
        m.fullMonth,
        `${m.nightsSold}/${m.totalAvailableNights}`,
        `${m.occupancyRate}%`,
        `${yoy >= 0 ? '+' : ''}${yoy} pt`,
        formatEurPdf(m.adr),
        formatEurPdf(revpar),
        formatEurPdf(m.confirmedRevenue),
        formatEurPdf(m.estimatedRevenue),
      ];
    }),
  });

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 40) + 10;
  if (cursorY > 235) {
    doc.addPage();
    cursorY = 20;
  }

  // Section 2: Room Performance
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Performance per Camera (Prenotazioni Attuali)', 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    headStyles: {
      fillColor: [79, 70, 229],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
    },
    head: [
      ['Camera', 'Tipologia', 'Tariffa', 'Prenotaz.', 'Notti', 'Ricavi', 'Stato'],
    ],
    body: payload.roomPerformance.map((r) => [
      `${r.id} - ${r.name}`,
      r.typeLabel,
      formatEurPdf(r.basePrice),
      String(r.bookingsCount),
      String(r.nights),
      formatEurPdf(r.revenue),
      r.statusLabel,
    ]),
  });

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 40) + 10;
  if (cursorY > 240) {
    doc.addPage();
    cursorY = 20;
  }

  // Section 3: Channel Breakdown
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('3. Ripartizione Entrate per Canale e Marginalita Netta', 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
    },
    head: [['Canale', 'Quota', 'Lordo', 'Commissioni OTA', 'Netto Stimato']],
    body: payload.channelRows.map((ch) => [
      ch.channel,
      `${ch.sharePct}%`,
      formatEurPdf(ch.gross),
      ch.fees > 0 ? `-${formatEurPdf(ch.fees)}` : 'EUR 0',
      formatEurPdf(ch.net),
    ]),
  });

  addPageFooters(doc);
  doc.save(`report-analitico-beb-${payload.year}.pdf`);
};

export interface RevenuePdfRow {
  fullMonth: string;
  nightsSold: number;
  adr: number;
  revpar: number;
  grossRevenue: number;
  otaFees: number;
  netRevenue: number;
  touristTax: number;
  yoyGrowthPct: number;
}

export interface RevenuePdfPayload {
  year: string;
  quarterLabel: string;
  roomsCount: number;
  totalGross: number;
  totalNet: number;
  totalOta: number;
  avgRevpar: number;
  avgAdr: number;
  totalNights: number;
  totalTouristTax: number;
  maintenanceCost: number;
  yoyTotalPct: number;
  rows: RevenuePdfRow[];
  channels: {
    channel: string;
    sharePct: number;
    gross: number;
    fees: number;
    net: number;
  }[];
}

export const exportRevenueReportPdf = (payload: RevenuePdfPayload): void => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  drawHeaderBanner(
    doc,
    'Rendiconto Economico Mensile',
    `Analisi ricavi lordi, commissioni OTA, RevPAR e imposta di soggiorno (${payload.roomsCount} camere)`,
    `Anno ${payload.year} - ${payload.quarterLabel}`
  );

  let cursorY = drawKpiRow(doc, 40, [
    {
      label: 'Fatturato Lordo',
      value: formatEurPdf(payload.totalGross),
      hint: `Crescita YoY: +${payload.yoyTotalPct.toFixed(1).replace('.', ',')}%`,
    },
    {
      label: 'Entrate Nette',
      value: formatEurPdf(payload.totalNet),
      hint: `OTA stimate: -${formatEurPdf(payload.totalOta)}`,
    },
    {
      label: 'RevPAR Medio',
      value: formatEurPdf(payload.avgRevpar),
      hint: `ADR ${formatEurPdf(payload.avgAdr)} - ${payload.totalNights} notti`,
    },
    {
      label: 'Tassa Soggiorno',
      value: formatEurPdf(payload.totalTouristTax),
      hint: `Manutenzioni: ${formatEurPdf(payload.maintenanceCost)}`,
    },
  ]);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`1. Dettaglio Contabile Mensile (${payload.year})`, 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontSize: 8,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
      7: { halign: 'right' },
      8: { halign: 'right' },
    },
    head: [
      [
        'Mese',
        'Notti',
        'ADR',
        'RevPAR',
        'Lordo',
        'Comm. OTA',
        'Netto',
        'Tassa Sogg.',
        'YoY',
      ],
    ],
    body: payload.rows.map((r) => [
      r.fullMonth,
      String(r.nightsSold),
      formatEurPdf(r.adr),
      formatEurPdf(r.revpar),
      formatEurPdf(r.grossRevenue),
      `-${formatEurPdf(r.otaFees)}`,
      formatEurPdf(r.netRevenue),
      formatEurPdf(r.touristTax),
      `${r.yoyGrowthPct >= 0 ? '+' : ''}${r.yoyGrowthPct}%`,
    ]),
    foot: [
      [
        'Totale periodo',
        String(payload.totalNights),
        formatEurPdf(payload.avgAdr),
        formatEurPdf(payload.avgRevpar),
        formatEurPdf(payload.totalGross),
        `-${formatEurPdf(payload.totalOta)}`,
        formatEurPdf(payload.totalNet),
        formatEurPdf(payload.totalTouristTax),
        `+${payload.yoyTotalPct.toFixed(1)}%`,
      ],
    ],
  });

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 45) + 10;
  if (cursorY > 235) {
    doc.addPage();
    cursorY = 20;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Ripartizione Entrate per Canale di Prenotazione', 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    headStyles: {
      fillColor: [79, 70, 229],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
    },
    head: [['Canale', 'Quota', 'Lordo', 'Commissioni', 'Netto']],
    body: payload.channels.map((ch) => [
      ch.channel,
      `${ch.sharePct}%`,
      formatEurPdf(ch.gross),
      ch.fees > 0 ? `-${formatEurPdf(ch.fees)}` : 'EUR 0',
      formatEurPdf(ch.net),
    ]),
  });

  addPageFooters(doc);
  doc.save(`rendiconto-entrate-${payload.year}.pdf`);
};

const formatEurDecimalPdf = (value: number): string => {
  const formatted = new Intl.NumberFormat('it-IT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
  return `EUR ${formatted}`;
};

export interface TouristTaxPdfRow {
  guestName: string;
  roomLabel: string;
  checkIn: string;
  checkOut: string;
  totalNights: number;
  chargeableNights: number;
  payingGuests: number;
  exemptGuests: number;
  exemptionLabel: string;
  taxAmount: number;
  collectedLabel: string;
}

export interface TouristTaxPdfPayload {
  municipality: string;
  periodLabel: string;
  ratePerNight: number;
  maxChargeableNights: number;
  minorExemptionAge: number;
  totalCalculatedTax: number;
  totalCollectedTax: number;
  totalPendingTax: number;
  totalTaxableOvernights: number;
  totalExemptOvernights: number;
  rows: TouristTaxPdfRow[];
}

export const exportTouristTaxPdf = (payload: TouristTaxPdfPayload): void => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  drawHeaderBanner(
    doc,
    'Prospetto Imposta di Soggiorno',
    `Comune di ${payload.municipality} - Aliquota ${formatEurDecimalPdf(payload.ratePerNight)}/notte (max ${payload.maxChargeableNights} notti, esenti < ${payload.minorExemptionAge} anni)`,
    payload.periodLabel
  );

  let cursorY = drawKpiRow(doc, 40, [
    {
      label: 'Imposta Totale',
      value: formatEurDecimalPdf(payload.totalCalculatedTax),
      hint: `${payload.rows.length} soggiorni attivi/conclusi`,
    },
    {
      label: 'Gia Incassata',
      value: formatEurDecimalPdf(payload.totalCollectedTax),
      hint: 'Pronta per riversamento comunale',
    },
    {
      label: 'Da Incassare',
      value: formatEurDecimalPdf(payload.totalPendingTax),
      hint: 'Check-in / arrivi confermati',
    },
    {
      label: 'Pernottamenti',
      value: `${payload.totalTaxableOvernights} imp.`,
      hint: `${payload.totalExemptOvernights} notti/ospite esenti o oltre soglia`,
    },
  ]);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Registro Analitico Soggiorni ed Esenzioni', 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 7.5,
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontSize: 8,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 7.5,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      7: { halign: 'right', fontStyle: 'bold' },
    },
    head: [
      [
        'Ospite',
        'Camera',
        'Periodo',
        'Notti (Imp.)',
        'Paganti',
        'Esenti',
        'Motivo Esenz.',
        'Imposta',
        'Stato',
      ],
    ],
    body: payload.rows.map((r) => [
      r.guestName,
      r.roomLabel,
      `${r.checkIn} -> ${r.checkOut}`,
      `${r.totalNights} (${r.chargeableNights})`,
      String(r.payingGuests),
      String(r.exemptGuests),
      r.exemptionLabel,
      formatEurDecimalPdf(r.taxAmount),
      r.collectedLabel,
    ]),
    foot: [
      [
        'Totale riepilogo',
        '',
        '',
        '',
        '',
        '',
        '',
        formatEurDecimalPdf(payload.totalCalculatedTax),
        `Inc. ${formatEurDecimalPdf(payload.totalCollectedTax)}`,
      ],
    ],
  });

  addPageFooters(doc);
  const safeMunicipality = payload.municipality
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
  doc.save(`tassa-soggiorno-${safeMunicipality || 'comune'}.pdf`);
};

export interface GuestDirectoryPdfRow {
  fullName: string;
  city: string;
  email: string;
  phone: string;
  documentId: string;
  staysCount: number;
  totalSpend: number;
  tierLabel: string;
  pointsBalance: number;
  promoCode: string;
  notes: string;
}

export interface GuestDirectoryPdfPayload {
  scopeLabel: string;
  guestsCount: number;
  vipCount: number;
  totalPointsBalance: number;
  totalSpend: number;
  columns: {
    identity: boolean;
    contact: boolean;
    document: boolean;
    staysAndSpend: boolean;
    loyalty: boolean;
    notes: boolean;
  };
  rows: GuestDirectoryPdfRow[];
}

export const exportGuestDirectoryPdf = (payload: GuestDirectoryPdfPayload): void => {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  drawHeaderBanner(
    doc,
    'Rubrica Ospiti & Programma Fedelta',
    'Anagrafica clienti, storico soggiorni, livelli fedelta e saldi punti attivi',
    payload.scopeLabel
  );

  const cursorY = drawKpiRow(doc, 40, [
    {
      label: 'Ospiti Esportati',
      value: String(payload.guestsCount),
      hint: `${payload.vipCount} profili Gold / Platinum`,
    },
    {
      label: 'Valore Soggiorni',
      value: formatEurPdf(payload.totalSpend),
      hint: 'Spesa cumulata nel periodo',
    },
    {
      label: 'Saldo Punti Attivo',
      value: `${new Intl.NumberFormat('it-IT').format(payload.totalPointsBalance)} pt`,
      hint: 'Punti disponibili per premi',
    },
  ]);

  const headRow: string[] = [];
  if (payload.columns.identity) headRow.push('Ospite', 'Citta');
  if (payload.columns.contact) headRow.push('Email', 'Telefono');
  if (payload.columns.document) headRow.push('Documento');
  if (payload.columns.staysAndSpend) headRow.push('Sogg.', 'Spesa');
  if (payload.columns.loyalty) headRow.push('Livello', 'Punti', 'Codice Promo');
  if (payload.columns.notes) headRow.push('Note');
  if (headRow.length === 0) headRow.push('Ospite');

  const bodyRows = payload.rows.map((r) => {
    const line: string[] = [];
    if (payload.columns.identity) line.push(r.fullName, r.city);
    if (payload.columns.contact) line.push(r.email, r.phone);
    if (payload.columns.document) line.push(r.documentId);
    if (payload.columns.staysAndSpend) {
      line.push(String(r.staysCount), formatEurPdf(r.totalSpend));
    }
    if (payload.columns.loyalty) {
      line.push(r.tierLabel, `${r.pointsBalance} pt`, r.promoCode);
    }
    if (payload.columns.notes) line.push(r.notes);
    if (line.length === 0) line.push(r.fullName);
    return line;
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Elenco Anagrafico e Saldi Fedelta', 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 7.5,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 7.5,
      textColor: [30, 41, 59],
    },
    head: [headRow],
    body: bodyRows,
  });

  addPageFooters(doc);
  doc.save(`rubrica-ospiti-${new Date().toISOString().slice(0, 10)}.pdf`);
};

export interface AiInsightsPdfPayload {
  headline: string;
  executiveSummary: string;
  focusLabel: string;
  activeRevenue: number;
  avgAdr: number;
  avgSentiment: number;
  openMaintenanceCount: number;
  recommendations: {
    impact: string;
    category: string;
    title: string;
    metricHighlight: string;
    rationale: string;
  }[];
  riskAlerts: string[];
}

export const exportAiInsightsPdf = (payload: AiInsightsPdfPayload): void => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  drawHeaderBanner(
    doc,
    'Executive Brief AI Insight',
    payload.headline,
    `Focus: ${payload.focusLabel}`
  );

  let cursorY = drawKpiRow(doc, 40, [
    {
      label: 'Ricavi Attivi',
      value: formatEurPdf(payload.activeRevenue),
      hint: `ADR medio ${formatEurPdf(payload.avgAdr)}`,
    },
    {
      label: 'Indice Sentiment',
      value: `${payload.avgSentiment}/100`,
      hint: 'Media recensioni verificate',
    },
    {
      label: 'Ticket Aperti',
      value: String(payload.openMaintenanceCount),
      hint: 'Manutenzioni da completare',
    },
  ]);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Sintesi Strategica AI', 14, cursorY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const summaryLines = doc.splitTextToSize(payload.executiveSummary, 182);
  doc.text(summaryLines, 14, cursorY + 6);
  cursorY += 10 + summaryLines.length * 4.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Azioni Raccomandate Prioritarie', 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [30, 41, 59],
    },
    head: [['Impatto', 'Area', 'Raccomandazione', 'KPI / Valore', 'Motivazione']],
    body: payload.recommendations.map((rec) => [
      rec.impact.toUpperCase(),
      rec.category,
      rec.title,
      rec.metricHighlight,
      rec.rationale,
    ]),
  });

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 40) + 10;
  if (payload.riskAlerts.length > 0 && cursorY < 255) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('Segnalazioni e Rischi Operativi', 14, cursorY);
    cursorY += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    payload.riskAlerts.forEach((alert) => {
      const lines = doc.splitTextToSize(`- ${alert}`, 180);
      doc.text(lines, 14, cursorY);
      cursorY += lines.length * 4.5 + 1.5;
    });
  }

  addPageFooters(doc);
  doc.save(`ai-insight-brief-${new Date().toISOString().slice(0, 10)}.pdf`);
};

export interface DocumentSummaryPdfPayload {
  title: string;
  categoryLabel: string;
  statusLabel: string;
  referenceCode: string;
  uploadedAt: string;
  expiresAt?: string;
  guestName?: string;
  roomLabel?: string;
  fileName: string;
  questuraSent?: boolean;
  notes?: string;
}

export const exportPropertyDocumentPdf = (payload: DocumentSummaryPdfPayload): void => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  drawHeaderBanner(
    doc,
    'Scheda Documento Struttura & Ospiti',
    payload.title,
    payload.referenceCode
  );

  autoTable(doc, {
    startY: 42,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 8.5,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 9,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 55 },
    },
    head: [['Campo', 'Dettaglio Registrato']],
    body: [
      ['Titolo Documento', payload.title],
      ['Categoria', payload.categoryLabel],
      ['Codice / Protocollo', payload.referenceCode],
      ['Stato Verifica', payload.statusLabel],
      ['Data Registrazione', payload.uploadedAt],
      ['Scadenza', payload.expiresAt || 'Nessuna scadenza'],
      ['Ospite Associato', payload.guestName || 'Documento di struttura'],
      ['Camera / Unita', payload.roomLabel || 'Generale'],
      ['Invio Alloggiati Web', payload.questuraSent ? 'Trasmesso' : 'Non applicabile / In attesa'],
      ['File Allegato', payload.fileName],
      ['Note Operative', payload.notes || '-'],
    ],
  });

  addPageFooters(doc);
  const safeRef = payload.referenceCode.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  doc.save(`documento-${safeRef || 'archivio'}.pdf`);
};

export interface InvoicePdfPayload {
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  issuerName: string;
  issuerVat: string;
  issuerAddress: string;
  issuerIban: string;
  customerName: string;
  customerVatOrCf: string;
  customerAddress: string;
  customerEmail: string;
  customerSdiOrPec: string;
  fiscalRegimeLabel: string;
  lineItems: {
    description: string;
    quantity: number;
    unitPrice: number;
    vatRatePct: number;
  }[];
  descriptionNotes: string;
  paymentTerms: string;
  fiscalSummaryNote: string;
}

export const exportAiInvoicePdf = (payload: InvoicePdfPayload): void => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  drawHeaderBanner(
    doc,
    `Fattura N. ${payload.invoiceNumber}`,
    `${payload.issuerName} - P.IVA ${payload.issuerVat}`,
    `Emissione ${payload.issueDate}`
  );

  // Issuer & Customer Blocks
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, 40, 88, 34, 2, 2, 'FD');
  doc.roundedRect(108, 40, 88, 34, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('CEDENTE / PRESTATORE', 18, 46);
  doc.text('CESSIONARIO / OSPITE', 112, 46);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(payload.issuerName, 18, 52);
  doc.text(payload.customerName, 112, 52);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(`P.IVA: ${payload.issuerVat}`, 18, 57.5);
  doc.text(payload.issuerAddress, 18, 62.5, { maxWidth: 80 });
  doc.text(`IBAN: ${payload.issuerIban}`, 18, 70.5);

  doc.text(`CF / P.IVA: ${payload.customerVatOrCf || 'N/D'}`, 112, 57.5);
  doc.text(payload.customerAddress || 'Italia', 112, 62.5, { maxWidth: 80 });
  doc.text(
    `SDI/PEC: ${payload.customerSdiOrPec || '0000000'} · ${payload.customerEmail || ''}`,
    112,
    70.5,
    { maxWidth: 80 }
  );

  let subtotal = 0;
  let totalVat = 0;
  const rows = payload.lineItems.map((item) => {
    const net = item.quantity * item.unitPrice;
    const vat = net * (item.vatRatePct / 100);
    subtotal += net;
    totalVat += vat;
    return [
      item.description,
      String(item.quantity),
      formatEurDecimalPdf(item.unitPrice),
      `${item.vatRatePct}%`,
      formatEurDecimalPdf(net + vat),
    ];
  });
  const grandTotal = subtotal + totalVat;

  autoTable(doc, {
    startY: 82,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 8.5,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 8.5,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      1: { halign: 'right', cellWidth: 18 },
      2: { halign: 'right', cellWidth: 28 },
      3: { halign: 'right', cellWidth: 18 },
      4: { halign: 'right', cellWidth: 32, fontStyle: 'bold' },
    },
    head: [['Descrizione Servizio', 'Q.ta', 'Prezzo Unit.', 'IVA', 'Totale Riga']],
    body: rows,
  });

  let cursorY = (doc.lastAutoTable?.finalY ?? 130) + 8;

  // Totals Summary Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(122, cursorY, 74, 28, 2, 2, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Imponibile / Netto:', 126, cursorY + 7);
  doc.text('Totale IVA:', 126, cursorY + 13);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('TOTALE FATTURA:', 126, cursorY + 22);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(formatEurDecimalPdf(subtotal), 192, cursorY + 7, { align: 'right' });
  doc.text(formatEurDecimalPdf(totalVat), 192, cursorY + 13, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(79, 70, 229);
  doc.text(formatEurDecimalPdf(grandTotal), 192, cursorY + 22, { align: 'right' });

  // Payment & Fiscal Notes on left
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Regime: ${payload.fiscalRegimeLabel}`, 14, cursorY + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Scadenza: ${payload.dueDate} · ${payload.paymentTerms}`, 14, cursorY + 12, {
    maxWidth: 102,
  });
  const noteLines = doc.splitTextToSize(
    `${payload.descriptionNotes}\n${payload.fiscalSummaryNote}`,
    102
  );
  doc.text(noteLines, 14, cursorY + 20);

  addPageFooters(doc);
  const safeNum = payload.invoiceNumber.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  doc.save(`fattura-${safeNum || 'beb'}.pdf`);
};

export interface BookingsPlanningPdfPayload {
  year: number;
  monthIndex: number;
  monthName: string;
  filterSummary: string;
  occupancyPct: number;
  occupiedRoomNights: number;
  totalRoomNights: number;
  rooms: {
    id: string;
    name: string;
    typeLabel: string;
    price: number;
    statusLabel: string;
    openMaintenanceCount: number;
  }[];
  bookings: {
    id: string;
    guestName: string;
    roomId: string;
    roomLabel: string;
    checkIn: string;
    checkOut: string;
    nights: number;
    guestsCount: number;
    totalPrice: number;
    status: string;
    statusLabel: string;
  }[];
}

export const exportBookingsPlanningPdf = (
  payload: BookingsPlanningPdfPayload
): void => {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  const daysInMonth = new Date(payload.year, payload.monthIndex + 1, 0).getDate();
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const monthStartStr = `${payload.year}-${pad2(payload.monthIndex + 1)}-01`;
  const monthEndDate = new Date(payload.year, payload.monthIndex + 1, 1);
  const monthEndExclusiveStr = `${monthEndDate.getFullYear()}-${pad2(monthEndDate.getMonth() + 1)}-01`;

  const monthBookings = payload.bookings.filter(
    (b) =>
      b.status !== 'cancelled' &&
      b.checkIn < monthEndExclusiveStr &&
      b.checkOut > monthStartStr
  );
  const monthRevenue = monthBookings.reduce((sum, b) => sum + b.totalPrice, 0);
  const maintenanceAlerts = payload.rooms.reduce(
    (sum, r) => sum + r.openMaintenanceCount,
    0
  );

  drawHeaderBanner(
    doc,
    `Planning Mensile — ${payload.monthName} ${payload.year}`,
    `Matrice occupazione camere e registro soggiorni · ${payload.filterSummary}`,
    `${payload.rooms.length} Camere · ${daysInMonth} Giorni`
  );

  let cursorY = drawKpiRow(doc, 40, [
    {
      label: 'Occupazione Mese',
      value: `${payload.occupancyPct}%`,
      hint: `${payload.occupiedRoomNights}/${payload.totalRoomNights} notti camera`,
    },
    {
      label: 'Soggiorni nel Mese',
      value: String(monthBookings.length),
      hint: `Su ${payload.bookings.length} prenotazioni totali filtrate`,
    },
    {
      label: 'Valore Soggiorni',
      value: formatEurPdf(monthRevenue),
      hint: 'Totale prenotazioni attive nel mese',
    },
    {
      label: 'Stato Camere & Manut.',
      value: `${payload.rooms.length} unita`,
      hint: `${maintenanceAlerts} ticket manutenzione aperti`,
    },
  ]);

  // Section 1: 31-day Visual Room Matrix
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `1. Matrice Disponibilita Giornaliera (${payload.monthName} ${payload.year})`,
    14,
    cursorY
  );

  const dayHeaders = Array.from({ length: daysInMonth }, (_, i) => pad2(i + 1));
  const dayColumnWidth = Math.min(7.5, (269 - 42) / daysInMonth);
  const matrixColumnStyles: Record<
    number,
    { cellWidth?: number; halign?: 'left' | 'center' | 'right'; fontStyle?: 'bold' | 'normal' }
  > = {
    0: { cellWidth: 42, fontStyle: 'bold', halign: 'left' },
  };
  for (let i = 1; i <= daysInMonth; i++) {
    matrixColumnStyles[i] = { cellWidth: dayColumnWidth, halign: 'center' };
  }

  const matrixRows = payload.rooms.map((room) => {
    const row: string[] = [`${room.id} ${room.name}`];
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${payload.year}-${pad2(payload.monthIndex + 1)}-${pad2(d)}`;
      const booking = monthBookings.find(
        (b) => b.roomId === room.id && dateStr >= b.checkIn && dateStr < b.checkOut
      );
      if (booking) {
        const initials = booking.guestName
          .split(' ')
          .filter(Boolean)
          .slice(0, 2)
          .map((part) => part[0]?.toUpperCase() ?? '')
          .join('');
        row.push(initials || 'X');
      } else {
        row.push('');
      }
    }
    return row;
  });

  autoTable(doc, {
    startY: cursorY + 3,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: {
      fontSize: 6.5,
      cellPadding: 1.3,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 6.5,
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: matrixColumnStyles,
    head: [['Camera', ...dayHeaders]],
    body: matrixRows,
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index > 0) {
        const val = String(data.cell.raw ?? '');
        if (val) {
          data.cell.styles.fillColor = [224, 231, 255]; // indigo-100
          data.cell.styles.textColor = [55, 48, 163]; // indigo-800
          data.cell.styles.fontStyle = 'bold';
        } else {
          data.cell.styles.fillColor = [255, 255, 255];
        }
      }
    },
  });

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 45) + 8;

  // Section 2: Bookings Roster
  if (cursorY > 155) {
    doc.addPage();
    cursorY = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Elenco Prenotazioni e Soggiorni', 14, cursorY);

  const rosterRows =
    payload.bookings.length > 0
      ? payload.bookings.map((b) => [
          b.guestName,
          b.roomLabel,
          b.checkIn,
          b.checkOut,
          String(b.nights),
          String(b.guestsCount),
          formatEurPdf(b.totalPrice),
          b.statusLabel,
        ])
      : [['Nessuna prenotazione corrispondente ai filtri attivi', '-', '-', '-', '-', '-', '-', '-']];

  autoTable(doc, {
    startY: cursorY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [30, 41, 59],
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
    },
    head: [
      ['Ospite', 'Camera', 'Check-in', 'Check-out', 'Notti', 'Ospiti', 'Totale', 'Stato'],
    ],
    body: rosterRows,
  });

  addPageFooters(doc);
  doc.save(
    `planning-camere-${payload.year}-${pad2(payload.monthIndex + 1)}.pdf`
  );
};

export interface ConsolidatedReportPdfPayload {
  reportTitle: string;
  propertyName: string;
  year: string;
  periodLabel: string;
  orientation: 'portrait' | 'landscape';
  customNotes?: string;
  sections: {
    kpis: boolean;
    monthlyFinancials: boolean;
    roomPerformance: boolean;
    bookingsRoster: boolean;
    maintenanceAndQuality: boolean;
    taxAndLoyalty: boolean;
  };
  kpis: {
    avgOccupancyPct: number;
    totalGrossRevenue: number;
    totalNetRevenue: number;
    avgRevpar: number;
    weightedAdr: number;
    totalNightsSold: number;
    avgSentimentScore: number | null;
    openMaintenanceCount: number;
  };
  monthlyRows: {
    fullMonth: string;
    nightsSold: number;
    occupancyRate: number;
    adr: number;
    revpar: number;
    grossRevenue: number;
    otaFees: number;
    netRevenue: number;
    touristTax: number;
  }[];
  roomRows: {
    id: string;
    name: string;
    typeLabel: string;
    basePrice: number;
    bookingsCount: number;
    nights: number;
    revenue: number;
    statusLabel: string;
  }[];
  bookingRows: {
    guestName: string;
    roomLabel: string;
    checkIn: string;
    checkOut: string;
    nights: number;
    totalPrice: number;
    statusLabel: string;
  }[];
  maintenanceRows: {
    roomId: string;
    title: string;
    priority: string;
    status: string;
    estimatedCost: number;
    reportedAt: string;
  }[];
  reviewsSummary: {
    totalReviews: number;
    avgScore: number | null;
    positiveCount: number;
    criticalCount: number;
  };
  taxAndLoyaltySummary: {
    municipality: string;
    declarationPeriod: string;
    estimatedTaxTotal: number;
    collectedTaxTotal: number;
    loyaltyProgramName: string;
    totalPointsIssued: number;
    enrolledGuestsCount: number;
  };
}

export const exportConsolidatedCustomPdf = (
  payload: ConsolidatedReportPdfPayload
): void => {
  const doc = new jsPDF({
    orientation: payload.orientation,
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();
  const ensureSpace = (currentY: number, minNeeded: number): number => {
    if (currentY + minNeeded > pageHeight - 20) {
      doc.addPage();
      return 18;
    }
    return currentY;
  };

  drawHeaderBanner(
    doc,
    payload.reportTitle.trim() || 'Report Gestionale Personalizzato',
    `${payload.propertyName} · Periodo: ${payload.periodLabel}`,
    `Anno ${payload.year}`
  );

  let cursorY = 40;
  let sectionIndex = 1;

  if (payload.customNotes && payload.customNotes.trim().length > 0) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    const noteLines = doc.splitTextToSize(payload.customNotes.trim(), pageWidth - 36);
    const boxH = Math.max(14, noteLines.length * 4.5 + 8);
    doc.roundedRect(14, cursorY, pageWidth - 28, boxH, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('NOTE DEL GESTORE', 18, cursorY + 5.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    doc.text(noteLines, 18, cursorY + 11);
    cursorY += boxH + 7;
  }

  if (payload.sections.kpis) {
    cursorY = drawKpiRow(doc, cursorY, [
      {
        label: 'Occupazione Media',
        value: formatPctPdf(payload.kpis.avgOccupancyPct),
        hint: `${payload.kpis.totalNightsSold} notti vendute nel periodo`,
      },
      {
        label: 'Fatturato Lordo',
        value: formatEurPdf(payload.kpis.totalGrossRevenue),
        hint: `Netto OTA: ${formatEurPdf(payload.kpis.totalNetRevenue)}`,
      },
      {
        label: 'RevPAR / ADR',
        value: formatEurPdf(payload.kpis.avgRevpar),
        hint: `Tariffa media ADR: ${formatEurPdf(payload.kpis.weightedAdr)}`,
      },
      {
        label: 'Qualita & Tecnica',
        value:
          payload.kpis.avgSentimentScore !== null
            ? `${payload.kpis.avgSentimentScore}/100`
            : 'N/D',
        hint: `${payload.kpis.openMaintenanceCount} manutenzioni aperte`,
      },
    ]);
  }

  if (payload.sections.monthlyFinancials) {
    cursorY = ensureSpace(cursorY, 45);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `${sectionIndex++}. Andamento Economico Mensile (${payload.year})`,
      14,
      cursorY
    );

    autoTable(doc, {
      startY: cursorY + 3,
      margin: { left: 14, right: 14 },
      theme: 'striped',
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: 'bold',
      },
      bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right', fontStyle: 'bold' },
        8: { halign: 'right' },
      },
      head: [
        ['Mese', 'Notti', 'Occup.', 'ADR', 'RevPAR', 'Lordo', 'Comm. OTA', 'Netto', 'Tassa Sogg.'],
      ],
      body: payload.monthlyRows.map((m) => [
        m.fullMonth,
        String(m.nightsSold),
        `${m.occupancyRate}%`,
        formatEurPdf(m.adr),
        formatEurPdf(m.revpar),
        formatEurPdf(m.grossRevenue),
        `-${formatEurPdf(m.otaFees)}`,
        formatEurPdf(m.netRevenue),
        formatEurPdf(m.touristTax),
      ]),
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 40) + 9;
  }

  if (payload.sections.roomPerformance) {
    cursorY = ensureSpace(cursorY, 40);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(`${sectionIndex++}. Performance per Camera`, 14, cursorY);

    autoTable(doc, {
      startY: cursorY + 3,
      margin: { left: 14, right: 14 },
      theme: 'striped',
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: 'bold',
      },
      bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right', fontStyle: 'bold' },
      },
      head: [
        ['Camera', 'Tipologia', 'Tariffa Base', 'Prenotazioni', 'Notti', 'Ricavi Attivi', 'Stato'],
      ],
      body: payload.roomRows.map((r) => [
        `${r.id} - ${r.name}`,
        r.typeLabel,
        formatEurPdf(r.basePrice),
        String(r.bookingsCount),
        String(r.nights),
        formatEurPdf(r.revenue),
        r.statusLabel,
      ]),
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 40) + 9;
  }

  if (payload.sections.bookingsRoster) {
    cursorY = ensureSpace(cursorY, 40);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(`${sectionIndex++}. Registro Soggiorni e Prenotazioni`, 14, cursorY);

    autoTable(doc, {
      startY: cursorY + 3,
      margin: { left: 14, right: 14 },
      theme: 'striped',
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: 'bold',
      },
      bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        4: { halign: 'right' },
        5: { halign: 'right', fontStyle: 'bold' },
      },
      head: [['Ospite', 'Camera', 'Check-in', 'Check-out', 'Notti', 'Totale', 'Stato']],
      body: payload.bookingRows.map((b) => [
        b.guestName,
        b.roomLabel,
        b.checkIn,
        b.checkOut,
        String(b.nights),
        formatEurPdf(b.totalPrice),
        b.statusLabel,
      ]),
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 40) + 9;
  }

  if (payload.sections.maintenanceAndQuality) {
    cursorY = ensureSpace(cursorY, 45);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `${sectionIndex++}. Manutenzioni Tecniche e Qualita Ospiti`,
      14,
      cursorY
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Recensioni analizzate: ${payload.reviewsSummary.totalReviews} · Media Sentiment: ${
        payload.reviewsSummary.avgScore !== null
          ? `${payload.reviewsSummary.avgScore}/100`
          : 'N/D'
      } · Positive: ${payload.reviewsSummary.positiveCount} · Critiche: ${payload.reviewsSummary.criticalCount}`,
      14,
      cursorY + 5.5
    );

    autoTable(doc, {
      startY: cursorY + 9,
      margin: { left: 14, right: 14 },
      theme: 'striped',
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: 'bold',
      },
      bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        4: { halign: 'right', fontStyle: 'bold' },
      },
      head: [['Camera/Area', 'Intervento', 'Priorita', 'Stato', 'Costo Stimato', 'Data']],
      body:
        payload.maintenanceRows.length > 0
          ? payload.maintenanceRows.map((m) => [
              m.roomId === 'common' ? 'Aree Comuni' : `Camera ${m.roomId}`,
              m.title,
              m.priority,
              m.status,
              formatEurPdf(m.estimatedCost),
              m.reportedAt,
            ])
          : [['-', 'Nessun intervento registrato', '-', '-', 'EUR 0', '-']],
    });
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 40) + 9;
  }

  if (payload.sections.taxAndLoyalty) {
    cursorY = ensureSpace(cursorY, 38);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `${sectionIndex++}. Adempimenti Tassa di Soggiorno & Programma Fedelta`,
      14,
      cursorY
    );

    autoTable(doc, {
      startY: cursorY + 3,
      margin: { left: 14, right: 14 },
      theme: 'grid',
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: 'bold',
      },
      bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 68 },
      },
      head: [['Voce Gestionale', 'Dettaglio & Importo']],
      body: [
        ['Comune Dichiarazione Imposta', payload.taxAndLoyaltySummary.municipality],
        ['Periodo Dichiarazione Attivo', payload.taxAndLoyaltySummary.declarationPeriod],
        [
          'Imposta Soggiorno Stimata / Riscossa',
          `${formatEurDecimalPdf(payload.taxAndLoyaltySummary.estimatedTaxTotal)} stimata · ${formatEurDecimalPdf(payload.taxAndLoyaltySummary.collectedTaxTotal)} riscossa`,
        ],
        ['Programma Fedelta Attivo', payload.taxAndLoyaltySummary.loyaltyProgramName],
        [
          'Ospiti Iscritti & Punti Emessi',
          `${payload.taxAndLoyaltySummary.enrolledGuestsCount} iscritti · ${payload.taxAndLoyaltySummary.totalPointsIssued} punti emessi`,
        ],
      ],
    });
  }

  addPageFooters(doc);
  const safePeriod = payload.periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  doc.save(`report-completo-${payload.year}-${safePeriod || 'custom'}.pdf`);
};

export interface OccupancyForecastPdfPayload {
  propertyName: string;
  horizonLabel: string;
  scenarioLabel: string;
  generatedAt: string;
  headline: string;
  summary: string;
  avgPredictedOccupancyPct: number;
  projectedTotalRevenueEur: number;
  projectedAvgAdrEur: number;
  confidenceLevel: string;
  keyDrivers: string[];
  periods: {
    label: string;
    predictedOccupancyPct: number;
    minOccupancyPct: number;
    maxOccupancyPct: number;
    historicalOccupancyPct: number;
    projectedRevenueEur: number;
    projectedAdrEur: number;
    demandLevel: string;
    recommendedPriceDeltaPct: number;
    note: string;
  }[];
  roomForecasts: {
    roomId: string;
    roomName: string;
    currentPriceEur: number;
    projectedOccupancyPct: number;
    suggestedRateEur: number;
    recommendation: string;
  }[];
  gapDatesAlerts: {
    windowLabel: string;
    expectedOccupancyPct: number;
    reason: string;
    suggestedPromo: string;
  }[];
}

export const exportOccupancyForecastPdf = (
  payload: OccupancyForecastPdfPayload
): void => {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  const pageHeight = doc.internal.pageSize.getHeight();
  const ensureSpace = (currentY: number, minNeeded: number): number => {
    if (currentY + minNeeded > pageHeight - 20) {
      doc.addPage();
      return 18;
    }
    return currentY;
  };

  drawHeaderBanner(
    doc,
    'Previsione Occupazione AI',
    `${payload.propertyName} · ${payload.headline}`,
    `${payload.horizonLabel} · Scenario ${payload.scenarioLabel}`
  );

  let cursorY = drawKpiRow(doc, 40, [
    {
      label: 'Occupazione Prev.',
      value: formatPctPdf(payload.avgPredictedOccupancyPct),
      hint: `Affidabilita: ${payload.confidenceLevel}`,
    },
    {
      label: 'Fatturato Stimato',
      value: formatEurPdf(payload.projectedTotalRevenueEur),
      hint: `Orizzonte: ${payload.horizonLabel}`,
    },
    {
      label: 'ADR Medio Previsto',
      value: formatEurPdf(payload.projectedAvgAdrEur),
      hint: `Scenario: ${payload.scenarioLabel}`,
    },
    {
      label: 'Finestre Rischio Gap',
      value: String(payload.gapDatesAlerts.length),
      hint: `Generato il ${payload.generatedAt}`,
    },
  ]);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Sintesi Strategica e Driver Principali', 14, cursorY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(51, 65, 85);
  const summaryLines = doc.splitTextToSize(payload.summary, 268);
  doc.text(summaryLines, 14, cursorY + 5.5);
  cursorY += 8 + summaryLines.length * 4.2;

  if (payload.keyDrivers.length > 0) {
    const driversText = `Driver: ${payload.keyDrivers.join(' · ')}`;
    const driverLines = doc.splitTextToSize(driversText, 268);
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text(driverLines, 14, cursorY);
    cursorY += driverLines.length * 4 + 5;
  }

  cursorY = ensureSpace(cursorY, 45);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Dettaglio Previsione per Periodo', 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
    },
    bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      1: { halign: 'right', fontStyle: 'bold' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
      6: { halign: 'right' },
    },
    head: [
      [
        'Periodo',
        'Occup. Prev.',
        'Range Conf.',
        'Storico',
        'ADR Prev.',
        'Ricavi Stimati',
        'Delta Tariffa',
        'Nota Operativa',
      ],
    ],
    body: payload.periods.map((p) => [
      p.label,
      `${p.predictedOccupancyPct}%`,
      `${p.minOccupancyPct}%-${p.maxOccupancyPct}%`,
      `${p.historicalOccupancyPct}%`,
      formatEurPdf(p.projectedAdrEur),
      formatEurPdf(p.projectedRevenueEur),
      `${p.recommendedPriceDeltaPct > 0 ? '+' : ''}${p.recommendedPriceDeltaPct}%`,
      p.note,
    ]),
  });

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 45) + 8;
  cursorY = ensureSpace(cursorY, 45);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Proiezione per Camera e Tariffa Suggerita', 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
    },
    bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right', fontStyle: 'bold' },
      3: { halign: 'right', fontStyle: 'bold' },
    },
    head: [['Camera', 'Tariffa Attuale', 'Occup. Prev.', 'Tariffa Consigliata', 'Raccomandazione']],
    body: payload.roomForecasts.map((rf) => [
      `${rf.roomId} - ${rf.roomName}`,
      formatEurPdf(rf.currentPriceEur),
      `${rf.projectedOccupancyPct}%`,
      formatEurPdf(rf.suggestedRateEur),
      rf.recommendation,
    ]),
  });

  if (payload.gapDatesAlerts.length > 0) {
    cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 40) + 8;
    cursorY = ensureSpace(cursorY, 35);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text('3. Finestre Bassa Occupazione & Promozioni Suggerite', 14, cursorY);

    autoTable(doc, {
      startY: cursorY + 3,
      margin: { left: 14, right: 14 },
      theme: 'grid',
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: 'bold',
      },
      bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
      columnStyles: {
        1: { halign: 'right', fontStyle: 'bold' },
      },
      head: [['Finestra Critica', 'Occup. Attesa', 'Motivo', 'Azione / Promozione']],
      body: payload.gapDatesAlerts.map((g) => [
        g.windowLabel,
        `${g.expectedOccupancyPct}%`,
        g.reason,
        g.suggestedPromo,
      ]),
    });
  }

  addPageFooters(doc);
  doc.save(`previsione-occupazione-ai-${new Date().toISOString().slice(0, 10)}.pdf`);
};

export interface AdvancedAnalyticsPdfPayload {
  propertyName: string;
  year: string;
  periodLabel: string;
  roomTypeLabel: string;
  otaCommissionPct: number;
  directSharePct: number;
  avgOccupancyPct: number;
  occupancyYoyDeltaPts: number;
  weightedAdr: number;
  avgRevpar: number;
  revparYoyDeltaPct: number;
  totalGrossRevenue: number;
  totalNetYield: number;
  alosNights: number;
  repeatGuestRatePct: number;
  avgSentimentScore: number | null;
  monthlySeries: {
    fullMonth: string;
    seasonTag: string;
    occupancyRate: number;
    prevYearOccupancyRate: number;
    adr: number;
    revpar: number;
    grossRevenue: number;
    otaFees: number;
    netRevenue: number;
  }[];
  roomProfitability: {
    roomId: string;
    roomName: string;
    typeLabel: string;
    bookingsCount: number;
    nightsSold: number;
    realizedAdr: number;
    grossRevenue: number;
    estimatedOtaFees: number;
    maintenanceCost: number;
    netContribution: number;
    revenueSharePct: number;
    avgSentiment: number | null;
  }[];
}

export const exportAdvancedAnalyticsPdf = (
  payload: AdvancedAnalyticsPdfPayload
): void => {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  const pageHeight = doc.internal.pageSize.getHeight();
  const ensureSpace = (currentY: number, minNeeded: number): number => {
    if (currentY + minNeeded > pageHeight - 20) {
      doc.addPage();
      return 18;
    }
    return currentY;
  };

  drawHeaderBanner(
    doc,
    `Dashboard Analitica Avanzata — ${payload.year}`,
    `${payload.propertyName} · ${payload.periodLabel} · Segmento: ${payload.roomTypeLabel}`,
    `Diretto ${payload.directSharePct}% · OTA ${payload.otaCommissionPct}%`
  );

  let cursorY = drawKpiRow(doc, 40, [
    {
      label: 'RevPAR / ADR',
      value: `${formatEurPdf(payload.avgRevpar)} / ${formatEurPdf(payload.weightedAdr)}`,
      hint: `RevPAR ${payload.revparYoyDeltaPct >= 0 ? '+' : ''}${payload.revparYoyDeltaPct}% YoY`,
    },
    {
      label: 'Occupazione Media',
      value: formatPctPdf(payload.avgOccupancyPct),
      hint: `${payload.occupancyYoyDeltaPts >= 0 ? '+' : ''}${payload.occupancyYoyDeltaPts} pt vs anno prec.`,
    },
    {
      label: 'Resa Netta (Net Yield)',
      value: formatEurPdf(payload.totalNetYield),
      hint: `Su ${formatEurPdf(payload.totalGrossRevenue)} lordi`,
    },
    {
      label: 'ALOS & Fidelizzazione',
      value: `${payload.alosNights} notti · ${payload.repeatGuestRatePct}%`,
      hint: `Sentiment: ${payload.avgSentimentScore !== null ? `${payload.avgSentimentScore}/100` : 'N/D'}`,
    },
  ]);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Serie Mensile RevPAR, ADR, Stagionalita e Marginalita', 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
    },
    bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
    columnStyles: {
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right', fontStyle: 'bold' },
    },
    head: [
      ['Mese', 'Stagione', 'Occup.', 'Prec.', 'ADR', 'RevPAR', 'Lordo', 'Comm. OTA', 'Netto'],
    ],
    body: payload.monthlySeries.map((m) => [
      m.fullMonth,
      m.seasonTag,
      `${m.occupancyRate}%`,
      `${m.prevYearOccupancyRate}%`,
      formatEurPdf(m.adr),
      formatEurPdf(m.revpar),
      formatEurPdf(m.grossRevenue),
      `-${formatEurPdf(m.otaFees)}`,
      formatEurPdf(m.netRevenue),
    ]),
  });

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 45) + 8;
  cursorY = ensureSpace(cursorY, 45);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Matrice Redditivita per Camera', 14, cursorY);

  autoTable(doc, {
    startY: cursorY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
    },
    bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
    columnStyles: {
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right', fontStyle: 'bold' },
      8: { halign: 'right' },
    },
    head: [
      ['Camera', 'Tipo', 'Pren.', 'Notti', 'ADR', 'Lordo', 'OTA+Manut.', 'Netto', 'Quota / Sent.'],
    ],
    body: payload.roomProfitability.map((r) => [
      `${r.roomId} - ${r.roomName}`,
      r.typeLabel,
      String(r.bookingsCount),
      String(r.nightsSold),
      formatEurPdf(r.realizedAdr),
      formatEurPdf(r.grossRevenue),
      `-${formatEurPdf(r.estimatedOtaFees + r.maintenanceCost)}`,
      formatEurPdf(r.netContribution),
      `${r.revenueSharePct}% / ${r.avgSentiment !== null ? `${r.avgSentiment}` : 'N/D'}`,
    ]),
  });

  addPageFooters(doc);
  doc.save(`analitica-avanzata-${payload.year}-${new Date().toISOString().slice(0, 10)}.pdf`);
};


