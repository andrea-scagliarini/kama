import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  isAllowedOrigin,
  rateLimit,
  requireStaff,
  securityHeaders,
  sameOriginOnly,
  checkRate,
  tokenFromUpgrade,
  verifyFirebaseIdToken,
} from './security.ts';
import {
  FunctionDeclaration,
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  Type,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
// Codice cancello: da variabile d'ambiente, mai nel codice sorgente.
const GATE_CODE = process.env.GATE_CODE?.trim() || '';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY non configurata nelle variabili d\'ambiente del server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Dedicated module-scope Live API client strictly using apiVersion: 'v1beta'
let cachedLiveAi: GoogleGenAI | null = null;
function getLiveAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY non configurata nelle variabili d\'ambiente del server.');
  }
  if (!cachedLiveAi) {
    cachedLiveAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedLiveAi;
}

const CONCIERGE_TASK_TOOL: FunctionDeclaration = {
  name: 'create_concierge_task',
  description:
    'Registra una richiesta operativa o un servizio extra richiesto dall\'ospite o dallo staff nella coda task del B&B (es. transfer aeroporto, culla, pulizie extra, late check-out, prenotazione ristorante).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: 'Titolo breve e operativo del task in italiano (max 100 caratteri)',
      },
      roomId: {
        type: Type.STRING,
        description: 'ID camera se noto (es. 101, 102, 201) oppure stringa vuota',
      },
      category: {
        type: Type.STRING,
        description: 'Uno tra: cleaning, communication, maintenance, security',
      },
      dueAt: {
        type: Type.STRING,
        description: 'Scadenza breve in italiano (es. Oggi ore 15:00, Prima dell\'arrivo)',
      },
    },
    required: ['title', 'category'],
  },
};

const ALLOWED_LIVE_VOICES = new Set(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir']);
const ALLOWED_TRANSLATE_LANGS = new Set([
  'it',
  'en',
  'de',
  'fr',
  'es',
  'pt',
  'nl',
  'ja',
  'zh',
  'ar',
  'ru',
]);

interface SanitizedAiConfig {
  tone: string;
  responseLanguage: string;
  detailLevel: string;
  propertySignature: string;
  breakfastInfo: string;
  customBrandContext: string;
}

function sanitizeAiConfig(raw: unknown): SanitizedAiConfig {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const toneMap: Record<string, string> = {
    cordiale_boutique: 'cordiale, caldo e curato in stile ospitalità boutique italiana',
    formale_luxury: 'formale, elegante e raffinato in stile hotel 5 stelle',
    informale_mediterraneo: 'amichevole, diretto e accogliente in stile mediterraneo',
    conciso_operativo: 'essenziale, diretto, orientato ai fatti e ai numeri',
  };
  const langAllowed = ['Italiano', 'Inglese', 'Bilingue IT/EN'];
  const detailMap: Record<string, string> = {
    sintetico: 'Risposte brevi e mirate, vai subito al punto.',
    bilanciato: 'Equilibrio tra chiarezza operativa e completezza.',
    approfondito: 'Analisi dettagliata con spiegazioni, esempi e spunti operativi.',
  };

  const rawTone = typeof input.tone === 'string' ? input.tone : 'cordiale_boutique';
  const rawLang =
    typeof input.responseLanguage === 'string' && langAllowed.includes(input.responseLanguage)
      ? input.responseLanguage
      : 'Italiano';
  const rawDetail = typeof input.detailLevel === 'string' ? input.detailLevel : 'bilanciato';

  return {
    tone: toneMap[rawTone] ?? toneMap.cordiale_boutique,
    responseLanguage: rawLang,
    detailLevel: detailMap[rawDetail] ?? detailMap.bilanciato,
    propertySignature:
      typeof input.propertySignature === 'string'
        ? input.propertySignature.trim().slice(0, 140)
        : '',
    breakfastInfo:
      typeof input.breakfastInfo === 'string' ? input.breakfastInfo.trim().slice(0, 140) : '',
    customBrandContext:
      typeof input.customBrandContext === 'string'
        ? input.customBrandContext.trim().slice(0, 450)
        : '',
  };
}

function buildAiDirective(rawConfig: unknown): string {
  const cfg = sanitizeAiConfig(rawConfig);
  const parts = [
    `Tono di voce: ${cfg.tone}.`,
    `Lingua richiesta: ${cfg.responseLanguage}.`,
    `Stile di dettaglio: ${cfg.detailLevel}`,
  ];
  if (cfg.propertySignature) {
    parts.push(`Firma / intestazione struttura: ${cfg.propertySignature}.`);
  }
  if (cfg.breakfastInfo) {
    parts.push(`Informazioni colazione e accoglienza: ${cfg.breakfastInfo}.`);
  }
  if (cfg.customBrandContext) {
    parts.push(`Contesto e linee guida della struttura: ${cfg.customBrandContext}.`);
  }
  return parts.join(' ');
}

async function startServer() {
  const app = express();
  if (process.env.TRUST_PROXY) {
    app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : process.env.TRUST_PROXY);
  }
  app.disable('x-powered-by');
  app.use(securityHeaders());

  // Solo l'OCR documenti accetta payload grandi (immagine base64); il resto è limitato.
  app.use('/api/gemini/extract-guest-document', express.json({ limit: '8mb' }));
  app.use(express.json({ limit: '2mb' }));

  // Rate limit globale API + più severo per le chiamate AI (costo per richiesta).
  app.use('/api', rateLimit('api', 300, 60_000));
  app.use('/api/gemini', rateLimit('gemini', 40, 60_000));
  app.use('/api', sameOriginOnly());

  // Endpoint pubblici (portale ospite / stato / feed iCal con token proprio).
  const PUBLIC_API = new Set([
    'GET /gemini/status',
    'POST /gemini/extract-guest-document',
    'POST /gemini/upsell-offers',
  ]);
  const staffOnly = requireStaff();
  app.use('/api', (req, res, next) => {
    if (PUBLIC_API.has(`${req.method} ${req.path}`)) return next();
    if (req.method === 'GET' && req.path.startsWith('/ical/export/')) return next(); // token feed
    return staffOnly(req, res, next);
  });
  // Endpoint pubblici costosi: limite più stretto per IP.
  app.use('/api/gemini/extract-guest-document', rateLimit('ocr', 10, 60_000));
  app.use('/api/gemini/upsell-offers', rateLimit('upsell', 15, 60_000));

  app.get('/api/gemini/status', (_req, res) => {
    res.json({
      serverKeyConfigured: Boolean(process.env.GEMINI_API_KEY),
      model: 'gemini-4-hydrogen',
      proxyMode: 'server-side',
      endpoints: [
        { id: 'welcomeEmail', path: '/api/gemini/welcome-email', label: 'Email di Benvenuto Ospiti' },
        { id: 'requestConcierge', path: '/api/gemini/analyze-request', label: 'Concierge & Analisi Richieste' },
        { id: 'sentimentAnalysis', path: '/api/gemini/analyze-sentiment', label: 'Analisi Sentiment Recensioni' },
        { id: 'executiveInsights', path: '/api/gemini/executive-insights', label: 'Dashboard AI Insight' },
        { id: 'invoiceComposer', path: '/api/gemini/compose-invoice', label: 'Composizione Fattura AI' },
        { id: 'occupancyForecast', path: '/api/gemini/occupancy-forecast', label: 'Previsione Occupazione AI' },
        { id: 'inboxAnalyze', path: '/api/gemini/inbox-analyze', label: 'Inbox Omnicanale Multilingua' },
        { id: 'liveConcierge', path: '/api/live-concierge', label: 'Concierge AI Vocale Live' },
      ],
    });
  });

  app.post('/api/gemini/test-connection', async (req, res) => {
    try {
      const { testPrompt, aiConfig } = req.body ?? {};
      const directive = buildAiDirective(aiConfig);
      const userPrompt =
        typeof testPrompt === 'string' && testPrompt.trim().length > 0
          ? testPrompt.trim().slice(0, 400)
          : 'Scrivi un breve saluto di prova di 2 frasi per confermare che il profilo AI del nostro B&B è pronto e configurato.';

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: userPrompt,
        config: {
          systemInstruction: `Sei l'assistente AI gestionale di un B&B italiano. ${directive}`,
        },
      });

      res.json({
        ok: true,
        model: 'gemini-4-hydrogen',
        reply: (response.text ?? '').trim() || 'Connessione riuscita.',
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Test di connessione Gemini non riuscito.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.post('/api/gemini/welcome-email', async (req, res) => {
    try {
      const { guest, booking, room, aiConfig } = req.body ?? {};
      if (!guest || !booking || !room) {
        res.status(400).json({ error: 'Dati ospite, prenotazione o camera mancanti.' });
        return;
      }

      const cfg = sanitizeAiConfig(aiConfig);
      const directive = buildAiDirective(aiConfig);
      const breakfastText = cfg.breakfastInfo || 'colazione (08:00-10:00)';

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Sei l'host di un raffinato B&B italiano. Scrivi una email di benvenuto per l'ospite ${guest.firstName} ${guest.lastName}.
Dettagli prenotazione:
- Camera: ${room.name} (${room.type})
- Check-in: ${booking.checkIn}
- Check-out: ${booking.checkOut}
- Ospiti: ${booking.guestsCount}

Includi informazioni su ${breakfastText} ${GATE_CODE ? `e il codice del cancello (${GATE_CODE}).` : 'e spiega che il codice di accesso verrà inviato separatamente dall\'host.'}`,
        config: {
          systemInstruction: directive,
        },
      });

      res.json({ text: response.text ?? 'Errore nella generazione del messaggio.' });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Impossibile generare il messaggio al momento.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/gemini/analyze-request', async (req, res) => {
    try {
      const { requestText, aiConfig } = req.body ?? {};
      if (!requestText || typeof requestText !== 'string') {
        res.status(400).json({ error: 'Testo della richiesta mancante.' });
        return;
      }

      const directive = buildAiDirective(aiConfig);
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Sei il concierge di un elegante B&B italiano. Analizza questa richiesta di un cliente e suggerisci una risposta professionale e cortese: "${requestText}"`,
        config: {
          systemInstruction: directive,
        },
      });

      res.json({ text: response.text ?? 'Nessun suggerimento disponibile.' });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Errore nell\'analisi della richiesta.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/gemini/analyze-sentiment', async (req, res) => {
    try {
      const { reviewText, guestName, roomName, aiConfig } = req.body ?? {};
      if (!reviewText || typeof reviewText !== 'string') {
        res.status(400).json({ error: 'Testo della recensione mancante.' });
        return;
      }

      const directive = buildAiDirective(aiConfig);
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Analizza il sentiment della seguente recensione o messaggio di un ospite di un B&B italiano.
Ospite: ${guestName || 'Ospite'}
Camera: ${roomName || 'Non specificata'}
Testo: "${reviewText}"`,
        config: {
          systemInstruction:
            `Rispondi esclusivamente con JSON valido secondo lo schema richiesto. Valuta il punteggio da 0 a 100 in modo realistico e proponi una risposta professionale per l'host e un'azione operativa concreta se emergono criticità. ${directive}`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              sentiment: {
                type: Type.STRING,
                description: 'Uno tra: positive, neutral, negative',
              },
              score: {
                type: Type.INTEGER,
                description: 'Punteggio sentiment da 0 a 100',
              },
              summary: {
                type: Type.STRING,
                description: 'Sintesi in 1 frase del feedback dell\'ospite',
              },
              topics: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    topic: {
                      type: Type.STRING,
                      description: 'Aspetto citato (es. Pulizia, Colazione, Accoglienza, Silenzio, Wi-Fi)',
                    },
                    sentiment: {
                      type: Type.STRING,
                      description: 'positive, neutral, oppure negative',
                    },
                  },
                },
              },
              suggestedAction: {
                type: Type.STRING,
                description: 'Azione interna consigliata per lo staff o manutenzione',
              },
              suggestedReply: {
                type: Type.STRING,
                description: 'Risposta pubblica o privata consigliata per l\'ospite in italiano',
              },
            },
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Errore nell\'analisi sentiment AI.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/gemini/executive-insights', async (req, res) => {
    try {
      const { focus, snapshot, customQuestion, aiConfig } = req.body ?? {};
      if (!snapshot || typeof snapshot !== 'object') {
        res.status(400).json({ error: 'Dati operativi del B&B mancanti per generare gli insight.' });
        return;
      }

      const focusDescriptions: Record<string, string> = {
        general: 'Panoramica strategica completa su ricavi, occupazione, qualità e operatività',
        revenue: 'Ottimizzazione tariffe ADR, RevPAR, riduzione commissioni OTA e prenotazioni dirette',
        quality: 'Soddisfazione ospiti, analisi recensioni, fidelizzazione e qualità camere',
        operations: 'Manutenzioni aperte, stato camere, automazione task e adempimenti documentali',
      };
      const focusDesc = focusDescriptions[String(focus || 'general')] || focusDescriptions.general;
      const directive = buildAiDirective(aiConfig);

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Sei il Revenue & Operations Strategist di "Villa Alba Marina", un raffinato B&B italiano.
Area di focus richiesta: ${focusDesc}.
${customQuestion ? `Domanda specifica dell'host da integrare nell'analisi: "${String(customQuestion)}"\n` : ''}
Dati reali attuali della struttura (JSON):
${JSON.stringify(snapshot, null, 2)}

Fornisci insight concreti basati esclusivamente sui numeri forniti (camere, tariffe, prenotazioni, manutenzioni, sentiment, documenti e programma fedeltà).
Per il campo targetTab di ogni raccomandazione usa esattamente uno di questi valori validi:
"pricing", "revenue-report", "bookings", "maintenance", "sentiment", "automation", "loyalty", "documents", "remote-checkin", "tourist-tax".`,
        config: {
          systemInstruction:
            `Rispondi esclusivamente con JSON valido conforme allo schema. Sii concreto, numerico e orientato all'azione gestionale per un B&B italiano. ${directive}`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: {
                type: Type.STRING,
                description: 'Titolo sintetico dell\'analisi strategica (max 90 caratteri)',
              },
              executiveSummary: {
                type: Type.STRING,
                description: 'Sintesi esecutiva chiara in 2-3 frasi con riferimenti ai dati reali',
              },
              opportunities: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Lista di 3 opportunità concrete di crescita ricavi o fidelizzazione',
              },
              riskAlerts: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Lista di 2-3 criticità operative, manutentive, recensioni o scadenze da presidiare',
              },
              recommendations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    category: {
                      type: Type.STRING,
                      description: 'Uno tra: revenue, operations, quality, loyalty',
                    },
                    impact: {
                      type: Type.STRING,
                      description: 'Uno tra: high, medium, low',
                    },
                    title: { type: Type.STRING },
                    rationale: { type: Type.STRING },
                    metricHighlight: {
                      type: Type.STRING,
                      description: 'Breve dato numerico sintetico (es. +14% ADR, 2 ticket urgenti)',
                    },
                    actionLabel: {
                      type: Type.STRING,
                      description: 'Testo breve bottone azione in italiano (es. Apri Tariffe Smart)',
                    },
                    targetTab: {
                      type: Type.STRING,
                      description: 'Tab destinazione tra pricing, revenue-report, bookings, maintenance, sentiment, automation, loyalty, documents, remote-checkin, tourist-tax',
                    },
                  },
                },
              },
            },
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Errore nella generazione degli insight AI.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/gemini/compose-invoice', async (req, res) => {
    try {
      const {
        guest,
        booking,
        room,
        nights,
        touristTaxAmount,
        fiscalRegime,
        extraServicesText,
        paymentMethod,
        aiConfig,
      } = req.body ?? {};

      if (!guest || !booking || !room) {
        res.status(400).json({ error: 'Dati ospite, camera o prenotazione mancanti.' });
        return;
      }

      const regimeLabel =
        fiscalRegime === 'forfettario'
          ? 'Regime Forfettario (Art. 1 c. 54-89 L. 190/2014, esente IVA con marca da bollo € 2,00 sopra € 77,47)'
          : fiscalRegime === 'ricevuta_non_iva'
            ? 'Ricevuta fiscale per affittacamere / B&B non imprenditoriale (fuori campo IVA)'
            : 'Regime Ordinario Alberghiero / Extralberghiero con IVA al 10% sui servizi ricettivi (Art. 10/Tab. A parte III DPR 633/72) ed esente Art. 15 per tassa di soggiorno';

      const directive = buildAiDirective(aiConfig);
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Sei il consulente amministrativo e contabile di un B&B italiano ("Villa Alba Marina B&B").
Prepara le voci di fatturazione, le diciture fiscali corrette e la lettera di accompagnamento per questo soggiorno:
- Ospite: ${guest.firstName} ${guest.lastName} (${guest.email || ''}, Città: ${guest.city || 'Italia'})
- Camera: ${room.id} - ${room.name} (${room.type})
- Periodo: dal ${booking.checkIn} al ${booking.checkOut} (${nights} notti, ${booking.guestsCount} ospiti)
- Importo soggiorno totale concordato: EUR ${booking.totalPrice}
- Tassa di soggiorno calcolata: EUR ${Number(touristTaxAmount || 0).toFixed(2)} (da esporre separatamente come esclusa Art. 15 DPR 633/72 se > 0)
- Regime fiscale selezionato: ${regimeLabel}
- Metodo di pagamento: ${paymentMethod || 'Bonifico bancario / Carta'}
${extraServicesText ? `- Servizi extra / richieste da includere: "${String(extraServicesText)}"` : '- Nessun servizio extra aggiuntivo segnalato'}

Regole sulle cifre:
- In regime ordinario_iva_10, indica unitPrice imponibile netto in modo che con IVA 10% corrisponda in modo coerente al soggiorno (es. totale / 1.10 diviso per le notti). Negli altri regimi usa vatRatePct: 0.
- Se extraServicesText menziona servizi (es. parcheggio, colazione in camera, transfer, culla, late check-out), crea voci extra realistiche coerenti con quanto indicato.
- Per la tassa di soggiorno (se > 0), usa category "tourist-tax" e vatRatePct: 0.`,
        config: {
          systemInstruction:
            `Rispondi esclusivamente con JSON valido conforme allo schema. Non inventare dati falsi se non necessari; usa descrizioni contabili professionali italiane. ${directive}`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              lineItems: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    description: { type: Type.STRING },
                    quantity: { type: Type.NUMBER },
                    unitPrice: { type: Type.NUMBER },
                    vatRatePct: { type: Type.NUMBER },
                    category: {
                      type: Type.STRING,
                      description: 'Uno tra: stay, extra, tourist-tax, discount',
                    },
                  },
                },
              },
              descriptionNotes: {
                type: Type.STRING,
                description: 'Causale e note operative da stampare in fattura (1-2 frasi)',
              },
              paymentTerms: {
                type: Type.STRING,
                description: 'Modalità e termini di pagamento formali',
              },
              fiscalSummaryNote: {
                type: Type.STRING,
                description: 'Dicitura fiscale di legge appropriata per il regime selezionato',
              },
              courtesyEmailBody: {
                type: Type.STRING,
                description: 'Breve email professionale in italiano per inviare la fattura all\'ospite',
              },
            },
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Errore nella composizione AI della fattura.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/gemini/occupancy-forecast', async (req, res) => {
    try {
      const { horizon, scenario, localEventsContext, snapshot, aiConfig } = req.body ?? {};
      if (!snapshot || typeof snapshot !== 'object') {
        res.status(400).json({ error: 'Dati della struttura mancanti per generare la previsione.' });
        return;
      }

      const horizonMeta: Record<string, { label: string; buckets: string }> = {
        '30d': {
          label: 'Prossimi 30 giorni',
          buckets: '4 periodi settimanali consecutivi (es. "Sett. 1", "Sett. 2", "Sett. 3", "Sett. 4")',
        },
        '60d': {
          label: 'Prossimi 60 giorni',
          buckets: '6 periodi decadali/bisettimanali (es. "1-10 gg", "11-20 gg", "21-30 gg", "31-40 gg", "41-50 gg", "51-60 gg")',
        },
        '90d': {
          label: 'Prossimi 90 giorni (Trimestre)',
          buckets: '6 periodi quindicinali (es. "1ª metà Mese 1", "2ª metà Mese 1", "1ª metà Mese 2", "2ª metà Mese 2", "1ª metà Mese 3", "2ª metà Mese 3")',
        },
        '6m': {
          label: 'Prossimi 6 mesi',
          buckets: '6 periodi mensili consecutivi con il nome del mese e anno (es. "Gen 2027", "Feb 2027", ...)',
        },
      };

      const scenarioLabels: Record<string, string> = {
        conservative: 'Conservativo (cauto, sconto domanda -8/-12% rispetto al trend)',
        realistic: 'Realistico / Base (linea coerente con storico, prenotazioni on-the-books e stagionalità pugliese)',
        optimistic: 'Ottimistico / Alta Domanda (spinta eventi, ponti, +8/+12% domanda e ADR)',
      };

      const selectedHorizon = horizonMeta[horizon] ?? horizonMeta['90d'];
      const selectedScenario = scenarioLabels[scenario] ?? scenarioLabels.realistic;
      const directive = buildAiDirective(aiConfig);

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Sei il Revenue Manager AI specializzato in ospitalità boutique italiana per "${snapshot.propertyName || 'Villa Alba Marina B&B'}" (${snapshot.propertyAddress || 'Polignano a Mare, Puglia'}).
Elabora una previsione di occupazione camere, ADR e fatturato stimato rigorosamente basata sui dati reali forniti.

Parametri previsione:
- Orizzonte temporale: ${selectedHorizon.label}
- Granularità richiesta per l'array periods: ${selectedHorizon.buckets}
- Scenario selezionato: ${selectedScenario}
- Contesto locale / eventi / note del gestore: ${localEventsContext ? String(localEventsContext) : 'Stagionalità standard costa adriatica / Polignano a Mare, ponti festivi e weekend'}

Snapshot reale della struttura (prenotazioni on-the-books, camere e storico):
${JSON.stringify(snapshot, null, 2)}

Regole operative:
- Tutti i valori percentuali di occupazione devono essere numeri interi tra 5 e 100, con minOccupancyPct <= predictedOccupancyPct <= maxOccupancyPct.
- Ogni periodo in "periods" deve includere projectedRevenueEur coerente con numero camere (${snapshot.roomsCount}), notti del periodo, occupazione prevista e projectedAdrEur.
- "roomForecasts" deve includere una voce per ciascuna camera presente nello snapshot usando l'esatto roomId e roomName.
- "gapDatesAlerts" deve evidenziare 2-3 finestre con rischio bassa occupazione e una leva promozionale concreta.
- "strategicActions" deve proporre 3 azioni concrete con targetTab valido tra: "pricing", "bookings", "loyalty", "ai-insights", "google-calendar".`,
        config: {
          systemInstruction:
            `Rispondi esclusivamente con JSON valido conforme allo schema. Sii concreto, numerico e coerente con la capienza e le tariffe reali della struttura. ${directive}`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: {
                type: Type.STRING,
                description: 'Titolo sintetico della previsione di occupazione (max 90 caratteri)',
              },
              summary: {
                type: Type.STRING,
                description: 'Analisi esecutiva in 2-3 frasi sui driver di occupazione, ricavi attesi e strategia tariffaria',
              },
              avgPredictedOccupancyPct: {
                type: Type.NUMBER,
                description: 'Media occupazione prevista nel periodo (0-100)',
              },
              projectedTotalRevenueEur: {
                type: Type.NUMBER,
                description: 'Fatturato lordo totale previsto sull\'intero orizzonte in EUR',
              },
              projectedAvgAdrEur: {
                type: Type.NUMBER,
                description: 'Tariffa media giornaliera (ADR) prevista in EUR',
              },
              confidenceLevel: {
                type: Type.STRING,
                description: 'Uno tra: alta, media, prudente',
              },
              keyDrivers: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3-4 fattori chiave che guidano la previsione',
              },
              gapDatesAlerts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    windowLabel: { type: Type.STRING },
                    expectedOccupancyPct: { type: Type.NUMBER },
                    reason: { type: Type.STRING },
                    suggestedPromo: { type: Type.STRING },
                  },
                },
              },
              periods: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    predictedOccupancyPct: { type: Type.NUMBER },
                    minOccupancyPct: { type: Type.NUMBER },
                    maxOccupancyPct: { type: Type.NUMBER },
                    historicalOccupancyPct: { type: Type.NUMBER },
                    projectedRevenueEur: { type: Type.NUMBER },
                    projectedAdrEur: { type: Type.NUMBER },
                    demandLevel: {
                      type: Type.STRING,
                      description: 'Uno tra: low, medium, high, peak',
                    },
                    recommendedPriceDeltaPct: {
                      type: Type.NUMBER,
                      description: 'Variazione percentuale tariffa consigliata (es. -8, 0, +12)',
                    },
                    note: { type: Type.STRING },
                  },
                },
              },
              roomForecasts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    roomId: { type: Type.STRING },
                    roomName: { type: Type.STRING },
                    currentPriceEur: { type: Type.NUMBER },
                    projectedOccupancyPct: { type: Type.NUMBER },
                    suggestedRateEur: { type: Type.NUMBER },
                    recommendation: { type: Type.STRING },
                  },
                },
              },
              strategicActions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    impactLabel: { type: Type.STRING },
                    detail: { type: Type.STRING },
                    targetTab: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Errore nella generazione della previsione di occupazione AI.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/gemini/extract-guest-document', async (req, res) => {
    try {
      const { imageBase64, mimeType } = req.body ?? {};
      const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
      if (
        !imageBase64 ||
        typeof imageBase64 !== 'string' ||
        !mimeType ||
        !allowedMimes.includes(String(mimeType))
      ) {
        res.status(400).json({
          error: 'Carica un\'immagine valida del documento (JPG, PNG o WebP).',
        });
        return;
      }

      const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            inlineData: {
              mimeType: String(mimeType),
              data: cleanedBase64,
            },
          },
          {
            text: `Sei un assistente OCR per la registrazione Alloggiati Web di un B&B italiano.
Analizza l'immagine del documento di identità (Carta d'Identità, Passaporto o Patente) ed estrai i campi leggibili.
Se un campo non è leggibile o non presente nell'immagine, restituisci stringa vuota "" e indicalo brevemente in confidenceNote senza inventare dati falsi.
Usa il formato ISO YYYY-MM-DD per le date quando leggibili.`,
          },
        ],
        config: {
          systemInstruction:
            'Rispondi esclusivamente con JSON valido conforme allo schema. Non inventare numeri documento o date non visibili.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              firstName: { type: Type.STRING },
              lastName: { type: Type.STRING },
              documentType: {
                type: Type.STRING,
                description: 'Es. Carta d\'Identità, Passaporto, Patente',
              },
              documentNumber: { type: Type.STRING },
              nationality: { type: Type.STRING },
              dateOfBirth: { type: Type.STRING, description: 'Formato YYYY-MM-DD se leggibile' },
              expiryDate: { type: Type.STRING, description: 'Formato YYYY-MM-DD se leggibile' },
              confidenceNote: {
                type: Type.STRING,
                description: 'Breve nota in italiano sulla leggibilità dell\'immagine e sui campi da verificare',
              },
            },
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Impossibile estrarre i dati dal documento tramite OCR AI.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/gemini/upsell-offers', async (req, res) => {
    try {
      const { guest, booking, room, nights, availableServices, aiConfig } = req.body ?? {};
      if (!guest || !booking || !room || !Array.isArray(availableServices)) {
        res.status(400).json({ error: 'Dati soggiorno o catalogo extra mancanti.' });
        return;
      }

      const directive = buildAiDirective(aiConfig);
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Sei il Guest Experience & Upselling Manager di "Villa Alba Marina B&B" a Polignano a Mare.
Analizza questo soggiorno e seleziona i 2 o 3 servizi extra più pertinenti dal catalogo per creare una proposta di upselling elegante e ad alta conversione:
- Ospite: ${guest.firstName} ${guest.lastName} (Città: ${guest.city || 'N/D'}, Note: ${guest.notes || 'Nessuna'})
- Camera: ${room.id} - ${room.name} (${room.type}, € ${room.price}/notte)
- Soggiorno: ${booking.checkIn} -> ${booking.checkOut} (${nights} notti, ${booking.guestsCount} ospiti)

Catalogo extra attivi (usa esattamente gli "id" forniti per recommendedServiceIds):
${JSON.stringify(availableServices, null, 2)}`,
        config: {
          systemInstruction: `Rispondi esclusivamente con JSON valido conforme allo schema. Proponi uno sconto pacchetto realistico tra 0 e 15 percento. ${directive}`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: {
                type: Type.STRING,
                description: 'Titolo breve dell\'offerta dedicata all\'ospite (max 70 caratteri)',
              },
              personalMessage: {
                type: Type.STRING,
                description: 'Messaggio personalizzato pronto da inviare via WhatsApp/Email con invito al Portale Ospite (2-3 frasi)',
              },
              recommendedServiceIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '2-3 id esatti dal catalogo servizi extra',
              },
              bundleDiscountPct: {
                type: Type.NUMBER,
                description: 'Sconto pacchetto consigliato in percentuale (es. 10)',
              },
              reasoning: {
                type: Type.STRING,
                description: 'Breve motivazione commerciale per l\'host sul perché questi extra convertono per questo ospite',
              },
            },
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Impossibile generare la proposta di upselling AI.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/gemini/inbox-analyze', async (req, res) => {
    try {
      const {
        channel,
        guestName,
        roomLabel,
        stayWindow,
        conversationHistory,
        latestMessage,
        propertyContext,
        aiConfig,
      } = req.body ?? {};

      if (!latestMessage || typeof latestMessage !== 'string') {
        res.status(400).json({ error: 'Messaggio ospite mancante per l\'analisi multilingua.' });
        return;
      }

      const directive = buildAiDirective(aiConfig);
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Sei il Concierge Omnicanale Multilingua di "${propertyContext?.propertyName || 'Villa Alba Marina B&B'}" (${propertyContext?.propertyAddress || 'Polignano a Mare'}).
Analizza questo messaggio ricevuto sul canale "${String(channel || 'whatsapp')}":
- Ospite: ${String(guestName || 'Ospite')}
- Camera / Soggiorno: ${String(roomLabel || 'Da confermare')} (${String(stayWindow || 'N/D')})
- Informazioni struttura e servizi extra disponibili: ${JSON.stringify(propertyContext || {}, null, 2)}
${Array.isArray(conversationHistory) && conversationHistory.length > 0 ? `- Cronologia recente:\n${conversationHistory.slice(-6).map((m: { sender?: string; text?: string }) => `[${m.sender}]: ${m.text}`).join('\n')}\n` : ''}
- Ultimo messaggio ospite da analizzare:
"${latestMessage.trim().slice(0, 2000)}"

Compiti richiesti:
1. Rileva automaticamente lingua (codice ISO-639-1 a 2 lettere e nome lingua in italiano).
2. Traduci fedelmente il messaggio in italiano (se è già in italiano, riportalo pulito).
3. Classifica intento, urgenza e sentiment.
4. Redigi una risposta pronta da inviare nella STESSA LINGUA NATIVA dell'ospite (replyInGuestLanguage), coerente con il canale (${String(channel || 'whatsapp')}) e i servizi/prezzi reali della struttura.
5. Fornisci la traduzione fedele in italiano della tua risposta (replyItalianPreview) così lo staff sa esattamente cosa invierà.
6. Se l'ospite chiede un'azione operativa (transfer, culla, early check-in, colazione speciale, pulizie, guasto), compila suggestedTask; altrimenti lascia suggestedTaskTitle vuoto "".`,
        config: {
          systemInstruction: `Rispondi esclusivamente con JSON valido conforme allo schema. Sii caloroso, preciso e conciso, evitando formule robotiche. ${directive}`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedLanguageCode: {
                type: Type.STRING,
                description: 'Codice ISO a 2 lettere (es. en, de, fr, es, it, ja)',
              },
              detectedLanguageName: {
                type: Type.STRING,
                description: 'Nome lingua in italiano (es. Inglese, Tedesco, Francese, Spagnolo, Italiano)',
              },
              italianTranslation: {
                type: Type.STRING,
                description: 'Traduzione naturale e fedele in italiano del messaggio dell\'ospite',
              },
              intent: {
                type: Type.STRING,
                description: 'Uno tra: booking_inquiry, checkin_info, upsell_request, complaint, local_tips, general',
              },
              urgency: {
                type: Type.STRING,
                description: 'Uno tra: low, medium, high',
              },
              sentiment: {
                type: Type.STRING,
                description: 'Uno tra: positive, neutral, negative',
              },
              summaryIt: {
                type: Type.STRING,
                description: 'Sintesi operativa in italiano in 1 frase breve',
              },
              replyInGuestLanguage: {
                type: Type.STRING,
                description: 'Risposta professionale pronta all\'invio nella stessa lingua dell\'ospite',
              },
              replyItalianPreview: {
                type: Type.STRING,
                description: 'Traduzione in italiano della risposta generata per revisione staff',
              },
              suggestedTaskTitle: {
                type: Type.STRING,
                description: 'Titolo task operativo in italiano se necessario, altrimenti stringa vuota',
              },
              suggestedTaskCategory: {
                type: Type.STRING,
                description: 'Uno tra: cleaning, communication, maintenance, security',
              },
            },
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Errore nell\'analisi multilingua dell\'inbox.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/gemini/inbox-translate', async (req, res) => {
    try {
      const { textIt, targetLanguageName, targetLanguageCode, channel, guestName, aiConfig } =
        req.body ?? {};
      if (!textIt || typeof textIt !== 'string') {
        res.status(400).json({ error: 'Testo in italiano mancante per la traduzione.' });
        return;
      }

      const directive = buildAiDirective(aiConfig);
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Traduci il seguente messaggio dello staff di un boutique B&B italiano per l'ospite ${String(guestName || 'Ospite')} sul canale "${String(channel || 'whatsapp')}".
Lingua di destinazione: ${String(targetLanguageName || 'Inglese')} (${String(targetLanguageCode || 'en')}).
Testo originale dello staff in italiano:
"${textIt.trim().slice(0, 2000)}"`,
        config: {
          systemInstruction: `Rispondi esclusivamente con JSON valido. Traduci in modo idiomatico, naturale ed elegante per l'ospitalità senza aggiungere promesse non presenti nel testo originale. ${directive}`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              translatedText: {
                type: Type.STRING,
                description: 'Messaggio tradotto nella lingua di destinazione pronto per l\'invio',
              },
              backTranslationIt: {
                type: Type.STRING,
                description: 'Breve verifica di senso in italiano',
              },
            },
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Errore nella traduzione del messaggio.';
      res.status(500).json({ error: message });
    }
  });

  // =========================================================================
  // Channel Manager iCal Bidirezionale (Proxy sicuro + Export Live .ics)
  // =========================================================================
  const ICAL_FEED_TOKEN =
    process.env.ICAL_FEED_SECRET?.trim() || crypto.randomBytes(16).toString('hex');
  const publishedRoomIcalFeeds = new Map<
    string,
    { ics: string; updatedAt: string; eventCount: number }
  >();

  const isPrivateOrReservedIpv4 = (ip: string): boolean => {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 169 && b === 254) return true; // Link-local / Cloud Metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0) return true;
    if (a >= 224) return true; // Multicast & reserved
    return false;
  };

  const isPrivateOrReservedIp = (ip: string): boolean => {
    const normalized = ip.trim().toLowerCase();
    if (net.isIPv4(normalized)) {
      return isPrivateOrReservedIpv4(normalized);
    }
    if (net.isIPv6(normalized)) {
      if (normalized === '::1' || normalized === '::') return true;
      if (normalized.startsWith('::ffff:')) {
        const mapped = normalized.slice(7);
        if (net.isIPv4(mapped)) return isPrivateOrReservedIpv4(mapped);
      }
      if (
        normalized.startsWith('fc') ||
        normalized.startsWith('fd') ||
        normalized.startsWith('fe8') ||
        normalized.startsWith('fe9') ||
        normalized.startsWith('fea') ||
        normalized.startsWith('feb') ||
        normalized.startsWith('ff')
      ) {
        return true;
      }
      return false;
    }
    return true;
  };

  const validateExternalICalUrl = async (rawUrl: string): Promise<URL> => {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl.trim());
    } catch {
      throw new Error('URL iCal non valido. Inserisci un indirizzo HTTPS completo.');
    }
    if (parsed.protocol !== 'https:') {
      throw new Error('Per sicurezza sono consentiti esclusivamente feed iCal su protocollo HTTPS.');
    }
    if (parsed.username || parsed.password) {
      throw new Error('URL con credenziali incorporate non consentito.');
    }
    if (parsed.port && parsed.port !== '443') {
      throw new Error('Sono consentite solo connessioni sulla porta HTTPS standard (443).');
    }
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      !host.includes('.')
    ) {
      throw new Error('Host non valido o riservato alla rete locale.');
    }
    if (net.isIP(host)) {
      if (isPrivateOrReservedIp(host)) {
        throw new Error('Indirizzo IP privato o riservato non consentito.');
      }
    } else {
      const addresses = await dns.lookup(host, { all: true });
      if (!addresses.length || addresses.some((entry) => isPrivateOrReservedIp(entry.address))) {
        throw new Error('Il dominio del feed risolve verso una rete privata non consentita.');
      }
    }
    return parsed;
  };

  const fetchVerifiedICalText = async (initialUrl: string): Promise<string> => {
    let currentUrl = await validateExternalICalUrl(initialUrl);
    const MAX_REDIRECTS = 2;
    const MAX_BYTES = 1_048_576;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
        headers: {
          Accept: 'text/calendar, text/plain;q=0.9',
          'User-Agent': 'BBManagerPro-iCalSync/1.0',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location || hop === MAX_REDIRECTS) {
          throw new Error('Troppi reindirizzamenti dal server del calendario esterno.');
        }
        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = await validateExternalICalUrl(nextUrl);
        continue;
      }

      if (!response.ok) {
        throw new Error(`Il server del canale ha risposto con stato HTTP ${response.status}.`);
      }

      const contentLengthHeader = response.headers.get('content-length');
      if (contentLengthHeader && Number(contentLengthHeader) > MAX_BYTES) {
        throw new Error('Il file iCal remoto supera il limite massimo di 1 MB.');
      }

      const reader = response.body?.getReader();
      if (!reader) {
        const text = await response.text();
        if (text.length > MAX_BYTES) {
          throw new Error('Il file iCal remoto supera il limite massimo di 1 MB.');
        }
        return text;
      }

      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_BYTES) {
            reader.cancel().catch(() => undefined);
            throw new Error('Il file iCal remoto supera il limite massimo di 1 MB.');
          }
          chunks.push(value);
        }
      }
      return Buffer.concat(chunks).toString('utf8');
    }

    throw new Error('Impossibile completare la sincronizzazione del calendario esterno.');
  };

  const normalizeIcalDateValue = (rawVal: string): string | null => {
    const cleaned = rawVal.trim();
    const match = cleaned.match(/^(\d{4})(\d{2})(\d{2})/);
    if (!match) return null;
    const [, y, m, d] = match;
    const year = Number(y);
    const month = Number(m);
    const day = Number(d);
    if (month < 1 || month > 12 || day < 1 || day > 31 || year < 2000 || year > 2100) {
      return null;
    }
    return `${y}-${m}-${d}`;
  };

  const addOneDayIso = (isoDate: string): string => {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + 1));
    return dt.toISOString().slice(0, 10);
  };

  const unescapeIcalValue = (val: string): string =>
    val
      .replace(/\\n/gi, ' ')
      .replace(/\\,/g, ',')
      .replace(/\\;/g, ';')
      .replace(/\\\\/g, '\\')
      .trim();

  const parseIcalEventsServer = (icsText: string) => {
    if (!icsText.includes('BEGIN:VCALENDAR')) {
      throw new Error('Il contenuto ricevuto non è un calendario iCal (RFC 5545) valido.');
    }
    const unfolded = icsText
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .replace(/\n[ \t]/g, '');

    const lines = unfolded.split('\n');
    const events: {
      uid: string;
      summary: string;
      description: string;
      checkIn: string;
      checkOut: string;
    }[] = [];

    let inEvent = false;
    let uid = '';
    let summary = '';
    let description = '';
    let status = '';
    let dtStart = '';
    let dtEnd = '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (line === 'BEGIN:VEVENT') {
        inEvent = true;
        uid = '';
        summary = '';
        description = '';
        status = '';
        dtStart = '';
        dtEnd = '';
        continue;
      }
      if (line === 'END:VEVENT' && inEvent) {
        inEvent = false;
        if (status.toUpperCase() === 'CANCELLED') continue;
        const checkIn = normalizeIcalDateValue(dtStart);
        if (!checkIn) continue;
        let checkOut = normalizeIcalDateValue(dtEnd) ?? addOneDayIso(checkIn);
        if (checkOut <= checkIn) {
          checkOut = addOneDayIso(checkIn);
        }
        events.push({
          uid: (uid || `evt-${checkIn}-${checkOut}-${events.length}`).slice(0, 160),
          summary: (unescapeIcalValue(summary) || 'Prenotazione OTA').slice(0, 140),
          description: unescapeIcalValue(description).slice(0, 280),
          checkIn,
          checkOut,
        });
        continue;
      }
      if (!inEvent) continue;

      const colonIdx = line.indexOf(':');
      if (colonIdx <= 0) continue;
      const keyPart = line.slice(0, colonIdx).toUpperCase();
      const valPart = line.slice(colonIdx + 1);
      const baseKey = keyPart.split(';')[0];

      if (baseKey === 'UID') uid = valPart.trim();
      else if (baseKey === 'SUMMARY') summary = valPart;
      else if (baseKey === 'DESCRIPTION') description = valPart;
      else if (baseKey === 'STATUS') status = valPart.trim();
      else if (baseKey === 'DTSTART') dtStart = valPart.trim();
      else if (baseKey === 'DTEND') dtEnd = valPart.trim();
    }

    return events;
  };

  app.get('/api/ical/feed-info', (_req, res) => {
    const publishedRooms = Array.from(publishedRoomIcalFeeds.entries()).map(
      ([roomId, meta]) => ({
        roomId,
        updatedAt: meta.updatedAt,
        eventCount: meta.eventCount,
        feedPath: `/api/ical/export/${encodeURIComponent(roomId)}.ics?token=${ICAL_FEED_TOKEN}`,
      })
    );
    res.json({
      token: ICAL_FEED_TOKEN,
      publishedRooms,
    });
  });

  app.post('/api/ical/publish', (req, res) => {
    try {
      const { roomId, icsContent, eventCount } = req.body ?? {};
      const safeRoomId = typeof roomId === 'string' ? roomId.trim() : '';
      if (!/^[a-zA-Z0-9_-]{1,32}$/.test(safeRoomId)) {
        res.status(400).json({ error: 'Identificativo camera non valido.' });
        return;
      }
      if (
        typeof icsContent !== 'string' ||
        !icsContent.includes('BEGIN:VCALENDAR') ||
        icsContent.length > 524_288
      ) {
        res.status(400).json({ error: 'Payload calendario iCal non valido o troppo grande.' });
        return;
      }

      const updatedAt = new Date().toISOString();
      publishedRoomIcalFeeds.set(safeRoomId, {
        ics: icsContent,
        updatedAt,
        eventCount: Number.isFinite(Number(eventCount)) ? Number(eventCount) : 0,
      });

      res.json({
        ok: true,
        roomId: safeRoomId,
        updatedAt,
        feedPath: `/api/ical/export/${encodeURIComponent(safeRoomId)}.ics?token=${ICAL_FEED_TOKEN}`,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Errore nella pubblicazione del feed iCal.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/ical/export/:roomFile', (req, res) => {
    const rawFile = String(req.params.roomFile || '');
    const roomId = rawFile.endsWith('.ics') ? rawFile.slice(0, -4) : rawFile;
    if (!/^[a-zA-Z0-9_-]{1,32}$/.test(roomId)) {
      res.status(400).type('text/plain').send('Invalid room calendar identifier');
      return;
    }

    const providedToken = typeof req.query.token === 'string' ? req.query.token : '';
    const expectedBuf = Buffer.from(ICAL_FEED_TOKEN, 'utf8');
    const providedBuf = Buffer.from(providedToken, 'utf8');
    if (
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      res.status(403).type('text/plain').send('Unauthorized iCal feed token');
      return;
    }

    const stored = publishedRoomIcalFeeds.get(roomId);
    const body =
      stored?.ics ??
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//B&B Manager Pro//Channel Manager 1.0//IT',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        `X-WR-CALNAME:Camera ${roomId}`,
        'END:VCALENDAR',
        '',
      ].join('\r\n');

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="camera-${roomId}.ics"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-cache, max-age=0');
    res.send(body);
  });

  app.post('/api/ical/fetch', async (req, res) => {
    try {
      const { url, rawIcs } = req.body ?? {};
      let icsSource = '';

      if (typeof rawIcs === 'string' && rawIcs.trim().length > 0) {
        if (rawIcs.length > 1_048_576) {
          res.status(400).json({ error: 'Contenuto iCal troppo grande (max 1 MB).' });
          return;
        }
        icsSource = rawIcs;
      } else if (typeof url === 'string' && url.trim().length > 0) {
        icsSource = await fetchVerifiedICalText(url);
      } else {
        res.status(400).json({ error: 'Fornisci un URL HTTPS iCal oppure un contenuto .ics.' });
        return;
      }

      const events = parseIcalEventsServer(icsSource);
      res.json({
        ok: true,
        events,
        fetchedAt: new Date().toISOString(),
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Errore nella lettura o analisi del feed iCal.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // In hosted preview environments where HMR is disabled, Vite 6's default /@vite/client
    // still attempts to open a wss://<host>:24678 WebSocket ("WebSocket closed without opened.").
    // Serve a compatible no-WebSocket client shim that preserves CSS injection and HMR API stubs.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();

export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}

export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}

export function createHotContext(_ownerPath) {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}

export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.local');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + hash;
}

export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1_048_576 });

  server.on('upgrade', async (request, socket, head) => {
    const reqUrl = request.url ?? '';
    if (!reqUrl.startsWith('/api/live-concierge')) {
      socket.destroy();
      return;
    }
    const ip = request.socket.remoteAddress ?? 'unknown';
    const reject = (status: string) => {
      socket.write(`HTTP/1.1 ${status}
Connection: close

`);
      socket.destroy();
    };
    if (!isAllowedOrigin(request.headers.origin, request.headers.host)) {
      reject('403 Forbidden');
      return;
    }
    if (!checkRate(`ws:${ip}`, 10, 60_000)) {
      reject('429 Too Many Requests');
      return;
    }
    const user = await verifyFirebaseIdToken(tokenFromUpgrade(request));
    if (!user) {
      reject('401 Unauthorized');
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let activeMode: 'concierge' | 'interpreter' = 'concierge';
    let closed = false;

    const safeSend = (payload: Record<string, unknown>) => {
      if (!closed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const closeLiveSession = () => {
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Ignore already-closed live session errors
        }
        liveSession = null;
      }
    };

    clientWs.on('message', async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type?: string;
          mode?: 'concierge' | 'interpreter';
          voiceName?: string;
          targetLanguageCode?: string;
          propertyContext?: Record<string, unknown>;
          data?: string;
          text?: string;
        };

        if (msg.type === 'start') {
          closeLiveSession();
          activeMode = msg.mode === 'interpreter' ? 'interpreter' : 'concierge';
          const safeVoice =
            msg.voiceName && ALLOWED_LIVE_VOICES.has(msg.voiceName)
              ? msg.voiceName
              : 'Zephyr';
          const safeTargetLang =
            msg.targetLanguageCode && ALLOWED_TRANSLATE_LANGS.has(msg.targetLanguageCode)
              ? msg.targetLanguageCode
              : 'en';

          const liveAi = getLiveAiClient();

          if (activeMode === 'interpreter') {
            liveSession = await liveAi.live.connect({
              model: 'gemini-4-live-translate',
              config: {
                responseModalities: [Modality.AUDIO],
                inputAudioTranscription: {},
                outputAudioTranscription: {},
                translationConfig: {
                  targetLanguageCode: safeTargetLang,
                  echoTargetLanguage: false,
                },
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: safeVoice },
                  },
                },
              },
              callbacks: {
                onopen: () => {
                  safeSend({ type: 'ready', mode: 'interpreter', targetLanguageCode: safeTargetLang });
                },
                onmessage: (message: LiveServerMessage) => {
                  const content = message.serverContent;
                  if (content?.inputTranscription?.text) {
                    safeSend({ type: 'inputTranscript', text: content.inputTranscription.text });
                  }
                  if (content?.outputTranscription?.text) {
                    safeSend({ type: 'outputTranscript', text: content.outputTranscription.text });
                  }
                  for (const part of content?.modelTurn?.parts ?? []) {
                    if (part.inlineData?.data) {
                      safeSend({ type: 'audio', data: part.inlineData.data });
                    }
                  }
                  if (content?.interrupted) {
                    safeSend({ type: 'interrupted' });
                  }
                  if (content?.turnComplete) {
                    safeSend({ type: 'turnComplete' });
                  }
                },
                onerror: (err: unknown) => {
                  const errMsg =
                    err && typeof err === 'object' && 'message' in err
                      ? String((err as { message: unknown }).message)
                      : 'Errore connessione Gemini Live Translate.';
                  safeSend({ type: 'error', message: errMsg });
                },
                onclose: () => {
                  safeSend({ type: 'closed' });
                },
              },
            });
          } else {
            const ctx = msg.propertyContext ?? {};
            const propertyName = String(ctx.propertyName || 'Villa Alba Marina B&B');
            const propertyAddress = String(
              ctx.propertyAddress || 'Via S. Vito 14, Polignano a Mare (BA)'
            );
            const roomsSummary = Array.isArray(ctx.rooms)
              ? (ctx.rooms as Array<{ id?: string; name?: string; price?: number; status?: string }>)
                  .slice(0, 10)
                  .map((r) => `${r.id} ${r.name} (€${r.price}/notte, stato: ${r.status})`)
                  .join('; ')
              : 'Camere vista mare e suite boutique';
            const upsellsSummary = Array.isArray(ctx.upsellServices)
              ? (ctx.upsellServices as Array<{ title?: string; priceEur?: number }>)
                  .slice(0, 8)
                  .map((u) => `${u.title} (€${u.priceEur})`)
                  .join('; ')
              : 'Transfer aeroporto, colazione in camera, giro in barca';

            const systemInstruction = `Sei il Concierge AI Vocale Live di "${propertyName}" situato a ${propertyAddress}.
Parla con voce naturale, calorosa, concisa ed elegante in stile boutique hotel italiano.
Regola multilingua fondamentale: rispondi SEMPRE nella stessa lingua parlata dal tuo interlocutore (Italiano, Inglese, Francese, Tedesco, Spagnolo, Giapponese o altra lingua).
Informazioni operative aggiornate della struttura:
- Camere e stato live: ${roomsSummary}
- Servizi extra prenotabili: ${upsellsSummary}
- Check-in standard: 15:00-20:00 (self check-in smart 24h${GATE_CODE ? ` con codice cancello ${GATE_CODE} dopo verifica documento` : ' (il codice di accesso viene comunicato dallo staff, non rivelarlo mai)'}), Check-out entro le 10:30, Colazione terrazza 08:00-10:00.
Se l'ospite o lo staff chiede di fissare una pulizia, un transfer, una culla, un late check-out o qualsiasi azione operativa, chiama lo strumento "create_concierge_task" e conferma a voce in modo naturale.`;

            liveSession = await liveAi.live.connect({
              model: 'gemini-4-live',
              config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: safeVoice },
                  },
                },
                inputAudioTranscription: {},
                outputAudioTranscription: {},
                tools: [{ functionDeclarations: [CONCIERGE_TASK_TOOL] }],
                systemInstruction,
              },
              callbacks: {
                onopen: () => {
                  safeSend({ type: 'ready', mode: 'concierge', voiceName: safeVoice });
                },
                onmessage: (message: LiveServerMessage) => {
                  const content = message.serverContent;
                  if (content?.inputTranscription?.text) {
                    safeSend({ type: 'inputTranscript', text: content.inputTranscription.text });
                  }
                  if (content?.outputTranscription?.text) {
                    safeSend({ type: 'outputTranscript', text: content.outputTranscription.text });
                  }
                  for (const part of content?.modelTurn?.parts ?? []) {
                    if (part.inlineData?.data) {
                      safeSend({ type: 'audio', data: part.inlineData.data });
                    }
                  }
                  for (const call of message.toolCall?.functionCalls ?? []) {
                    if (call.name === 'create_concierge_task') {
                      const args = (call.args ?? {}) as Record<string, unknown>;
                      safeSend({
                        type: 'toolAction',
                        name: call.name,
                        args: {
                          title: String(args.title || 'Richiesta Concierge Vocale'),
                          roomId: args.roomId ? String(args.roomId) : '',
                          category: String(args.category || 'communication'),
                          dueAt: String(args.dueAt || 'Oggi'),
                        },
                      });
                      liveSession?.sendToolResponse({
                        functionResponses: [
                          {
                            id: call.id,
                            name: call.name,
                            response: {
                              ok: true,
                              result: 'Task registrato con successo nella coda operativa del B&B.',
                            },
                          },
                        ],
                      });
                    }
                  }
                  if (content?.interrupted) {
                    safeSend({ type: 'interrupted' });
                  }
                  if (content?.turnComplete) {
                    safeSend({ type: 'turnComplete' });
                  }
                },
                onerror: (err: unknown) => {
                  const errMsg =
                    err && typeof err === 'object' && 'message' in err
                      ? String((err as { message: unknown }).message)
                      : 'Errore connessione Gemini Live API.';
                  safeSend({ type: 'error', message: errMsg });
                },
                onclose: () => {
                  safeSend({ type: 'closed' });
                },
              },
            });
          }
          return;
        }

        if (msg.type === 'audio' && msg.data && liveSession) {
          liveSession.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
          return;
        }

        if (msg.type === 'text' && msg.text && liveSession && activeMode === 'concierge') {
          liveSession.sendRealtimeInput({
            text: msg.text.slice(0, 1000),
          });
          return;
        }

        if (msg.type === 'stop') {
          closeLiveSession();
          safeSend({ type: 'closed' });
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Errore nella sessione vocale Live.';
        safeSend({ type: 'error', message });
      }
    });

    clientWs.on('close', () => {
      closed = true;
      closeLiveSession();
    });

    clientWs.on('error', () => {
      closed = true;
      closeLiveSession();
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
