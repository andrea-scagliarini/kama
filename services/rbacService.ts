import { StaffRole } from '../types';

export const DEFAULT_PROPERTY_ID = 'villa-alba-marina';
export const SUPER_ADMIN_EMAIL = 'andrea.scagliarini1@gmail.com';

export interface RoleMeta {
  id: StaffRole;
  label: string;
  shortLabel: string;
  description: string;
  accentClass: string;
}

export const ROLE_META: Record<StaffRole, RoleMeta> = {
  owner: {
    id: 'owner',
    label: 'Titolare (Admin)',
    shortLabel: 'Titolare',
    description:
      'Accesso completo a finanze, tariffe, prenotazioni, configurazione AI e gestione ruoli del team.',
    accentClass: 'text-indigo-700 bg-indigo-50 border-indigo-200',
  },
  manager: {
    id: 'manager',
    label: 'Property Manager',
    shortLabel: 'Manager',
    description:
      'Gestisce prenotazioni, camere, tariffe smart, ospiti, upselling, manutenzioni e task.',
    accentClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  },
  receptionist: {
    id: 'receptionist',
    label: 'Reception & Accoglienza',
    shortLabel: 'Reception',
    description:
      'Gestisce prenotazioni, check-in remoto, portale ospite, documenti Alloggiati e richieste extra.',
    accentClass: 'text-sky-700 bg-sky-50 border-sky-200',
  },
  housekeeping: {
    id: 'housekeeping',
    label: 'Pulizie & Manutenzione',
    shortLabel: 'Housekeeping',
    description:
      'Aggiorna stato pulizie camere, task operativi e ticket manutenzioni. Dati sensibili ospiti isolati.',
    accentClass: 'text-amber-700 bg-amber-50 border-amber-200',
  },
  accountant: {
    id: 'accountant',
    label: 'Contabilità & Fisco',
    shortLabel: 'Contabilità',
    description:
      'Accesso in lettura a report entrate, analitica, fatturazione AI, tassa di soggiorno e documenti.',
    accentClass: 'text-slate-700 bg-slate-100 border-slate-200',
  },
};

export interface RolePermissions {
  canManageTeam: boolean;
  canManageRooms: boolean;
  canUpdateRoomStatus: boolean;
  canManageBookings: boolean;
  canReadGuestsPii: boolean;
  canManageGuests: boolean;
  canManageMaintenance: boolean;
  canToggleTasks: boolean;
  canManageUpsellCatalog: boolean;
  canManageUpsellOrders: boolean;
  canManageDocuments: boolean;
  canViewFinances: boolean;
  allowedTabs: string[];
}

const ALL_TABS = [
  'dashboard',
  'advanced-analytics',
  'ai-insights',
  'occupancy-forecast',
  'revenue-report',
  'bookings',
  'channel-manager',
  'google-calendar',
  'rooms',
  'pricing',
  'remote-checkin',
  'guest-portal',
  'guests',
  'loyalty',
  'housekeeping-iot',
  'maintenance',
  'automation',
  'documents',
  'ai-invoice',
  'tourist-tax',
  'maps',
  'sentiment',
  'ai-assistant',
  'concierge-inbox',
  'notifications',
  'ai-api-config',
  'team-cloud',
];

const ROLE_ALLOWED_TABS: Record<StaffRole, string[]> = {
  owner: ALL_TABS,
  manager: ALL_TABS,
  receptionist: [
    'dashboard',
    'bookings',
    'channel-manager',
    'google-calendar',
    'rooms',
    'remote-checkin',
    'guest-portal',
    'guests',
    'loyalty',
    'housekeeping-iot',
    'automation',
    'documents',
    'tourist-tax',
    'maps',
    'sentiment',
    'ai-assistant',
    'concierge-inbox',
    'notifications',
    'team-cloud',
  ],
  housekeeping: [
    'dashboard',
    'housekeeping-iot',
    'rooms',
    'bookings',
    'maintenance',
    'automation',
    'guest-portal',
    'notifications',
    'team-cloud',
  ],
  accountant: [
    'dashboard',
    'advanced-analytics',
    'revenue-report',
    'bookings',
    'guests',
    'documents',
    'ai-invoice',
    'tourist-tax',
    'team-cloud',
  ],
};

export function getRolePermissions(role: StaffRole): RolePermissions {
  return {
    canManageTeam: role === 'owner',
    canManageRooms: role === 'owner' || role === 'manager',
    canUpdateRoomStatus:
      role === 'owner' ||
      role === 'manager' ||
      role === 'receptionist' ||
      role === 'housekeeping',
    canManageBookings:
      role === 'owner' || role === 'manager' || role === 'receptionist',
    canReadGuestsPii: role !== 'housekeeping',
    canManageGuests:
      role === 'owner' || role === 'manager' || role === 'receptionist',
    canManageMaintenance:
      role === 'owner' ||
      role === 'manager' ||
      role === 'receptionist' ||
      role === 'housekeeping',
    canToggleTasks:
      role === 'owner' ||
      role === 'manager' ||
      role === 'receptionist' ||
      role === 'housekeeping',
    canManageUpsellCatalog: role === 'owner' || role === 'manager',
    canManageUpsellOrders:
      role === 'owner' ||
      role === 'manager' ||
      role === 'receptionist' ||
      role === 'housekeeping',
    canManageDocuments:
      role === 'owner' || role === 'manager' || role === 'receptionist',
    canViewFinances:
      role === 'owner' || role === 'manager' || role === 'accountant',
    allowedTabs: ROLE_ALLOWED_TABS[role],
  };
}

export function canAccessTab(role: StaffRole, tabId: string): boolean {
  return ROLE_ALLOWED_TABS[role].includes(tabId);
}

// Defensive payload sanitizers synchronized verbatim with firebase-blueprint.json
export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length >= 1 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

export function truncateString(value: string | undefined | null, maxLength: number): string {
  if (!value) return '';
  return String(value).trim().slice(0, maxLength);
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}
