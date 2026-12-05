import React, { useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import AdvancedAnalyticsDashboard from './components/AdvancedAnalyticsDashboard';
import AIApiSettings from './components/AIApiSettings';
import AIAssistant from './components/AIAssistant';
import AIInsightsDashboard from './components/AIInsightsDashboard';
import AIInvoiceExporter from './components/AIInvoiceExporter';
import BookingList from './components/BookingList';
import ChannelManagerICal from './components/ChannelManagerICal';
import CommandPaletteModal from './components/CommandPaletteModal';
import ConciergeInboxHub from './components/ConciergeInboxHub';
import Dashboard from './components/Dashboard';
import DocumentManager from './components/DocumentManager';
import GoogleCalendarSync from './components/GoogleCalendarSync';
import GuestDirectory from './components/GuestDirectory';
import GuestPortalApp from './components/GuestPortalApp';
import HousekeepingDomoticsHub from './components/HousekeepingDomoticsHub';
import {
  BellIcon,
  CheckIcon,
  CloseIcon,
  MenuIcon,
  PlusIcon,
  SearchIcon,
  ShieldCheckIcon,
} from './components/Icons';
import LoyaltyProgram from './components/LoyaltyProgram';
import MaintenanceLog from './components/MaintenanceLog';
import OccupancyForecastAI from './components/OccupancyForecastAI';
import OfflineIndicator from './components/OfflineIndicator';
import PropertyMap from './components/PropertyMap';
import PushNotifications from './components/PushNotifications';
import PWAInstallButton from './components/PWAInstallButton';
import RemoteCheckIn from './components/RemoteCheckIn';
import RevenueReport from './components/RevenueReport';
import RoomGrid from './components/RoomGrid';
import SentimentAnalysis from './components/SentimentAnalysis';
import Sidebar from './components/Sidebar';
import SmartPricing from './components/SmartPricing';
import TaskAutomation from './components/TaskAutomation';
import TeamCloudAccess from './components/TeamCloudAccess';
import ThemeToggle from './components/ThemeToggle';
import TouristTaxCalculator from './components/TouristTaxCalculator';
import { ThemePreference, useTheme } from './hooks/useTheme';
import { auth, googleProvider } from './services/firebase';
import {
  bootstrapUserAndMembership,
  createAutomatedTaskCloud,
  createBookingCloud,
  createGuestCloud,
  createUpsellOrderCloud,
  createUpsellServiceCloud,
  deleteAutomatedTaskCloud,
  deleteDocumentCloud,
  deleteMaintenanceTicketCloud,
  inviteStaffMemberCloud,
  mapBookingDoc,
  mapDocumentDoc,
  mapGuestDoc,
  mapInviteDoc,
  mapMaintenanceDoc,
  mapMemberDoc,
  mapRoomDoc,
  mapTaskDoc,
  mapUpsellOrderDoc,
  mapUpsellServiceDoc,
  removeMemberCloud,
  revokeInviteCloud,
  seedInitialPropertyDataToCloud,
  subscribePropertyCollection,
  toggleUpsellServiceCloud,
  updateAutomatedTaskStatusCloud,
  updateBookingCloud,
  updateMemberRoleOrStatusCloud,
  updatePropertyLocationCloud,
  updateRoomPricesCloud,
  updateRoomStatusCloud,
  updateUpsellOrderStatusCloud,
  upsertDocumentCloud,
  upsertMaintenanceTicketCloud,
} from './services/firestoreSyncService';
import {
  loadOfflineState,
  saveOfflineState,
} from './services/offlineStorageService';
import {
  canAccessTab,
  DEFAULT_PROPERTY_ID,
  getRolePermissions,
  ROLE_META,
} from './services/rbacService';
import {
  DEFAULT_AI_API_CONFIG,
  setActiveAiConfig,
} from './services/geminiService';
import {
  DEFAULT_LOYALTY_CONFIG,
  DEFAULT_LOYALTY_REWARDS,
  INITIAL_LOYALTY_TRANSACTIONS,
} from './services/loyaltyService';
import {
  INITIAL_UPSELL_ORDERS,
  INITIAL_UPSELL_SERVICES,
} from './services/guestPortalService';
import { INITIAL_INBOX_THREADS } from './services/omnichannelService';
import {
  detectOverbookingConflicts,
  INITIAL_EXTERNAL_ICAL_EVENTS,
  INITIAL_ICAL_CONNECTIONS,
  INITIAL_SYNC_LOGS,
  OTA_PROVIDER_META,
} from './services/channelManagerService';
import {
  buildInitialDomoticsStates,
  buildInitialHousekeepingStates,
  calculateRoomPowerWatts,
  DEFAULT_ENERGY_RULES,
  INITIAL_LINEN_STOCK,
} from './services/housekeepingDomoticsService';
import {
  INITIAL_AUTOMATED_TASKS,
  INITIAL_AUTOMATION_RULES,
  INITIAL_GUEST_REVIEWS,
  INITIAL_NOTIFICATIONS,
  INITIAL_PROPERTY_DOCUMENTS,
  INITIAL_PUSH_SETTINGS,
  INITIAL_ROOM_LOCKS,
  MOCK_BOOKINGS,
  MOCK_GUESTS,
  MOCK_MAINTENANCE_LOGS,
  MOCK_ROOMS,
} from './constants';
import {
  AIApiConfig,
  AIExecutiveInsightReport,
  AIOccupancyForecastReport,
  AppNotification,
  AutomatedTask,
  AutomationRule,
  Booking,
  BookingTaxRecord,
  ChannelSyncLogEntry,
  CloudAuthState,
  EnergyAutomationRules,
  ExternalICalEvent,
  Guest,
  GuestPortalSubmission,
  GuestReview,
  ICalFeedConnection,
  InboxThread,
  LinenStockItem,
  LoyaltyConfig,
  LoyaltyReward,
  LoyaltyTransaction,
  MaintenanceTicket,
  MemberStatus,
  NotificationCategory,
  PropertyDocument,
  PropertyInviteRecord,
  PropertyLocationConfig,
  PropertyMemberRecord,
  PushNotificationSettings,
  Room,
  RoomDomoticsState,
  RoomHousekeepingState,
  RoomStatus,
  StaffRole,
  TouristTaxConfig,
  UpsellOrder,
  UpsellOrderStatus,
  UpsellServiceItem,
} from './types';

const TAB_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  'advanced-analytics': 'Dashboard Analitica Avanzata',
  'ai-insights': 'Dashboard AI Insight',
  'occupancy-forecast': 'Previsione Occupazione AI',
  bookings: 'Prenotazioni',
  'channel-manager': 'Channel Manager iCal & Overbooking',
  'google-calendar': 'Google Calendar',
  rooms: 'Camere',
  pricing: 'Tariffe Smart',
  'remote-checkin': 'Check-in Remoto',
  'guest-portal': 'Portale Ospite & Upselling',
  'revenue-report': 'Report Entrate',
  'ai-invoice': 'Esportazione Fattura AI',
  'tourist-tax': 'Tassa di Soggiorno',
  maps: 'Mappa & Territorio',
  'housekeeping-iot': 'Housekeeping Mobile & Domotica IoT',
  maintenance: 'Manutenzioni',
  sentiment: 'Sentiment Ospiti',
  automation: 'Task Automation',
  notifications: 'Notifiche Push',
  guests: 'Ospiti',
  documents: 'Gestione Documenti',
  loyalty: 'Programma Fedeltà',
  'ai-assistant': 'Assistente AI',
  'concierge-inbox': 'Concierge AI Vocale & Inbox',
  'ai-api-config': 'Configura API AI',
  'team-cloud': 'Team, Ruoli & Cloud DB',
};

const AI_CONFIG_STORAGE_KEY = 'bb_manager_ai_config_v1';

const loadInitialAiConfig = (): AIApiConfig => {
  if (typeof window === 'undefined') return DEFAULT_AI_API_CONFIG;
  try {
    const raw = window.localStorage.getItem(AI_CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_AI_API_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AIApiConfig>;
    return {
      ...DEFAULT_AI_API_CONFIG,
      ...parsed,
      enabledModules: {
        ...DEFAULT_AI_API_CONFIG.enabledModules,
        ...(parsed.enabledModules ?? {}),
      },
    };
  } catch {
    return DEFAULT_AI_API_CONFIG;
  }
};

const getInitialBrowserPermission = (): NotificationPermission | 'unsupported' => {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
};

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('bb_manager_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const {
    preference: themePreference,
    resolvedTheme,
    setPreference: setThemePreference,
  } = useTheme();
  const [rooms, setRooms] = useState<Room[]>(() =>
    loadOfflineState('rooms', MOCK_ROOMS)
  );
  const [guests, setGuests] = useState<Guest[]>(() =>
    loadOfflineState('guests', MOCK_GUESTS)
  );
  const [bookings, setBookings] = useState<Booking[]>(() =>
    loadOfflineState('bookings', MOCK_BOOKINGS)
  );
  const [maintenanceTickets, setMaintenanceTickets] = useState<MaintenanceTicket[]>(
    () => loadOfflineState('maintenance_tickets', MOCK_MAINTENANCE_LOGS)
  );
  const [notifications, setNotifications] = useState<AppNotification[]>(
    INITIAL_NOTIFICATIONS
  );
  const [pushSettings, setPushSettings] = useState<PushNotificationSettings>(
    INITIAL_PUSH_SETTINGS
  );
  const [browserPermission, setBrowserPermission] = useState<
    NotificationPermission | 'unsupported'
  >(getInitialBrowserPermission);
  const [reviews, setReviews] = useState<GuestReview[]>(INITIAL_GUEST_REVIEWS);
  const [automationRules, setAutomationRules] = useState<AutomationRule[]>(
    INITIAL_AUTOMATION_RULES
  );
  const [automatedTasks, setAutomatedTasks] = useState<AutomatedTask[]>(() =>
    loadOfflineState('automated_tasks', INITIAL_AUTOMATED_TASKS)
  );
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [aiGuestId, setAiGuestId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  // Google Maps Property Location Config
  const [propertyLocation, setPropertyLocation] = useState<PropertyLocationConfig>({
    name: 'Villa Alba Marina B&B',
    address: 'Via S. Vito 14, 70044 Polignano a Mare BA, Italia',
    lat: 40.9964,
    lng: 17.2186,
  });
  const propertyLocationRef = useRef<PropertyLocationConfig>(propertyLocation);
  propertyLocationRef.current = propertyLocation;

  // Firebase Auth, Multi-Role RBAC & Cloud Firestore State
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [cloudAuthState, setCloudAuthState] = useState<CloudAuthState>('loading');
  const [currentRole, setCurrentRole] = useState<StaffRole | null>(null);
  const [propertySeeded, setPropertySeeded] = useState(false);
  const [cloudMembers, setCloudMembers] = useState<PropertyMemberRecord[]>([]);
  const [cloudInvites, setCloudInvites] = useState<PropertyInviteRecord[]>([]);
  const [signingIn, setSigningIn] = useState(false);
  const [seedingCloud, setSeedingCloud] = useState(false);

  const currentPermissions =
    cloudAuthState === 'ready' && currentRole
      ? getRolePermissions(currentRole)
      : null;
  const isCloudSyncActive = cloudAuthState === 'ready' && propertySeeded;

  // Tourist Tax Config & Booking Records
  const [taxConfig, setTaxConfig] = useState<TouristTaxConfig>({
    municipality: 'Polignano a Mare (BA)',
    ratePerPersonPerNight: 2.0,
    maxChargeableNights: 6,
    minorExemptionAge: 12,
    exemptDisabledAndCompanion: true,
    exemptResidents: true,
    exemptLawEnforcement: true,
    declarationPeriod: 'Dicembre 2026',
  });
  const [taxRecords, setTaxRecords] = useState<Record<string, BookingTaxRecord>>({
    b4: {
      bookingId: 'b4',
      exemptGuests: 2,
      exemptionReason: 'minors',
      collected: true,
    },
    b7: {
      bookingId: 'b7',
      exemptGuests: 1,
      exemptionReason: 'minors',
      collected: false,
    },
  });

  // Loyalty Program State
  const [loyaltyConfig, setLoyaltyConfig] = useState<LoyaltyConfig>(
    DEFAULT_LOYALTY_CONFIG
  );
  const [loyaltyRewards, setLoyaltyRewards] = useState<LoyaltyReward[]>(
    DEFAULT_LOYALTY_REWARDS
  );
  const [loyaltyTransactions, setLoyaltyTransactions] = useState<LoyaltyTransaction[]>(
    INITIAL_LOYALTY_TRANSACTIONS
  );

  // Document Management & AI Executive Insights State
  const [documents, setDocuments] = useState<PropertyDocument[]>(() =>
    loadOfflineState('documents', INITIAL_PROPERTY_DOCUMENTS)
  );
  const [cachedAiInsights, setCachedAiInsights] =
    useState<AIExecutiveInsightReport | null>(null);
  const [cachedOccupancyForecast, setCachedOccupancyForecast] =
    useState<AIOccupancyForecastReport | null>(null);
  const [aiApiConfig, setAiApiConfig] = useState<AIApiConfig>(loadInitialAiConfig);

  // Guest Portal & Automatic Upselling State
  const [upsellServices, setUpsellServices] = useState<UpsellServiceItem[]>(() =>
    loadOfflineState('upsell_services', INITIAL_UPSELL_SERVICES)
  );
  const [upsellOrders, setUpsellOrders] = useState<UpsellOrder[]>(() =>
    loadOfflineState('upsell_orders', INITIAL_UPSELL_ORDERS)
  );
  const [inboxThreads, setInboxThreads] = useState<InboxThread[]>(() =>
    loadOfflineState('inbox_threads', INITIAL_INBOX_THREADS)
  );
  // Channel Manager iCal Bidirezionale State
  const [icalConnections, setIcalConnections] = useState<ICalFeedConnection[]>(() =>
    loadOfflineState('ical_connections', INITIAL_ICAL_CONNECTIONS)
  );
  const [externalIcalEvents, setExternalIcalEvents] = useState<ExternalICalEvent[]>(() =>
    loadOfflineState('external_ical_events', INITIAL_EXTERNAL_ICAL_EVENTS)
  );
  const [channelSyncLogs, setChannelSyncLogs] = useState<ChannelSyncLogEntry[]>(() =>
    loadOfflineState('channel_sync_logs', INITIAL_SYNC_LOGS)
  );
  // Housekeeping Mobile & Domotica / Energia State
  const [housekeepingStates, setHousekeepingStates] = useState<RoomHousekeepingState[]>(() =>
    loadOfflineState('housekeeping_states', buildInitialHousekeepingStates(MOCK_ROOMS))
  );
  const [linenStock, setLinenStock] = useState<LinenStockItem[]>(() =>
    loadOfflineState('linen_stock', INITIAL_LINEN_STOCK)
  );
  const [domoticsStates, setDomoticsStates] = useState<RoomDomoticsState[]>(() =>
    loadOfflineState('domotics_states', buildInitialDomoticsStates(MOCK_ROOMS))
  );
  const [energyRules, setEnergyRules] = useState<EnergyAutomationRules>(() =>
    loadOfflineState('energy_rules', DEFAULT_ENERGY_RULES)
  );
  const [guestPortalSubmissions, setGuestPortalSubmissions] = useState<
    Record<string, GuestPortalSubmission>
  >(() => loadOfflineState('guest_portal_submissions', {}));
  const [standalonePortalBookingId, setStandalonePortalBookingId] = useState<
    string | null
  >(() => {
    if (typeof window === 'undefined') return null;
    try {
      const param = new URLSearchParams(window.location.search).get('portal');
      return param && param.trim() ? param.trim() : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    setActiveAiConfig(aiApiConfig);
    try {
      window.localStorage.setItem(
        AI_CONFIG_STORAGE_KEY,
        JSON.stringify(aiApiConfig)
      );
    } catch {
      // Ignore storage quota errors in restricted sandboxes
    }
  }, [aiApiConfig]);

  // Offline-first local snapshot persistence
  useEffect(() => {
    saveOfflineState('rooms', rooms);
  }, [rooms]);
  useEffect(() => {
    saveOfflineState('guests', guests);
  }, [guests]);
  useEffect(() => {
    saveOfflineState('bookings', bookings);
  }, [bookings]);
  useEffect(() => {
    saveOfflineState('maintenance_tickets', maintenanceTickets);
  }, [maintenanceTickets]);
  useEffect(() => {
    saveOfflineState('automated_tasks', automatedTasks);
  }, [automatedTasks]);
  useEffect(() => {
    saveOfflineState('documents', documents);
  }, [documents]);
  useEffect(() => {
    saveOfflineState('upsell_services', upsellServices);
  }, [upsellServices]);
  useEffect(() => {
    saveOfflineState('upsell_orders', upsellOrders);
  }, [upsellOrders]);
  useEffect(() => {
    saveOfflineState('guest_portal_submissions', guestPortalSubmissions);
  }, [guestPortalSubmissions]);
  useEffect(() => {
    saveOfflineState('inbox_threads', inboxThreads);
  }, [inboxThreads]);
  useEffect(() => {
    saveOfflineState('ical_connections', icalConnections);
  }, [icalConnections]);
  useEffect(() => {
    saveOfflineState('external_ical_events', externalIcalEvents);
  }, [externalIcalEvents]);
  useEffect(() => {
    saveOfflineState('channel_sync_logs', channelSyncLogs);
  }, [channelSyncLogs]);
  useEffect(() => {
    saveOfflineState('housekeeping_states', housekeepingStates);
  }, [housekeepingStates]);
  useEffect(() => {
    saveOfflineState('linen_stock', linenStock);
  }, [linenStock]);
  useEffect(() => {
    saveOfflineState('domotics_states', domoticsStates);
  }, [domoticsStates]);
  useEffect(() => {
    saveOfflineState('energy_rules', energyRules);
  }, [energyRules]);

  const handleSelectThemePreference = (next: ThemePreference) => {
    setThemePreference(next);
    const label =
      next === 'dark'
        ? 'Tema Scuro attivato'
        : next === 'light'
          ? 'Tema Chiaro attivato'
          : 'Tema sincronizzato con il sistema';
    notify(label);
  };

  // Global New Booking Modal state
  const [newBookingOpen, setNewBookingOpen] = useState(false);
  const [nbGuestId, setNbGuestId] = useState<string>(MOCK_GUESTS[0]?.id ?? '');
  const [nbRoomId, setNbRoomId] = useState<string>(MOCK_ROOMS[0]?.id ?? '');
  const [nbCheckIn, setNbCheckIn] = useState('2026-12-16');
  const [nbCheckOut, setNbCheckOut] = useState('2026-12-19');
  const [nbGuestsCount, setNbGuestsCount] = useState(2);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3200);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    const handleQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    return () =>
      window.removeEventListener('gmp-quota-exceeded', handleQuotaExceeded);
  }, []);

  useEffect(() => {
    const handleGlobalShortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalShortcut);
    return () => window.removeEventListener('keydown', handleGlobalShortcut);
  }, []);

  const handleToggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('bb_manager_sidebar_collapsed', String(next));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  };

  const notify = (msg: string) => setToastMessage(msg);

  const requireRolePermission = (allowed: boolean, actionLabel: string): boolean => {
    if (currentPermissions && currentRole && !allowed) {
      notify(
        `Permessi insufficienti per ${actionLabel} (ruolo ${ROLE_META[currentRole].shortLabel})`
      );
      return false;
    }
    return true;
  };

  const syncCloudWrite = (operation: Promise<void>) => {
    void operation.catch((error) => {
      console.error('Firestore cloud write failed:', error);
      notify('Errore sincronizzazione Cloud Firestore: verifica i permessi del tuo ruolo');
    });
  };

  // Firebase Auth session listener & membership bootstrap
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      if (!user) {
        setFirebaseUser(null);
        setCurrentRole(null);
        setPropertySeeded(false);
        setCloudMembers([]);
        setCloudInvites([]);
        setCloudAuthState('signed-out');
        return;
      }

      setFirebaseUser(user);
      setCloudAuthState('loading');
      try {
        const result = await bootstrapUserAndMembership(
          user,
          propertyLocationRef.current
        );
        if (!active) return;
        if (result.authorized && result.role) {
          setCurrentRole(result.role);
          setPropertySeeded(result.propertySeeded);
          if (result.propertyLocation) {
            setPropertyLocation(result.propertyLocation);
          }
          setCloudAuthState('ready');
          if (result.claimedInviteRole) {
            notify(
              `Benvenuto nel team! Ruolo assegnato: ${ROLE_META[result.claimedInviteRole].label}`
            );
          }
        } else {
          setCurrentRole(null);
          setPropertySeeded(false);
          setCloudAuthState('unauthorized');
        }
      } catch (err) {
        console.error('Auth bootstrap failed:', err);
        if (!active) return;
        setCurrentRole(null);
        setCloudAuthState('unauthorized');
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Enforce RBAC route guard when role is active
  useEffect(() => {
    if (
      cloudAuthState === 'ready' &&
      currentRole &&
      !canAccessTab(currentRole, activeTab)
    ) {
      setActiveTab('dashboard');
    }
  }, [cloudAuthState, currentRole, activeTab]);

  // Role-gated bounded real-time Cloud Firestore listeners
  useEffect(() => {
    if (cloudAuthState !== 'ready' || !firebaseUser || !currentRole) {
      return;
    }

    const perms = getRolePermissions(currentRole);
    const unsubs: (() => void)[] = [];

    if (currentRole === 'owner' || currentRole === 'manager') {
      unsubs.push(
        subscribePropertyCollection(
          DEFAULT_PROPERTY_ID,
          'members',
          mapMemberDoc,
          setCloudMembers,
          100
        )
      );
    } else {
      setCloudMembers([]);
    }

    if (currentRole === 'owner') {
      unsubs.push(
        subscribePropertyCollection(
          DEFAULT_PROPERTY_ID,
          'invites',
          mapInviteDoc,
          setCloudInvites,
          100
        )
      );
    } else {
      setCloudInvites([]);
    }

    if (propertySeeded) {
      unsubs.push(
        subscribePropertyCollection(
          DEFAULT_PROPERTY_ID,
          'rooms',
          mapRoomDoc,
          setRooms,
          100
        ),
        subscribePropertyCollection(
          DEFAULT_PROPERTY_ID,
          'bookings',
          mapBookingDoc,
          setBookings,
          100
        ),
        subscribePropertyCollection(
          DEFAULT_PROPERTY_ID,
          'upsellServices',
          mapUpsellServiceDoc,
          setUpsellServices,
          100
        ),
        subscribePropertyCollection(
          DEFAULT_PROPERTY_ID,
          'upsellOrders',
          mapUpsellOrderDoc,
          setUpsellOrders,
          100
        )
      );

      if (perms.canReadGuestsPii) {
        unsubs.push(
          subscribePropertyCollection(
            DEFAULT_PROPERTY_ID,
            'guests',
            mapGuestDoc,
            setGuests,
            100
          ),
          subscribePropertyCollection(
            DEFAULT_PROPERTY_ID,
            'documents',
            mapDocumentDoc,
            setDocuments,
            100
          )
        );
      } else {
        // Enforce client-side PII isolation matching Firestore rules for Housekeeping
        setGuests([]);
        setDocuments([]);
      }

      if (perms.canToggleTasks) {
        unsubs.push(
          subscribePropertyCollection(
            DEFAULT_PROPERTY_ID,
            'maintenanceTickets',
            mapMaintenanceDoc,
            setMaintenanceTickets,
            100
          ),
          subscribePropertyCollection(
            DEFAULT_PROPERTY_ID,
            'automatedTasks',
            mapTaskDoc,
            setAutomatedTasks,
            100
          )
        );
      }
    }

    return () => {
      unsubs.forEach((unsub) => unsub());
    };
  }, [cloudAuthState, firebaseUser?.uid, currentRole, propertySeeded]);

  const handleSignInGoogle = async () => {
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      notify('Accesso Google completato');
    } catch (error) {
      const code = (error as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user') {
        notify('Accesso Google annullato');
      } else {
        console.error('Google Sign-In error:', error);
        notify('Impossibile completare l’accesso Google. Riprova.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      notify('Disconnesso dal database cloud');
    } catch (error) {
      console.error('Sign out error:', error);
      notify('Errore durante la disconnessione');
    }
  };

  const handleRetryBootstrap = async () => {
    if (!firebaseUser) return;
    setCloudAuthState('loading');
    try {
      const result = await bootstrapUserAndMembership(
        firebaseUser,
        propertyLocationRef.current
      );
      if (result.authorized && result.role) {
        setCurrentRole(result.role);
        setPropertySeeded(result.propertySeeded);
        if (result.propertyLocation) {
          setPropertyLocation(result.propertyLocation);
        }
        setCloudAuthState('ready');
        notify(`Accesso abilitato con ruolo ${ROLE_META[result.role].label}`);
      } else {
        setCloudAuthState('unauthorized');
        notify(`Nessun invito attivo trovato per ${firebaseUser.email}`);
      }
    } catch (error) {
      console.error('Retry bootstrap error:', error);
      setCloudAuthState('unauthorized');
      notify('Verifica invito non riuscita');
    }
  };

  const handleSeedCloudData = async () => {
    if (seedingCloud || propertySeeded) return;
    if (!requireRolePermission(Boolean(currentPermissions?.canManageTeam), 'inizializzare il database cloud')) {
      return;
    }
    setSeedingCloud(true);
    try {
      await seedInitialPropertyDataToCloud(DEFAULT_PROPERTY_ID, {
        rooms,
        guests,
        bookings,
        maintenanceTickets,
        automatedTasks,
        upsellServices,
        upsellOrders,
        documents,
      });
      setPropertySeeded(true);
      notify('Dati iniziali caricati su Cloud Firestore! Sincronizzazione multi-dispositivo attiva.');
    } catch (error) {
      console.error('Cloud seed failed:', error);
      notify('Errore nel caricamento iniziale su Cloud Firestore');
    } finally {
      setSeedingCloud(false);
    }
  };

  const handleInviteMember = async (
    email: string,
    displayName: string,
    role: Exclude<StaffRole, 'owner'>
  ) => {
    if (!firebaseUser || !requireRolePermission(Boolean(currentPermissions?.canManageTeam), 'invitare collaboratori')) {
      return;
    }
    try {
      await inviteStaffMemberCloud(
        DEFAULT_PROPERTY_ID,
        email,
        displayName,
        role,
        firebaseUser.uid
      );
      notify(`Invito creato per ${email} (${ROLE_META[role].shortLabel})`);
    } catch (error) {
      console.error('Invite member failed:', error);
      notify('Errore nella creazione dell’invito');
    }
  };

  const handleUpdateMember = async (
    memberUid: string,
    updates: { role?: StaffRole; status?: MemberStatus }
  ) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageTeam), 'modificare i ruoli del team')) {
      return;
    }
    try {
      await updateMemberRoleOrStatusCloud(DEFAULT_PROPERTY_ID, memberUid, updates);
      notify('Permessi del collaboratore aggiornati su Firestore');
    } catch (error) {
      console.error('Update member failed:', error);
      notify('Errore nell’aggiornamento del collaboratore');
    }
  };

  const handleRemoveMember = async (memberUid: string) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageTeam), 'rimuovere collaboratori')) {
      return;
    }
    try {
      await removeMemberCloud(DEFAULT_PROPERTY_ID, memberUid);
      notify('Collaboratore rimosso dalla struttura');
    } catch (error) {
      console.error('Remove member failed:', error);
      notify('Errore nella rimozione del collaboratore');
    }
  };

  const handleRevokeInvite = async (email: string) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageTeam), 'revocare inviti')) {
      return;
    }
    try {
      await revokeInviteCloud(DEFAULT_PROPERTY_ID, email);
      notify(`Invito per ${email} rimosso`);
    } catch (error) {
      console.error('Revoke invite failed:', error);
      notify('Errore nella rimozione dell’invito');
    }
  };

  const handleUpdatePropertyLocation = (next: PropertyLocationConfig) => {
    setPropertyLocation(next);
    if (isCloudSyncActive && currentPermissions?.canManageTeam) {
      syncCloudWrite(updatePropertyLocationCloud(DEFAULT_PROPERTY_ID, next));
    }
  };

  const dispatchPushNotification = (
    title: string,
    message: string,
    category: NotificationCategory,
    targetTab?: string
  ) => {
    const timeLabel = new Date().toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const entry: AppNotification = {
      id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      message,
      category,
      timestamp: `Oggi, ${timeLabel}`,
      read: false,
      targetTab,
    };
    setNotifications((prev) => [entry, ...prev]);

    if (
      pushSettings.browserEnabled &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      window.Notification.permission === 'granted'
    ) {
      try {
        new window.Notification(title, { body: message });
      } catch {
        // Ignore browser notification errors in restricted iframe sandboxes
      }
    }
  };

  const handleRequestBrowserPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserPermission('unsupported');
      notify('Notifiche browser non supportate in questo contesto');
      return;
    }
    try {
      const result = await window.Notification.requestPermission();
      setBrowserPermission(result);
      if (result === 'granted') {
        setPushSettings((prev) => ({ ...prev, browserEnabled: true }));
        notify('Notifiche Push browser attivate');
      } else {
        notify('Permesso push negato dal browser; attive notifiche in-app');
      }
    } catch {
      notify('Notifiche browser limitate nel sandbox; attive notifiche in-app');
    }
  };

  const handleSendTestPush = () => {
    dispatchPushNotification(
      'Notifica Push di Test — B&B Manager Pro',
      'Il sistema di avvisi in tempo reale è attivo per prenotazioni, QR check-in e manutenzioni.',
      'checkin',
      'notifications'
    );
    notify('Notifica push di test inviata');
  };

  const handleUpdateRoomStatus = (roomId: string, status: RoomStatus) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canUpdateRoomStatus), 'aggiornare lo stato camera')) {
      return;
    }
    setRooms((prev) =>
      prev.map((r) => (r.id === roomId ? { ...r, status } : r))
    );
    if (isCloudSyncActive) {
      syncCloudWrite(updateRoomStatusCloud(DEFAULT_PROPERTY_ID, roomId, status));
    }
    const roomName = rooms.find((r) => r.id === roomId)?.name ?? roomId;
    notify(`Stato di ${roomName} aggiornato`);
  };

  const handleAddGuest = (guestData: Omit<Guest, 'id'>) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageGuests), 'registrare nuovi ospiti')) {
      return;
    }
    const newGuest: Guest = {
      ...guestData,
      id: `g-${Date.now()}`,
    };
    setGuests((prev) => [newGuest, ...prev]);
    setNbGuestId(newGuest.id);
    if (isCloudSyncActive) {
      syncCloudWrite(createGuestCloud(DEFAULT_PROPERTY_ID, newGuest));
    }
    notify(`${newGuest.firstName} ${newGuest.lastName} registrato`);
  };

  const nowLabel = () =>
    `Oggi, ${new Date().toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;

  const triggerAutomationByType = (
    trigger: AutomationRule['trigger'],
    taskPayload: Omit<AutomatedTask, 'id' | 'ruleId' | 'status' | 'createdAt'>
  ) => {
    const activeRule = automationRules.find(
      (r) => r.trigger === trigger && r.enabled
    );
    if (!activeRule) return false;

    const timestamp = nowLabel();
    const newTask: AutomatedTask = {
      ...taskPayload,
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      ruleId: activeRule.id,
      status: 'pending',
      createdAt: timestamp,
    };
    setAutomatedTasks((prev) => [newTask, ...prev]);
    setAutomationRules((prev) =>
      prev.map((r) =>
        r.id === activeRule.id
          ? { ...r, runsCount: r.runsCount + 1, lastRunAt: timestamp }
          : r
      )
    );
    if (isCloudSyncActive && (!currentPermissions || currentPermissions.canManageBookings)) {
      syncCloudWrite(createAutomatedTaskCloud(DEFAULT_PROPERTY_ID, newTask));
    }
    return true;
  };

  const handleUpdateBooking = (updated: Booking) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageBookings), 'modificare prenotazioni')) {
      return;
    }
    const previous = bookings.find((b) => b.id === updated.id);
    setBookings((prev) =>
      prev.map((b) => (b.id === updated.id ? updated : b))
    );
    if (isCloudSyncActive) {
      syncCloudWrite(updateBookingCloud(DEFAULT_PROPERTY_ID, updated));
    }
    const guestObj = guests.find((guest) => guest.id === updated.guestId);
    const roomObj = rooms.find((room) => room.id === updated.roomId);
    const roomLabel = roomObj ? `${roomObj.id} · ${roomObj.name}` : updated.roomId;

    if (
      updated.status === 'checked-in' &&
      previous?.status !== 'checked-in' &&
      pushSettings.onCheckInEvent
    ) {
      dispatchPushNotification(
        `Check-in registrato — Camera ${updated.roomId}`,
        `${guestObj ? `${guestObj.firstName} ${guestObj.lastName}` : 'Ospite'} ha effettuato il check-in.`,
        'checkin',
        'bookings'
      );
    }

    if (updated.status === 'checked-out' && previous?.status !== 'checked-out') {
      const triggered = triggerAutomationByType('on-checkout', {
        title: `Pulizia e riassetto post check-out (${guestObj ? `${guestObj.firstName} ${guestObj.lastName}` : 'Ospite'})`,
        targetLabel: roomLabel,
        roomId: updated.roomId,
        category: 'cleaning',
        dueAt: 'Oggi entro le 14:30',
      });
      if (triggered) {
        setRooms((prev) =>
          prev.map((r) =>
            r.id === updated.roomId ? { ...r, status: 'cleaning' } : r
          )
        );
        if (isCloudSyncActive) {
          syncCloudWrite(
            updateRoomStatusCloud(DEFAULT_PROPERTY_ID, updated.roomId, 'cleaning')
          );
        }
        dispatchPushNotification(
          `Automazione Check-out — ${roomLabel}`,
          'Task di pulizia assegnato e stato camera impostato in preparazione.',
          'checkin',
          'automation'
        );
      }

      // Sync Housekeeping queue + Domotics Eco Standby on Check-out
      setHousekeepingStates((prev) =>
        prev.map((h) =>
          h.roomId === updated.roomId
            ? {
                ...h,
                stage: 'dirty',
                priority: 'urgent',
                timerRunning: false,
                elapsedSeconds: 0,
                checklist: h.checklist.map((c) => ({ ...c, completed: false })),
              }
            : h
        )
      );
      if (energyRules.autoEcoOnCheckout) {
        setDomoticsStates((prev) =>
          prev.map((d) => {
            if (d.roomId !== updated.roomId) return d;
            const next: RoomDomoticsState = {
              ...d,
              hvacPower: false,
              hvacMode: 'eco',
              lightsOn: false,
              lightBrightnessPct: 0,
              lightingScene: 'off',
              presenceDetected: false,
              ecoModeActive: true,
              lastUpdatedAt: nowLabel(),
            };
            return { ...next, currentPowerWatts: calculateRoomPowerWatts(next) };
          })
        );
      }
    }

    notify('Prenotazione aggiornata');
  };

  const calculateNights = (start: string, end: string): number => {
    const s = new Date(start).getTime();
    const e = new Date(end).getTime();
    if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return 1;
    return Math.max(1, Math.round((e - s) / (1000 * 60 * 60 * 24)));
  };

  const selectedRoomForModal = rooms.find((r) => r.id === nbRoomId) ?? rooms[0];
  const calculatedNights = calculateNights(nbCheckIn, nbCheckOut);
  const estimatedBookingTotal =
    calculatedNights * (selectedRoomForModal?.price ?? 80);

  const handleCreateBooking = (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireRolePermission(Boolean(currentPermissions?.canManageBookings), 'creare prenotazioni')) {
      return;
    }
    if (!nbGuestId || !nbRoomId) return;
    const created: Booking = {
      id: `b-${Date.now()}`,
      guestId: nbGuestId,
      roomId: nbRoomId,
      checkIn: nbCheckIn,
      checkOut: nbCheckOut,
      guestsCount: nbGuestsCount,
      totalPrice: estimatedBookingTotal,
      status: 'confirmed',
    };
    setBookings((prev) => [created, ...prev]);
    if (isCloudSyncActive) {
      syncCloudWrite(createBookingCloud(DEFAULT_PROPERTY_ID, created));
    }
    setNewBookingOpen(false);
    setActiveTab('bookings');

    const g = guests.find((guest) => guest.id === nbGuestId);
    const r = rooms.find((room) => room.id === nbRoomId);
    const guestLabel = g ? `${g.firstName} ${g.lastName}` : 'Ospite';
    const roomLabel = r ? `${r.id} · ${r.name}` : nbRoomId;

    triggerAutomationByType('on-booking-confirmed', {
      title: `Invio email benvenuto AI a ${guestLabel}`,
      targetLabel: `${roomLabel} · ${nbCheckIn}`,
      roomId: nbRoomId,
      category: 'communication',
      dueAt: 'Entro 2 ore',
    });

    if (pushSettings.onNewBooking) {
      dispatchPushNotification(
        `Nuova prenotazione — ${r ? r.name : nbRoomId}`,
        `${guestLabel} · ${nbCheckIn} → ${nbCheckOut} (€ ${estimatedBookingTotal})`,
        'booking',
        'bookings'
      );
    }
    notify('Nuova prenotazione confermata');
  };

  const handleWriteEmailForGuest = (guestId: string) => {
    setAiGuestId(guestId);
    setActiveTab('ai-assistant');
  };

  const openNewBookingModal = (prefill?: {
    roomId?: string;
    checkIn?: string;
    checkOut?: string;
  }) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageBookings), 'creare prenotazioni')) {
      return;
    }
    if (prefill?.roomId) {
      setNbRoomId(prefill.roomId);
    }
    if (prefill?.checkIn) {
      setNbCheckIn(prefill.checkIn);
      if (prefill.checkOut) {
        setNbCheckOut(prefill.checkOut);
      } else {
        const [y, m, d] = prefill.checkIn.split('-').map(Number);
        const next = new Date(y, m - 1, d + 2);
        const outStr = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
        setNbCheckOut(outStr);
      }
    }
    setNewBookingOpen(true);
  };

  const handleApplyRoomPrices = (updates: { roomId: string; price: number }[]) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageRooms), 'aggiornare le tariffe camere')) {
      return;
    }
    const updateMap = new Map(updates.map((u) => [u.roomId, u.price]));
    setRooms((prev) =>
      prev.map((room) =>
        updateMap.has(room.id)
          ? { ...room, price: updateMap.get(room.id)! }
          : room
      )
    );
    if (isCloudSyncActive) {
      syncCloudWrite(updateRoomPricesCloud(DEFAULT_PROPERTY_ID, updates));
    }
    if (updates.length === 1) {
      const roomName = rooms.find((r) => r.id === updates[0].roomId)?.name ?? updates[0].roomId;
      notify(`Tariffa di ${roomName} aggiornata a € ${updates[0].price}/notte`);
    } else {
      notify(`Applicate tariffe smart su ${updates.length} camere`);
    }
  };

  const handleAddMaintenanceTicket = (
    ticketData: Omit<MaintenanceTicket, 'id' | 'reportedAt'>,
    markRoomMaintenance: boolean
  ) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageMaintenance), 'aprire segnalazioni di manutenzione')) {
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const created: MaintenanceTicket = {
      ...ticketData,
      id: `m-${Date.now()}`,
      reportedAt: today,
    };
    setMaintenanceTickets((prev) => [created, ...prev]);
    if (isCloudSyncActive) {
      syncCloudWrite(
        upsertMaintenanceTicketCloud(DEFAULT_PROPERTY_ID, created, false)
      );
    }
    if (markRoomMaintenance && ticketData.roomId !== 'common') {
      setRooms((prev) =>
        prev.map((r) =>
          r.id === ticketData.roomId ? { ...r, status: 'maintenance' } : r
        )
      );
      if (isCloudSyncActive) {
        syncCloudWrite(
          updateRoomStatusCloud(DEFAULT_PROPERTY_ID, ticketData.roomId, 'maintenance')
        );
      }
    }
    if (
      pushSettings.onUrgentMaintenance &&
      (ticketData.priority === 'urgent' || ticketData.priority === 'high')
    ) {
      dispatchPushNotification(
        `Manutenzione ${ticketData.priority === 'urgent' ? 'urgente' : 'prioritaria'}`,
        `${ticketData.title} (Camera/Area: ${ticketData.roomId === 'common' ? 'Aree Comuni' : ticketData.roomId})`,
        'maintenance',
        'maintenance'
      );
    }
    notify('Segnalazione di manutenzione registrata');
  };

  const handleUpdateMaintenanceTicket = (updated: MaintenanceTicket) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageMaintenance), 'aggiornare interventi di manutenzione')) {
      return;
    }
    setMaintenanceTickets((prev) =>
      prev.map((t) => (t.id === updated.id ? updated : t))
    );
    if (isCloudSyncActive) {
      syncCloudWrite(
        upsertMaintenanceTicketCloud(DEFAULT_PROPERTY_ID, updated, true)
      );
    }
    notify(`Intervento "${updated.title}" aggiornato`);
  };

  const handleDeleteMaintenanceTicket = (ticketId: string) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageRooms), 'eliminare segnalazioni di manutenzione')) {
      return;
    }
    setMaintenanceTickets((prev) => prev.filter((t) => t.id !== ticketId));
    if (isCloudSyncActive) {
      syncCloudWrite(deleteMaintenanceTicketCloud(DEFAULT_PROPERTY_ID, ticketId));
    }
    notify('Segnalazione rimossa dal registro');
  };

  // Sentiment handlers
  const handleAddReview = (review: GuestReview) => {
    setReviews((prev) => [review, ...prev]);
    if (review.sentiment === 'negative' || review.score < 45) {
      const roomObj = rooms.find((r) => r.id === review.roomId);
      const roomLabel = roomObj ? `${roomObj.id} · ${roomObj.name}` : review.roomId;
      const triggered = triggerAutomationByType('on-negative-review', {
        title: `Escalation feedback critico di ${review.guestName} (${review.score}/100)`,
        targetLabel: roomLabel,
        roomId: review.roomId,
        category: 'maintenance',
        dueAt: 'Oggi (Prioritario)',
      });
      if (triggered) {
        dispatchPushNotification(
          `Sentiment critico rilevato — ${roomLabel}`,
          `${review.guestName} (${review.score}/100): ${review.summary}`,
          'maintenance',
          'sentiment'
        );
      }
    }
  };

  const handleMarkReviewReplied = (reviewId: string) => {
    setReviews((prev) =>
      prev.map((r) => (r.id === reviewId ? { ...r, replied: true } : r))
    );
    notify('Risposta segnata come inviata');
  };

  const handleCreateMaintenanceFromReview = (review: GuestReview) => {
    if (review.maintenanceTicketCreated) return;
    handleAddMaintenanceTicket(
      {
        roomId: review.roomId,
        title: review.suggestedAction || `Verifica segnalazione da recensione (${review.guestName})`,
        category: 'furniture',
        priority: review.sentiment === 'negative' ? 'high' : 'medium',
        status: 'open',
        assignedTo: 'Manutentore interno',
        estimatedCost: 65,
        notes: `Generato da analisi sentiment (${review.score}/100): "${review.text}"`,
      },
      false
    );
    setReviews((prev) =>
      prev.map((r) =>
        r.id === review.id ? { ...r, maintenanceTicketCreated: true } : r
      )
    );
  };

  // Task Automation handlers
  const handleToggleRule = (ruleId: string) => {
    setAutomationRules((prev) =>
      prev.map((r) => (r.id === ruleId ? { ...r, enabled: !r.enabled } : r))
    );
    const target = automationRules.find((r) => r.id === ruleId);
    if (target) {
      notify(`Regola "${target.name}" ${target.enabled ? 'disattivata' : 'attivata'}`);
    }
  };

  const handleRunRuleNow = (ruleId: string) => {
    const rule = automationRules.find((r) => r.id === ruleId);
    if (!rule) return;

    const timestamp = nowLabel();
    let taskTitle = rule.actionSummary;
    let targetLabel = 'Struttura';
    let roomId: string | undefined;

    if (rule.trigger === 'on-checkout') {
      const cleaningRoom = rooms.find((r) => r.status === 'cleaning') ?? rooms[0];
      roomId = cleaningRoom?.id;
      targetLabel = cleaningRoom ? `${cleaningRoom.id} · ${cleaningRoom.name}` : 'Camere';
      taskTitle = `Pulizia straordinaria e controllo dotazioni — ${targetLabel}`;
    } else if (rule.trigger === 'on-booking-confirmed') {
      const booking = bookings.find((b) => b.status === 'confirmed') ?? bookings[0];
      const g = guests.find((guest) => guest.id === booking?.guestId);
      const r = rooms.find((room) => room.id === booking?.roomId);
      roomId = r?.id;
      targetLabel = r ? `${r.id} · ${r.name}` : 'Prenotazioni';
      taskTitle = `Invio email di benvenuto a ${g ? `${g.firstName} ${g.lastName}` : 'prossimo ospite'}`;
    } else if (rule.trigger === 'before-arrival-24h') {
      const booking = bookings.find((b) => b.status === 'confirmed') ?? bookings[0];
      const g = guests.find((guest) => guest.id === booking?.guestId);
      roomId = booking?.roomId;
      targetLabel = booking ? `Prenotazione ${booking.id} · ${booking.checkIn}` : 'Arrivi';
      taskTitle = `Genera pass QR e invia codici accesso a ${g ? `${g.firstName} ${g.lastName}` : 'ospite'}`;
    } else if (rule.trigger === 'on-negative-review') {
      const critical = reviews.find((rev) => rev.sentiment === 'negative' && !rev.replied) ?? reviews[0];
      const r = rooms.find((room) => room.id === critical?.roomId);
      roomId = critical?.roomId;
      targetLabel = r ? `${r.id} · ${r.name}` : 'Qualità Ospiti';
      taskTitle = critical
        ? `Gestione prioritaria feedback di ${critical.guestName} (${critical.score}/100)`
        : 'Verifica recensioni recenti';
    } else if (rule.trigger === 'on-low-battery') {
      const lowLock =
        INITIAL_ROOM_LOCKS.find((l) => l.batteryLevel < 40) ?? INITIAL_ROOM_LOCKS[0];
      const r = rooms.find((room) => room.id === lowLock?.roomId);
      roomId = lowLock?.roomId;
      targetLabel = r ? `${r.id} · ${r.name}` : 'Serrature Smart';
      taskTitle = `Sostituzione batterie serratura ${lowLock.lockModel} (${lowLock.batteryLevel}%)`;
    }

    const newTask: AutomatedTask = {
      id: `task-${Date.now()}`,
      ruleId: rule.id,
      title: taskTitle,
      targetLabel,
      roomId,
      category: rule.category,
      status: 'pending',
      createdAt: timestamp,
      dueAt: 'Oggi entro le 18:00',
    };

    setAutomatedTasks((prev) => [newTask, ...prev]);
    if (isCloudSyncActive && (!currentPermissions || currentPermissions.canManageBookings)) {
      syncCloudWrite(createAutomatedTaskCloud(DEFAULT_PROPERTY_ID, newTask));
    }
    setAutomationRules((prev) =>
      prev.map((r) =>
        r.id === rule.id
          ? { ...r, runsCount: r.runsCount + 1, lastRunAt: timestamp }
          : r
      )
    );
    notify(`Regola "${rule.name}" eseguita · nuovo task aggiunto`);
  };

  const handleAddRule = (
    ruleData: Omit<AutomationRule, 'id' | 'runsCount' | 'lastRunAt'>
  ) => {
    const newRule: AutomationRule = {
      ...ruleData,
      id: `rule-custom-${Date.now()}`,
      runsCount: 0,
    };
    setAutomationRules((prev) => [newRule, ...prev]);
    notify(`Nuova regola "${newRule.name}" creata`);
  };

  const handleDeleteRule = (ruleId: string) => {
    setAutomationRules((prev) => prev.filter((r) => r.id !== ruleId));
    notify('Regola personalizzata rimossa');
  };

  const handleToggleTaskStatus = (taskId: string) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canToggleTasks), 'aggiornare i task operativi')) {
      return;
    }
    const target = automatedTasks.find((t) => t.id === taskId);
    if (!target) return;
    const nextStatus: AutomatedTask['status'] =
      target.status === 'pending' ? 'completed' : 'pending';

    setAutomatedTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, status: nextStatus } : t))
    );
    if (isCloudSyncActive) {
      syncCloudWrite(
        updateAutomatedTaskStatusCloud(DEFAULT_PROPERTY_ID, taskId, nextStatus)
      );
    }

    if (nextStatus === 'completed' && target.category === 'cleaning' && target.roomId) {
      const linkedRoom = rooms.find((r) => r.id === target.roomId);
      if (linkedRoom && linkedRoom.status === 'cleaning') {
        setRooms((prev) =>
          prev.map((r) =>
            r.id === linkedRoom.id ? { ...r, status: 'available' } : r
          )
        );
        if (isCloudSyncActive) {
          syncCloudWrite(
            updateRoomStatusCloud(DEFAULT_PROPERTY_ID, linkedRoom.id, 'available')
          );
        }
        notify(`Pulizia completata · ${linkedRoom.name} ora disponibile`);
        return;
      }
    }

    notify(
      nextStatus === 'completed'
        ? 'Task completato'
        : 'Task riportato in lavorazione'
    );
  };

  const handleDeleteTask = (taskId: string) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageRooms), 'eliminare task')) {
      return;
    }
    setAutomatedTasks((prev) => prev.filter((t) => t.id !== taskId));
    if (isCloudSyncActive) {
      syncCloudWrite(deleteAutomatedTaskCloud(DEFAULT_PROPERTY_ID, taskId));
    }
    notify('Task rimosso dalla coda');
  };

  const handleClearCompletedTasks = () => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageRooms), 'archiviare task completati')) {
      return;
    }
    const completedIds = automatedTasks
      .filter((t) => t.status === 'completed')
      .map((t) => t.id);
    setAutomatedTasks((prev) => prev.filter((t) => t.status !== 'completed'));
    if (isCloudSyncActive) {
      completedIds.forEach((id) =>
        syncCloudWrite(deleteAutomatedTaskCloud(DEFAULT_PROPERTY_ID, id))
      );
    }
    notify('Task completati archiviati');
  };

  const handleAddDocument = (docData: Omit<PropertyDocument, 'id'>) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageDocuments), 'archiviare documenti')) {
      return;
    }
    const created: PropertyDocument = {
      ...docData,
      id: `doc-${Date.now()}`,
    };
    setDocuments((prev) => [created, ...prev]);
    if (isCloudSyncActive) {
      syncCloudWrite(upsertDocumentCloud(DEFAULT_PROPERTY_ID, created, false));
    }
    notify(`Documento "${created.title}" archiviato`);
  };

  const handleUpdateDocument = (updated: PropertyDocument) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageDocuments), 'aggiornare documenti')) {
      return;
    }
    setDocuments((prev) =>
      prev.map((d) => (d.id === updated.id ? updated : d))
    );
    if (isCloudSyncActive) {
      syncCloudWrite(upsertDocumentCloud(DEFAULT_PROPERTY_ID, updated, true));
    }
    notify(`Documento "${updated.referenceCode}" aggiornato`);
  };

  const handleDeleteDocument = (docId: string) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageRooms), 'eliminare documenti')) {
      return;
    }
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
    if (isCloudSyncActive) {
      syncCloudWrite(deleteDocumentCloud(DEFAULT_PROPERTY_ID, docId));
    }
    notify('Documento rimosso dall\'archivio');
  };

  // Guest Portal & Upselling handlers
  const handleEnterStandalonePortal = (bookingId: string) => {
    setStandalonePortalBookingId(bookingId);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('portal', bookingId);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history errors in restricted sandboxes
    }
  };

  const handleExitStandalonePortal = () => {
    setStandalonePortalBookingId(null);
    setActiveTab('guest-portal');
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('portal');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history errors in restricted sandboxes
    }
  };

  const handleAddUpsellService = (service: Omit<UpsellServiceItem, 'id'>) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageUpsellCatalog), 'aggiungere servizi extra al catalogo')) {
      return;
    }
    const created: UpsellServiceItem = {
      ...service,
      id: `up-${Date.now()}`,
    };
    setUpsellServices((prev) => [created, ...prev]);
    if (isCloudSyncActive) {
      syncCloudWrite(createUpsellServiceCloud(DEFAULT_PROPERTY_ID, created));
    }
    notify(`Servizio extra "${created.title}" aggiunto al catalogo`);
  };

  const handleToggleUpsellService = (serviceId: string) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageUpsellCatalog), 'modificare il catalogo servizi extra')) {
      return;
    }
    const target = upsellServices.find((s) => s.id === serviceId);
    if (!target) return;
    const nextActive = !target.active;
    setUpsellServices((prev) =>
      prev.map((s) => (s.id === serviceId ? { ...s, active: nextActive } : s))
    );
    if (isCloudSyncActive) {
      syncCloudWrite(
        toggleUpsellServiceCloud(DEFAULT_PROPERTY_ID, serviceId, nextActive)
      );
    }
    notify(
      `"${target.title}" ${target.active ? 'sospeso' : 'attivato'} nel Portale Ospite`
    );
  };

  const handleCreateUpsellOrder = (
    orderData: Omit<UpsellOrder, 'id' | 'createdAt' | 'status'>
  ) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageBookings), 'creare ordini extra')) {
      return;
    }
    const created: UpsellOrder = {
      ...orderData,
      id: `uo-${Date.now()}`,
      status: 'pending',
      createdAt: nowLabel(),
    };
    setUpsellOrders((prev) => [created, ...prev]);
    if (isCloudSyncActive) {
      syncCloudWrite(createUpsellOrderCloud(DEFAULT_PROPERTY_ID, created));
    }
    const g = guests.find((item) => item.id === created.guestId);
    const guestLabel = g ? `${g.firstName} ${g.lastName}` : 'Ospite';
    dispatchPushNotification(
      `Nuova richiesta Upselling — Camera ${created.roomId}`,
      `${guestLabel} ha richiesto ${created.quantity}× ${created.serviceTitle} (€ ${created.totalEur}).`,
      'booking',
      'guest-portal'
    );
    notify(`Richiesta "${created.serviceTitle}" inviata alla struttura`);
  };

  const handleUpdateUpsellOrderStatus = (
    orderId: string,
    status: UpsellOrderStatus
  ) => {
    if (!requireRolePermission(Boolean(currentPermissions?.canManageUpsellOrders), 'gestire gli ordini extra')) {
      return;
    }
    const target = upsellOrders.find((o) => o.id === orderId);
    if (!target) return;
    if (
      currentRole === 'housekeeping' &&
      !(target.status === 'confirmed' && status === 'delivered')
    ) {
      notify('Il ruolo Housekeeping può solo segnare come consegnati gli ordini confermati');
      return;
    }
    setUpsellOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status } : o))
    );
    if (isCloudSyncActive) {
      syncCloudWrite(
        updateUpsellOrderStatusCloud(DEFAULT_PROPERTY_ID, orderId, status)
      );
    }

    if (status === 'confirmed' && target.status !== 'confirmed') {
      const g = guests.find((item) => item.id === target.guestId);
      const r = rooms.find((item) => item.id === target.roomId);
      const guestLabel = g ? `${g.firstName} ${g.lastName}` : 'Ospite';
      const roomLabel = r ? `${r.id} · ${r.name}` : target.roomId;
      const newTask: AutomatedTask = {
        id: `task-upsell-${Date.now()}`,
        ruleId: 'upsell-auto',
        title: `Preparazione Extra: ${target.quantity}× ${target.serviceTitle} (${guestLabel})`,
        targetLabel: `${roomLabel} · ${target.preferredTimeOrNote}`,
        roomId: target.roomId,
        category: 'communication',
        status: 'pending',
        createdAt: nowLabel(),
        dueAt: 'Prima dell’erogazione richiesta',
      };
      setAutomatedTasks((prev) => [newTask, ...prev]);
      if (isCloudSyncActive && (!currentPermissions || currentPermissions.canManageBookings)) {
        syncCloudWrite(createAutomatedTaskCloud(DEFAULT_PROPERTY_ID, newTask));
      }
      notify(`Ordine extra confermato (€ ${target.totalEur}) · task creato per lo staff`);
      return;
    }

    if (status === 'delivered') {
      notify(`Servizio "${target.serviceTitle}" segnato come consegnato`);
      return;
    }

    notify(`Ordine "${target.serviceTitle}" aggiornato`);
  };

  const handleSaveGuestPortalSubmission = (submission: GuestPortalSubmission) => {
    setGuestPortalSubmissions((prev) => ({
      ...prev,
      [submission.bookingId]: submission,
    }));
    const booking = bookings.find((b) => b.id === submission.bookingId);
    dispatchPushNotification(
      `Self Check-in completato — Camera ${booking?.roomId ?? ''}`,
      `${submission.ocrData.firstName} ${submission.ocrData.lastName} · documento ${submission.ocrData.documentNumber} archiviato (arrivo ${submission.estimatedArrivalTime}).`,
      'checkin',
      'guest-portal'
    );
    notify('Self Check-in completato! Codici di accesso Smart sbloccati');
  };

  const handleCreateConciergeTask = (
    taskPayload: Omit<AutomatedTask, 'id' | 'ruleId' | 'status' | 'createdAt'>
  ) => {
    const newTask: AutomatedTask = {
      ...taskPayload,
      id: `task-concierge-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      ruleId: 'concierge-live-ai',
      status: 'pending',
      createdAt: nowLabel(),
    };
    setAutomatedTasks((prev) => [newTask, ...prev]);
    if (isCloudSyncActive && (!currentPermissions || currentPermissions.canManageBookings)) {
      syncCloudWrite(createAutomatedTaskCloud(DEFAULT_PROPERTY_ID, newTask));
    }
    dispatchPushNotification(
      `Richiesta Concierge AI — ${newTask.targetLabel}`,
      newTask.title,
      'checkin',
      'automation'
    );
  };

  const handleImportExternalBooking = (event: ExternalICalEvent) => {
    if (
      !requireRolePermission(
        Boolean(currentPermissions?.canManageBookings),
        'importare prenotazioni OTA nel PMS'
      )
    ) {
      return;
    }
    const cleanGuestTitle = event.summary
      .replace(/^(Booking\.com|Airbnb|Vrbo|Expedia)\s*[—–-]\s*/i, '')
      .replace(/\(.*?\)/g, '')
      .trim();
    const nameParts = cleanGuestTitle.split(/\s+/).filter(Boolean);
    const firstName = nameParts[0] || OTA_PROVIDER_META[event.provider].shortLabel;
    const lastName = nameParts.slice(1).join(' ') || 'Ospite OTA';

    const newGuest: Guest = {
      id: `g-ota-${Date.now()}`,
      firstName,
      lastName,
      email: `${firstName.toLowerCase().replace(/[^a-z0-9]/g, '')}.${event.provider}@ospite-ota.it`,
      phone: '+39 000 0000000',
      city: OTA_PROVIDER_META[event.provider].label,
      totalStays: 1,
      notes: `Importato da ${OTA_PROVIDER_META[event.provider].label} (UID: ${event.uid})`,
    };

    const room = rooms.find((r) => r.id === event.roomId);
    const nights = calculateNights(event.checkIn, event.checkOut);
    const createdBooking: Booking = {
      id: `b-ota-${Date.now()}`,
      roomId: event.roomId,
      guestId: newGuest.id,
      checkIn: event.checkIn,
      checkOut: event.checkOut,
      guestsCount: Math.min(2, room?.maxGuests ?? 2),
      totalPrice: nights * (room?.price ?? 90),
      status: 'confirmed',
    };

    setGuests((prev) => [newGuest, ...prev]);
    setBookings((prev) => [createdBooking, ...prev]);
    setExternalIcalEvents((prev) =>
      prev.map((ev) =>
        ev.id === event.id ? { ...ev, importedAsBookingId: createdBooking.id } : ev
      )
    );
    if (isCloudSyncActive) {
      syncCloudWrite(createGuestCloud(DEFAULT_PROPERTY_ID, newGuest));
      syncCloudWrite(createBookingCloud(DEFAULT_PROPERTY_ID, createdBooking));
    }
    dispatchPushNotification(
      `Prenotazione OTA importata — Camera ${event.roomId}`,
      `${firstName} ${lastName} (${OTA_PROVIDER_META[event.provider].label}) · ${event.checkIn} → ${event.checkOut}`,
      'booking',
      'bookings'
    );
    notify(`Prenotazione ${OTA_PROVIDER_META[event.provider].label} importata nel PMS`);
  };

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return (
          <Dashboard
            rooms={rooms}
            bookings={bookings}
            guests={guests}
            maintenanceTickets={maintenanceTickets}
            reviews={reviews}
            automatedTasks={automatedTasks}
            taxConfig={taxConfig}
            taxRecords={taxRecords}
            loyaltyConfig={loyaltyConfig}
            loyaltyTransactions={loyaltyTransactions}
            propertyName={propertyLocation.name}
            onNavigateTab={setActiveTab}
            onNotify={notify}
          />
        );
      case 'advanced-analytics':
        return (
          <AdvancedAnalyticsDashboard
            rooms={rooms}
            bookings={bookings}
            guests={guests}
            reviews={reviews}
            maintenanceTickets={maintenanceTickets}
            propertyName={propertyLocation.name}
            defaultOtaCommissionPct={aiApiConfig.defaultOtaCommissionPct}
            onNavigateTab={setActiveTab}
            onNotify={notify}
          />
        );
      case 'ai-insights':
        return (
          <AIInsightsDashboard
            rooms={rooms}
            bookings={bookings}
            guests={guests}
            maintenanceTickets={maintenanceTickets}
            reviews={reviews}
            automatedTasks={automatedTasks}
            documents={documents}
            loyaltyConfig={loyaltyConfig}
            loyaltyTransactions={loyaltyTransactions}
            cachedReport={cachedAiInsights}
            onSaveReport={setCachedAiInsights}
            onNavigateTab={setActiveTab}
            onNotify={notify}
          />
        );
      case 'occupancy-forecast':
        return (
          <OccupancyForecastAI
            rooms={rooms}
            bookings={bookings}
            reviews={reviews}
            propertyName={propertyLocation.name}
            propertyAddress={propertyLocation.address}
            cachedReport={cachedOccupancyForecast}
            onSaveReport={setCachedOccupancyForecast}
            onApplyRoomPrice={handleApplyRoomPrices}
            onNavigateTab={setActiveTab}
            onNotify={notify}
          />
        );
      case 'bookings':
        return (
          <BookingList
            bookings={bookings}
            guests={guests}
            rooms={rooms}
            maintenanceTickets={maintenanceTickets}
            propertyName={propertyLocation.name}
            propertyAddress={propertyLocation.address}
            onOpenNewBooking={openNewBookingModal}
            onUpdateBooking={handleUpdateBooking}
            onNotify={notify}
          />
        );
      case 'channel-manager':
        return (
          <ChannelManagerICal
            rooms={rooms}
            bookings={bookings}
            guests={guests}
            propertyName={propertyLocation.name}
            propertyAddress={propertyLocation.address}
            connections={icalConnections}
            onUpdateConnections={setIcalConnections}
            externalEvents={externalIcalEvents}
            onUpdateExternalEvents={setExternalIcalEvents}
            syncLogs={channelSyncLogs}
            onUpdateSyncLogs={setChannelSyncLogs}
            onUpdateBooking={handleUpdateBooking}
            onImportExternalBooking={handleImportExternalBooking}
            onOverbookingDetected={(count, summary) =>
              dispatchPushNotification(
                `Allerta Overbooking (${count})`,
                summary,
                'security',
                'channel-manager'
              )
            }
            onNotify={notify}
          />
        );
      case 'housekeeping-iot':
        return (
          <HousekeepingDomoticsHub
            rooms={rooms}
            bookings={bookings}
            housekeepingStates={housekeepingStates}
            onUpdateHousekeepingStates={setHousekeepingStates}
            linenStock={linenStock}
            onUpdateLinenStock={setLinenStock}
            domoticsStates={domoticsStates}
            onUpdateDomoticsStates={setDomoticsStates}
            energyRules={energyRules}
            onUpdateEnergyRules={setEnergyRules}
            onUpdateRoomStatus={handleUpdateRoomStatus}
            onCreateMaintenanceTicket={handleAddMaintenanceTicket}
            onNotify={notify}
          />
        );
      case 'rooms':
        return (
          <RoomGrid
            rooms={rooms}
            onUpdateRoomStatus={handleUpdateRoomStatus}
            onQuickBookRoom={(roomId) => openNewBookingModal({ roomId })}
          />
        );
      case 'pricing':
        return (
          <SmartPricing
            rooms={rooms}
            onApplyRoomPrices={handleApplyRoomPrices}
            onNotify={notify}
          />
        );
      case 'remote-checkin':
        return (
          <RemoteCheckIn
            rooms={rooms}
            bookings={bookings}
            guests={guests}
            onNotify={notify}
            onQrGenerated={(label) => {
              if (pushSettings.onQrGenerated) {
                dispatchPushNotification(
                  `QR Check-in generato — ${label}`,
                  'Pass digitale pronto per la condivisione o stampa.',
                  'checkin',
                  'remote-checkin'
                );
              }
            }}
          />
        );
      case 'guest-portal':
        return (
          <GuestPortalApp
            rooms={rooms}
            bookings={bookings}
            guests={guests}
            propertyLocation={propertyLocation}
            upsellServices={upsellServices}
            upsellOrders={upsellOrders}
            submissions={guestPortalSubmissions}
            onEnterStandalone={handleEnterStandalonePortal}
            onAddUpsellService={handleAddUpsellService}
            onToggleUpsellService={handleToggleUpsellService}
            onCreateUpsellOrder={handleCreateUpsellOrder}
            onUpdateUpsellOrderStatus={handleUpdateUpsellOrderStatus}
            onSaveSubmission={handleSaveGuestPortalSubmission}
            onArchiveDocument={handleAddDocument}
            onNotify={notify}
          />
        );
      case 'revenue-report':
        return (
          <RevenueReport
            rooms={rooms}
            bookings={bookings}
            guests={guests}
            maintenanceTickets={maintenanceTickets}
            reviews={reviews}
            taxConfig={taxConfig}
            taxRecords={taxRecords}
            loyaltyConfig={loyaltyConfig}
            loyaltyTransactions={loyaltyTransactions}
            propertyName={propertyLocation.name}
            onNotify={notify}
          />
        );
      case 'ai-invoice':
        return (
          <AIInvoiceExporter
            bookings={bookings}
            guests={guests}
            rooms={rooms}
            taxConfig={taxConfig}
            taxRecords={taxRecords}
            propertyAddress={propertyLocation.address}
            propertyName={propertyLocation.name}
            onNotify={notify}
          />
        );
      case 'google-calendar':
        return (
          <GoogleCalendarSync
            bookings={bookings}
            guests={guests}
            rooms={rooms}
            propertyAddress={propertyLocation.address}
            onNotify={notify}
          />
        );
      case 'tourist-tax':
        return (
          <TouristTaxCalculator
            bookings={bookings}
            guests={guests}
            rooms={rooms}
            taxConfig={taxConfig}
            onUpdateTaxConfig={setTaxConfig}
            taxRecords={taxRecords}
            onUpdateTaxRecord={(bookingId, record) =>
              setTaxRecords((prev) => ({ ...prev, [bookingId]: record }))
            }
            onNotify={notify}
          />
        );
      case 'maps':
        return (
          <PropertyMap
            propertyLocation={propertyLocation}
            onUpdatePropertyLocation={handleUpdatePropertyLocation}
            onNotify={notify}
          />
        );
      case 'maintenance':
        return (
          <MaintenanceLog
            tickets={maintenanceTickets}
            rooms={rooms}
            onAddTicket={handleAddMaintenanceTicket}
            onUpdateTicket={handleUpdateMaintenanceTicket}
            onDeleteTicket={handleDeleteMaintenanceTicket}
            onNotify={notify}
          />
        );
      case 'sentiment':
        return (
          <SentimentAnalysis
            reviews={reviews}
            rooms={rooms}
            onAddReview={handleAddReview}
            onMarkReplied={handleMarkReviewReplied}
            onCreateMaintenanceFromReview={handleCreateMaintenanceFromReview}
            onNotify={notify}
          />
        );
      case 'automation':
        return (
          <TaskAutomation
            rules={automationRules}
            tasks={automatedTasks}
            rooms={rooms}
            bookings={bookings}
            reviews={reviews}
            onToggleRule={handleToggleRule}
            onRunRuleNow={handleRunRuleNow}
            onAddRule={handleAddRule}
            onDeleteRule={handleDeleteRule}
            onToggleTaskStatus={handleToggleTaskStatus}
            onDeleteTask={handleDeleteTask}
            onClearCompletedTasks={handleClearCompletedTasks}
          />
        );
      case 'notifications':
        return (
          <PushNotifications
            notifications={notifications}
            settings={pushSettings}
            browserPermission={browserPermission}
            onRequestBrowserPermission={handleRequestBrowserPermission}
            onUpdateSettings={(updated) => {
              setPushSettings(updated);
              notify('Preferenze notifiche aggiornate');
            }}
            onSendTestPush={handleSendTestPush}
            onMarkRead={(id) =>
              setNotifications((prev) =>
                prev.map((n) => (n.id === id ? { ...n, read: true } : n))
              )
            }
            onMarkAllRead={() => {
              setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
              notify('Tutte le notifiche segnate come lette');
            }}
            onClearRead={() => {
              setNotifications((prev) => prev.filter((n) => !n.read));
              notify('Notifiche lette rimosse');
            }}
            onNavigateTab={(tab) => setActiveTab(tab)}
          />
        );
      case 'guests':
        return (
          <GuestDirectory
            guests={guests}
            bookings={bookings}
            loyaltyConfig={loyaltyConfig}
            loyaltyTransactions={loyaltyTransactions}
            onAddGuest={handleAddGuest}
            onWriteEmailForGuest={handleWriteEmailForGuest}
            onOpenLoyaltyTab={() => setActiveTab('loyalty')}
            onNotify={notify}
          />
        );
      case 'documents':
        return (
          <DocumentManager
            documents={documents}
            guests={guests}
            rooms={rooms}
            bookings={bookings}
            onAddDocument={handleAddDocument}
            onUpdateDocument={handleUpdateDocument}
            onDeleteDocument={handleDeleteDocument}
            onNotify={notify}
          />
        );
      case 'loyalty':
        return (
          <LoyaltyProgram
            guests={guests}
            bookings={bookings}
            config={loyaltyConfig}
            onUpdateConfig={setLoyaltyConfig}
            rewards={loyaltyRewards}
            onAddReward={(reward) =>
              setLoyaltyRewards((prev) => [
                ...prev,
                { ...reward, id: `rw-${Date.now()}` },
              ])
            }
            transactions={loyaltyTransactions}
            onAddTransaction={(tx) => {
              const dateStr = new Date().toLocaleDateString('it-IT', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              });
              setLoyaltyTransactions((prev) => [
                {
                  ...tx,
                  id: `lt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  createdAt: dateStr,
                },
                ...prev,
              ]);
            }}
            onWriteEmailForGuest={handleWriteEmailForGuest}
            onNotify={notify}
          />
        );
      case 'ai-assistant':
        return (
          <AIAssistant
            guests={guests}
            bookings={bookings}
            rooms={rooms}
            selectedGuestId={aiGuestId}
            onNotify={notify}
          />
        );
      case 'concierge-inbox':
        return (
          <ConciergeInboxHub
            threads={inboxThreads}
            onUpdateThreads={setInboxThreads}
            rooms={rooms}
            upsellServices={upsellServices}
            propertyLocation={propertyLocation}
            aiApiConfig={aiApiConfig}
            onCreateOperationalTask={handleCreateConciergeTask}
            onNotify={notify}
          />
        );
      case 'ai-api-config':
        return (
          <AIApiSettings
            config={aiApiConfig}
            onUpdateConfig={setAiApiConfig}
            onNavigateTab={setActiveTab}
            onNotify={notify}
          />
        );
      case 'team-cloud':
        return (
          <TeamCloudAccess
            firebaseUser={firebaseUser}
            cloudAuthState={cloudAuthState}
            currentRole={currentRole}
            propertyName={propertyLocation.name}
            propertySeeded={propertySeeded}
            members={cloudMembers}
            invites={cloudInvites}
            signingIn={signingIn}
            seedingCloud={seedingCloud}
            onSignInGoogle={handleSignInGoogle}
            onSignOut={handleSignOut}
            onRetryBootstrap={handleRetryBootstrap}
            onSeedCloudData={handleSeedCloudData}
            onInviteMember={handleInviteMember}
            onUpdateMember={handleUpdateMember}
            onRemoveMember={handleRemoveMember}
            onRevokeInvite={handleRevokeInvite}
          />
        );
      default:
        return (
          <Dashboard
            rooms={rooms}
            bookings={bookings}
            guests={guests}
            maintenanceTickets={maintenanceTickets}
            reviews={reviews}
            automatedTasks={automatedTasks}
            taxConfig={taxConfig}
            taxRecords={taxRecords}
            loyaltyConfig={loyaltyConfig}
            loyaltyTransactions={loyaltyTransactions}
            propertyName={propertyLocation.name}
            onNotify={notify}
          />
        );
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;
  const pendingTasksCount = automatedTasks.filter((t) => t.status === 'pending').length;
  const pendingDocumentsCount = documents.filter(
    (d) => d.status === 'pending' || d.status === 'expiring'
  ).length;
  const pendingUpsellOrdersCount = upsellOrders.filter(
    (o) => o.status === 'pending'
  ).length;
  const unreadInboxCount = inboxThreads.filter((t) => t.unread).length;
  const overbookingConflictsCount = detectOverbookingConflicts(
    rooms,
    bookings,
    guests,
    externalIcalEvents
  ).length;
  const pendingCleaningCount = housekeepingStates.filter(
    (h) => h.stage !== 'ready'
  ).length;
  const availableRoomsCount = rooms.filter((r) => r.status === 'available').length;

  if (standalonePortalBookingId) {
    return (
      <>
        <GuestPortalApp
          rooms={rooms}
          bookings={bookings}
          guests={guests}
          propertyLocation={propertyLocation}
          upsellServices={upsellServices}
          upsellOrders={upsellOrders}
          submissions={guestPortalSubmissions}
          initialBookingId={standalonePortalBookingId}
          standalone
          onExitStandalone={handleExitStandalonePortal}
          onAddUpsellService={handleAddUpsellService}
          onToggleUpsellService={handleToggleUpsellService}
          onCreateUpsellOrder={handleCreateUpsellOrder}
          onUpdateUpsellOrderStatus={handleUpdateUpsellOrderStatus}
          onSaveSubmission={handleSaveGuestPortalSubmission}
          onArchiveDocument={handleAddDocument}
          onNotify={notify}
          headerActions={
            <>
              <PWAInstallButton
                compact
                onInstalled={() => notify('App installata sul dispositivo!')}
              />
              <ThemeToggle
                preference={themePreference}
                resolvedTheme={resolvedTheme}
                onSelectPreference={handleSelectThemePreference}
              />
            </>
          }
        />

        <OfflineIndicator />

        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-50 flex items-center gap-3 pl-3.5 pr-2.5 py-2.5 rounded-xl bg-slate-950 text-slate-100 text-xs font-medium shadow-[0_18px_40px_-12px_rgba(15,23,42,0.45)] border border-white/10 animate-toast-in"
          >
            <span className="w-5 h-5 rounded-md bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
              <CheckIcon className="w-3.5 h-3.5" />
            </span>
            <span className="max-w-xs sm:max-w-sm leading-snug">{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              aria-label="Chiudi notifica"
              className="p-1 text-slate-400 hover:text-white rounded-md hover:bg-white/10 transition-colors"
            >
              <CloseIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen app-canvas-bg text-slate-900 flex flex-col">
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={handleToggleSidebarCollapse}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        propertyName={propertyLocation.name}
        availableRoomsCount={availableRoomsCount}
        totalRoomsCount={rooms.length}
        unreadNotificationsCount={unreadCount}
        pendingTasksCount={pendingTasksCount}
        pendingDocumentsCount={pendingDocumentsCount}
        pendingUpsellOrdersCount={pendingUpsellOrdersCount}
        unreadInboxCount={unreadInboxCount}
        overbookingConflictsCount={overbookingConflictsCount}
        pendingCleaningCount={pendingCleaningCount}
        allowedTabs={currentPermissions?.allowedTabs}
      />

      <div
        className={`flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ease-out ${
          sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-64'
        }`}
      >
        {/* Sticky Translucent Header */}
        <header className="sticky top-0 z-30 h-16 bg-white/85 backdrop-blur-xl border-b border-slate-200/75 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Apri menu di navigazione"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <MenuIcon className="w-5 h-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs sm:text-sm truncate">
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className="text-slate-400 hover:text-slate-700 font-medium hidden sm:inline transition-colors whitespace-nowrap"
              >
                {propertyLocation.name}
              </button>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-display font-semibold text-slate-900 truncate">
                {TAB_LABELS[activeTab] ?? 'Dashboard'}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Global Command Palette Button */}
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              aria-label="Apri ricerca rapida (Cmd+K)"
              className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-2 text-xs font-medium text-slate-500 hover:text-slate-900 bg-slate-50/90 hover:bg-slate-100/90 border border-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0 btn-tactile focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <SearchIcon className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Ricerca rapida</span>
              <kbd className="hidden md:inline font-mono text-[10px] text-slate-400 px-1.5 py-0.5 bg-white border border-slate-200 rounded">
                ⌘K
              </kbd>
            </button>

            {/* PWA Install Button */}
            <PWAInstallButton
              compact
              onInstalled={() => notify('B&B Manager Pro installata sul dispositivo!')}
            />

            {/* Light / Dark / System Theme Toggle */}
            <ThemeToggle
              preference={themePreference}
              resolvedTheme={resolvedTheme}
              onSelectPreference={handleSelectThemePreference}
            />

            {/* Cloud DB & Multi-Role Account Button */}
            <button
              type="button"
              onClick={() => setActiveTab('team-cloud')}
              title="Team, Ruoli & Database Cloud"
              className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 btn-tactile ${
                cloudAuthState === 'ready' && currentRole
                  ? 'text-indigo-700 bg-indigo-50/90 border-indigo-200/80 hover:bg-indigo-100/80'
                  : 'text-slate-700 bg-white border-slate-200/80 hover:bg-slate-100'
              }`}
            >
              <ShieldCheckIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {cloudAuthState === 'ready' && currentRole
                  ? ROLE_META[currentRole].shortLabel
                  : cloudAuthState === 'unauthorized'
                    ? 'In attesa invito'
                    : 'Accedi Cloud'}
              </span>
              {cloudAuthState === 'ready' && propertySeeded && (
                <span
                  className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
                  aria-label="Sincronizzazione Firestore attiva"
                />
              )}
            </button>

            {/* Notification Center Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifMenuOpen((prev) => !prev)}
                aria-label="Centro notifiche"
                aria-expanded={notifMenuOpen}
                className="relative p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/80 bg-white transition-colors btn-tactile"
              >
                <BellIcon className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-indigo-600 text-white font-mono tabular-nums text-[10px] font-bold flex items-center justify-center shadow-sm">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setNotifMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-xl border border-slate-200 shadow-xl z-30 animate-modal-in overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                      <span className="font-display text-sm font-bold text-slate-900">
                        Notifiche ({unreadCount} non lette)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setNotifMenuOpen(false);
                          setActiveTab('notifications');
                        }}
                        className="text-xs font-semibold text-indigo-700 hover:text-indigo-800"
                      >
                        Gestisci Push
                      </button>
                    </div>

                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                      {notifications.slice(0, 5).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setNotifications((prev) =>
                              prev.map((n) =>
                                n.id === item.id ? { ...n, read: true } : n
                              )
                            );
                            setNotifMenuOpen(false);
                            if (item.targetTab) setActiveTab(item.targetTab);
                          }}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors ${
                            item.read ? 'bg-white' : 'bg-indigo-50/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 mb-0.5">
                            <span className="font-mono tabular-nums">
                              {item.timestamp}
                            </span>
                            {!item.read && (
                              <span className="font-semibold text-indigo-700">
                                Nuova
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {item.title}
                          </div>
                          <div className="text-xs text-slate-500 line-clamp-2 mt-0.5">
                            {item.message}
                          </div>
                        </button>
                      ))}
                    </div>

                    <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setNotifications((prev) =>
                            prev.map((n) => ({ ...n, read: true }))
                          );
                        }}
                        className="font-medium text-slate-600 hover:text-slate-900"
                      >
                        Segna tutte lette
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNotifMenuOpen(false);
                          setActiveTab('notifications');
                        }}
                        className="font-semibold text-indigo-700 hover:text-indigo-800"
                      >
                        Vedi tutte →
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            {(!currentPermissions || currentPermissions.canManageBookings) && (
              <button
                type="button"
                onClick={() => openNewBookingModal()}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 shadow-sm shadow-indigo-600/20 whitespace-nowrap shrink-0 btn-tactile focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1"
              >
                <PlusIcon className="w-3.5 h-3.5" />
                <span>Nuova Prenotazione</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-7 sm:py-8">
          <div className="max-w-7xl mx-auto">{renderContent()}</div>
        </main>

        <footer className="px-4 sm:px-8 py-5 text-center text-slate-400 text-xs border-t border-slate-200/70 bg-white/60">
          &copy; {new Date().getFullYear()} {propertyLocation.name} · B&amp;B Manager Pro
        </footer>
      </div>

      {/* Global New Booking Modal */}
      {newBookingOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-booking-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md animate-modal-in overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3
                id="create-booking-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                Nuova Prenotazione
              </h3>
              <button
                type="button"
                onClick={() => setNewBookingOpen(false)}
                aria-label="Chiudi finestra"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateBooking} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ospite
                </label>
                <select
                  value={nbGuestId}
                  onChange={(e) => setNbGuestId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  {guests.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.firstName} {g.lastName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Camera
                </label>
                <select
                  value={nbRoomId}
                  onChange={(e) => setNbRoomId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id} · {r.name} (€ {r.price}/notte)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Check-in
                  </label>
                  <input
                    type="date"
                    required
                    value={nbCheckIn}
                    onChange={(e) => setNbCheckIn(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Check-out
                  </label>
                  <input
                    type="date"
                    required
                    value={nbCheckOut}
                    onChange={(e) => setNbCheckOut(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Numero ospiti
                </label>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={nbGuestsCount}
                  onChange={(e) => setNbGuestsCount(Number(e.target.value) || 1)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between text-xs">
                <span className="text-slate-600">
                  Soggiorno di <strong className="font-mono">{calculatedNights}</strong>{' '}
                  {calculatedNights === 1 ? 'notte' : 'notti'}
                </span>
                <span className="font-mono tabular-nums text-sm font-bold text-indigo-700">
                  Totale € {estimatedBookingTotal}
                </span>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewBookingOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors"
                >
                  Conferma Prenotazione
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <CommandPaletteModal
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        rooms={rooms}
        guests={guests}
        bookings={bookings}
        onNavigateTab={setActiveTab}
        onOpenNewBooking={openNewBookingModal}
        onWriteEmailForGuest={handleWriteEmailForGuest}
        resolvedTheme={resolvedTheme}
        onSetThemePreference={handleSelectThemePreference}
        allowedTabs={currentPermissions?.allowedTabs}
      />

      <OfflineIndicator />

      {/* Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-3 pl-3.5 pr-2.5 py-2.5 rounded-xl bg-slate-950 text-slate-100 text-xs font-medium shadow-[0_18px_40px_-12px_rgba(15,23,42,0.45)] border border-white/10 animate-toast-in"
        >
          <span className="w-5 h-5 rounded-md bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
            <CheckIcon className="w-3.5 h-3.5" />
          </span>
          <span className="max-w-xs sm:max-w-sm leading-snug">{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Chiudi notifica"
            className="p-1 text-slate-400 hover:text-white rounded-md hover:bg-white/10 transition-colors"
          >
            <CloseIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

export default App;
