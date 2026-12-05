<div align="center">

<img src="public/icon.svg" alt="B&B Manager Pro" width="96" height="96" />

# B&B Manager Pro

**Il gestionale PMS full-stack per B&B e strutture ricettive.**
Channel Manager iCal, anti-overbooking, Concierge AI vocale, portale ospite con self check-in OCR e molto altro.

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Auth%20%2B%20Firestore-FFCA28?logo=firebase&logoColor=black)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-offline--first-5A0FC8?logo=pwa&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green)

<img src="docs/screenshots/dashboard.png" alt="Dashboard analitica di B&B Manager Pro" width="900" />

</div>

---

## Indice

- [Funzionalità](#funzionalità)
- [Screenshot](#screenshot)
- [Avvio rapido](#avvio-rapido)
- [Configurazione](#configurazione)
- [Architettura](#architettura)
- [Sicurezza](#sicurezza)
- [Script disponibili](#script-disponibili)

## Funzionalità

| Area | Cosa offre |
|---|---|
| **Dashboard & analitica** | KPI in tempo reale (occupazione, fatturato, ADR, RevPAR, ALOS, Net Yield diretto vs OTA), confronti anno su anno, report PDF/CSV |
| **Channel Manager iCal** | Feed `.ics` live per camera (Booking.com, Airbnb, Vrbo, Expedia), import sicuro da URL HTTPS o file, matrice disponibilità, risoluzione conflitti anti-overbooking |
| **Concierge AI & Inbox** | Inbox omnicanale multilingua (WhatsApp, Booking, Airbnb, Email, Voce), traduzione istantanea, risposte suggerite, assistente vocale live e interprete simultaneo |
| **Portale ospite** | Web app via link/QR per self check-in con OCR del documento, servizi extra e upselling personalizzato |
| **Housekeeping & domotica** | Checklist per camera, timer di pulizia, scorte biancheria, HVAC/luci/serrature, modalità Eco, consumi in kWh |
| **Cloud & ruoli (RBAC)** | Firebase Auth + Firestore, ruoli Titolare, Manager, Reception, Housekeeping, Contabilità |
| **PWA offline-first** | Installabile su desktop e mobile, sincronizzazione automatica, tema chiaro/scuro/sistema |
| **Fisco & automazioni** | Fatture assistite da AI, tassa di soggiorno, archivio Alloggiati/documenti, fedeltà, tariffe dinamiche, sentiment delle recensioni |

## Screenshot

Dati di esempio dell'ambiente demo.

| Channel Manager iCal & anti-overbooking | Concierge AI & Inbox multilingua |
|---|---|
| ![Channel Manager](docs/screenshots/channel-manager.png) | ![Inbox](docs/screenshots/inbox.png) |
| **Prenotazioni** | **Housekeeping & IoT** |
| ![Prenotazioni](docs/screenshots/prenotazioni.png) | ![Housekeeping](docs/screenshots/housekeeping.png) |
| **Portale ospite** | |
| ![Portale ospite](docs/screenshots/portale-ospite.png) | |

## Avvio rapido

Requisiti: Node.js (LTS recente) e un progetto Firebase.

```bash
git clone https://github.com/andrea-scagliarini/kama.git
cd kama
npm install
cp .env.example .env.local   # poi inserisci GEMINI_API_KEY
npm run dev                  # http://localhost:3000
```

Build e avvio in produzione:

```bash
npm run build
npm start
```

## Configurazione

Le variabili si definiscono in `.env.local` (vedi [`.env.example`](.env.example)).

| Variabile | Obbligatoria | Descrizione |
|---|:---:|---|
| `GEMINI_API_KEY` | ✅ | Chiave Gemini, usata solo lato server |
| `VITE_GOOGLE_MAPS_API_KEY` | | Mappa della struttura |
| `GATE_CODE` | | Codice del cancello nelle email e nel concierge AI |
| `ICAL_FEED_SECRET` | | Segreto fisso per i feed iCal (altrimenti cambia a ogni riavvio) |
| `ALLOWED_STAFF_EMAILS` | | Elenco email staff autorizzate, separate da virgola |
| `ALLOWED_ORIGINS` | | Origini aggiuntive consentite |
| `TRUST_PROXY` | | `true` se il server è dietro un reverse proxy |
| `PORT` | | Porta del server (default `3000`) |

La configurazione Firebase è in `firebase-applet-config.json`; le regole Firestore in `firestore.rules`.

## Architettura

```
├── App.tsx, index.tsx     # Shell dell'applicazione React
├── components/            # Schermate e componenti UI (dashboard, calendario, inbox, portale ospite…)
├── services/              # Logica e client API (Gemini, iCal, Firestore, PDF, RBAC…)
├── hooks/                 # Hook React (Live Concierge, PWA, tema)
├── server.ts              # Server Express: proxy AI, iCal, WebSocket Live
├── security.ts            # Autenticazione, rate limit, controllo origine
├── firestore.rules        # Regole di sicurezza Firestore
└── public/                # Icone e asset PWA
```

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, Recharts, `vite-plugin-pwa`
- **Backend**: Node.js, Express 5, WebSocket (`ws`), proxy server-side per Gemini e iCal
- **Dati**: Firebase Authentication + Cloud Firestore

## Sicurezza

- Le chiamate AI passano dal server: la chiave Gemini non arriva mai al browser.
- Le API staff e il WebSocket vocale richiedono un ID token Firebase con email verificata (limitabile con `ALLOWED_STAFF_EMAILS`).
- Rate limiting per IP, controllo dell'origine e header di sicurezza su tutte le API.
- Il fetch dei feed iCal esterni blocca reti private, porte non standard e reindirizzamenti non verificati.
- Le regole Firestore partono da *default-deny* con validazione di ID ed email.

Per segnalare una vulnerabilità vedi [SECURITY.md](SECURITY.md).

## Script disponibili

| Comando | Azione |
|---|---|
| `npm run dev` | Server di sviluppo con Vite integrato |
| `npm run build` | Build di produzione in `dist/` |
| `npm start` | Avvio in modalità produzione |
| `npm run typecheck` | Controllo dei tipi TypeScript |

## Licenza

Distribuito con licenza [MIT](LICENSE).
