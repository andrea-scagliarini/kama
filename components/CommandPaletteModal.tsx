import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Booking, Guest, Room } from '../types';
import {
  BedIcon,
  CalendarIcon,
  CloseIcon,
  PlusIcon,
  SearchIcon,
  SlidersIcon,
  SparklesIcon,
  TrendingUpIcon,
  UsersIcon,
} from './Icons';

interface CommandItem {
  id: string;
  group: 'Azioni rapide' | 'Navigazione' | 'Camere' | 'Ospiti';
  title: string;
  subtitle: string;
  keywords: string;
  onSelect: () => void;
  icon: 'action' | 'nav' | 'room' | 'guest' | 'ai';
}

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  rooms: Room[];
  guests: Guest[];
  bookings: Booking[];
  onNavigateTab: (tab: string) => void;
  onOpenNewBooking: (prefill?: { roomId?: string }) => void;
  onWriteEmailForGuest: (guestId: string) => void;
  resolvedTheme?: 'light' | 'dark';
  onSetThemePreference?: (pref: 'light' | 'dark' | 'system') => void;
  allowedTabs?: string[];
}

const NAV_COMMANDS: { id: string; label: string; category: string; keywords: string }[] = [
  { id: 'dashboard', label: 'Dashboard', category: 'Panoramica', keywords: 'home riepilogo grafici kpi' },
  { id: 'advanced-analytics', label: 'Analitica Avanzata', category: 'Panoramica', keywords: 'revpar adr alos yield ota margini' },
  { id: 'ai-insights', label: 'AI Insight', category: 'Intelligenza', keywords: 'strategia consigli ai brief' },
  { id: 'occupancy-forecast', label: 'Previsione Occupazione AI', category: 'Intelligenza', keywords: 'forecast domanda futuro prezzi' },
  { id: 'bookings', label: 'Prenotazioni & Calendario', category: 'Ospitalità', keywords: 'planning ical ics esporta calendario arrivi' },
  { id: 'channel-manager', label: 'Channel Manager iCal & Overbooking', category: 'Ospitalità', keywords: 'ical ics booking airbnb vrbo expedia overbooking conflitti canali sync' },
  { id: 'google-calendar', label: 'Google Calendar', category: 'Ospitalità', keywords: 'sync sincronizzazione eventi google' },
  { id: 'rooms', label: 'Camere e Suite', category: 'Ospitalità', keywords: 'stanze stato pulizie disponibili' },
  { id: 'pricing', label: 'Tariffe Smart', category: 'Ospitalità', keywords: 'prezzi stagioni listino dinamico' },
  { id: 'remote-checkin', label: 'Check-in Remoto', category: 'Ospitalità', keywords: 'qr pin serrature codici accesso' },
  { id: 'guest-portal', label: 'Portale Ospite & Upselling', category: 'Ospitalità', keywords: 'guest web app extra upsell self checkin ocr documento' },
  { id: 'revenue-report', label: 'Report Entrate', category: 'Amministrazione', keywords: 'bilancio fatturato incassi pdf' },
  { id: 'ai-invoice', label: 'Esportazione Fattura AI', category: 'Amministrazione', keywords: 'fatture iva forfettario ricevute' },
  { id: 'tourist-tax', label: 'Tassa di Soggiorno', category: 'Amministrazione', keywords: 'comune imposta esenzioni' },
  { id: 'maps', label: 'Mappa & Territorio', category: 'Operatività', keywords: 'posizione google maps polignano' },
  { id: 'housekeeping-iot', label: 'Housekeeping Mobile & Domotica IoT', category: 'Operatività', keywords: 'pulizie mobile checklist timer clima hvac domotica energia kwh eco luci serrature' },
  { id: 'maintenance', label: 'Manutenzioni', category: 'Operatività', keywords: 'ticket guasti riparazioni tecnici' },
  { id: 'sentiment', label: 'Sentiment Ospiti', category: 'Intelligenza', keywords: 'recensioni feedback voti' },
  { id: 'automation', label: 'Task Automation', category: 'Operatività', keywords: 'regole automatiche pulizie workflow' },
  { id: 'notifications', label: 'Notifiche Push', category: 'Sistema', keywords: 'avvisi alert campanella' },
  { id: 'guests', label: 'Rubrica Ospiti', category: 'Ospitalità', keywords: 'clienti anagrafica contatti' },
  { id: 'documents', label: 'Gestione Documenti', category: 'Amministrazione', keywords: 'alloggiati questura contratti archivio' },
  { id: 'loyalty', label: 'Programma Fedeltà', category: 'Ospitalità', keywords: 'punti premi vip sconti' },
  { id: 'ai-assistant', label: 'Assistente AI Ospiti', category: 'Intelligenza', keywords: 'email benvenuto concierge richieste' },
  { id: 'concierge-inbox', label: 'Concierge AI Vocale & Inbox Omnicanale', category: 'Intelligenza', keywords: 'voce live whatsapp booking airbnb traduzione multilingua interprete concierge inbox' },
  { id: 'ai-api-config', label: 'Configura API AI', category: 'Sistema', keywords: 'proxy tono lingua moduli test ai' },
  { id: 'team-cloud', label: 'Team, Ruoli & Cloud DB', category: 'Sistema', keywords: 'firebase auth firestore ruoli rbac team staff cloud accedi google' },
];

const ROOM_STATUS_IT: Record<Room['status'], string> = {
  available: 'Libera',
  occupied: 'Occupata',
  cleaning: 'In pulizia',
  maintenance: 'Manutenzione',
};

const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  rooms,
  guests,
  bookings,
  onNavigateTab,
  onOpenNewBooking,
  onWriteEmailForGuest,
  resolvedTheme = 'light',
  onSetThemePreference,
  allowedTabs,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const allItems = useMemo<CommandItem[]>(() => {
    const actions: CommandItem[] = [
      {
        id: 'act-new-booking',
        group: 'Azioni rapide',
        title: 'Crea Nuova Prenotazione',
        subtitle: 'Apri il modulo rapido di inserimento soggiorno',
        keywords: 'nuova prenotazione crea aggiungi booking',
        icon: 'action',
        onSelect: () => {
          onClose();
          onOpenNewBooking();
        },
      },
      {
        id: 'act-forecast',
        group: 'Azioni rapide',
        title: 'Simula Previsione Occupazione AI',
        subtitle: 'Analizza domanda futura, fascia di confidenza e tariffe',
        keywords: 'previsione ai occupazione forecast simulazione',
        icon: 'ai',
        onSelect: () => {
          onClose();
          onNavigateTab('occupancy-forecast');
        },
      },
      {
        id: 'act-analytics',
        group: 'Azioni rapide',
        title: 'Apri Analitica Avanzata (RevPAR & Net Yield)',
        subtitle: 'Confronto YoY, ALOS e simulatore diretto vs OTA',
        keywords: 'analitica avanzata revpar adr net yield',
        icon: 'nav',
        onSelect: () => {
          onClose();
          onNavigateTab('advanced-analytics');
        },
      },
      {
        id: 'act-ai-config',
        group: 'Azioni rapide',
        title: 'Configura Profilo e Proxy API AI',
        subtitle: 'Imposta tono di voce, lingua, moduli attivi e test live',
        keywords: 'configura api ai impostazioni proxy test',
        icon: 'ai',
        onSelect: () => {
          onClose();
          onNavigateTab('ai-api-config');
        },
      },
      {
        id: 'act-guest-portal',
        group: 'Azioni rapide',
        title: 'Apri Portale Ospite & Upselling',
        subtitle: 'QR link, Self Check-in OCR AI e catalogo servizi extra',
        keywords: 'portale ospite guest app upsell extra self checkin ocr',
        icon: 'nav',
        onSelect: () => {
          onClose();
          onNavigateTab('guest-portal');
        },
      },
      {
        id: 'act-concierge-inbox',
        group: 'Azioni rapide',
        title: 'Avvia Concierge AI Vocale Live & Inbox',
        subtitle: 'Audio bidirezionale Gemini Live, interprete vocale e chat multilingua',
        keywords: 'concierge vocale live audio whatsapp booking airbnb traduzione inbox',
        icon: 'ai',
        onSelect: () => {
          onClose();
          onNavigateTab('concierge-inbox');
        },
      },
      {
        id: 'act-channel-manager',
        group: 'Azioni rapide',
        title: 'Verifica Conflitti Overbooking & Feed iCal',
        subtitle: 'Sincronizzazione bidirezionale Booking.com, Airbnb e Vrbo',
        keywords: 'channel manager ical overbooking conflitti booking airbnb vrbo',
        icon: 'nav',
        onSelect: () => {
          onClose();
          onNavigateTab('channel-manager');
        },
      },
      {
        id: 'act-housekeeping-iot',
        group: 'Azioni rapide',
        title: 'Apri Housekeeping Mobile & Controllo Domotica',
        subtitle: 'Checklist pulizie, timer, clima HVAC, serrature e consumi kWh',
        keywords: 'housekeeping pulizie domotica iot energia kwh eco clima',
        icon: 'room',
        onSelect: () => {
          onClose();
          onNavigateTab('housekeeping-iot');
        },
      },
      ...(onSetThemePreference
        ? [
            {
              id: 'act-toggle-theme',
              group: 'Azioni rapide' as const,
              title:
                resolvedTheme === 'dark'
                  ? 'Passa al Tema Chiaro'
                  : 'Passa al Tema Scuro',
              subtitle: 'Cambia l’aspetto dell’intera interfaccia in tempo reale',
              keywords: 'tema scuro chiaro dark mode light mode notte giorno aspetto',
              icon: 'action' as const,
              onSelect: () => {
                onClose();
                onSetThemePreference(resolvedTheme === 'dark' ? 'light' : 'dark');
              },
            },
            {
              id: 'act-system-theme',
              group: 'Azioni rapide' as const,
              title: 'Imposta Tema Automatico di Sistema',
              subtitle: 'Sincronizza tema chiaro/scuro con le preferenze del dispositivo',
              keywords: 'tema sistema automatico dark light os',
              icon: 'nav' as const,
              onSelect: () => {
                onClose();
                onSetThemePreference('system');
              },
            },
          ]
        : []),
    ];

    const navItems: CommandItem[] = NAV_COMMANDS.filter((nav) =>
      allowedTabs ? allowedTabs.includes(nav.id) : true
    ).map((nav) => ({
      id: `nav-${nav.id}`,
      group: 'Navigazione',
      title: nav.label,
      subtitle: nav.category,
      keywords: `${nav.label} ${nav.category} ${nav.keywords}`,
      icon: nav.category === 'Intelligenza' ? 'ai' : 'nav',
      onSelect: () => {
        onClose();
        onNavigateTab(nav.id);
      },
    }));

    const roomItems: CommandItem[] = rooms.map((r) => ({
      id: `room-${r.id}`,
      group: 'Camere',
      title: `Camera ${r.id} · ${r.name}`,
      subtitle: `${ROOM_STATUS_IT[r.status]} · € ${r.price}/notte`,
      keywords: `${r.id} ${r.name} ${r.type} ${ROOM_STATUS_IT[r.status]} camera`,
      icon: 'room',
      onSelect: () => {
        onClose();
        onNavigateTab('rooms');
      },
    }));

    const guestItems: CommandItem[] = guests.map((g) => {
      const stays = bookings.filter(
        (b) => b.guestId === g.id && b.status !== 'cancelled'
      ).length;
      return {
        id: `guest-${g.id}`,
        group: 'Ospiti',
        title: `${g.firstName} ${g.lastName}`,
        subtitle: `${g.city ?? 'Italia'} · ${g.email} · ${stays} soggiorni attivi`,
        keywords: `${g.firstName} ${g.lastName} ${g.email} ${g.city ?? ''} ospite`,
        icon: 'guest',
        onSelect: () => {
          onClose();
          onWriteEmailForGuest(g.id);
        },
      };
    });

    return [...actions, ...navItems, ...roomItems, ...guestItems];
  }, [
    rooms,
    guests,
    bookings,
    onClose,
    onNavigateTab,
    onOpenNewBooking,
    onWriteEmailForGuest,
    resolvedTheme,
    onSetThemePreference,
    allowedTabs,
  ]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return allItems.slice(0, 10);
    }
    return allItems
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.keywords.toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filteredItems.length > 0 ? (prev + 1) % filteredItems.length : 0
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filteredItems.length > 0
            ? (prev - 1 + filteredItems.length) % filteredItems.length
            : 0
        );
      } else if (e.key === 'Enter' && filteredItems[activeIndex]) {
        e.preventDefault();
        filteredItems[activeIndex].onSelect();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, filteredItems, activeIndex, onClose]);

  if (!isOpen) return null;

  const renderIcon = (kind: CommandItem['icon']) => {
    switch (kind) {
      case 'action':
        return <PlusIcon className="w-4 h-4" />;
      case 'ai':
        return <SparklesIcon className="w-4 h-4" />;
      case 'room':
        return <BedIcon className="w-4 h-4" />;
      case 'guest':
        return <UsersIcon className="w-4 h-4" />;
      default:
        return <TrendingUpIcon className="w-4 h-4" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-slate-950/55 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Ricerca rapida e comandi"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white rounded-2xl border border-slate-200/90 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.32)] overflow-hidden animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Row */}
        <div className="px-4 py-3.5 border-b border-slate-100 flex items-center gap-3">
          <SearchIcon className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cerca sezione, camera, ospite o azione rapida..."
            className="flex-1 text-sm text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi ricerca rapida"
            className="p-1 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 transition-colors"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[54vh] overflow-y-auto p-2">
          {filteredItems.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-slate-700">
                Nessun risultato per &ldquo;{query}&rdquo;
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Prova con il nome di una camera, un ospite o una sezione gestionale
              </p>
            </div>
          ) : (
            <ul role="listbox" className="space-y-0.5">
              {filteredItems.map((item, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <li key={item.id} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={item.onSelect}
                      className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 transition-colors ${
                        isSelected
                          ? 'bg-indigo-50/90 text-slate-900'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                            isSelected
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {renderIcon(item.icon)}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">
                            {item.title}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {item.subtitle}
                          </div>
                        </div>
                      </div>

                      <span className="text-[11px] font-medium text-slate-400 shrink-0">
                        {item.group}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Keyboard Hints Footer */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="font-mono px-1.5 py-0.5 bg-white border border-slate-200 rounded text-[10px] text-slate-600">
                ↑↓
              </kbd>
              Naviga
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="font-mono px-1.5 py-0.5 bg-white border border-slate-200 rounded text-[10px] text-slate-600">
                ↵
              </kbd>
              Apri
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="font-mono px-1.5 py-0.5 bg-white border border-slate-200 rounded text-[10px] text-slate-600">
                Esc
              </kbd>
              Chiudi
            </span>
          </div>
          <span className="hidden sm:inline text-slate-400">
            Accesso rapido tastiera · ⌘K
          </span>
        </div>
      </div>
    </div>
  );
};

export default CommandPaletteModal;
