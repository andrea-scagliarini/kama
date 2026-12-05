import { authFetch } from './apiClient';
import { AIApiConfig, Booking, Guest, Room } from '../types';

export const DEFAULT_AI_API_CONFIG: AIApiConfig = {
  tone: 'cordiale_boutique',
  responseLanguage: 'Italiano',
  detailLevel: 'bilanciato',
  propertySignature: 'Il Team di Villa Alba Marina B&B — Polignano a Mare',
  breakfastInfo: 'Colazione artigianale pugliese servita in terrazza dalle 08:00 alle 10:00',
  customBrandContext:
    'B&B boutique vista mare con 5 camere curate, focus su ospitalità autentica, prenotazioni dirette e sostenibilità locale.',
  defaultOtaCommissionPct: 15,
  enabledModules: {
    welcomeEmail: true,
    requestConcierge: true,
    sentimentAnalysis: true,
    executiveInsights: true,
    invoiceComposer: true,
    occupancyForecast: true,
  },
};

let activeAiConfig: AIApiConfig = { ...DEFAULT_AI_API_CONFIG };

export const setActiveAiConfig = (config: AIApiConfig): void => {
  activeAiConfig = config;
};

export const getActiveAiConfig = (): AIApiConfig => activeAiConfig;

export interface AiServerStatusResponse {
  serverKeyConfigured: boolean;
  model: string;
  proxyMode: string;
  endpoints: {
    id: keyof AIApiConfig['enabledModules'];
    path: string;
    label: string;
  }[];
}

export const getAiServerStatus = async (): Promise<AiServerStatusResponse> => {
  const response = await authFetch('/api/gemini/status');
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'Impossibile verificare lo stato del servizio AI.');
  }
  return data as AiServerStatusResponse;
};

export const testAiConnection = async (
  testPrompt?: string,
  overrideConfig?: AIApiConfig
): Promise<{ ok: boolean; model: string; reply: string }> => {
  const response = await authFetch('/api/gemini/test-connection', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      testPrompt,
      aiConfig: overrideConfig ?? activeAiConfig,
    }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'Test di connessione AI non riuscito.');
  }
  return data as { ok: boolean; model: string; reply: string };
};

export interface SentimentAnalysisResult {
  sentiment: 'positive' | 'neutral' | 'negative';
  score: number;
  summary: string;
  topics: { topic: string; sentiment: 'positive' | 'neutral' | 'negative' }[];
  suggestedAction: string;
  suggestedReply: string;
}

export const generateWelcomeEmail = async (
  guest: Guest,
  booking: Booking,
  room: Room
): Promise<string> => {
  if (!activeAiConfig.enabledModules.welcomeEmail) {
    return 'Il modulo AI "Email di Benvenuto" è disattivato in Configura API AI.';
  }
  try {
    const response = await authFetch('/api/gemini/welcome-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guest, booking, room, aiConfig: activeAiConfig }),
    });
    const data = await response.json();
    if (!response.ok) {
      return data.error || 'Impossibile generare il messaggio al momento.';
    }
    return data.text || 'Errore nella generazione del messaggio.';
  } catch {
    return 'Impossibile contattare il servizio di generazione al momento.';
  }
};

export const analyzeRequests = async (requestText: string): Promise<string> => {
  if (!activeAiConfig.enabledModules.requestConcierge) {
    return 'Il modulo AI "Concierge & Analisi Richieste" è disattivato in Configura API AI.';
  }
  try {
    const response = await authFetch('/api/gemini/analyze-request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestText, aiConfig: activeAiConfig }),
    });
    const data = await response.json();
    if (!response.ok) {
      return data.error || "Errore nell'analisi della richiesta.";
    }
    return data.text || 'Nessun suggerimento disponibile.';
  } catch {
    return 'Impossibile contattare il servizio di analisi al momento.';
  }
};

export const analyzeGuestSentiment = async (
  reviewText: string,
  guestName?: string,
  roomName?: string
): Promise<SentimentAnalysisResult> => {
  if (!activeAiConfig.enabledModules.sentimentAnalysis) {
    throw new Error(
      'Il modulo AI "Analisi Sentiment" è disattivato. Riattivalo dalla sezione Configura API AI.'
    );
  }
  const response = await authFetch('/api/gemini/analyze-sentiment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reviewText, guestName, roomName, aiConfig: activeAiConfig }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "Errore nell'analisi del sentiment.");
  }
  return data as SentimentAnalysisResult;
};

export interface PropertyInsightSnapshot {
  roomsCount: number;
  occupiedRooms: number;
  availableRooms: number;
  cleaningOrMaintenanceRooms: number;
  activeBookingsCount: number;
  pendingBookingsCount: number;
  activeBookingsRevenueEur: number;
  averageRoomBasePriceEur: number;
  decemberOccupancyPct: number;
  avgSentimentScore: number;
  unrepliedReviewsCount: number;
  negativeReviewsCount: number;
  openMaintenanceCount: number;
  urgentMaintenanceCount: number;
  pendingTasksCount: number;
  pendingDocumentsCount: number;
  expiringDocumentsCount: number;
  vipLoyaltyGuestsCount: number;
  roomBreakdown: {
    id: string;
    name: string;
    status: string;
    priceEur: number;
    bookingsCount: number;
    revenueEur: number;
  }[];
}

export interface ExecutiveInsightsApiResponse {
  headline: string;
  executiveSummary: string;
  opportunities: string[];
  riskAlerts: string[];
  recommendations: {
    id: string;
    category: 'revenue' | 'operations' | 'quality' | 'loyalty';
    impact: 'high' | 'medium' | 'low';
    title: string;
    rationale: string;
    metricHighlight: string;
    actionLabel: string;
    targetTab: string;
  }[];
}

export const fetchExecutiveInsights = async (
  focus: 'general' | 'revenue' | 'quality' | 'operations',
  snapshot: PropertyInsightSnapshot,
  customQuestion?: string
): Promise<ExecutiveInsightsApiResponse> => {
  if (!activeAiConfig.enabledModules.executiveInsights) {
    throw new Error(
      'Il modulo AI "Dashboard AI Insight" è disattivato. Riattivalo dalla sezione Configura API AI.'
    );
  }
  const response = await authFetch('/api/gemini/executive-insights', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      focus,
      snapshot,
      customQuestion,
      aiConfig: activeAiConfig,
    }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'Impossibile generare gli insight strategici AI.');
  }
  return data as ExecutiveInsightsApiResponse;
};

export interface ComposeInvoiceResponse {
  lineItems: {
    description: string;
    quantity: number;
    unitPrice: number;
    vatRatePct: number;
    category: 'stay' | 'extra' | 'tourist-tax' | 'discount';
  }[];
  descriptionNotes: string;
  paymentTerms: string;
  fiscalSummaryNote: string;
  courtesyEmailBody: string;
}

export const composeAiInvoice = async (payload: {
  guest: Guest;
  booking: Booking;
  room: Room;
  nights: number;
  touristTaxAmount: number;
  fiscalRegime: 'ordinario_iva_10' | 'forfettario' | 'ricevuta_non_iva';
  extraServicesText?: string;
  paymentMethod?: string;
}): Promise<ComposeInvoiceResponse> => {
  if (!activeAiConfig.enabledModules.invoiceComposer) {
    throw new Error(
      'Il modulo AI "Composizione Fattura" è disattivato. Riattivalo dalla sezione Configura API AI.'
    );
  }
  const response = await authFetch('/api/gemini/compose-invoice', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, aiConfig: activeAiConfig }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'Impossibile comporre la fattura AI.');
  }
  return data as ComposeInvoiceResponse;
};

export interface OccupancyForecastSnapshot {
  propertyName: string;
  propertyAddress: string;
  referenceDate: string;
  roomsCount: number;
  averageRoomBasePriceEur: number;
  currentOnTheBooksBookingsCount: number;
  currentOnTheBooksNights: number;
  currentOnTheBooksRevenueEur: number;
  maintenanceRoomsCount: number;
  avgSentimentScore: number | null;
  historicalMonthlyTrend: {
    month: string;
    occupancyRate: number;
    prevYearOccupancyRate: number;
    adr: number;
    revenueEur: number;
  }[];
  roomsBreakdown: {
    id: string;
    name: string;
    type: string;
    priceEur: number;
    status: string;
    bookedNightsOnTheBooks: number;
    bookingsCount: number;
  }[];
  upcomingBookingsSummary: {
    roomId: string;
    checkIn: string;
    checkOut: string;
    totalPrice: number;
    status: string;
  }[];
}

export interface OccupancyForecastApiResponse {
  headline: string;
  summary: string;
  avgPredictedOccupancyPct: number;
  projectedTotalRevenueEur: number;
  projectedAvgAdrEur: number;
  confidenceLevel: 'alta' | 'media' | 'prudente';
  keyDrivers: string[];
  gapDatesAlerts: {
    windowLabel: string;
    expectedOccupancyPct: number;
    reason: string;
    suggestedPromo: string;
  }[];
  periods: {
    label: string;
    predictedOccupancyPct: number;
    minOccupancyPct: number;
    maxOccupancyPct: number;
    historicalOccupancyPct: number;
    projectedRevenueEur: number;
    projectedAdrEur: number;
    demandLevel: 'low' | 'medium' | 'high' | 'peak';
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
  strategicActions: {
    title: string;
    impactLabel: string;
    detail: string;
    targetTab: string;
  }[];
}

export const fetchOccupancyForecast = async (payload: {
  horizon: '30d' | '60d' | '90d' | '6m';
  scenario: 'conservative' | 'realistic' | 'optimistic';
  localEventsContext?: string;
  snapshot: OccupancyForecastSnapshot;
}): Promise<OccupancyForecastApiResponse> => {
  if (!activeAiConfig.enabledModules.occupancyForecast) {
    throw new Error(
      'Il modulo AI "Previsione Occupazione" è disattivato. Riattivalo dalla sezione Configura API AI.'
    );
  }
  const response = await authFetch('/api/gemini/occupancy-forecast', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, aiConfig: activeAiConfig }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(
      data.error || 'Impossibile generare la previsione di occupazione AI.'
    );
  }
  return data as OccupancyForecastApiResponse;
};

export interface GuestDocumentOcrApiResponse {
  firstName: string;
  lastName: string;
  documentType: string;
  documentNumber: string;
  nationality: string;
  dateOfBirth: string;
  expiryDate: string;
  confidenceNote: string;
}

export const extractGuestDocumentOcr = async (
  imageBase64: string,
  mimeType: string
): Promise<GuestDocumentOcrApiResponse> => {
  const response = await authFetch('/api/gemini/extract-guest-document', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64, mimeType }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(
      data.error || 'Impossibile leggere il documento tramite OCR AI.'
    );
  }
  return data as GuestDocumentOcrApiResponse;
};

export interface PersonalizedUpsellApiResponse {
  headline: string;
  personalMessage: string;
  recommendedServiceIds: string[];
  bundleDiscountPct: number;
  reasoning: string;
}

export const generatePersonalizedUpsellOffers = async (payload: {
  guest: Guest;
  booking: Booking;
  room: Room;
  nights: number;
  availableServices: {
    id: string;
    title: string;
    description: string;
    category: string;
    priceEur: number;
    unitLabel: string;
  }[];
}): Promise<PersonalizedUpsellApiResponse> => {
  const response = await authFetch('/api/gemini/upsell-offers', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, aiConfig: activeAiConfig }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(
      data.error || 'Impossibile generare proposte di upselling AI.'
    );
  }
  return data as PersonalizedUpsellApiResponse;
};

