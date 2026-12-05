import { UpsellOrder, UpsellServiceItem } from '../types';

export const INITIAL_UPSELL_SERVICES: UpsellServiceItem[] = [
  {
    id: 'up-late-checkout',
    title: 'Late Check-out fino alle 13:30',
    description:
      'Goditi la mattina senza fretta con partenza posticipata e accesso alla terrazza vista mare.',
    category: 'comfort',
    priceEur: 35,
    unitLabel: 'a soggiorno',
    leadTimeHint: 'Richiedibile fino alla sera precedente',
    active: true,
    popular: true,
  },
  {
    id: 'up-breakfast-terrace',
    title: 'Colazione Gourmet Privata in Camera / Terrazza',
    description:
      'Pasticciotti artigianali, frutta fresca pugliese, spremute e selezione salata serviti all\'orario scelto.',
    category: 'food',
    priceEur: 24,
    unitLabel: 'per coppia',
    leadTimeHint: 'Orario a scelta tra le 08:00 e le 10:30',
    active: true,
    popular: true,
  },
  {
    id: 'up-airport-transfer',
    title: 'Transfer Privato Aeroporto Bari (BRI) / Stazione',
    description:
      'Autista dedicato con auto climatizzata direttamente all\'ingresso di Villa Alba Marina.',
    category: 'mobility',
    priceEur: 65,
    unitLabel: 'a tratta',
    leadTimeHint: 'Prenotazione con almeno 12h di anticipo',
    active: true,
  },
  {
    id: 'up-prosecco-welcome',
    title: 'Benvenuto Bollicine & Dolci Tipici in Camera',
    description:
      'Bottiglia di Franciacorta o Prosecco Superiore fresca all\'arrivo con mandorle tostate e frutta.',
    category: 'food',
    priceEur: 38,
    unitLabel: 'a camera',
    leadTimeHint: 'Pronto in camera al momento del check-in',
    active: true,
  },
  {
    id: 'up-boat-tour',
    title: 'Escursione in Barca alle Grotte di Polignano',
    description:
      'Tour guidato di 2 ore lungo la costa adriatica con sosta bagno e aperitivo a bordo.',
    category: 'experience',
    priceEur: 45,
    unitLabel: 'a persona',
    leadTimeHint: 'Partenze giornaliere ore 10:00 e 16:30',
    active: true,
    popular: true,
  },
  {
    id: 'up-private-parking',
    title: 'Posto Auto Privato Custodito',
    description:
      'Parcheggio riservato coperto a 80 metri dalla struttura con accesso H24.',
    category: 'mobility',
    priceEur: 18,
    unitLabel: 'al giorno',
    leadTimeHint: 'Conferma immediata su disponibilità',
    active: true,
  },
];

export const INITIAL_UPSELL_ORDERS: UpsellOrder[] = [
  {
    id: 'uo-101',
    bookingId: 'b1',
    guestId: 'g1',
    roomId: '101',
    serviceId: 'up-breakfast-terrace',
    serviceTitle: 'Colazione Gourmet Privata in Camera / Terrazza',
    quantity: 1,
    unitPriceEur: 24,
    totalEur: 24,
    preferredTimeOrNote: 'Domani ore 09:00 · preferenza colazione salata',
    status: 'confirmed',
    createdAt: 'Oggi, 09:15',
  },
  {
    id: 'uo-102',
    bookingId: 'b2',
    guestId: 'g2',
    roomId: '201',
    serviceId: 'up-late-checkout',
    serviceTitle: 'Late Check-out fino alle 13:30',
    quantity: 1,
    unitPriceEur: 35,
    totalEur: 35,
    preferredTimeOrNote: 'Richiesto per il giorno di partenza',
    status: 'pending',
    createdAt: 'Oggi, 11:40',
  },
  {
    id: 'uo-103',
    bookingId: 'b4',
    guestId: 'g4',
    roomId: '202',
    serviceId: 'up-boat-tour',
    serviceTitle: 'Escursione in Barca alle Grotte di Polignano',
    quantity: 2,
    unitPriceEur: 45,
    totalEur: 90,
    preferredTimeOrNote: 'Turno pomeridiano delle 16:30',
    status: 'confirmed',
    createdAt: 'Ieri, 18:20',
  },
];

export const buildGuestPortalShareUrl = (bookingId: string): string => {
  if (typeof window === 'undefined') return `?portal=${encodeURIComponent(bookingId)}`;
  const url = new URL(window.location.href);
  url.searchParams.set('portal', bookingId);
  return url.toString();
};
