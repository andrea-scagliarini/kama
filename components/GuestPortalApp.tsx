import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  INITIAL_REMOTE_CHECKIN_CONFIG,
  INITIAL_ROOM_LOCKS,
} from '../constants';
import {
  extractGuestDocumentOcr,
  generatePersonalizedUpsellOffers,
} from '../services/geminiService';
import { buildGuestPortalShareUrl } from '../services/guestPortalService';
import {
  AIUpsellRecommendationBundle,
  Booking,
  Guest,
  GuestDocumentOcrData,
  GuestPortalSubmission,
  PropertyDocument,
  PropertyLocationConfig,
  Room,
  UpsellCategory,
  UpsellOrder,
  UpsellOrderStatus,
  UpsellServiceItem,
} from '../types';
import {
  BrandHomeIcon,
  CalendarIcon,
  CheckIcon,
  ChevronLeftIcon,
  CopyIcon,
  EyeIcon,
  GiftIcon,
  KeyIcon,
  MapPinIcon,
  PlusIcon,
  QrCodeIcon,
  ShieldCheckIcon,
  SparklesIcon,
  UploadIcon,
} from './Icons';

interface GuestPortalAppProps {
  rooms: Room[];
  bookings: Booking[];
  guests: Guest[];
  propertyLocation: PropertyLocationConfig;
  upsellServices: UpsellServiceItem[];
  upsellOrders: UpsellOrder[];
  submissions: Record<string, GuestPortalSubmission>;
  initialBookingId?: string;
  standalone?: boolean;
  onExitStandalone?: () => void;
  onEnterStandalone?: (bookingId: string) => void;
  onAddUpsellService: (service: Omit<UpsellServiceItem, 'id'>) => void;
  onToggleUpsellService: (serviceId: string) => void;
  onCreateUpsellOrder: (order: Omit<UpsellOrder, 'id' | 'createdAt' | 'status'>) => void;
  onUpdateUpsellOrderStatus: (orderId: string, status: UpsellOrderStatus) => void;
  onSaveSubmission: (submission: GuestPortalSubmission) => void;
  onArchiveDocument: (doc: Omit<PropertyDocument, 'id'>) => void;
  onNotify: (msg: string) => void;
  headerActions?: React.ReactNode;
}

const CATEGORY_LABELS: Record<UpsellCategory, string> = {
  comfort: 'Comfort & Relax',
  food: 'Food & Wine',
  mobility: 'Mobilità & Transfer',
  experience: 'Esperienze Locali',
};

const ORDER_STATUS_META: Record<
  UpsellOrderStatus,
  { label: string; colorClass: string }
> = {
  pending: { label: 'In attesa', colorClass: 'text-amber-700' },
  confirmed: { label: 'Confermato', colorClass: 'text-indigo-700' },
  delivered: { label: 'Consegnato', colorClass: 'text-emerald-700' },
  cancelled: { label: 'Annullato', colorClass: 'text-slate-400' },
};

const calculateNights = (checkIn: string, checkOut: string): number => {
  const s = new Date(checkIn).getTime();
  const e = new Date(checkOut).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return 1;
  return Math.max(1, Math.round((e - s) / (1000 * 60 * 60 * 24)));
};

const formatDateShort = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('it-IT', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const createEmptyOcr = (guest?: Guest): GuestDocumentOcrData => ({
  firstName: guest?.firstName ?? '',
  lastName: guest?.lastName ?? '',
  documentType: 'Carta d’Identità Elettronica',
  documentNumber: '',
  nationality: 'Italiana',
  dateOfBirth: '',
  expiryDate: '',
  confidenceNote: '',
});

const GuestPortalApp: React.FC<GuestPortalAppProps> = ({
  rooms,
  bookings,
  guests,
  propertyLocation,
  upsellServices,
  upsellOrders,
  submissions,
  initialBookingId,
  standalone = false,
  onExitStandalone,
  onEnterStandalone,
  onAddUpsellService,
  onToggleUpsellService,
  onCreateUpsellOrder,
  onUpdateUpsellOrderStatus,
  onSaveSubmission,
  onArchiveDocument,
  onNotify,
  headerActions,
}) => {
  const activeBookings = useMemo(
    () => bookings.filter((b) => b.status !== 'cancelled'),
    [bookings]
  );

  const [selectedBookingId, setSelectedBookingId] = useState<string>(() => {
    if (initialBookingId && bookings.some((b) => b.id === initialBookingId)) {
      return initialBookingId;
    }
    return activeBookings[0]?.id ?? bookings[0]?.id ?? '';
  });

  useEffect(() => {
    if (initialBookingId && bookings.some((b) => b.id === initialBookingId)) {
      setSelectedBookingId(initialBookingId);
    }
  }, [initialBookingId, bookings]);

  const [studioMode, setStudioMode] = useState<'host' | 'guest-preview'>('host');
  const [guestTab, setGuestTab] = useState<'checkin' | 'access' | 'extras'>('checkin');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | UpsellOrderStatus>('all');
  const [guestCategoryFilter, setGuestCategoryFilter] = useState<'all' | UpsellCategory>('all');
  const [hostCategoryFilter, setHostCategoryFilter] = useState<'all' | UpsellCategory>('all');

  // QR code state
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  // AI Upsell offers cached per booking
  const [aiOffersByBooking, setAiOffersByBooking] = useState<
    Record<string, AIUpsellRecommendationBundle>
  >({});
  const [loadingAiUpsell, setLoadingAiUpsell] = useState(false);
  const [aiUpsellError, setAiUpsellError] = useState<string | null>(null);

  // Guest Self Check-in & OCR state
  const selectedBooking = useMemo(
    () =>
      bookings.find((b) => b.id === selectedBookingId) ??
      activeBookings[0] ??
      bookings[0],
    [bookings, activeBookings, selectedBookingId]
  );
  const selectedGuest = useMemo(
    () => guests.find((g) => g.id === selectedBooking?.guestId),
    [guests, selectedBooking]
  );
  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedBooking?.roomId),
    [rooms, selectedBooking]
  );
  const selectedRoomLock = useMemo(
    () => INITIAL_ROOM_LOCKS.find((l) => l.roomId === selectedRoom?.id),
    [selectedRoom]
  );

  const existingSubmission = selectedBooking
    ? submissions[selectedBooking.id]
    : undefined;

  const [docPreviewUrl, setDocPreviewUrl] = useState<string>('');
  const [docFileName, setDocFileName] = useState<string>('');
  const [docMimeType, setDocMimeType] = useState<string>('image/jpeg');
  const [docFileSizeLabel, setDocFileSizeLabel] = useState<string>('');
  const [ocrFields, setOcrFields] = useState<GuestDocumentOcrData>(() =>
    createEmptyOcr(selectedGuest)
  );
  const [arrivalTime, setArrivalTime] = useState<string>('15:00 - 17:00');
  const [specialRequests, setSpecialRequests] = useState<string>('');
  const [privacyAccepted, setPrivacyAccepted] = useState<boolean>(false);
  const [ocrLoading, setOcrLoading] = useState<boolean>(false);
  const [ocrError, setOcrError] = useState<string | null>(null);

  // Sync guest form whenever selected booking changes
  useEffect(() => {
    if (!selectedBooking) return;
    const saved = submissions[selectedBooking.id];
    if (saved) {
      setOcrFields(saved.ocrData);
      setArrivalTime(saved.estimatedArrivalTime);
      setSpecialRequests(saved.specialRequests);
      setPrivacyAccepted(saved.privacyAccepted);
      setDocPreviewUrl(saved.documentPreviewDataUrl ?? '');
      setDocFileName(saved.documentPreviewDataUrl ? 'documento-identita.jpg' : '');
    } else {
      setOcrFields(createEmptyOcr(selectedGuest));
      setArrivalTime('15:00 - 17:00');
      setSpecialRequests('');
      setPrivacyAccepted(false);
      setDocPreviewUrl('');
      setDocFileName('');
    }
    setOcrError(null);
    setAiUpsellError(null);
  }, [selectedBooking?.id, selectedGuest?.id]);

  // Shareable URL + QR Code generation
  const shareUrl = useMemo(
    () => (selectedBooking ? buildGuestPortalShareUrl(selectedBooking.id) : ''),
    [selectedBooking]
  );

  useEffect(() => {
    let active = true;
    if (!shareUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(shareUrl, {
      width: 200,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [shareUrl]);

  // Guest Extra Ordering local draft inputs per serviceId
  const [extraQuantities, setExtraQuantities] = useState<Record<string, number>>({});
  const [extraNotes, setExtraNotes] = useState<Record<string, string>>({});

  // Host "Add new extra service" form
  const [showNewServiceForm, setShowNewServiceForm] = useState(false);
  const [newSvcTitle, setNewSvcTitle] = useState('');
  const [newSvcCategory, setNewSvcCategory] = useState<UpsellCategory>('experience');
  const [newSvcPrice, setNewSvcPrice] = useState('35');
  const [newSvcUnit, setNewSvcUnit] = useState('a soggiorno');
  const [newSvcLeadTime, setNewSvcLeadTime] = useState('Richiedibile fino a 12h prima');
  const [newSvcDescription, setNewSvcDescription] = useState('');

  // Host KPIs
  const kpis = useMemo(() => {
    const confirmedOrders = upsellOrders.filter(
      (o) => o.status === 'confirmed' || o.status === 'delivered'
    );
    const pendingOrders = upsellOrders.filter((o) => o.status === 'pending');
    const confirmedRevenue = confirmedOrders.reduce((acc, o) => acc + o.totalEur, 0);
    const pendingRevenue = pendingOrders.reduce((acc, o) => acc + o.totalEur, 0);
    const completedCheckins = (
      Object.values(submissions) as GuestPortalSubmission[]
    ).filter((s) => s.completed).length;
    const activeServicesCount = upsellServices.filter((s) => s.active).length;
    return {
      confirmedRevenue,
      confirmedOrdersCount: confirmedOrders.length,
      pendingOrdersCount: pendingOrders.length,
      pendingRevenue,
      completedCheckins,
      activeServicesCount,
    };
  }, [upsellOrders, submissions, upsellServices]);

  const filteredHostOrders = useMemo(() => {
    if (orderStatusFilter === 'all') return upsellOrders;
    return upsellOrders.filter((o) => o.status === orderStatusFilter);
  }, [upsellOrders, orderStatusFilter]);

  const filteredHostServices = useMemo(() => {
    if (hostCategoryFilter === 'all') return upsellServices;
    return upsellServices.filter((s) => s.category === hostCategoryFilter);
  }, [upsellServices, hostCategoryFilter]);

  const bookingOrders = useMemo(
    () =>
      selectedBooking
        ? upsellOrders.filter((o) => o.bookingId === selectedBooking.id)
        : [],
    [upsellOrders, selectedBooking]
  );

  const activeGuestServices = useMemo(() => {
    const active = upsellServices.filter((s) => s.active);
    if (guestCategoryFilter === 'all') return active;
    return active.filter((s) => s.category === guestCategoryFilter);
  }, [upsellServices, guestCategoryFilter]);

  const currentAiOffer = selectedBooking
    ? aiOffersByBooking[selectedBooking.id]
    : undefined;

  const isCheckInUnlocked = Boolean(
    existingSubmission?.completed || selectedBooking?.status === 'checked-in'
  );

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`${label} copiato negli appunti`);
    } catch {
      onNotify(`Impossibile copiare ${label}`);
    }
  };

  const handleGenerateAiUpsell = async () => {
    if (!selectedBooking || !selectedGuest || !selectedRoom) return;
    setLoadingAiUpsell(true);
    setAiUpsellError(null);
    const activeCatalog = upsellServices.filter((s) => s.active);
    const nights = calculateNights(selectedBooking.checkIn, selectedBooking.checkOut);
    try {
      const bundle = await generatePersonalizedUpsellOffers({
        guest: selectedGuest,
        booking: selectedBooking,
        room: selectedRoom,
        nights,
        availableServices: activeCatalog.map((s) => ({
          id: s.id,
          title: s.title,
          description: s.description,
          category: s.category,
          priceEur: s.priceEur,
          unitLabel: s.unitLabel,
        })),
      });

      setAiOffersByBooking((prev) => ({
        ...prev,
        [selectedBooking.id]: bundle,
      }));
      onNotify('Proposta upselling personalizzata generata con AI');
    } catch (error) {
      setAiUpsellError(
        error instanceof Error
          ? error.message
          : 'Impossibile generare la proposta upselling AI in questo momento.'
      );
    } finally {
      setLoadingAiUpsell(false);
    }
  };

  const handleDocumentFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setOcrError('Seleziona un file immagine (JPG, PNG o WebP) del documento.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setOcrError('L’immagine supera 5 MB. Ridimensiona la foto prima di caricarla.');
      return;
    }
    setOcrError(null);
    setDocFileName(file.name);
    setDocMimeType(file.type || 'image/jpeg');
    setDocFileSizeLabel(
      file.size >= 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.max(1, Math.round(file.size / 1024))} KB`
    );

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDocPreviewUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRunOcr = async () => {
    if (!docPreviewUrl) {
      setOcrError('Carica prima la foto del documento di identità.');
      return;
    }
    setOcrLoading(true);
    setOcrError(null);
    try {
      const data = await extractGuestDocumentOcr(docPreviewUrl, docMimeType);
      setOcrFields((prev) => ({
        firstName: data.firstName || prev.firstName,
        lastName: data.lastName || prev.lastName,
        documentType: data.documentType || prev.documentType,
        documentNumber: data.documentNumber || prev.documentNumber,
        nationality: data.nationality || prev.nationality,
        dateOfBirth: data.dateOfBirth || prev.dateOfBirth,
        expiryDate: data.expiryDate || prev.expiryDate,
        confidenceNote: data.confidenceNote,
      }));
      onNotify('Dati documento estratti tramite OCR AI');
    } catch (error) {
      setOcrError(
        error instanceof Error
          ? error.message
          : 'Lettura OCR non riuscita. Puoi completare i campi manualmente.'
      );
    } finally {
      setOcrLoading(false);
    }
  };

  const handleSubmitSelfCheckIn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBooking || !selectedRoom) return;
    if (!ocrFields.firstName.trim() || !ocrFields.lastName.trim() || !ocrFields.documentNumber.trim()) {
      setOcrError('Compila nome, cognome e numero documento prima di confermare.');
      return;
    }
    if (!privacyAccepted) {
      setOcrError('Accetta l’informativa privacy e comunicazione Alloggiati Web.');
      return;
    }

    setOcrError(null);
    const nowTime = new Date().toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const submission: GuestPortalSubmission = {
      bookingId: selectedBooking.id,
      completed: true,
      submittedAt: `Oggi, ${nowTime}`,
      estimatedArrivalTime: arrivalTime,
      specialRequests: specialRequests.trim(),
      privacyAccepted: true,
      ocrData: ocrFields,
      documentPreviewDataUrl: docPreviewUrl || undefined,
      archivedToDocuments: true,
    };

    onSaveSubmission(submission);

    if (!existingSubmission?.archivedToDocuments) {
      const todayIso = new Date().toISOString().slice(0, 10);
      onArchiveDocument({
        title: `Self Check-in ${ocrFields.firstName} ${ocrFields.lastName} — ${ocrFields.documentType}`,
        category: 'alloggiati',
        status: 'verified',
        referenceCode: ocrFields.documentNumber.toUpperCase(),
        uploadedAt: todayIso,
        expiresAt: ocrFields.expiryDate || undefined,
        guestId: selectedBooking.guestId,
        bookingId: selectedBooking.id,
        roomId: selectedBooking.roomId,
        fileName: docFileName || `documento-${selectedBooking.id}.jpg`,
        fileSizeLabel: docFileSizeLabel || 'OCR Digitale',
        mimeType: docPreviewUrl ? docMimeType : 'application/json',
        fileDataUrl: docPreviewUrl || undefined,
        questuraSent: false,
        notes: `Acquisito via Portale Ospite · Nazionalità: ${ocrFields.nationality || 'N/D'} · Nascita: ${ocrFields.dateOfBirth || 'N/D'} · Arrivo previsto: ${arrivalTime}${specialRequests.trim() ? ` · Note: ${specialRequests.trim()}` : ''}`,
      });
    }

    setGuestTab('access');
  };

  const handleGuestOrderExtra = (service: UpsellServiceItem) => {
    if (!selectedBooking) return;
    const qty = Math.max(1, extraQuantities[service.id] ?? 1);
    const note = (extraNotes[service.id] ?? '').trim();
    onCreateUpsellOrder({
      bookingId: selectedBooking.id,
      guestId: selectedBooking.guestId,
      roomId: selectedBooking.roomId,
      serviceId: service.id,
      serviceTitle: service.title,
      quantity: qty,
      unitPriceEur: service.priceEur,
      totalEur: qty * service.priceEur,
      preferredTimeOrNote: note || service.leadTimeHint,
    });
    setExtraNotes((prev) => ({ ...prev, [service.id]: '' }));
    setExtraQuantities((prev) => ({ ...prev, [service.id]: 1 }));
  };

  const handleCreateHostService = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = Number(newSvcPrice);
    if (!newSvcTitle.trim() || Number.isNaN(parsedPrice) || parsedPrice <= 0) {
      onNotify('Inserisci un titolo e un prezzo valido per il servizio extra');
      return;
    }
    onAddUpsellService({
      title: newSvcTitle.trim(),
      description:
        newSvcDescription.trim() ||
        'Servizio boutique riservato agli ospiti di Villa Alba Marina.',
      category: newSvcCategory,
      priceEur: Math.round(parsedPrice),
      unitLabel: newSvcUnit.trim() || 'a soggiorno',
      leadTimeHint: newSvcLeadTime.trim() || 'Su richiesta in struttura',
      active: true,
    });
    setNewSvcTitle('');
    setNewSvcDescription('');
    setNewSvcPrice('35');
    setShowNewServiceForm(false);
  };

  // --- REUSABLE GUEST WEB APP VIEW ---
  const renderGuestWebApp = () => {
    if (!selectedBooking || !selectedRoom) {
      return (
        <div className="surface-card p-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            Nessuna prenotazione disponibile per aprire il Portale Ospite.
          </p>
        </div>
      );
    }

    const nights = calculateNights(selectedBooking.checkIn, selectedBooking.checkOut);
    const guestOrdersTotal = bookingOrders
      .filter((o) => o.status !== 'cancelled')
      .reduce((acc, o) => acc + o.totalEur, 0);

    return (
      <div className="max-w-2xl mx-auto space-y-5">
        {/* Boutique Welcome Hero */}
        <div className="relative rounded-2xl overflow-hidden border border-slate-200/80 shadow-lg bg-slate-900">
          <img
            src={selectedRoom.imageUrl}
            alt={selectedRoom.name}
            className="w-full h-56 sm:h-64 object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-slate-950/15" />

          <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-2 text-xs text-white/90">
            <span className="inline-flex items-center gap-1.5 font-medium tracking-tight">
              <BrandHomeIcon className="w-3.5 h-3.5 text-indigo-300" />
              {propertyLocation.name}
            </span>
            <span className="font-mono tabular-nums text-[11px] text-white/80">
              Rif. {selectedBooking.id.toUpperCase()}
            </span>
          </div>

          <div className="absolute bottom-4 left-5 right-5 text-white">
            <p className="text-xs font-medium text-indigo-200 tracking-wide">
              Benvenuto{selectedGuest ? `, ${selectedGuest.firstName}` : ''}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mt-0.5">
              {selectedRoom.name}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-200">
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <CalendarIcon className="w-3.5 h-3.5 text-indigo-300" />
                {formatDateShort(selectedBooking.checkIn)} →{' '}
                {formatDateShort(selectedBooking.checkOut)}
              </span>
              <span className="text-white/40">·</span>
              <span className="font-mono tabular-nums">
                {nights} {nights === 1 ? 'notte' : 'notti'}
              </span>
              <span className="text-white/40">·</span>
              <span>
                {selectedBooking.guestsCount}{' '}
                {selectedBooking.guestsCount === 1 ? 'ospite' : 'ospiti'}
              </span>
              <span className="text-white/40">·</span>
              <span
                className={
                  isCheckInUnlocked ? 'text-emerald-300 font-semibold' : 'text-amber-200 font-medium'
                }
              >
                {isCheckInUnlocked ? 'Check-in verificato' : 'Self Check-in da completare'}
              </span>
            </div>
          </div>
        </div>

        {/* Segmented Guest Navigation */}
        <div
          role="tablist"
          aria-label="Sezioni portale ospite"
          className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/70"
        >
          {[
            { id: 'checkin' as const, label: '1. Self Check-in', Icon: ShieldCheckIcon },
            { id: 'access' as const, label: '2. Accesso Smart', Icon: KeyIcon },
            { id: 'extras' as const, label: '3. Servizi Extra', Icon: GiftIcon },
          ].map(({ id, label, Icon }) => {
            const active = guestTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setGuestTab(id)}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg text-xs font-semibold transition-all btn-tactile ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    active ? 'text-indigo-600' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: SELF CHECK-IN & AI OCR */}
        {guestTab === 'checkin' && (
          <div className="surface-card p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Self Check-in Digitale &amp; OCR Documento
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Carica una foto del documento per compilare automaticamente i dati Alloggiati Web e sbloccare i PIN d’ingresso.
                </p>
              </div>
              {existingSubmission?.completed && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <CheckIcon className="w-3.5 h-3.5" />
                  Completato ({existingSubmission.submittedAt})
                </span>
              )}
            </div>

            {/* Document Upload + AI OCR Trigger */}
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    <UploadIcon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900">
                      Foto Carta d’Identità o Passaporto
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {docFileName
                        ? `${docFileName}${docFileSizeLabel ? ` · ${docFileSizeLabel}` : ''}`
                        : 'JPG, PNG o WebP · max 5 MB'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors btn-tactile">
                    <UploadIcon className="w-3.5 h-3.5" />
                    <span>{docPreviewUrl ? 'Cambia foto' : 'Carica foto'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleDocumentFileChange}
                      className="sr-only"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={handleRunOcr}
                    disabled={!docPreviewUrl || ocrLoading}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors btn-tactile"
                  >
                    <SparklesIcon className="w-3.5 h-3.5" />
                    <span>{ocrLoading ? 'Lettura AI...' : 'Estrai dati con OCR AI'}</span>
                  </button>
                </div>
              </div>

              {docPreviewUrl && (
                <div className="flex flex-col sm:flex-row items-start gap-3 pt-2 border-t border-slate-200/70">
                  <img
                    src={docPreviewUrl}
                    alt="Anteprima documento caricato"
                    className="w-36 h-24 object-cover rounded-lg border border-slate-200 bg-white shrink-0"
                  />
                  <div className="text-xs text-slate-600 space-y-1">
                    <p className="font-medium text-slate-800">
                      Immagine pronta per la verifica OCR AI
                    </p>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      I dati estratti sono modificabili prima dell’invio. Il documento verrà archiviato in modo sicuro per la comunicazione obbligatoria alla Questura.
                    </p>
                    {ocrFields.confidenceNote && (
                      <p className="text-[11px] font-medium text-indigo-700">
                        Nota AI: {ocrFields.confidenceNote}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {ocrError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium"
              >
                {ocrError}
              </div>
            )}

            {/* Editable Alloggiati Web Form */}
            <form onSubmit={handleSubmitSelfCheckIn} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nome
                  </label>
                  <input
                    type="text"
                    required
                    value={ocrFields.firstName}
                    onChange={(e) =>
                      setOcrFields((prev) => ({ ...prev, firstName: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Cognome
                  </label>
                  <input
                    type="text"
                    required
                    value={ocrFields.lastName}
                    onChange={(e) =>
                      setOcrFields((prev) => ({ ...prev, lastName: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tipo Documento
                  </label>
                  <select
                    value={ocrFields.documentType}
                    onChange={(e) =>
                      setOcrFields((prev) => ({ ...prev, documentType: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    <option value="Carta d’Identità Elettronica">Carta d’Identità Elettronica</option>
                    <option value="Passaporto">Passaporto</option>
                    <option value="Patente di Guida">Patente di Guida</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Numero Documento
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="es. CA48291KL"
                    value={ocrFields.documentNumber}
                    onChange={(e) =>
                      setOcrFields((prev) => ({
                        ...prev,
                        documentNumber: e.target.value.toUpperCase(),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nazionalità
                  </label>
                  <input
                    type="text"
                    value={ocrFields.nationality}
                    onChange={(e) =>
                      setOcrFields((prev) => ({ ...prev, nationality: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Data di Nascita
                  </label>
                  <input
                    type="date"
                    value={ocrFields.dateOfBirth}
                    onChange={(e) =>
                      setOcrFields((prev) => ({ ...prev, dateOfBirth: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Scadenza Documento
                  </label>
                  <input
                    type="date"
                    value={ocrFields.expiryDate}
                    onChange={(e) =>
                      setOcrFields((prev) => ({ ...prev, expiryDate: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Orario di Arrivo Stimato
                  </label>
                  <select
                    value={arrivalTime}
                    onChange={(e) => setArrivalTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    <option value="14:00 - 15:00">14:00 - 15:00 (Early Check-in)</option>
                    <option value="15:00 - 17:00">15:00 - 17:00</option>
                    <option value="17:00 - 19:00">17:00 - 19:00</option>
                    <option value="19:00 - 21:00">19:00 - 21:00</option>
                    <option value="Dopo le 21:00 (Self Check-in)">
                      Dopo le 21:00 (Self Check-in Smart)
                    </option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Richieste speciali o preferenze colazione (opzionale)
                </label>
                <textarea
                  rows={2}
                  value={specialRequests}
                  onChange={(e) => setSpecialRequests(e.target.value)}
                  placeholder="Es. allergie alimentari, cuscini anallergici, culla..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={privacyAccepted}
                  onChange={(e) => setPrivacyAccepted(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>
                  Confermo la veridicità dei dati e autorizzo l’archiviazione per la comunicazione obbligatoria al Portale Alloggiati Web (Art. 109 TULPS).
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <span className="text-[11px] text-slate-500">
                  I codici Smart Lock si sbloccano subito dopo la conferma.
                </span>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm shadow-indigo-600/20 transition-colors btn-tactile"
                >
                  <CheckIcon className="w-3.5 h-3.5" />
                  <span>
                    {existingSubmission?.completed
                      ? 'Aggiorna Dati Check-in'
                      : 'Conferma Self Check-in'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* TAB 2: SMART ACCESS & STAY GUIDE */}
        {guestTab === 'access' && (
          <div className="space-y-4">
            <div className="surface-card p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    Codici di Accesso Digitali
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedRoomLock
                      ? `${selectedRoomLock.lockModel} · Camera ${selectedRoom.id}`
                      : `Accesso Smart · Camera ${selectedRoom.id}`}
                  </p>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    isCheckInUnlocked ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {isCheckInUnlocked ? 'Codici attivi' : 'Bloccati fino al check-in'}
                </span>
              </div>

              {!isCheckInUnlocked ? (
                <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-amber-900 space-y-0.5">
                    <p className="font-semibold">
                      Completa prima il Self Check-in Digitale
                    </p>
                    <p className="text-amber-800/90">
                      Per motivi di sicurezza i PIN di cancello, portone e camera vengono mostrati subito dopo l’invio del documento.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGuestTab('checkin')}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white whitespace-nowrap shrink-0 btn-tactile"
                  >
                    Vai al Self Check-in
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    {
                      label: 'Cancello Esterno',
                      code: INITIAL_REMOTE_CHECKIN_CONFIG.gateCode,
                    },
                    {
                      label: 'Portone Principale',
                      code: INITIAL_REMOTE_CHECKIN_CONFIG.mainDoorCode,
                    },
                    {
                      label: `Camera ${selectedRoom.id}`,
                      code: selectedRoomLock?.activePin ?? '4821',
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col justify-between gap-2"
                    >
                      <span className="text-[11px] font-medium text-slate-500">
                        {item.label}
                      </span>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono tabular-nums text-xl font-bold tracking-wider text-slate-900">
                          {item.code}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyText(item.code, item.label)}
                          aria-label={`Copia PIN ${item.label}`}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-white transition-colors"
                        >
                          <CopyIcon className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Wi-Fi & Practical Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="surface-card p-5 space-y-3">
                <h4 className="font-display text-sm font-bold text-slate-900">
                  Wi-Fi Fibra ad Alta Velocità
                </h4>
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100">
                    <span className="text-slate-500">Rete (SSID)</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {INITIAL_REMOTE_CHECKIN_CONFIG.wifiSsid}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 py-1.5">
                    <span className="text-slate-500">Password</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-semibold text-slate-900">
                        {INITIAL_REMOTE_CHECKIN_CONFIG.wifiPassword}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(
                            INITIAL_REMOTE_CHECKIN_CONFIG.wifiPassword,
                            'Password Wi-Fi'
                          )
                        }
                        aria-label="Copia password Wi-Fi"
                        className="p-1 rounded text-slate-400 hover:text-indigo-600"
                      >
                        <CopyIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="surface-card p-5 space-y-3">
                <h4 className="font-display text-sm font-bold text-slate-900">
                  Orari &amp; Posizione
                </h4>
                <div className="space-y-2 text-xs text-slate-600">
                  <div className="flex items-center justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Check-in / Check-out</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {INITIAL_REMOTE_CHECKIN_CONFIG.checkInFrom} ·{' '}
                      {INITIAL_REMOTE_CHECKIN_CONFIG.checkOutBy}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">Colazione in terrazza</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {INITIAL_REMOTE_CHECKIN_CONFIG.breakfastHours}
                    </span>
                  </div>
                  <div className="flex items-start gap-1.5 pt-1 text-[11px] text-slate-500">
                    <MapPinIcon className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
                    <span>{propertyLocation.address}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: BOUTIQUE EXTRAS & UPSELLING */}
        {guestTab === 'extras' && (
          <div className="space-y-4">
            {/* AI Personalized Offer Highlight (if generated) */}
            {currentAiOffer && (
              <div className="rounded-2xl p-5 bg-gradient-to-br from-indigo-950 via-slate-900 to-indigo-900 text-white border border-indigo-400/20 shadow-md space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] text-indigo-200 font-medium">
                  <span className="inline-flex items-center gap-1.5">
                    <SparklesIcon className="w-3.5 h-3.5 text-indigo-300" />
                    Selezione personalizzata per il tuo soggiorno
                  </span>
                  {currentAiOffer.bundleDiscountPct > 0 && (
                    <span className="font-mono font-semibold text-emerald-300">
                      -{currentAiOffer.bundleDiscountPct}% sul pacchetto
                    </span>
                  )}
                </div>
                <h3 className="font-display text-lg font-bold tracking-tight">
                  {currentAiOffer.headline}
                </h3>
                <p className="text-xs text-slate-200/90 leading-relaxed">
                  {currentAiOffer.personalMessage}
                </p>
              </div>
            )}

            {/* Category Filter */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200/70">
                {(
                  [
                    { id: 'all', label: 'Tutti' },
                    { id: 'comfort', label: 'Comfort' },
                    { id: 'food', label: 'Food & Wine' },
                    { id: 'mobility', label: 'Mobilità' },
                    { id: 'experience', label: 'Esperienze' },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setGuestCategoryFilter(cat.id)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      guestCategoryFilter === cat.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
              {guestOrdersTotal > 0 && (
                <span className="text-xs text-slate-600 font-medium">
                  Extra nel soggiorno:{' '}
                  <strong className="font-mono tabular-nums text-indigo-700">
                    € {guestOrdersTotal}
                  </strong>
                </span>
              )}
            </div>

            {/* Extras Catalog Cards */}
            <div className="space-y-3">
              {activeGuestServices.map((svc) => {
                const isRecommended = currentAiOffer?.recommendedServiceIds.includes(svc.id);
                const qty = extraQuantities[svc.id] ?? 1;
                const note = extraNotes[svc.id] ?? '';
                return (
                  <div
                    key={svc.id}
                    className={`surface-card p-4 sm:p-5 space-y-3 ${
                      isRecommended ? 'ring-1 ring-indigo-500/40 bg-indigo-50/[0.18]' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1 max-w-md">
                        <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500">
                          <span>{CATEGORY_LABELS[svc.category]}</span>
                          {isRecommended && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="text-indigo-700 font-semibold inline-flex items-center gap-1">
                                <SparklesIcon className="w-3 h-3" />
                                Consigliato per te
                              </span>
                            </>
                          )}
                          {!isRecommended && svc.popular && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="text-amber-700 font-semibold">Più richiesto</span>
                            </>
                          )}
                        </div>
                        <h4 className="font-display text-base font-bold text-slate-900">
                          {svc.title}
                        </h4>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {svc.description}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-mono tabular-nums text-lg font-bold text-slate-900">
                          € {svc.priceEur}
                        </div>
                        <div className="text-[11px] text-slate-500">{svc.unitLabel}</div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2.5">
                      <input
                        type="text"
                        value={note}
                        onChange={(e) =>
                          setExtraNotes((prev) => ({ ...prev, [svc.id]: e.target.value }))
                        }
                        placeholder={svc.leadTimeHint}
                        className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="inline-flex items-center border border-slate-200 rounded-lg bg-white">
                          <button
                            type="button"
                            onClick={() =>
                              setExtraQuantities((prev) => ({
                                ...prev,
                                [svc.id]: Math.max(1, (prev[svc.id] ?? 1) - 1),
                              }))
                            }
                            aria-label="Riduci quantità"
                            className="px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                          >
                            −
                          </button>
                          <span className="px-2 font-mono tabular-nums text-xs font-semibold text-slate-900">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setExtraQuantities((prev) => ({
                                ...prev,
                                [svc.id]: Math.min(6, (prev[svc.id] ?? 1) + 1),
                              }))
                            }
                            aria-label="Aumenta quantità"
                            className="px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                          >
                            +
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleGuestOrderExtra(svc)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors whitespace-nowrap btn-tactile"
                        >
                          <PlusIcon className="w-3.5 h-3.5" />
                          <span>Aggiungi · € {qty * svc.priceEur}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Guest's Ordered Extras Receipt */}
            {bookingOrders.length > 0 && (
              <div className="surface-card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-display text-sm font-bold text-slate-900">
                    Le tue richieste extra ({bookingOrders.length})
                  </h4>
                  <span className="font-mono tabular-nums text-sm font-bold text-indigo-700">
                    Totale € {guestOrdersTotal}
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {bookingOrders.map((ord) => {
                    const st = ORDER_STATUS_META[ord.status];
                    return (
                      <div
                        key={ord.id}
                        className="py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">
                            {ord.quantity}× {ord.serviceTitle}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {ord.preferredTimeOrNote} · {ord.createdAt}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono tabular-nums font-bold text-slate-900">
                            € {ord.totalEur}
                          </p>
                          <p className={`text-[11px] font-semibold ${st.colorClass}`}>
                            {st.label}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  // --- STANDALONE FULL-SCREEN GUEST WEB APP SHELL ---
  if (standalone) {
    return (
      <div className="min-h-screen app-canvas-bg text-slate-900 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-xl border-b border-slate-200/80 px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <BrandHomeIcon className="w-4 h-4" />
            </span>
            <span className="font-display text-sm font-bold text-slate-900 truncate">
              {propertyLocation.name} · Guest Web App
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerActions}
            {onExitStandalone && (
              <button
                type="button"
                onClick={onExitStandalone}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 btn-tactile"
              >
                <ChevronLeftIcon className="w-3.5 h-3.5" />
                <span>Torna al Gestionale</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 py-6 sm:py-8">
          {renderGuestWebApp()}
        </main>

        <footer className="py-5 text-center text-[11px] text-slate-400 border-t border-slate-200/60 bg-white/50">
          {propertyLocation.name} · {propertyLocation.address}
        </footer>
      </div>
    );
  }

  // --- HOST STUDIO & EMBEDDED PREVIEW ---
  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header & Mode Switch */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Portale Ospite &amp; Upselling Automatico
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Web App dedicata agli ospiti con Self Check-in OCR AI, sblocco Smart Lock e vendita automatica di servizi extra.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-lg bg-slate-100 border border-slate-200/70">
            <button
              type="button"
              onClick={() => setStudioMode('host')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                studioMode === 'host'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Studio Gestione &amp; Upselling
            </button>
            <button
              type="button"
              onClick={() => setStudioMode('guest-preview')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                studioMode === 'guest-preview'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <EyeIcon className="w-3.5 h-3.5" />
              <span>Anteprima Guest Web App</span>
            </button>
          </div>

          {onEnterStandalone && selectedBooking && (
            <button
              type="button"
              onClick={() => onEnterStandalone(selectedBooking.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm shadow-indigo-600/20 transition-colors whitespace-nowrap btn-tactile"
            >
              <QrCodeIcon className="w-3.5 h-3.5" />
              <span>Apri Vista Ospite</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-card p-5">
          <p className="text-xs font-medium text-slate-500">Ricavi Extra Confermati</p>
          <p className="font-display font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
            € {kpis.confirmedRevenue}
          </p>
          <p className="text-xs text-emerald-700 font-medium mt-1 font-mono tabular-nums">
            {kpis.confirmedOrdersCount} ordini confermati/consegnati
          </p>
        </div>

        <div className="surface-card p-5">
          <p className="text-xs font-medium text-slate-500">Richieste Extra in Attesa</p>
          <p className="font-display font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
            {kpis.pendingOrdersCount}
          </p>
          <p className="text-xs text-amber-700 font-medium mt-1 font-mono tabular-nums">
            Valore potenziale € {kpis.pendingRevenue}
          </p>
        </div>

        <div className="surface-card p-5">
          <p className="text-xs font-medium text-slate-500">Self Check-in Digitali</p>
          <p className="font-display font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
            {kpis.completedCheckins} / {activeBookings.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Archiviazione automatica Alloggiati Web
          </p>
        </div>

        <div className="surface-card p-5">
          <p className="text-xs font-medium text-slate-500">Servizi Extra Attivi</p>
          <p className="font-display font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
            {kpis.activeServicesCount} / {upsellServices.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Acquistabili 24/7 dal Portale Ospite
          </p>
        </div>
      </div>

      {/* EMBEDDED GUEST PREVIEW MODE */}
      {studioMode === 'guest-preview' ? (
        <div className="space-y-5">
          <div className="surface-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <label
                htmlFor="preview-booking-select"
                className="text-xs font-semibold text-slate-700"
              >
                Simula portale come ospite:
              </label>
              <select
                id="preview-booking-select"
                value={selectedBookingId}
                onChange={(e) => setSelectedBookingId(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none"
              >
                {activeBookings.map((b) => {
                  const g = guests.find((item) => item.id === b.guestId);
                  const r = rooms.find((item) => item.id === b.roomId);
                  return (
                    <option key={b.id} value={b.id}>
                      {g ? `${g.firstName} ${g.lastName}` : b.guestId} · Camera {b.roomId}{' '}
                      {r ? `(${r.name})` : ''} · {b.checkIn}
                    </option>
                  );
                })}
              </select>
            </div>
            <p className="text-xs text-slate-500">
              Ogni check-in o ordine extra inviato qui si aggiorna in tempo reale nel gestionale.
            </p>
          </div>

          {renderGuestWebApp()}
        </div>
      ) : (
        /* HOST STUDIO MODE */
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* LEFT: Link, QR & AI Upsell Offer Studio */}
            <div className="xl:col-span-5 space-y-5">
              <div className="surface-card p-5 sm:p-6 space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Link Univoco, QR &amp; Offerta AI
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Seleziona un soggiorno per generare il pass digitale e un invito upselling personalizzato.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Soggiorno selezionato
                  </label>
                  <select
                    value={selectedBookingId}
                    onChange={(e) => setSelectedBookingId(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    {activeBookings.map((b) => {
                      const g = guests.find((item) => item.id === b.guestId);
                      const r = rooms.find((item) => item.id === b.roomId);
                      return (
                        <option key={b.id} value={b.id}>
                          {g ? `${g.firstName} ${g.lastName}` : b.guestId} · Cam. {b.roomId}{' '}
                          {r ? `(${r.name})` : ''} · {b.checkIn} → {b.checkOut}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* QR + Link Row */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row items-center gap-4">
                  <div className="w-28 h-28 rounded-xl bg-white border border-slate-200 p-2 flex items-center justify-center shrink-0">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt="QR Code Portale Ospite"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <QrCodeIcon className="w-8 h-8 text-slate-300" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-2.5 w-full">
                    <div className="text-xs">
                      <p className="font-semibold text-slate-900">
                        {selectedGuest
                          ? `${selectedGuest.firstName} ${selectedGuest.lastName}`
                          : 'Ospite'}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5 font-mono">
                        {shareUrl}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyText(shareUrl, 'Link Portale Ospite')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors btn-tactile"
                      >
                        <CopyIcon className="w-3.5 h-3.5" />
                        <span>Copia Link</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setStudioMode('guest-preview')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition-colors btn-tactile"
                      >
                        <EyeIcon className="w-3.5 h-3.5" />
                        <span>Testa Live</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* AI Upselling Proposal Generator */}
                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Proposta Upselling Personalizzata AI
                    </span>
                    <button
                      type="button"
                      onClick={handleGenerateAiUpsell}
                      disabled={loadingAiUpsell || !selectedBooking}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition-colors btn-tactile"
                    >
                      <SparklesIcon className="w-3.5 h-3.5" />
                      <span>{loadingAiUpsell ? 'Generazione...' : 'Genera con AI'}</span>
                    </button>
                  </div>

                  {aiUpsellError && (
                    <div
                      role="alert"
                      className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
                    >
                      {aiUpsellError}
                    </div>
                  )}

                  {currentAiOffer ? (
                    <div className="p-4 rounded-xl bg-indigo-50/50 border border-indigo-200/70 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-display font-bold text-slate-900 text-sm">
                          {currentAiOffer.headline}
                        </p>
                        {currentAiOffer.bundleDiscountPct > 0 && (
                          <span className="font-mono font-bold text-indigo-700 shrink-0">
                            -{currentAiOffer.bundleDiscountPct}%
                          </span>
                        )}
                      </div>
                      <p className="text-slate-600 leading-relaxed">
                        {currentAiOffer.reasoning}
                      </p>
                      <div className="p-3 rounded-lg bg-white border border-slate-200/80 text-slate-700 whitespace-pre-line leading-relaxed">
                        {currentAiOffer.personalMessage}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-slate-500">
                          {currentAiOffer.recommendedServiceIds.length} servizi evidenziati nel portale
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyText(
                              `${currentAiOffer.personalMessage}\n\nApri il tuo Portale Ospite: ${shareUrl}`,
                              'Messaggio invito upselling'
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-800"
                        >
                          <CopyIcon className="w-3.5 h-3.5" />
                          <span>Copia per WhatsApp / Email</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 leading-relaxed">
                      L’AI analizza tipo di camera, durata del soggiorno e note dell’ospite per proporre i 2–3 servizi extra più adatti e scrivere l’invito pronto da inviare.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT: Incoming Upsell Orders Queue */}
            <div className="xl:col-span-7 surface-card p-5 sm:p-6 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Coda Ordini Upselling
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Confermando una richiesta viene creato automaticamente un task operativo per lo staff.
                  </p>
                </div>

                <div className="inline-flex p-1 rounded-lg bg-slate-100 border border-slate-200/70">
                  {(
                    [
                      { id: 'all', label: 'Tutti' },
                      { id: 'pending', label: 'In attesa' },
                      { id: 'confirmed', label: 'Confermati' },
                      { id: 'delivered', label: 'Consegnati' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setOrderStatusFilter(f.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                        orderStatusFilter === f.id
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredHostOrders.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  Nessun ordine extra in questa vista.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 mt-2">
                  {filteredHostOrders.map((order) => {
                    const g = guests.find((item) => item.id === order.guestId);
                    const r = rooms.find((item) => item.id === order.roomId);
                    const st = ORDER_STATUS_META[order.status];
                    return (
                      <div
                        key={order.id}
                        className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                            <span className="font-semibold text-slate-800">
                              {g ? `${g.firstName} ${g.lastName}` : order.guestId}
                            </span>
                            <span>·</span>
                            <span>
                              Camera {order.roomId} {r ? `(${r.name})` : ''}
                            </span>
                            <span>·</span>
                            <span className="font-mono">{order.createdAt}</span>
                            <span>·</span>
                            <span className={`font-semibold ${st.colorClass}`}>
                              {st.label}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-slate-900">
                            {order.quantity}× {order.serviceTitle}
                          </p>
                          <p className="text-xs text-slate-500">
                            {order.preferredTimeOrNote}
                          </p>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          <span className="font-mono tabular-nums text-base font-bold text-slate-900">
                            € {order.totalEur}
                          </span>

                          <div className="flex items-center gap-1.5">
                            {order.status === 'pending' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateUpsellOrderStatus(order.id, 'confirmed')
                                  }
                                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors btn-tactile"
                                >
                                  Conferma
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateUpsellOrderStatus(order.id, 'cancelled')
                                  }
                                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-rose-700 hover:bg-rose-50 transition-colors"
                                >
                                  Annulla
                                </button>
                              </>
                            )}
                            {order.status === 'confirmed' && (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateUpsellOrderStatus(order.id, 'delivered')
                                }
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 transition-colors btn-tactile"
                              >
                                Segna Consegnato
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* BOTTOM: Upselling Catalog Management */}
          <div className="surface-card p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Catalogo Servizi Extra &amp; Esperienze
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Attiva, sospendi o aggiungi servizi acquistabili direttamente dagli ospiti nel portale.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex p-1 rounded-lg bg-slate-100 border border-slate-200/70">
                  {(
                    [
                      { id: 'all', label: 'Tutti' },
                      { id: 'comfort', label: 'Comfort' },
                      { id: 'food', label: 'Food' },
                      { id: 'mobility', label: 'Mobilità' },
                      { id: 'experience', label: 'Esperienze' },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setHostCategoryFilter(cat.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                        hostCategoryFilter === cat.id
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowNewServiceForm((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 transition-colors btn-tactile"
                >
                  <PlusIcon className="w-3.5 h-3.5" />
                  <span>{showNewServiceForm ? 'Chiudi Modulo' : 'Nuovo Servizio Extra'}</span>
                </button>
              </div>
            </div>

            {showNewServiceForm && (
              <form
                onSubmit={handleCreateHostService}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
              >
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Titolo servizio extra
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Es. Degustazione Vini Pugliesi in Terrazza"
                    value={newSvcTitle}
                    onChange={(e) => setNewSvcTitle(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Categoria
                  </label>
                  <select
                    value={newSvcCategory}
                    onChange={(e) => setNewSvcCategory(e.target.value as UpsellCategory)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="comfort">Comfort &amp; Relax</option>
                    <option value="food">Food &amp; Wine</option>
                    <option value="mobility">Mobilità &amp; Transfer</option>
                    <option value="experience">Esperienze Locali</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Prezzo (€)
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={newSvcPrice}
                    onChange={(e) => setNewSvcPrice(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Unità tariffaria
                  </label>
                  <input
                    type="text"
                    value={newSvcUnit}
                    onChange={(e) => setNewSvcUnit(e.target.value)}
                    placeholder="es. a coppia / a persona"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Preavviso / Orario
                  </label>
                  <input
                    type="text"
                    value={newSvcLeadTime}
                    onChange={(e) => setNewSvcLeadTime(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Descrizione per l’ospite
                  </label>
                  <input
                    type="text"
                    value={newSvcDescription}
                    onChange={(e) => setNewSvcDescription(e.target.value)}
                    placeholder="Descrivi cosa include il servizio..."
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowNewServiceForm(false)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 btn-tactile"
                  >
                    Salva nel Catalogo
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredHostServices.map((svc) => (
                <div
                  key={svc.id}
                  className={`p-4 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                    svc.active
                      ? 'bg-white border-slate-200/90'
                      : 'bg-slate-50/70 border-slate-200/60 opacity-70'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-slate-500">
                        {CATEGORY_LABELS[svc.category]}
                      </span>
                      <span className="font-mono tabular-nums font-bold text-slate-900 text-sm">
                        € {svc.priceEur}{' '}
                        <span className="font-sans font-normal text-[11px] text-slate-500">
                          {svc.unitLabel}
                        </span>
                      </span>
                    </div>
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      {svc.title}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {svc.description}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                    <span className="text-[11px] text-slate-400 truncate">
                      {svc.leadTimeHint}
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleUpsellService(svc.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors shrink-0 ${
                        svc.active
                          ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                          : 'text-slate-600 bg-slate-200/70 hover:bg-slate-200'
                      }`}
                    >
                      {svc.active ? 'Attivo' : 'Sospeso'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default GuestPortalApp;
