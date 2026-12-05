# B&B Manager Pro

> Gestionale PMS full-stack per B&B e strutture ricettive con Channel Manager iCal bidirezionale, anti-overbooking, Concierge AI vocale live, Inbox multilingua, Portale Ospite con self check-in OCR, Housekeeping mobile, domotica IoT e sync cloud multi-ruolo.

## Funzionalità Principali

- **Dashboard & Analitica Avanzata**: KPI in tempo reale (occupazione, fatturato, ADR, RevPAR, ALOS, Net Yield diretto vs OTA), confronti anno su anno con Recharts e report PDF/CSV esportabili.
- **Channel Manager iCal Bidirezionale & Anti-Overbooking**: feed `.ics` live per camera pronti per Booking.com, Airbnb, Vrbo ed Expedia, importazione sicura da URL HTTPS o file `.ics`, matrice disponibilità multi-canale e risoluzione conflitti con spostamento rapido su camera libera.
- **Concierge AI Vocale Live & Inbox Omnicanale Multilingua**: desk unificato per WhatsApp, Booking, Airbnb, Email e Voce con traduzione bidirezionale istantanea, suggerimento risposte nella lingua dell'ospite, assistente vocale live e interprete simultaneo.
- **Portale Ospite Digitale & Upselling Automatico**: web app dedicata via link/QR per self check-in con estrazione dati documento OCR, accesso codici smart e catalogo servizi extra personalizzati.
- **Housekeeping Mobile, Domotica & Consumi Energetici**: interfaccia touch-first con checklist qualità per camera, timer live di pulizia, scorte biancheria, controllo HVAC/luci/serrature/sensori finestra, modalità Eco globale e monitoraggio consumi in kWh.
- **Database Cloud Reale & Accessi Multi-Ruolo (RBAC)**: sincronizzazione multi-dispositivo su Firebase Auth e Cloud Firestore con ruoli dedicati (Titolare, Manager, Reception, Housekeeping, Contabilità) e isolamento dei dati sensibili.
- **PWA Offline-First & Tema Chiaro/Scuro**: installabile su desktop e mobile con supporto offline, sincronizzazione automatica e tema Light/Dark/Sistema.
- **Fisco, Documenti & Automazioni**: compositore fatture AI, calcolo tassa di soggiorno, archivio Alloggiati/documenti, programma fedeltà, tariffe dinamiche, sentiment recensioni e task automation.

## Stack Tecnologico

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, Recharts, PWA (`vite-plugin-pwa`)
- **Backend**: Node.js, Express, WebSockets (`ws`), proxy server-side per iCal e servizi AI
- **Database & Auth**: Firebase Authentication + Cloud Firestore con regole di sicurezza multi-ruolo

## Avvio in Locale

```bash
npm install
npm run dev
```

Build di produzione:

```bash
npm run build
npm start
```

## Topics GitHub Consigliati

`hospitality` `pms` `bed-and-breakfast` `channel-manager` `ical` `react` `typescript` `pwa` `firebase` `iot` `voice-ai` `recharts`
