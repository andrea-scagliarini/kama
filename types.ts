export type BookingStatus = 'confirmed' | 'pending' | 'cancelled' | 'checked-in' | 'checked-out';

export type RoomStatus = 'available' | 'occupied' | 'cleaning' | 'maintenance';

export interface Room {
  id: string;
  name: string;
  type: 'single' | 'double' | 'suite' | 'family';
  price: number;
  status: RoomStatus;
  imageUrl?: string;
  floor?: number;
  maxGuests?: number;
  sizeSqm?: number;
  features?: string[];
}

export interface Guest {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  documentId?: string;
  city?: string;
  totalStays?: number;
  notes?: string;
}

export interface Booking {
  id: string;
  roomId: string;
  guestId: string;
  checkIn: string;
  checkOut: string;
  totalPrice: number;
  status: BookingStatus;
  guestsCount: number;
}

export interface DashboardStats {
  occupancyRate: number;
  revenueThisMonth: number;
  activeBookings: number;
  pendingCheckIns: number;
}

export interface MonthlyMetrics {
  month: string;
  fullMonth: string;
  monthIndex: number;
  occupancyRate: number;
  prevYearOccupancyRate: number;
  confirmedRevenue: number;
  estimatedRevenue: number;
  nightsSold: number;
  totalAvailableNights: number;
  adr: number;
}

export interface WeeklyBookingMetric {
  name: string;
  bookings: number;
  revenue: number;
}

export type MaintenancePriority = 'low' | 'medium' | 'high' | 'urgent';
export type MaintenanceStatus = 'open' | 'in-progress' | 'resolved';
export type MaintenanceCategory =
  | 'plumbing'
  | 'electrical'
  | 'hvac'
  | 'furniture'
  | 'deep-clean';

export interface MaintenanceTicket {
  id: string;
  roomId: string; // room id or 'common'
  title: string;
  category: MaintenanceCategory;
  priority: MaintenancePriority;
  status: MaintenanceStatus;
  reportedAt: string;
  resolvedAt?: string;
  assignedTo: string;
  estimatedCost: number;
  notes?: string;
}

export type SeasonPreset = 'low' | 'mid' | 'high' | 'holiday';
export type DemandLevel = 'low' | 'normal' | 'high' | 'event';

export interface RoomPricingBounds {
  roomId: string;
  basePrice: number;
  minPrice: number;
  maxPrice: number;
}

export interface RemoteCheckInConfig {
  gateCode: string;
  mainDoorCode: string;
  checkInFrom: string;
  checkInTo: string;
  checkOutBy: string;
  wifiSsid: string;
  wifiPassword: string;
  autoSend24h: boolean;
  requireIdVerification: boolean;
  uniquePinPerBooking: boolean;
  breakfastHours: string;
}

export interface RoomLockConfig {
  roomId: string;
  lockModel: string;
  accessType: 'keypad' | 'keybox' | 'smart-link';
  activePin: string;
  batteryLevel: number;
  online: boolean;
}

export interface GuestCheckInState {
  bookingId: string;
  idVerified: boolean;
  instructionsSent: boolean;
  customPin: string;
}

export type NotificationCategory =
  | 'booking'
  | 'checkin'
  | 'maintenance'
  | 'security';

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  timestamp: string;
  read: boolean;
  targetTab?: string;
}

export interface PushNotificationSettings {
  browserEnabled: boolean;
  onNewBooking: boolean;
  onCheckInEvent: boolean;
  onUrgentMaintenance: boolean;
  onLowLockBattery: boolean;
  onQrGenerated: boolean;
}

export type SentimentPolarity = 'positive' | 'neutral' | 'negative';
export type ReviewSource = 'Booking.com' | 'Airbnb' | 'Diretta' | 'Google';

export interface SentimentTopic {
  topic: string;
  sentiment: SentimentPolarity;
}

export interface GuestReview {
  id: string;
  guestId?: string;
  guestName: string;
  roomId: string;
  source: ReviewSource;
  date: string;
  rating: number;
  sentiment: SentimentPolarity;
  score: number;
  text: string;
  summary: string;
  topics: SentimentTopic[];
  suggestedAction?: string;
  suggestedReply?: string;
  replied: boolean;
  maintenanceTicketCreated?: boolean;
}

export type AutomationTrigger =
  | 'on-checkout'
  | 'on-booking-confirmed'
  | 'before-arrival-24h'
  | 'on-negative-review'
  | 'on-low-battery';

export type AutomationTaskCategory =
  | 'cleaning'
  | 'communication'
  | 'maintenance'
  | 'pricing';

export interface AutomationRule {
  id: string;
  name: string;
  description: string;
  trigger: AutomationTrigger;
  category: AutomationTaskCategory;
  actionSummary: string;
  enabled: boolean;
  runsCount: number;
  lastRunAt?: string;
}

export interface AutomatedTask {
  id: string;
  ruleId: string;
  title: string;
  targetLabel: string;
  roomId?: string;
  category: AutomationTaskCategory;
  status: 'pending' | 'completed';
  createdAt: string;
  dueAt: string;
}

export interface PropertyLocationConfig {
  name: string;
  address: string;
  lat: number;
  lng: number;
  placeId?: string;
  googleMapsUri?: string;
}

export interface TouristTaxConfig {
  municipality: string;
  ratePerPersonPerNight: number;
  maxChargeableNights: number;
  minorExemptionAge: number;
  exemptDisabledAndCompanion: boolean;
  exemptResidents: boolean;
  exemptLawEnforcement: boolean;
  declarationPeriod: string;
}

export type TaxExemptionReason =
  | 'none'
  | 'minors'
  | 'disabled'
  | 'resident'
  | 'other';

export interface BookingTaxRecord {
  bookingId: string;
  exemptGuests: number;
  exemptionReason: TaxExemptionReason;
  collected: boolean;
}

export type LoyaltyTierId = 'bronze' | 'silver' | 'gold' | 'platinum';

export interface LoyaltyConfig {
  pointsPerEuro: number;
  bonusPerStay: number;
  bonusDirectBooking: number;
  silverThreshold: number;
  goldThreshold: number;
  platinumThreshold: number;
  silverDiscountPct: number;
  goldDiscountPct: number;
  platinumDiscountPct: number;
}

export interface LoyaltyReward {
  id: string;
  title: string;
  description: string;
  pointsCost: number;
  category: 'upgrade' | 'experience' | 'discount' | 'stay';
}

export interface LoyaltyTransaction {
  id: string;
  guestId: string;
  type: 'earn' | 'redeem' | 'bonus';
  points: number; // positive for earn/bonus, negative for redeem
  description: string;
  voucherCode?: string;
  createdAt: string;
}

export interface GuestExportColumns {
  identity: boolean;
  contact: boolean;
  document: boolean;
  staysAndSpend: boolean;
  loyalty: boolean;
  notes: boolean;
}

export type DocumentCategory =
  | 'alloggiati'
  | 'contracts'
  | 'compliance'
  | 'operations';

export type DocumentStatus =
  | 'verified'
  | 'expiring'
  | 'pending'
  | 'archived';

export interface PropertyDocument {
  id: string;
  title: string;
  category: DocumentCategory;
  status: DocumentStatus;
  referenceCode: string;
  uploadedAt: string;
  expiresAt?: string;
  guestId?: string;
  bookingId?: string;
  roomId?: string;
  fileName: string;
  fileSizeLabel: string;
  mimeType: string;
  fileDataUrl?: string;
  questuraSent?: boolean;
  notes?: string;
}

export type InsightFocus = 'general' | 'revenue' | 'quality' | 'operations';

export interface AIInsightRecommendation {
  id: string;
  category: 'revenue' | 'operations' | 'quality' | 'loyalty';
  impact: 'high' | 'medium' | 'low';
  title: string;
  rationale: string;
  metricHighlight: string;
  actionLabel: string;
  targetTab: string;
}

export interface AIExecutiveInsightReport {
  generatedAt: string;
  focus: InsightFocus;
  headline: string;
  executiveSummary: string;
  opportunities: string[];
  riskAlerts: string[];
  recommendations: AIInsightRecommendation[];
}

export interface GoogleCalendarSummary {
  id: string;
  summary: string;
  primary?: boolean;
  accessRole?: string;
  backgroundColor?: string;
}

export interface GoogleCalendarEventItem {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  startDate: string;
  endDate: string;
  isAllDay: boolean;
  linkedBookingId?: string;
}

export type FiscalRegime = 'ordinario_iva_10' | 'forfettario' | 'ricevuta_non_iva';

export interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  vatRatePct: number;
  category: 'stay' | 'extra' | 'tourist-tax' | 'discount';
}

export interface AiInvoiceDraft {
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  bookingId: string;
  guestId: string;
  customerName: string;
  customerVatOrCf: string;
  customerAddress: string;
  customerEmail: string;
  customerSdiOrPec: string;
  fiscalRegime: FiscalRegime;
  lineItems: InvoiceLineItem[];
  descriptionNotes: string;
  paymentTerms: string;
  fiscalSummaryNote: string;
  courtesyEmailBody: string;
}

export type ForecastHorizon = '30d' | '60d' | '90d' | '6m';
export type ForecastScenario = 'conservative' | 'realistic' | 'optimistic';

export interface OccupancyForecastPeriodItem {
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
}

export interface OccupancyForecastRoomInsight {
  roomId: string;
  roomName: string;
  currentPriceEur: number;
  projectedOccupancyPct: number;
  suggestedRateEur: number;
  recommendation: string;
}

export interface OccupancyGapAlert {
  windowLabel: string;
  expectedOccupancyPct: number;
  reason: string;
  suggestedPromo: string;
}

export interface AIOccupancyForecastReport {
  generatedAt: string;
  horizon: ForecastHorizon;
  scenario: ForecastScenario;
  localEventsContext: string;
  headline: string;
  summary: string;
  avgPredictedOccupancyPct: number;
  projectedTotalRevenueEur: number;
  projectedAvgAdrEur: number;
  confidenceLevel: 'alta' | 'media' | 'prudente';
  keyDrivers: string[];
  gapDatesAlerts: OccupancyGapAlert[];
  periods: OccupancyForecastPeriodItem[];
  roomForecasts: OccupancyForecastRoomInsight[];
  strategicActions: {
    title: string;
    impactLabel: string;
    detail: string;
    targetTab: string;
  }[];
}

export type AIToneOfVoice =
  | 'cordiale_boutique'
  | 'formale_luxury'
  | 'informale_mediterraneo'
  | 'conciso_operativo';

export type AIResponseLanguage = 'Italiano' | 'Inglese' | 'Bilingue IT/EN';
export type AIDetailLevel = 'sintetico' | 'bilanciato' | 'approfondito';

export interface AIEnabledModules {
  welcomeEmail: boolean;
  requestConcierge: boolean;
  sentimentAnalysis: boolean;
  executiveInsights: boolean;
  invoiceComposer: boolean;
  occupancyForecast: boolean;
}

export interface AIApiConfig {
  tone: AIToneOfVoice;
  responseLanguage: AIResponseLanguage;
  detailLevel: AIDetailLevel;
  propertySignature: string;
  breakfastInfo: string;
  customBrandContext: string;
  defaultOtaCommissionPct: number;
  enabledModules: AIEnabledModules;
}

export type UpsellCategory = 'comfort' | 'food' | 'mobility' | 'experience';

export interface UpsellServiceItem {
  id: string;
  title: string;
  description: string;
  category: UpsellCategory;
  priceEur: number;
  unitLabel: string;
  leadTimeHint: string;
  active: boolean;
  popular?: boolean;
}

export type UpsellOrderStatus = 'pending' | 'confirmed' | 'delivered' | 'cancelled';

export interface UpsellOrder {
  id: string;
  bookingId: string;
  guestId: string;
  roomId: string;
  serviceId: string;
  serviceTitle: string;
  quantity: number;
  unitPriceEur: number;
  totalEur: number;
  preferredTimeOrNote: string;
  status: UpsellOrderStatus;
  createdAt: string;
}

export interface GuestDocumentOcrData {
  firstName: string;
  lastName: string;
  documentType: string;
  documentNumber: string;
  nationality: string;
  dateOfBirth: string;
  expiryDate: string;
  confidenceNote: string;
}

export interface GuestPortalSubmission {
  bookingId: string;
  completed: boolean;
  submittedAt?: string;
  estimatedArrivalTime: string;
  specialRequests: string;
  privacyAccepted: boolean;
  ocrData: GuestDocumentOcrData;
  documentPreviewDataUrl?: string;
  archivedToDocuments?: boolean;
}

export interface AIUpsellRecommendationBundle {
  headline: string;
  personalMessage: string;
  recommendedServiceIds: string[];
  bundleDiscountPct: number;
  reasoning: string;
}

export type StaffRole =
  | 'owner'
  | 'manager'
  | 'receptionist'
  | 'housekeeping'
  | 'accountant';

export type MemberStatus = 'active' | 'suspended';

export interface PropertyMemberRecord {
  uid: string;
  email: string;
  displayName: string;
  role: StaffRole;
  status: MemberStatus;
  invitedByUid: string;
  createdAtLabel?: string;
}

export interface PropertyInviteRecord {
  email: string;
  displayName: string;
  role: Exclude<StaffRole, 'owner'>;
  status: 'pending' | 'accepted' | 'revoked';
  invitedByUid: string;
  createdAtLabel?: string;
}

export type CloudAuthState =
  | 'loading'
  | 'signed-out'
  | 'unauthorized'
  | 'ready';

export type InboxChannel = 'whatsapp' | 'booking' | 'airbnb' | 'email' | 'voice';

export type InboxIntent =
  | 'booking_inquiry'
  | 'checkin_info'
  | 'upsell_request'
  | 'complaint'
  | 'local_tips'
  | 'general';

export interface InboxMessage {
  id: string;
  sender: 'guest' | 'staff' | 'concierge-ai';
  text: string;
  italianTranslation?: string;
  timestamp: string;
  languageCode?: string;
}

export interface InboxAIAnalysis {
  detectedLanguageCode: string;
  detectedLanguageName: string;
  italianTranslation: string;
  intent: InboxIntent;
  urgency: 'low' | 'medium' | 'high';
  sentiment: 'positive' | 'neutral' | 'negative';
  summaryIt: string;
  replyInGuestLanguage: string;
  replyItalianPreview: string;
  suggestedTaskTitle?: string;
  suggestedTaskCategory?: 'cleaning' | 'communication' | 'maintenance' | 'security';
}

export interface InboxThread {
  id: string;
  channel: InboxChannel;
  guestName: string;
  guestContact: string;
  guestId?: string;
  bookingId?: string;
  roomId?: string;
  roomLabel?: string;
  stayWindow?: string;
  languageCode: string;
  languageName: string;
  unread: boolean;
  status: 'open' | 'resolved';
  priority: 'low' | 'medium' | 'high';
  lastUpdatedAt: string;
  messages: InboxMessage[];
  aiAnalysis?: InboxAIAnalysis;
}

export type LiveVoiceMode = 'concierge' | 'interpreter';
export type LiveVoiceName = 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';

export interface LiveTranscriptEntry {
  id: string;
  speaker: 'user' | 'ai' | 'tool';
  text: string;
  timestamp: string;
}

// Channel Manager iCal Bidirezionale & Overbooking
export type OtaChannelProvider = 'booking' | 'airbnb' | 'vrbo' | 'expedia' | 'custom';

export interface ICalFeedConnection {
  id: string;
  roomId: string;
  provider: OtaChannelProvider;
  label: string;
  importUrl: string;
  enabled: boolean;
  syncIntervalMinutes: 15 | 30 | 60 | 0;
  lastSyncAt?: string;
  lastSyncStatus: 'idle' | 'ok' | 'warning' | 'error';
  lastSyncMessage?: string;
  importedEventsCount: number;
}

export interface ExternalICalEvent {
  id: string;
  uid: string;
  connectionId: string;
  provider: OtaChannelProvider;
  roomId: string;
  summary: string;
  description?: string;
  checkIn: string; // YYYY-MM-DD
  checkOut: string; // YYYY-MM-DD
  importedAt: string;
  importedAsBookingId?: string;
  ignored?: boolean;
}

export type ConflictSeverity = 'critical' | 'warning';

export interface OverbookingConflict {
  id: string;
  roomId: string;
  severity: ConflictSeverity;
  kind: 'pms-vs-ota' | 'ota-vs-ota' | 'pms-vs-pms';
  overlapStart: string;
  overlapEnd: string;
  overlapNights: number;
  sourceALabel: string;
  sourceAChannel: string;
  sourceAId: string;
  sourceAType: 'pms' | 'ota';
  sourceBLabel: string;
  sourceBChannel: string;
  sourceBId: string;
  sourceBType: 'pms' | 'ota';
  alternativeRoomIds: string[];
}

export interface ChannelSyncLogEntry {
  id: string;
  timestamp: string;
  roomId: string;
  provider: OtaChannelProvider | 'export';
  direction: 'import' | 'export';
  status: 'ok' | 'conflict' | 'error';
  summary: string;
}

// Housekeeping Mobile & Domotica / Consumi Energetici
export type HousekeepingStage = 'dirty' | 'in-progress' | 'inspecting' | 'ready';

export interface HousekeepingChecklistItem {
  id: string;
  label: string;
  completed: boolean;
}

export interface RoomHousekeepingState {
  roomId: string;
  stage: HousekeepingStage;
  assignedStaff: string;
  priority: 'urgent' | 'normal' | 'low';
  estimatedMinutes: number;
  elapsedSeconds: number;
  timerRunning: boolean;
  lastCleanedAt?: string;
  notes?: string;
  checklist: HousekeepingChecklistItem[];
}

export interface LinenStockItem {
  id: string;
  name: string;
  unit: string;
  inStock: number;
  minThreshold: number;
}

export type HvacMode = 'cool' | 'heat' | 'eco' | 'fan' | 'off';
export type LightingScene = 'welcome' | 'relax' | 'cleaning' | 'off';

export interface RoomDomoticsState {
  roomId: string;
  hvacPower: boolean;
  hvacMode: HvacMode;
  targetTempC: number;
  ambientTempC: number;
  humidityPct: number;
  lightsOn: boolean;
  lightBrightnessPct: number;
  lightingScene: LightingScene;
  doorLocked: boolean;
  lockBatteryPct: number;
  presenceDetected: boolean;
  windowOpen: boolean;
  ecoModeActive: boolean;
  currentPowerWatts: number;
  todayKwh: number;
  baselineKwh: number;
  lastUpdatedAt: string;
}

export interface EnergyAutomationRules {
  autoEcoOnCheckout: boolean;
  suspendHvacOnWindowOpen: boolean;
  preHeatBeforeCheckIn: boolean;
  cleaningLightBoost: boolean;
  tariffEurPerKwh: number;
}

