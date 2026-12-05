import React from 'react';
import {
  AwardIcon,
  BedIcon,
  BellIcon,
  BrandHomeIcon,
  CalculatorIcon,
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClipboardCheckIcon,
  CloseIcon,
  DashboardIcon,
  FileTextIcon,
  FolderOpenIcon,
  GiftIcon,
  HeartPulseIcon,
  KeyIcon,
  MapPinIcon,
  MicIcon,
  ReceiptIcon,
  RefreshCwIcon,
  SearchIcon,
  ShieldCheckIcon,
  SlidersIcon,
  SparklesIcon,
  TrendingUpIcon,
  UsersIcon,
  WrenchIcon,
  ZapIcon,
} from './Icons';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onOpenCommandPalette?: () => void;
  propertyName?: string;
  availableRoomsCount?: number;
  totalRoomsCount?: number;
  unreadNotificationsCount?: number;
  pendingTasksCount?: number;
  pendingDocumentsCount?: number;
  pendingUpsellOrdersCount?: number;
  unreadInboxCount?: number;
  overbookingConflictsCount?: number;
  pendingCleaningCount?: number;
  allowedTabs?: string[];
}

interface NavGroup {
  title: string;
  items: {
    id: string;
    label: string;
    Icon: React.FC<{ className?: string }>;
  }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Panoramica & Analisi',
    items: [
      { id: 'dashboard', label: 'Dashboard', Icon: DashboardIcon },
      { id: 'advanced-analytics', label: 'Analitica Avanzata', Icon: TrendingUpIcon },
      { id: 'ai-insights', label: 'AI Insight', Icon: SparklesIcon },
      { id: 'occupancy-forecast', label: 'Previsione AI', Icon: SparklesIcon },
      { id: 'revenue-report', label: 'Report Entrate', Icon: ReceiptIcon },
    ],
  },
  {
    title: 'Ospitalità & Camere',
    items: [
      { id: 'bookings', label: 'Prenotazioni', Icon: CalendarIcon },
      { id: 'channel-manager', label: 'Channel Manager iCal', Icon: RefreshCwIcon },
      { id: 'google-calendar', label: 'Google Calendar', Icon: CalendarIcon },
      { id: 'rooms', label: 'Camere', Icon: BedIcon },
      { id: 'pricing', label: 'Tariffe Smart', Icon: SlidersIcon },
      { id: 'remote-checkin', label: 'Check-in Remoto', Icon: KeyIcon },
      { id: 'guest-portal', label: 'Portale Ospite', Icon: GiftIcon },
      { id: 'guests', label: 'Ospiti', Icon: UsersIcon },
      { id: 'loyalty', label: 'Programma Fedeltà', Icon: AwardIcon },
    ],
  },
  {
    title: 'Operatività & Fisco',
    items: [
      { id: 'housekeeping-iot', label: 'Housekeeping & IoT', Icon: ClipboardCheckIcon },
      { id: 'maintenance', label: 'Manutenzioni', Icon: WrenchIcon },
      { id: 'automation', label: 'Task Automation', Icon: ZapIcon },
      { id: 'documents', label: 'Gestione Documenti', Icon: FolderOpenIcon },
      { id: 'ai-invoice', label: 'Fattura AI', Icon: FileTextIcon },
      { id: 'tourist-tax', label: 'Tassa di Soggiorno', Icon: CalculatorIcon },
      { id: 'maps', label: 'Mappa & Territorio', Icon: MapPinIcon },
    ],
  },
  {
    title: 'Intelligenza & Sistema',
    items: [
      { id: 'concierge-inbox', label: 'Concierge & Inbox', Icon: MicIcon },
      { id: 'sentiment', label: 'Sentiment Ospiti', Icon: HeartPulseIcon },
      { id: 'ai-assistant', label: 'Assistente AI', Icon: SparklesIcon },
      { id: 'notifications', label: 'Notifiche Push', Icon: BellIcon },
      { id: 'ai-api-config', label: 'Configura API AI', Icon: SlidersIcon },
      { id: 'team-cloud', label: 'Team & Cloud DB', Icon: ShieldCheckIcon },
    ],
  },
];

const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  mobileOpen,
  onCloseMobile,
  collapsed = false,
  onToggleCollapse,
  onOpenCommandPalette,
  propertyName = 'Villa Alba Marina',
  availableRoomsCount = 0,
  totalRoomsCount = 5,
  unreadNotificationsCount = 0,
  pendingTasksCount = 0,
  pendingDocumentsCount = 0,
  pendingUpsellOrdersCount = 0,
  unreadInboxCount = 0,
  overbookingConflictsCount = 0,
  pendingCleaningCount = 0,
  allowedTabs,
}) => {
  const handleSelect = (id: string) => {
    setActiveTab(id);
    onCloseMobile();
  };

  const occupiedPct =
    totalRoomsCount > 0
      ? Math.round(
          ((totalRoomsCount - availableRoomsCount) / totalRoomsCount) * 100
        )
      : 0;

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-sm lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Navigazione principale"
        className={`fixed inset-y-0 left-0 z-50 sidebar-surface text-slate-300 border-r border-white/[0.07] flex flex-col transition-transform duration-200 ease-out lg:translate-x-0 ${
          collapsed ? 'w-64 lg:w-[76px]' : 'w-64'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        {/* Brand Header */}
        <div
          className={`h-16 border-b border-white/[0.07] flex items-center justify-between ${
            collapsed ? 'px-4 lg:px-3.5' : 'px-5'
          }`}
        >
          <button
            type="button"
            onClick={() => handleSelect('dashboard')}
            title="Torna alla Dashboard"
            className="flex items-center gap-2.5 text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded-lg"
          >
            <span className="w-8 h-8 rounded-lg bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] shrink-0">
              <BrandHomeIcon className="w-4 h-4" />
            </span>
            <span
              className={`font-display text-base font-semibold tracking-tight ${
                collapsed ? 'lg:hidden' : ''
              }`}
            >
              B&amp;B Manager
            </span>
          </button>

          {/* Mobile close button */}
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Chiudi menu"
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <CloseIcon className="w-4 h-4" />
          </button>

          {/* Desktop rail collapse toggle */}
          {onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={collapsed ? 'Espandi barra laterale' : 'Comprimi barra laterale'}
              title={collapsed ? 'Espandi menu' : 'Comprimi menu'}
              className={`hidden lg:flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors ${
                collapsed ? 'mx-auto' : ''
              }`}
            >
              {collapsed ? (
                <ChevronRightIcon className="w-4 h-4" />
              ) : (
                <ChevronLeftIcon className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        {/* Quick Search / Command Palette Trigger */}
        {onOpenCommandPalette && (
          <div className={`pt-3.5 pb-1 ${collapsed ? 'px-3' : 'px-3.5'}`}>
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onOpenCommandPalette();
              }}
              title="Ricerca rapida (⌘K)"
              className={`w-full flex items-center rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] text-slate-400 hover:text-slate-100 transition-colors text-xs btn-tactile ${
                collapsed
                  ? 'justify-center p-2.5 lg:px-0'
                  : 'justify-between px-3 py-2'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <SearchIcon className="w-3.5 h-3.5 shrink-0" />
                <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>
                  Cerca ovunque...
                </span>
              </span>
              <kbd
                className={`font-mono text-[10px] text-slate-400 px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/[0.08] shrink-0 ${
                  collapsed ? 'lg:hidden' : ''
                }`}
              >
                ⌘K
              </kbd>
            </button>
          </div>
        )}

        {/* Grouped Navigation */}
        <nav className="flex-1 px-2.5 py-3 space-y-4 overflow-y-auto sidebar-scroll">
          {NAV_GROUPS.map((group) => {
            const visibleItems = allowedTabs
              ? group.items.filter((item) => allowedTabs.includes(item.id))
              : group.items;
            if (visibleItems.length === 0) return null;

            return (
            <div key={group.title} className="space-y-0.5">
              <div
                className={`px-3 pb-1 text-[11px] font-medium text-slate-500 tracking-tight ${
                  collapsed ? 'lg:hidden' : ''
                }`}
              >
                {group.title}
              </div>
              {collapsed && (
                <div
                  className="hidden lg:block mx-3 my-1.5 h-px bg-white/[0.06]"
                  aria-hidden="true"
                />
              )}

              {visibleItems.map(({ id, label, Icon }) => {
                const isActive = activeTab === id;
                const badgeCount =
                  id === 'notifications'
                    ? unreadNotificationsCount
                    : id === 'channel-manager'
                      ? overbookingConflictsCount
                      : id === 'housekeeping-iot'
                        ? pendingCleaningCount
                        : id === 'concierge-inbox'
                          ? unreadInboxCount
                          : id === 'automation'
                            ? pendingTasksCount
                            : id === 'documents'
                              ? pendingDocumentsCount
                              : id === 'guest-portal'
                                ? pendingUpsellOrdersCount
                                : 0;

                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelect(id)}
                    title={collapsed ? label : undefined}
                    className={`relative w-full flex items-center rounded-lg text-[13px] font-medium transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 btn-tactile ${
                      collapsed
                        ? 'justify-between lg:justify-center px-3 py-2 lg:px-0 lg:py-2.5'
                        : 'justify-between gap-2 px-3 py-2'
                    } ${
                      isActive
                        ? 'bg-indigo-500/[0.16] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.05]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 transition-colors ${
                          isActive ? 'text-indigo-300' : 'text-slate-500'
                        }`}
                      />
                      <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>
                        {label}
                      </span>
                    </span>

                    {badgeCount > 0 && (
                      <span
                        className={`font-mono tabular-nums text-[11px] font-semibold shrink-0 ${
                          id === 'channel-manager'
                            ? 'text-rose-400'
                            : id === 'notifications'
                              ? 'text-indigo-300'
                              : 'text-amber-300'
                        } ${collapsed ? 'lg:hidden' : ''}`}
                      >
                        {badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            );
          })}
        </nav>

        {/* Actionable Property Footer */}
        <div
          className={`p-3 border-t border-white/[0.07] ${
            collapsed ? 'lg:px-2.5' : ''
          }`}
        >
          <button
            type="button"
            onClick={() => handleSelect('rooms')}
            title={`${propertyName} · ${availableRoomsCount}/${totalRoomsCount} camere libere`}
            className={`w-full text-left rounded-xl bg-white/[0.04] hover:bg-white/[0.07] border border-white/[0.07] transition-colors ${
              collapsed ? 'p-2.5 lg:p-2 flex lg:justify-center' : 'p-3'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-indigo-700 flex items-center justify-center text-white text-xs font-bold shrink-0 shadow-sm">
                VA
              </div>
              <div className={`min-w-0 flex-1 ${collapsed ? 'lg:hidden' : ''}`}>
                <p className="text-xs font-semibold text-slate-100 truncate">
                  {propertyName}
                </p>
                <p className="text-[11px] text-slate-400 font-mono tabular-nums truncate">
                  {availableRoomsCount}/{totalRoomsCount} camere libere
                </p>
              </div>
            </div>

            {!collapsed && (
              <div className="mt-2.5 h-1 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-indigo-400 transition-transform duration-300 origin-left"
                  style={{ width: `${Math.max(8, occupiedPct)}%` }}
                />
              </div>
            )}
          </button>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
