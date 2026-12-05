import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  computeGuestLoyaltyProfiles,
  exportGuestsCsv,
  exportGuestsPdfReport,
  getTierCatalog,
} from '../services/loyaltyService';
import {
  Booking,
  Guest,
  GuestExportColumns,
  LoyaltyConfig,
  LoyaltyReward,
  LoyaltyTierId,
  LoyaltyTransaction,
} from '../types';
import {
  AwardIcon,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  FileTextIcon,
  GiftIcon,
  MailIcon,
  PlusIcon,
  SearchIcon,
} from './Icons';

interface LoyaltyProgramProps {
  guests: Guest[];
  bookings: Booking[];
  config: LoyaltyConfig;
  onUpdateConfig: (next: LoyaltyConfig) => void;
  rewards: LoyaltyReward[];
  onAddReward: (reward: Omit<LoyaltyReward, 'id'>) => void;
  transactions: LoyaltyTransaction[];
  onAddTransaction: (tx: Omit<LoyaltyTransaction, 'id' | 'createdAt'>) => void;
  onWriteEmailForGuest: (guestId: string) => void;
  onNotify: (msg: string) => void;
}

const FULL_EXPORT_COLUMNS: GuestExportColumns = {
  identity: true,
  contact: true,
  document: true,
  staysAndSpend: true,
  loyalty: true,
  notes: true,
};

const REWARD_CATEGORIES: { id: LoyaltyReward['category']; label: string }[] = [
  { id: 'experience', label: 'Esperienza' },
  { id: 'upgrade', label: 'Upgrade & Comfort' },
  { id: 'discount', label: 'Sconto Diretto' },
  { id: 'stay', label: 'Soggiorno Omaggio' },
];

const formatEur = (v: number) =>
  `€ ${new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 }).format(v)}`;

const LoyaltyProgram: React.FC<LoyaltyProgramProps> = ({
  guests,
  bookings,
  config,
  onUpdateConfig,
  rewards,
  onAddReward,
  transactions,
  onAddTransaction,
  onWriteEmailForGuest,
  onNotify,
}) => {
  const [tierFilter, setTierFilter] = useState<'all' | LoyaltyTierId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGuestId, setSelectedGuestId] = useState<string>(guests[0]?.id ?? '');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Bonus modal state
  const [bonusModalOpen, setBonusModalOpen] = useState(false);
  const [bonusGuestId, setBonusGuestId] = useState<string>(guests[0]?.id ?? '');
  const [bonusPoints, setBonusPoints] = useState<number>(100);
  const [bonusReason, setBonusReason] = useState('Bonus prenotazione diretta / compleanno');

  // New reward modal state
  const [rewardModalOpen, setRewardModalOpen] = useState(false);
  const [rwTitle, setRwTitle] = useState('');
  const [rwDesc, setRwDesc] = useState('');
  const [rwCost, setRwCost] = useState(300);
  const [rwCategory, setRwCategory] = useState<LoyaltyReward['category']>('experience');

  const tiers = useMemo(() => getTierCatalog(config), [config]);

  const profiles = useMemo(
    () => computeGuestLoyaltyProfiles(guests, bookings, config, transactions),
    [guests, bookings, config, transactions]
  );

  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return profiles
      .filter((p) => (tierFilter === 'all' ? true : p.tier.id === tierFilter))
      .filter((p) =>
        q
          ? `${p.guest.firstName} ${p.guest.lastName} ${p.guest.city ?? ''} ${p.promoCode}`
              .toLowerCase()
              .includes(q)
          : true
      )
      .sort((a, b) => b.pointsBalance - a.pointsBalance);
  }, [profiles, tierFilter, searchQuery]);

  const selectedProfile = useMemo(
    () => profiles.find((p) => p.guest.id === selectedGuestId) ?? profiles[0],
    [profiles, selectedGuestId]
  );

  const metrics = useMemo(() => {
    const totalPointsBalance = profiles.reduce((acc, p) => acc + p.pointsBalance, 0);
    const vipCount = profiles.filter(
      (p) => p.tier.id === 'gold' || p.tier.id === 'platinum'
    ).length;
    const redeemedCount = transactions.filter((t) => t.type === 'redeem').length;
    const totalLoyaltySpend = profiles.reduce((acc, p) => acc + p.totalSpend, 0);
    return { totalPointsBalance, vipCount, redeemedCount, totalLoyaltySpend };
  }, [profiles, transactions]);

  const tierChartData = useMemo(() => {
    return tiers.map((t) => {
      const members = profiles.filter((p) => p.tier.id === t.id);
      return {
        name: t.label,
        Ospiti: members.length,
        Punti: members.reduce((sum, m) => sum + m.pointsBalance, 0),
        color: t.accentColor,
      };
    });
  }, [tiers, profiles]);

  const handleCopy = (value: string, label: string) => {
    navigator.clipboard.writeText(value).then(() => {
      setCopiedCode(value);
      onNotify(`${label} copiato: ${value}`);
      setTimeout(() => setCopiedCode(null), 1800);
    });
  };

  const handleRedeemReward = (reward: LoyaltyReward) => {
    if (!selectedProfile) return;
    if (selectedProfile.pointsBalance < reward.pointsCost) {
      onNotify(
        `Saldo insufficiente per ${selectedProfile.guest.firstName}: servono ${reward.pointsCost} pt`
      );
      return;
    }
    const voucherCode = `BB-${Math.floor(1000 + Math.random() * 9000)}`;
    onAddTransaction({
      guestId: selectedProfile.guest.id,
      type: 'redeem',
      points: -reward.pointsCost,
      description: `Riscatto: ${reward.title}`,
      voucherCode,
    });
    onNotify(
      `Premio "${reward.title}" riscattato per ${selectedProfile.guest.firstName} · Voucher ${voucherCode}`
    );
  };

  const handleGrantBonusSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bonusGuestId || bonusPoints <= 0) return;
    const target = guests.find((g) => g.id === bonusGuestId);
    onAddTransaction({
      guestId: bonusGuestId,
      type: 'bonus',
      points: bonusPoints,
      description: bonusReason.trim() || 'Bonus fedeltà assegnato',
    });
    onNotify(
      `Assegnati +${bonusPoints} pt a ${target ? `${target.firstName} ${target.lastName}` : 'ospite'}`
    );
    setBonusModalOpen(false);
  };

  const handleAddRewardSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rwTitle.trim() || rwCost <= 0) return;
    onAddReward({
      title: rwTitle.trim(),
      description: rwDesc.trim() || 'Vantaggio riservato ai soci fedeltà.',
      pointsCost: rwCost,
      category: rwCategory,
    });
    onNotify(`Nuovo premio "${rwTitle.trim()}" aggiunto al catalogo`);
    setRwTitle('');
    setRwDesc('');
    setRwCost(300);
    setRewardModalOpen(false);
  };

  return (
    <div className="space-y-6 animate-view-enter">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Programma Fedeltà Ospiti
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Livelli premio, accumulo punti automatico sui soggiorni, riscatto voucher ed esportazione soci.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              exportGuestsCsv(filteredProfiles, FULL_EXPORT_COLUMNS);
              onNotify('Esportazione CSV fedeltà completata');
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <DownloadIcon className="w-3.5 h-3.5" />
            <span>Esporta CSV</span>
          </button>

          <button
            type="button"
            onClick={() => {
              exportGuestsPdfReport(
                filteredProfiles,
                FULL_EXPORT_COLUMNS,
                tierFilter === 'all'
                  ? 'Tutti i livelli fedeltà'
                  : `Livello ${tierFilter.toUpperCase()}`
              );
              onNotify('Report PDF fedeltà generato');
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FileTextIcon className="w-3.5 h-3.5" />
            <span>Report PDF</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setBonusGuestId(selectedProfile?.guest.id ?? guests[0]?.id ?? '');
              setBonusModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
          >
            <PlusIcon className="w-3.5 h-3.5" />
            <span>Assegna Bonus Punti</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Soci Attivi
          </p>
          <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1.5">
            {profiles.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Spesa cumulata: {formatEur(metrics.totalLoyaltySpend)}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Punti Disponibili Totali
          </p>
          <p className="font-mono tabular-nums text-2xl font-bold text-indigo-700 mt-1.5">
            {new Intl.NumberFormat('it-IT').format(metrics.totalPointsBalance)} pt
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {config.pointsPerEuro} pt/€ + {config.bonusPerStay} pt/soggiorno
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Membri Gold &amp; Platinum
          </p>
          <p className="font-mono tabular-nums text-2xl font-bold text-amber-700 mt-1.5">
            {metrics.vipCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Sconto diretto dal {config.goldDiscountPct}% al {config.platinumDiscountPct}%
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Premi Riscattati
          </p>
          <p className="font-mono tabular-nums text-2xl font-bold text-emerald-700 mt-1.5">
            {metrics.redeemedCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {rewards.length} vantaggi attivi a catalogo
          </p>
        </div>
      </div>

      {/* Rules + Chart + Reward Redemption */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Rules & Tier Distribution Chart */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Regole Accumulo &amp; Livelli
                </h3>
                <p className="text-xs text-slate-500">
                  Parametri di calcolo punti e soglie di avanzamento
                </p>
              </div>
              <AwardIcon className="w-5 h-5 text-indigo-600 shrink-0" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Punti per € speso
                </label>
                <input
                  type="number"
                  min={0.5}
                  max={10}
                  step={0.5}
                  value={config.pointsPerEuro}
                  onChange={(e) =>
                    onUpdateConfig({
                      ...config,
                      pointsPerEuro: Math.max(0.5, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Bonus per soggiorno (pt)
                </label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  step={10}
                  value={config.bonusPerStay}
                  onChange={(e) =>
                    onUpdateConfig({
                      ...config,
                      bonusPerStay: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
              {tiers.map((tier) => (
                <div
                  key={tier.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 font-semibold text-slate-900">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: tier.accentColor }}
                        aria-hidden="true"
                      />
                      <span>{tier.label}</span>
                      <span className="text-slate-400 font-normal">·</span>
                      <span className="font-mono tabular-nums text-slate-500 font-normal">
                        da {tier.minPoints} pt
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                      {tier.perkSummary}
                    </p>
                  </div>

                  {tier.id !== 'bronze' && (
                    <div className="shrink-0 font-mono tabular-nums font-semibold text-slate-800">
                      -{tier.discountPct}%
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Tier Distribution Chart */}
          <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-sm">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Distribuzione Punti per Livello
            </h3>
            <p className="text-xs text-slate-500 mb-3">
              Saldo punti cumulato per fascia fedeltà
            </p>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={tierChartData}
                  margin={{ top: 4, right: 8, left: -10, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#e2e8f0"
                  />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value: number | string | undefined, name: string | undefined) => [
                      name === 'Punti' ? `${value} pt` : `${value} ospiti`,
                      name ?? '',
                    ]}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="Punti" radius={[6, 6, 0, 0]}>
                    {tierChartData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Right: Reward Catalog & Instant Redeem */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200/80 p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
                <GiftIcon className="w-4 h-4 text-indigo-600" />
                <span>Catalogo Premi &amp; Riscatto Rapido</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Seleziona un ospite per riscattare un vantaggio e generare il voucher
              </p>
            </div>

            <button
              type="button"
              onClick={() => setRewardModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <PlusIcon className="w-3.5 h-3.5" />
              <span>Nuovo Premio</span>
            </button>
          </div>

          {/* Guest selector for redemption */}
          {selectedProfile && (
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex-1 min-w-0">
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Ospite selezionato per riscatto
                </label>
                <select
                  value={selectedProfile.guest.id}
                  onChange={(e) => setSelectedGuestId(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none"
                >
                  {profiles.map((p) => (
                    <option key={p.guest.id} value={p.guest.id}>
                      {p.guest.firstName} {p.guest.lastName} · {p.tier.label} ({p.pointsBalance} pt)
                    </option>
                  ))}
                </select>
              </div>
              <div className="text-left sm:text-right shrink-0">
                <div className="text-[11px] text-slate-500">Saldo disponibile</div>
                <div className="font-mono tabular-nums text-lg font-bold text-indigo-700">
                  {selectedProfile.pointsBalance} pt
                </div>
              </div>
            </div>
          )}

          {/* Rewards list */}
          <div className="divide-y divide-slate-100">
            {rewards.map((rw) => {
              const canRedeem =
                selectedProfile && selectedProfile.pointsBalance >= rw.pointsCost;
              return (
                <div
                  key={rw.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900">
                      {rw.title}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {rw.description}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono tabular-nums text-xs font-bold text-slate-800">
                      {rw.pointsCost} pt
                    </span>
                    <button
                      type="button"
                      disabled={!canRedeem}
                      onClick={() => handleRedeemReward(rw)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 transition-colors whitespace-nowrap"
                    >
                      Riscatta
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Members Table */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Classifica &amp; Saldi Soci Fedeltà
            </h3>
            <p className="text-xs text-slate-500">
              Avanzamento verso il livello successivo, codici promozionali personali e bonus rapidi
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <SearchIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cerca ospite o codice..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-indigo-500 focus:outline-none"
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
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Ospite</th>
                <th className="py-3 px-4">Livello &amp; Sconto</th>
                <th className="py-3 px-4">Avanzamento</th>
                <th className="py-3 px-4 text-right">Sogg. / Spesa</th>
                <th className="py-3 px-4 text-right">Saldo Punti</th>
                <th className="py-3 px-4">Codice Personale</th>
                <th className="py-3 px-4 text-right">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredProfiles.map((p) => (
                <tr key={p.guest.id} className="hover:bg-slate-50/70">
                  <td className="py-3.5 px-4">
                    <div className="font-semibold text-slate-900">
                      {p.guest.firstName} {p.guest.lastName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {p.guest.city || 'Italia'} · {p.guest.email}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <div className={`font-semibold ${p.tier.textColor}`}>
                      {p.tier.label}
                      {p.tier.discountPct > 0 && (
                        <span className="text-slate-500 font-normal">
                          {' '}
                          · -{p.tier.discountPct}% diretto
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 min-w-[160px]">
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${p.progressPct}%`,
                          backgroundColor: p.tier.accentColor,
                        }}
                      />
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-1">
                      {p.nextTier
                        ? `-${p.pointsToNextTier} pt a ${p.nextTier.label}`
                        : 'Livello massimo raggiunto'}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    <div className="font-semibold text-slate-900">
                      {p.staysCount} sogg.
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatEur(p.totalSpend)}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    <div className="font-bold text-indigo-700 text-sm">
                      {p.pointsBalance} pt
                    </div>
                    {p.redeemedPoints > 0 && (
                      <div className="text-[11px] text-slate-400">
                        -{p.redeemedPoints} riscattati
                      </div>
                    )}
                  </td>

                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleCopy(p.promoCode, 'Codice fedeltà')}
                      className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-slate-700 hover:text-indigo-700"
                    >
                      <span>{p.promoCode}</span>
                      {copiedCode === p.promoCode ? (
                        <CheckIcon className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <CopyIcon className="w-3 h-3 text-slate-400" />
                      )}
                    </button>
                  </td>

                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onAddTransaction({
                            guestId: p.guest.id,
                            type: 'bonus',
                            points: 50,
                            description: 'Bonus rapido ospitalità (+50 pt)',
                          });
                          onNotify(`+50 pt assegnati a ${p.guest.firstName}`);
                        }}
                        className="px-2.5 py-1 rounded-md border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                      >
                        +50 pt
                      </button>
                      <button
                        type="button"
                        onClick={() => onWriteEmailForGuest(p.guest.id)}
                        aria-label={`Scrivi email AI a ${p.guest.firstName}`}
                        className="p-1.5 rounded-md text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition-colors"
                      >
                        <MailIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Transaction & Voucher Log */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-display text-sm font-bold text-slate-900">
            Registro Movimenti Punti &amp; Voucher Riscattati
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {transactions.length} operazioni
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {transactions.map((tx) => {
            const g = guests.find((guest) => guest.id === tx.guestId);
            const isRedeem = tx.points < 0;
            return (
              <div
                key={tx.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900">
                    {g ? `${g.firstName} ${g.lastName}` : 'Ospite'} · {tx.description}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2">
                    <span className="font-mono">{tx.createdAt}</span>
                    {tx.voucherCode && (
                      <button
                        type="button"
                        onClick={() => handleCopy(tx.voucherCode!, 'Voucher')}
                        className="font-mono font-semibold text-indigo-700 hover:underline"
                      >
                        Voucher: {tx.voucherCode}
                      </button>
                    )}
                  </div>
                </div>
                <div
                  className={`font-mono tabular-nums font-bold shrink-0 ${
                    isRedeem ? 'text-amber-700' : 'text-emerald-700'
                  }`}
                >
                  {tx.points > 0 ? `+${tx.points}` : tx.points} pt
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Grant Bonus Modal */}
      {bonusModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bonus-modal-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md animate-modal-in overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 id="bonus-modal-title" className="font-display text-base font-bold text-slate-900">
                Assegna Bonus Punti
              </h3>
              <button
                type="button"
                onClick={() => setBonusModalOpen(false)}
                aria-label="Chiudi"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleGrantBonusSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ospite
                </label>
                <select
                  value={bonusGuestId}
                  onChange={(e) => setBonusGuestId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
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
                  Punti da accreditare
                </label>
                <input
                  type="number"
                  min={10}
                  max={2000}
                  step={10}
                  value={bonusPoints}
                  onChange={(e) => setBonusPoints(Math.max(10, Number(e.target.value) || 50))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Motivazione
                </label>
                <input
                  type="text"
                  required
                  value={bonusReason}
                  onChange={(e) => setBonusReason(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBonusModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
                >
                  Accredita Punti
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Reward Modal */}
      {rewardModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reward-modal-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md animate-modal-in overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 id="reward-modal-title" className="font-display text-base font-bold text-slate-900">
                Aggiungi Premio al Catalogo
              </h3>
              <button
                type="button"
                onClick={() => setRewardModalOpen(false)}
                aria-label="Chiudi"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddRewardSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nome Premio *
                </label>
                <input
                  type="text"
                  required
                  value={rwTitle}
                  onChange={(e) => setRwTitle(e.target.value)}
                  placeholder="Es. Transfer Stazione Omaggio"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Costo in punti
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={5000}
                    step={50}
                    value={rwCost}
                    onChange={(e) => setRwCost(Math.max(50, Number(e.target.value) || 100))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Categoria
                  </label>
                  <select
                    value={rwCategory}
                    onChange={(e) => setRwCategory(e.target.value as LoyaltyReward['category'])}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    {REWARD_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Descrizione
                </label>
                <textarea
                  rows={2}
                  value={rwDesc}
                  onChange={(e) => setRwDesc(e.target.value)}
                  placeholder="Dettagli per la riscossione..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRewardModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
                >
                  Salva Premio
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default LoyaltyProgram;
