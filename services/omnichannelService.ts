import { authFetch } from './apiClient';
import {
  AIApiConfig,
  InboxAIAnalysis,
  InboxChannel,
  InboxIntent,
  InboxMessage,
  InboxThread,
  LiveVoiceName,
  PropertyLocationConfig,
  Room,
  UpsellServiceItem,
} from '../types';

export interface ChannelMeta {
  id: InboxChannel;
  label: string;
  shortLabel: string;
  textClass: string;
}

export const CHANNEL_META: Record<InboxChannel, ChannelMeta> = {
  whatsapp: {
    id: 'whatsapp',
    label: 'WhatsApp Business',
    shortLabel: 'WhatsApp',
    textClass: 'text-emerald-700',
  },
  booking: {
    id: 'booking',
    label: 'Booking.com',
    shortLabel: 'Booking',
    textClass: 'text-indigo-700',
  },
  airbnb: {
    id: 'airbnb',
    label: 'Airbnb Messaggi',
    shortLabel: 'Airbnb',
    textClass: 'text-rose-700',
  },
  email: {
    id: 'email',
    label: 'Email Diretta',
    shortLabel: 'Email',
    textClass: 'text-slate-700',
  },
  voice: {
    id: 'voice',
    label: 'Chiamata Concierge AI',
    shortLabel: 'Voce Live',
    textClass: 'text-amber-700',
  },
};

export const INTENT_LABELS: Record<InboxIntent, string> = {
  booking_inquiry: 'Richiesta Prenotazione',
  checkin_info: 'Info Check-in & Arrivo',
  upsell_request: 'Servizi Extra / Upsell',
  complaint: 'Segnalazione Prioritaria',
  local_tips: 'Consigli Territorio',
  general: 'Informazione Generale',
};

export const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'Inglese', native: 'English' },
  { code: 'de', name: 'Tedesco', native: 'Deutsch' },
  { code: 'fr', name: 'Francese', native: 'Français' },
  { code: 'es', name: 'Spagnolo', native: 'Español' },
  { code: 'it', name: 'Italiano', native: 'Italiano' },
  { code: 'pt', name: 'Portoghese', native: 'Português' },
  { code: 'nl', name: 'Olandese', native: 'Nederlands' },
  { code: 'ja', name: 'Giapponese', native: '日本語' },
  { code: 'zh', name: 'Cinese', native: '中文' },
  { code: 'ar', name: 'Arabo', native: 'العربية' },
] as const;

export const LIVE_VOICE_OPTIONS: {
  id: LiveVoiceName;
  label: string;
  tone: string;
}[] = [
  { id: 'Zephyr', label: 'Zephyr', tone: 'Calda e accogliente · Boutique Host' },
  { id: 'Kore', label: 'Kore', tone: 'Chiara e raffinata · Concierge 5★' },
  { id: 'Puck', label: 'Puck', tone: 'Brillante e dinamica · Accoglienza rapida' },
  { id: 'Charon', label: 'Charon', tone: 'Profonda e rassicurante · Senior Host' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Autorevole e nitida · Desk Operativo' },
];

export const INITIAL_INBOX_THREADS: InboxThread[] = [
  {
    id: 'thr-whatsapp-en-1',
    channel: 'whatsapp',
    guestName: 'James Sterling',
    guestContact: '+44 7700 900412',
    roomId: '201',
    roomLabel: '201 · Suite Panoramica',
    stayWindow: '10 Dic → 14 Dic',
    languageCode: 'en',
    languageName: 'Inglese',
    unread: true,
    status: 'open',
    priority: 'high',
    lastUpdatedAt: 'Oggi, 09:42',
    messages: [
      {
        id: 'm-101',
        sender: 'guest',
        text: 'Good morning! Our flight into Bari lands at 21:15 tonight. Could you arrange a private shuttle to Villa Alba Marina and have a bottle of Prosecco waiting in our Suite? Also, do we need a code for the late check-in gate?',
        italianTranslation:
          'Buongiorno! Il nostro volo per Bari atterra stasera alle 21:15. Potreste organizzare un transfer privato per Villa Alba Marina e farci trovare una bottiglia di Prosecco in Suite? Inoltre, serve un codice per il cancello del late check-in?',
        timestamp: 'Oggi, 09:42',
        languageCode: 'en',
      },
    ],
  },
  {
    id: 'thr-booking-de-2',
    channel: 'booking',
    guestName: 'Lukas Weber',
    guestContact: 'Booking.com #BK-88419',
    roomId: '102',
    roomLabel: '102 · Camera Vista Mare',
    stayWindow: '12 Dic → 15 Dic',
    languageCode: 'de',
    languageName: 'Tedesco',
    unread: true,
    status: 'open',
    priority: 'medium',
    lastUpdatedAt: 'Oggi, 08:55',
    messages: [
      {
        id: 'm-201',
        sender: 'guest',
        text: 'Hallo zusammen! Meine Frau hat Zöliakie — bieten Sie zum Frühstück glutenfreie Optionen an? Und können wir unseren Mietwagen in der Nähe der Unterkunft sicher parken?',
        italianTranslation:
          'Ciao a tutti! Mia moglie è celiaca — offrite opzioni senza glutine per la colazione? E possiamo parcheggiare la nostra auto a noleggio al sicuro vicino alla struttura?',
        timestamp: 'Oggi, 08:55',
        languageCode: 'de',
      },
    ],
  },
  {
    id: 'thr-airbnb-fr-3',
    channel: 'airbnb',
    guestName: 'Claire Laurent',
    guestContact: 'Airbnb · Prenotazione HM92K4',
    roomId: '103',
    roomLabel: '103 · Camera Giardino',
    stayWindow: '14 Dic → 17 Dic',
    languageCode: 'fr',
    languageName: 'Francese',
    unread: true,
    status: 'open',
    priority: 'medium',
    lastUpdatedAt: 'Ieri, 19:20',
    messages: [
      {
        id: 'm-301',
        sender: 'guest',
        text: 'Bonjour ! Nous arrivons en train à Polignano a Mare vers 11h30. Serait-il possible de déposer nos valises ou de faire un early check-in ? Nous aimerions aussi réserver une sortie en bateau au coucher du soleil.',
        italianTranslation:
          'Buongiorno! Arriviamo in treno a Polignano a Mare verso le 11:30. Sarebbe possibile lasciare le valigie o fare un early check-in? Vorremmo anche prenotare un giro in barca al tramonto.',
        timestamp: 'Ieri, 19:20',
        languageCode: 'fr',
      },
    ],
  },
  {
    id: 'thr-email-es-4',
    channel: 'email',
    guestName: 'Mateo García',
    guestContact: 'mateo.garcia@correo.es',
    roomLabel: 'Richiesta Preventivo · Family',
    stayWindow: '18 Gen → 22 Gen (4 ospiti)',
    languageCode: 'es',
    languageName: 'Spagnolo',
    unread: false,
    status: 'open',
    priority: 'low',
    lastUpdatedAt: 'Ieri, 16:10',
    messages: [
      {
        id: 'm-401',
        sender: 'guest',
        text: 'Hola, estamos planeando un viaje en familia a Puglia en enero (2 adultos y 2 niños). ¿Tienen disponibilidad de una habitación familiar para 4 noches con desayuno incluido? Gracias de antemano.',
        italianTranslation:
          'Salve, stiamo pianificando un viaggio in famiglia in Puglia a gennaio (2 adulti e 2 bambini). Avete disponibilità di una camera family per 4 notti con colazione inclusa? Grazie in anticipo.',
        timestamp: 'Ieri, 16:10',
        languageCode: 'es',
      },
    ],
  },
  {
    id: 'thr-whatsapp-it-5',
    channel: 'whatsapp',
    guestName: 'Elena Conti',
    guestContact: '+39 347 812 0091',
    roomId: '101',
    roomLabel: '101 · Camera Ulivo',
    stayWindow: 'In struttura · fino a domani',
    languageCode: 'it',
    languageName: 'Italiano',
    unread: false,
    status: 'resolved',
    priority: 'low',
    lastUpdatedAt: 'Ieri, 14:05',
    messages: [
      {
        id: 'm-501',
        sender: 'guest',
        text: 'Ciao! È possibile avere due cuscini morbidi aggiuntivi per stasera e un consiglio per cenare sul mare?',
        timestamp: 'Ieri, 14:05',
        languageCode: 'it',
      },
      {
        id: 'm-502',
        sender: 'staff',
        text: 'Certamente Elena! Portiamo subito i due cuscini in camera 101. Per cena sul mare ti consigliamo Osteria di Chichibio o Antiche Mura, se vuoi prenotiamo noi per le 20:30.',
        timestamp: 'Ieri, 14:12',
        languageCode: 'it',
      },
    ],
  },
];

export async function analyzeInboxMessageWithAI(params: {
  thread: InboxThread;
  latestMessage: string;
  rooms: Room[];
  upsellServices: UpsellServiceItem[];
  propertyLocation: PropertyLocationConfig;
  aiConfig: AIApiConfig;
}): Promise<InboxAIAnalysis> {
  const response = await authFetch('/api/gemini/inbox-analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      channel: params.thread.channel,
      guestName: params.thread.guestName,
      roomLabel: params.thread.roomLabel,
      stayWindow: params.thread.stayWindow,
      conversationHistory: params.thread.messages.slice(-6).map((m: InboxMessage) => ({
        sender: m.sender,
        text: m.text,
      })),
      latestMessage: params.latestMessage,
      propertyContext: {
        propertyName: params.propertyLocation.name,
        propertyAddress: params.propertyLocation.address,
        rooms: params.rooms.map((r) => ({
          id: r.id,
          name: r.name,
          type: r.type,
          price: r.price,
          status: r.status,
        })),
        upsellServices: params.upsellServices
          .filter((s) => s.active)
          .map((s) => ({
            title: s.title,
            priceEur: s.priceEur,
            unitLabel: s.unitLabel,
          })),
        checkInHours: '15:00-20:00 (self check-in 24h con codice cancello 1234#)',
        breakfastHours: '08:00-10:00 (opzioni senza glutine e vegane su richiesta)',
      },
      aiConfig: params.aiConfig,
    }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'Impossibile analizzare il messaggio con Gemini AI.');
  }

  return data as InboxAIAnalysis;
}

export async function translateStaffReplyWithAI(params: {
  textIt: string;
  targetLanguageName: string;
  targetLanguageCode: string;
  channel: InboxChannel;
  guestName: string;
  aiConfig: AIApiConfig;
}): Promise<{ translatedText: string; backTranslationIt: string }> {
  const response = await authFetch('/api/gemini/inbox-translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'Impossibile tradurre il messaggio.');
  }

  return {
    translatedText: String(data.translatedText ?? ''),
    backTranslationIt: String(data.backTranslationIt ?? ''),
  };
}
