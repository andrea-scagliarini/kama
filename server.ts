import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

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
  app.use(express.json({ limit: '8mb' }));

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

Includi informazioni su ${breakfastText} e il codice del cancello (1234#).`,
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

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
