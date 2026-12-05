import React, { useMemo, useState } from 'react';
import {
  AIApiConfig,
  AutomatedTask,
  InboxChannel,
  InboxMessage,
  InboxThread,
  LiveVoiceMode,
  LiveVoiceName,
  PropertyLocationConfig,
  Room,
  UpsellServiceItem,
} from '../types';
import {
  analyzeInboxMessageWithAI,
  CHANNEL_META,
  INTENT_LABELS,
  LIVE_VOICE_OPTIONS,
  SUPPORTED_LANGUAGES,
  translateStaffReplyWithAI,
} from '../services/omnichannelService';
import { useLiveConcierge } from '../hooks/useLiveConcierge';
import {
  CheckIcon,
  CloseIcon,
  GlobeIcon,
  MessageIcon,
  MicIcon,
  MicOffIcon,
  PhoneCallIcon,
  PlusIcon,
  SearchIcon,
  SendIcon,
  SparklesIcon,
  VolumeIcon,
  ZapIcon,
} from './Icons';

interface ConciergeInboxHubProps {
  threads: InboxThread[];
  onUpdateThreads: React.Dispatch<React.SetStateAction<InboxThread[]>>;
  rooms: Room[];
  upsellServices: UpsellServiceItem[];
  propertyLocation: PropertyLocationConfig;
  aiApiConfig: AIApiConfig;
  onCreateOperationalTask: (
    task: Omit<AutomatedTask, 'id' | 'ruleId' | 'status' | 'createdAt'>
  ) => void;
  onNotify: (msg: string) => void;
}

const CHANNEL_FILTERS: { id: 'all' | InboxChannel; label: string }[] = [
  { id: 'all', label: 'Tutti' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'booking', label: 'Booking' },
  { id: 'airbnb', label: 'Airbnb' },
  { id: 'email', label: 'Email' },
  { id: 'voice', label: 'Voce Live' },
];

const QUICK_VOICE_SCENARIOS = [
  {
    label: 'Ospite EN · Transfer & Late Check-in',
    text: 'Hi! Our flight to Bari arrives at 10 PM tonight. Can you arrange a private airport transfer and confirm our late check-in code for Suite 201?',
  },
  {
    label: 'Ospite FR · Tour Barca & Colazione',
    text: 'Bonjour, est-il possible de réserver une excursion en bateau au coucher du soleil demain soir pour deux personnes ?',
  },
  {
    label: 'Ospite DE · Colazione Senza Glutine',
    text: 'Guten Tag! Wir kommen morgen an. Können Sie bitte glutenfreies Frühstück für Zimmer 102 vorbereiten?',
  },
  {
    label: 'Staff IT · Riepilogo Camere',
    text: 'Ciao Concierge, quali camere sono attualmente disponibili e che servizi extra possiamo proporre agli arrivi di oggi?',
  },
];

const formatDuration = (totalSeconds: number): string => {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const nowShortLabel = () =>
  `Oggi, ${new Date().toLocaleTimeString('it-IT', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;

const ConciergeInboxHub: React.FC<ConciergeInboxHubProps> = ({
  threads,
  onUpdateThreads,
  rooms,
  upsellServices,
  propertyLocation,
  aiApiConfig,
  onCreateOperationalTask,
  onNotify,
}) => {
  const [workspaceMode, setWorkspaceMode] = useState<'inbox' | 'live-voice'>('inbox');
  const [channelFilter, setChannelFilter] = useState<'all' | InboxChannel>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedThreadId, setSelectedThreadId] = useState<string>(
    threads[0]?.id ?? ''
  );
  const [showTranslations, setShowTranslations] = useState(true);

  // Composer state
  const [composerMode, setComposerMode] = useState<'translate-it' | 'direct'>(
    'translate-it'
  );
  const [composerInput, setComposerInput] = useState('');
  const [translatedPreview, setTranslatedPreview] = useState('');
  const [backTranslationHint, setBackTranslationHint] = useState('');
  const [translating, setTranslating] = useState(false);
  const [analyzingThreadId, setAnalyzingThreadId] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  // New incoming message modal state
  const [newIncomingOpen, setNewIncomingOpen] = useState(false);
  const [newGuestName, setNewGuestName] = useState('');
  const [newChannel, setNewChannel] = useState<InboxChannel>('whatsapp');
  const [newRoomId, setNewRoomId] = useState<string>(rooms[0]?.id ?? '');
  const [newMessageText, setNewMessageText] = useState('');
  const [creatingIncoming, setCreatingIncoming] = useState(false);

  // Live Voice Concierge state
  const [liveMode, setLiveMode] = useState<LiveVoiceMode>('concierge');
  const [voiceName, setVoiceName] = useState<LiveVoiceName>('Zephyr');
  const [targetLanguageCode, setTargetLanguageCode] = useState<string>('en');
  const [liveTextInput, setLiveTextInput] = useState('');

  const liveConcierge = useLiveConcierge({
    rooms,
    upsellServices,
    propertyLocation,
    onToolAction: (action) => {
      const matchedRoom = rooms.find((r) => r.id === action.args.roomId);
      onCreateOperationalTask({
        title: action.args.title,
        targetLabel: matchedRoom
          ? `${matchedRoom.id} · ${matchedRoom.name}`
          : action.args.roomId || 'Concierge AI Live',
        roomId: matchedRoom?.id,
        category: action.args.category,
        dueAt: action.args.dueAt || 'Oggi',
      });
      onNotify(`Concierge Live ha creato il task: "${action.args.title}"`);
    },
  });

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return threads.filter((t) => {
      if (channelFilter !== 'all' && t.channel !== channelFilter) return false;
      if (!q) return true;
      const lastMsg = t.messages[t.messages.length - 1]?.text ?? '';
      return (
        t.guestName.toLowerCase().includes(q) ||
        t.languageName.toLowerCase().includes(q) ||
        (t.roomLabel ?? '').toLowerCase().includes(q) ||
        lastMsg.toLowerCase().includes(q)
      );
    });
  }, [threads, channelFilter, searchQuery]);

  const activeThread = useMemo(
    () =>
      threads.find((t) => t.id === selectedThreadId) ??
      filteredThreads[0] ??
      threads[0] ??
      null,
    [threads, filteredThreads, selectedThreadId]
  );

  const unreadCount = useMemo(
    () => threads.filter((t) => t.unread).length,
    [threads]
  );
  const openCount = useMemo(
    () => threads.filter((t) => t.status === 'open').length,
    [threads]
  );
  const foreignLanguagesCount = useMemo(
    () =>
      new Set(
        threads
          .map((t) => t.languageCode.toLowerCase())
          .filter((code) => code && code !== 'it')
      ).size,
    [threads]
  );

  const handleSelectThread = (threadId: string) => {
    setSelectedThreadId(threadId);
    setAnalysisError(null);
    setTranslatedPreview('');
    setBackTranslationHint('');
    onUpdateThreads((prev) =>
      prev.map((t) => (t.id === threadId ? { ...t, unread: false } : t))
    );
  };

  const handleAnalyzeActiveThread = async (threadOverride?: InboxThread) => {
    const target = threadOverride ?? activeThread;
    if (!target) return;
    const latestGuestMsg =
      [...target.messages].reverse().find((m) => m.sender === 'guest') ??
      target.messages[target.messages.length - 1];
    if (!latestGuestMsg) return;

    setAnalyzingThreadId(target.id);
    setAnalysisError(null);
    try {
      const analysis = await analyzeInboxMessageWithAI({
        thread: target,
        latestMessage: latestGuestMsg.text,
        rooms,
        upsellServices,
        propertyLocation,
        aiConfig: aiApiConfig,
      });

      onUpdateThreads((prev) =>
        prev.map((t) => {
          if (t.id !== target.id) return t;
          const updatedMessages = t.messages.map((m) =>
            m.id === latestGuestMsg.id
              ? {
                  ...m,
                  italianTranslation:
                    analysis.italianTranslation || m.italianTranslation,
                  languageCode: analysis.detectedLanguageCode || m.languageCode,
                }
              : m
          );
          return {
            ...t,
            languageCode: analysis.detectedLanguageCode || t.languageCode,
            languageName: analysis.detectedLanguageName || t.languageName,
            priority: analysis.urgency || t.priority,
            messages: updatedMessages,
            aiAnalysis: analysis,
          };
        })
      );
      onNotify(
        `Analisi multilingua completata (${analysis.detectedLanguageName})`
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Analisi AI non riuscita.';
      setAnalysisError(message);
      onNotify(message);
    } finally {
      setAnalyzingThreadId(null);
    }
  };

  const handleTranslateDraft = async () => {
    if (!activeThread || !composerInput.trim()) return;
    if (activeThread.languageCode === 'it') {
      setTranslatedPreview(composerInput.trim());
      setBackTranslationHint('L’ospite scrive già in italiano.');
      return;
    }

    setTranslating(true);
    setAnalysisError(null);
    try {
      const result = await translateStaffReplyWithAI({
        textIt: composerInput.trim(),
        targetLanguageName: activeThread.languageName,
        targetLanguageCode: activeThread.languageCode,
        channel: activeThread.channel,
        guestName: activeThread.guestName,
        aiConfig: aiApiConfig,
      });
      setTranslatedPreview(result.translatedText);
      setBackTranslationHint(result.backTranslationIt);
      onNotify(`Tradotto in ${activeThread.languageName}`);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Traduzione non riuscita.';
      setAnalysisError(message);
      onNotify(message);
    } finally {
      setTranslating(false);
    }
  };

  const handleSendReply = (
    overrideText?: string,
    overrideItalianPreview?: string,
    senderType: 'staff' | 'concierge-ai' = 'staff'
  ) => {
    if (!activeThread) return;
    const finalText = (
      overrideText ??
      (composerMode === 'translate-it' &&
      activeThread.languageCode !== 'it' &&
      translatedPreview.trim()
        ? translatedPreview.trim()
        : composerInput.trim())
    ).trim();

    if (!finalText) return;

    const italianText =
      overrideItalianPreview ??
      (composerMode === 'translate-it' && activeThread.languageCode !== 'it'
        ? composerInput.trim()
        : undefined);

    const newMsg: InboxMessage = {
      id: `msg-${Date.now()}`,
      sender: senderType,
      text: finalText,
      italianTranslation:
        italianText && italianText !== finalText ? italianText : undefined,
      timestamp: nowShortLabel(),
      languageCode: activeThread.languageCode,
    };

    onUpdateThreads((prev) =>
      prev.map((t) =>
        t.id === activeThread.id
          ? {
              ...t,
              unread: false,
              lastUpdatedAt: newMsg.timestamp,
              messages: [...t.messages, newMsg],
            }
          : t
      )
    );

    setComposerInput('');
    setTranslatedPreview('');
    setBackTranslationHint('');
    onNotify(
      `Risposta inviata su ${CHANNEL_META[activeThread.channel].shortLabel} (${activeThread.languageName})`
    );
  };

  const handleToggleThreadStatus = () => {
    if (!activeThread) return;
    const nextStatus = activeThread.status === 'open' ? 'resolved' : 'open';
    onUpdateThreads((prev) =>
      prev.map((t) =>
        t.id === activeThread.id ? { ...t, status: nextStatus } : t
      )
    );
    onNotify(
      nextStatus === 'resolved'
        ? 'Conversazione contrassegnata come risolta'
        : 'Conversazione riaperta'
    );
  };

  const handleCreateTaskFromAnalysis = () => {
    if (!activeThread?.aiAnalysis?.suggestedTaskTitle) return;
    onCreateOperationalTask({
      title: activeThread.aiAnalysis.suggestedTaskTitle,
      targetLabel: activeThread.roomLabel || activeThread.guestName,
      roomId: activeThread.roomId,
      category: activeThread.aiAnalysis.suggestedTaskCategory || 'communication',
      dueAt: 'Oggi · Priorità Concierge',
    });
    onNotify(
      `Task creato: "${activeThread.aiAnalysis.suggestedTaskTitle}"`
    );
  };

  const handleCreateIncomingThread = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGuestName.trim() || !newMessageText.trim()) return;
    setCreatingIncoming(true);

    const roomObj = rooms.find((r) => r.id === newRoomId);
    const created: InboxThread = {
      id: `thr-${Date.now()}`,
      channel: newChannel,
      guestName: newGuestName.trim(),
      guestContact: `${CHANNEL_META[newChannel].shortLabel} · In arrivo`,
      roomId: roomObj?.id,
      roomLabel: roomObj ? `${roomObj.id} · ${roomObj.name}` : 'Richiesta Generica',
      stayWindow: 'Prossimo soggiorno',
      languageCode: 'auto',
      languageName: 'Rilevamento...',
      unread: false,
      status: 'open',
      priority: 'medium',
      lastUpdatedAt: nowShortLabel(),
      messages: [
        {
          id: `msg-${Date.now()}`,
          sender: 'guest',
          text: newMessageText.trim(),
          timestamp: nowShortLabel(),
        },
      ],
    };

    onUpdateThreads((prev) => [created, ...prev]);
    setSelectedThreadId(created.id);
    setNewIncomingOpen(false);
    setNewGuestName('');
    setNewMessageText('');
    setCreatingIncoming(false);

    // Immediately run Gemini multilingual detection + translation + draft reply
    await handleAnalyzeActiveThread(created);
  };

  const handleArchiveVoiceTranscriptToInbox = () => {
    if (liveConcierge.transcripts.length === 0) return;
    const messages: InboxMessage[] = liveConcierge.transcripts.map((entry) => ({
      id: entry.id,
      sender:
        entry.speaker === 'user'
          ? 'guest'
          : entry.speaker === 'ai'
            ? 'concierge-ai'
            : 'staff',
      text: entry.text,
      timestamp: entry.timestamp,
    }));

    const voiceThread: InboxThread = {
      id: `thr-voice-${Date.now()}`,
      channel: 'voice',
      guestName:
        liveMode === 'interpreter'
          ? `Sessione Interprete (${targetLanguageCode.toUpperCase()})`
          : 'Chiamata Concierge AI Live',
      guestContact: `Voce ${voiceName} · ${messages.length} interventi`,
      roomLabel: propertyLocation.name,
      stayWindow: nowShortLabel(),
      languageCode: liveMode === 'interpreter' ? targetLanguageCode : 'it',
      languageName:
        liveMode === 'interpreter'
          ? SUPPORTED_LANGUAGES.find((l) => l.code === targetLanguageCode)?.name ??
            'Multilingua'
          : 'Multilingua',
      unread: false,
      status: 'open',
      priority: 'medium',
      lastUpdatedAt: nowShortLabel(),
      messages,
    };

    onUpdateThreads((prev) => [voiceThread, ...prev]);
    setSelectedThreadId(voiceThread.id);
    setWorkspaceMode('inbox');
    onNotify('Trascrizione vocale salvata nell’Inbox Omnicanale');
  };

  const handleSendLiveText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveTextInput.trim()) return;
    liveConcierge.sendQuickTextTurn(liveTextInput);
    setLiveTextInput('');
  };

  const equalizerBars = useMemo(() => Array.from({ length: 24 }, (_, idx) => idx), []);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Workspace Header + Segmented Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Concierge AI Vocale &amp; Inbox Omnicanale
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Gestisci messaggi multilingua da WhatsApp, Booking, Airbnb ed Email con traduzione bidirezionale e assistente vocale Gemini Live.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/80">
            <button
              type="button"
              onClick={() => setWorkspaceMode('inbox')}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                workspaceMode === 'inbox'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageIcon className="w-3.5 h-3.5" />
              <span>Inbox Omnicanale</span>
              {unreadCount > 0 && (
                <span className="font-mono tabular-nums text-[11px] text-indigo-600">
                  ({unreadCount})
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceMode('live-voice')}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                workspaceMode === 'live-voice'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MicIcon className="w-3.5 h-3.5" />
              <span>Concierge Vocale Live</span>
              {liveConcierge.status === 'live' && (
                <span className="font-mono text-[10px] text-emerald-600">
                  LIVE
                </span>
              )}
            </button>
          </div>

          {workspaceMode === 'inbox' && (
            <button
              type="button"
              onClick={() => setNewIncomingOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors whitespace-nowrap btn-tactile"
            >
              <PlusIcon className="w-3.5 h-3.5" />
              <span>Registra Messaggio</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact Tabular KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-card rounded-xl px-4 py-3.5">
          <p className="text-xs text-slate-500">Conversazioni Aperte</p>
          <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
            {openCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {unreadCount} da leggere · {threads.length} totali
          </p>
        </div>

        <div className="surface-card rounded-xl px-4 py-3.5">
          <p className="text-xs text-slate-500">Lingue Estere Attive</p>
          <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
            {foreignLanguagesCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Traduzione bidirezionale automatica
          </p>
        </div>

        <div className="surface-card rounded-xl px-4 py-3.5">
          <p className="text-xs text-slate-500">Canali Collegati</p>
          <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
            5
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            WhatsApp · Booking · Airbnb · Email · Voce
          </p>
        </div>

        <div className="surface-card rounded-xl px-4 py-3.5">
          <p className="text-xs text-slate-500">Concierge Vocale Live</p>
          <p className="font-display text-2xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
            {liveConcierge.status === 'live'
              ? formatDuration(liveConcierge.elapsedSeconds)
              : 'Pronto'}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {liveConcierge.status === 'live'
              ? liveMode === 'interpreter'
                ? 'Interprete simultaneo attivo'
                : `Voce ${voiceName} attiva`
              : 'Audio bidirezionale 24kHz · 70+ lingue'}
          </p>
        </div>
      </div>

      {/* ================================================================= */}
      {/* VIEW 1: OMNICHANNEL MULTILINGUAL INBOX                            */}
      {/* ================================================================= */}
      {workspaceMode === 'inbox' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          {/* LEFT PANE: Channel Filters + Thread List */}
          <div className="xl:col-span-3 surface-card rounded-2xl flex flex-col overflow-hidden min-h-[580px]">
            <div className="p-4 border-b border-slate-100 space-y-3">
              <div className="relative">
                <SearchIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cerca ospite, lingua o testo..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div className="flex flex-wrap gap-1">
                {CHANNEL_FILTERS.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setChannelFilter(ch.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                      channelFilter === ch.id
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {ch.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {filteredThreads.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Nessuna conversazione trovata con questi filtri.
                </div>
              ) : (
                filteredThreads.map((thread) => {
                  const isSelected = activeThread?.id === thread.id;
                  const lastMsg = thread.messages[thread.messages.length - 1];
                  const channelMeta = CHANNEL_META[thread.channel];
                  return (
                    <button
                      key={thread.id}
                      type="button"
                      onClick={() => handleSelectThread(thread.id)}
                      className={`w-full text-left p-4 transition-colors ${
                        isSelected
                          ? 'bg-indigo-50/70'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs truncate ${
                            thread.unread
                              ? 'font-bold text-slate-900'
                              : 'font-semibold text-slate-800'
                          }`}
                        >
                          {thread.guestName}
                        </span>
                        <span className="font-mono tabular-nums text-[10px] text-slate-400 shrink-0">
                          {thread.lastUpdatedAt}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-1">
                        <span className={`font-semibold ${channelMeta.textClass}`}>
                          {channelMeta.shortLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{thread.languageName}</span>
                        {thread.status === 'resolved' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-700 font-medium">Risolta</span>
                          </>
                        )}
                      </div>

                      <p className="text-xs text-slate-600 line-clamp-2 mt-1.5 leading-relaxed">
                        {lastMsg?.text}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* CENTER PANE: Active Conversation & Bilingual Composer */}
          <div className="xl:col-span-5 surface-card rounded-2xl flex flex-col overflow-hidden min-h-[580px]">
            {activeThread ? (
              <>
                <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-bold text-slate-900 truncate">
                      {activeThread.guestName}
                    </h2>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                      <span
                        className={`font-semibold ${
                          CHANNEL_META[activeThread.channel].textClass
                        }`}
                      >
                        {CHANNEL_META[activeThread.channel].label}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Lingua: {activeThread.languageName}</span>
                      {activeThread.roomLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{activeThread.roomLabel}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowTranslations((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
                    >
                      <GlobeIcon className="w-3.5 h-3.5" />
                      <span>{showTranslations ? 'Nascondi IT' : 'Traduzione IT'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleThreadStatus}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
                    >
                      <CheckIcon className="w-3.5 h-3.5" />
                      <span>
                        {activeThread.status === 'resolved' ? 'Riapri' : 'Risolvi'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Messages Stream */}
                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                  {activeThread.messages.map((msg) => {
                    const isGuest = msg.sender === 'guest';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          isGuest ? 'items-start' : 'items-end'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-[11px] text-slate-400 mb-1">
                          <span className="font-medium text-slate-600">
                            {isGuest
                              ? activeThread.guestName
                              : msg.sender === 'concierge-ai'
                                ? 'Concierge AI'
                                : 'Staff Struttura'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {msg.timestamp}
                          </span>
                        </div>

                        <div
                          className={`max-w-[90%] rounded-xl px-4 py-3 text-xs leading-relaxed ${
                            isGuest
                              ? 'bg-slate-50 text-slate-800 border border-slate-200/80'
                              : 'bg-indigo-600 text-white'
                          }`}
                        >
                          <p className="whitespace-pre-wrap">{msg.text}</p>

                          {showTranslations &&
                            msg.italianTranslation &&
                            msg.italianTranslation !== msg.text && (
                              <div
                                className={`mt-2.5 pt-2.5 border-t text-[11px] leading-relaxed ${
                                  isGuest
                                    ? 'border-slate-200 text-slate-600'
                                    : 'border-white/20 text-indigo-100'
                                }`}
                              >
                                <span className="font-semibold">
                                  Traduzione Italiano:{' '}
                                </span>
                                {msg.italianTranslation}
                              </div>
                            )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Dual-Language Composer */}
                <div className="p-4 border-t border-slate-100 bg-slate-50/70 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center p-0.5 bg-white border border-slate-200 rounded-lg text-[11px]">
                      <button
                        type="button"
                        onClick={() => setComposerMode('translate-it')}
                        className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                          composerMode === 'translate-it'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Scrivi in Italiano → {activeThread.languageName}
                      </button>
                      <button
                        type="button"
                        onClick={() => setComposerMode('direct')}
                        className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                          composerMode === 'direct'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Diretto ({activeThread.languageName})
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={3}
                    value={composerInput}
                    onChange={(e) => setComposerInput(e.target.value)}
                    placeholder={
                      composerMode === 'translate-it' &&
                      activeThread.languageCode !== 'it'
                        ? `Scrivi la risposta in italiano; Gemini la tradurrà in ${activeThread.languageName}...`
                        : `Scrivi la risposta per ${activeThread.guestName}...`
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 resize-none"
                  />

                  {translatedPreview && (
                    <div className="p-3 rounded-lg bg-white border border-indigo-200 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-indigo-700">
                        <span>
                          Anteprima in {activeThread.languageName} (pronta per l’invio)
                        </span>
                        <button
                          type="button"
                          onClick={() => setTranslatedPreview('')}
                          className="text-slate-400 hover:text-slate-700"
                        >
                          Rimuovi
                        </button>
                      </div>
                      <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">
                        {translatedPreview}
                      </p>
                      {backTranslationHint && (
                        <p className="text-[11px] text-slate-500">
                          Verifica IT: {backTranslationHint}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {composerMode === 'translate-it' &&
                    activeThread.languageCode !== 'it' ? (
                      <button
                        type="button"
                        disabled={translating || !composerInput.trim()}
                        onClick={() => void handleTranslateDraft()}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50 transition-colors"
                      >
                        <GlobeIcon className="w-3.5 h-3.5" />
                        <span>
                          {translating
                            ? 'Traduzione in corso...'
                            : `Traduci in ${activeThread.languageName}`}
                        </span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500">
                        Invio diretto su {CHANNEL_META[activeThread.channel].shortLabel}
                      </span>
                    )}

                    <button
                      type="button"
                      disabled={!composerInput.trim() && !translatedPreview.trim()}
                      onClick={() => handleSendReply()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition-colors btn-tactile"
                    >
                      <SendIcon className="w-3.5 h-3.5" />
                      <span>Invia Risposta</span>
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center p-8 text-xs text-slate-500">
                Seleziona una conversazione per iniziare.
              </div>
            )}
          </div>

          {/* RIGHT PANE: AI Multilingual Concierge Copilot */}
          <div className="xl:col-span-4 surface-card rounded-2xl p-5 flex flex-col gap-4 min-h-[580px]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Copilota AI Multilingua
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Rileva lingua, intento, urgenza e genera una risposta nativa con verifica in italiano.
                </p>
              </div>
              <SparklesIcon className="w-4 h-4 text-indigo-600 shrink-0 mt-1" />
            </div>

            {activeThread && (
              <button
                type="button"
                disabled={analyzingThreadId === activeThread.id}
                onClick={() => void handleAnalyzeActiveThread()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 transition-colors btn-tactile"
              >
                <SparklesIcon className="w-3.5 h-3.5" />
                <span>
                  {analyzingThreadId === activeThread.id
                    ? 'Analisi Gemini in corso...'
                    : activeThread.aiAnalysis
                      ? 'Rigenera Analisi & Bozza AI'
                      : 'Analizza & Genera Risposta AI'}
                </span>
              </button>
            )}

            {analysisError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {analysisError}
              </div>
            )}

            {activeThread?.aiAnalysis ? (
              <div className="space-y-4 flex-1 overflow-y-auto">
                {/* Clean Unboxed Classification Summary */}
                <div className="pb-3.5 border-b border-slate-100 space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                    <span className="font-semibold text-slate-900">
                      {activeThread.aiAnalysis.detectedLanguageName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {INTENT_LABELS[activeThread.aiAnalysis.intent] ??
                        activeThread.aiAnalysis.intent}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        activeThread.aiAnalysis.urgency === 'high'
                          ? 'text-rose-700 font-semibold'
                          : activeThread.aiAnalysis.urgency === 'medium'
                            ? 'text-amber-700 font-semibold'
                            : 'text-emerald-700 font-semibold'
                      }
                    >
                      Urgenza{' '}
                      {activeThread.aiAnalysis.urgency === 'high'
                        ? 'Alta'
                        : activeThread.aiAnalysis.urgency === 'medium'
                          ? 'Media'
                          : 'Bassa'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {activeThread.aiAnalysis.summaryIt}
                  </p>
                </div>

                {/* Suggested Native Reply */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-900">
                    Risposta pronta in {activeThread.aiAnalysis.detectedLanguageName}
                  </p>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {activeThread.aiAnalysis.replyInGuestLanguage}
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    <span className="font-semibold text-slate-700">
                      Verifica in Italiano:{' '}
                    </span>
                    {activeThread.aiAnalysis.replyItalianPreview}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        handleSendReply(
                          activeThread.aiAnalysis?.replyInGuestLanguage,
                          activeThread.aiAnalysis?.replyItalianPreview,
                          'concierge-ai'
                        )
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors btn-tactile"
                    >
                      <SendIcon className="w-3.5 h-3.5" />
                      <span>Invia subito</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setComposerMode('direct');
                        setComposerInput(
                          activeThread.aiAnalysis?.replyInGuestLanguage ?? ''
                        );
                        onNotify('Bozza copiata nel compositore per modifica');
                      }}
                      className="px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
                    >
                      Modifica
                    </button>
                  </div>
                </div>

                {/* Suggested Operational Task */}
                {activeThread.aiAnalysis.suggestedTaskTitle && (
                  <div className="pt-3.5 border-t border-slate-100 space-y-2">
                    <p className="text-xs font-semibold text-slate-900">
                      Azione Operativa Suggerita
                    </p>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {activeThread.aiAnalysis.suggestedTaskTitle}
                    </p>
                    <button
                      type="button"
                      onClick={handleCreateTaskFromAnalysis}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition-colors"
                    >
                      <ZapIcon className="w-3.5 h-3.5" />
                      <span>Crea Task in Automazione</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 flex flex-col justify-center text-center px-4 py-8 space-y-2">
                <p className="text-xs font-semibold text-slate-800">
                  Nessuna analisi generata per questa chat
                </p>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Clicca su &ldquo;Analizza &amp; Genera Risposta AI&rdquo; per rilevare lingua e intento, ottenere una bozza pronta nella lingua dell’ospite e creare eventuali task operativi.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 2: LIVE VOICE CONCIERGE & SIMULTANEOUS INTERPRETER           */}
      {/* ================================================================= */}
      {workspaceMode === 'live-voice' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* LEFT STUDIO: Controls, Voice Selector & Real-Time Waveform */}
          <div className="lg:col-span-5 surface-card rounded-2xl p-6 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Studio Vocale Gemini Live
                </h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Conversa a voce in tempo reale con il Concierge AI informato su camere e tariffe, oppure attiva l’Interprete Simultaneo al desk check-in.
                </p>
              </div>

              {/* Mode Selector */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  disabled={liveConcierge.status === 'live'}
                  onClick={() => setLiveMode('concierge')}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60 ${
                    liveMode === 'concierge'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Concierge AI Live
                </button>
                <button
                  type="button"
                  disabled={liveConcierge.status === 'live'}
                  onClick={() => setLiveMode('interpreter')}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60 ${
                    liveMode === 'interpreter'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Interprete Simultaneo
                </button>
              </div>

              {/* Voice & Language Configuration */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Voce Concierge
                  </label>
                  <select
                    disabled={liveConcierge.status === 'live'}
                    value={voiceName}
                    onChange={(e) => setVoiceName(e.target.value as LiveVoiceName)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white disabled:opacity-60"
                  >
                    {LIVE_VOICE_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label} — {v.tone.split('·')[0].trim()}
                      </option>
                    ))}
                  </select>
                </div>

                {liveMode === 'interpreter' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Traduci Voce Verso
                    </label>
                    <select
                      disabled={liveConcierge.status === 'live'}
                      value={targetLanguageCode}
                      onChange={(e) => setTargetLanguageCode(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white disabled:opacity-60"
                    >
                      {SUPPORTED_LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.name} ({lang.native})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Lingue Supportate
                    </label>
                    <div className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-600">
                      Auto-rilevamento (IT, EN, FR, DE, ES...)
                    </div>
                  </div>
                )}
              </div>

              {/* Real-Time Audio Level Visualizer */}
              <div className="p-5 rounded-xl bg-slate-950 text-slate-100 space-y-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-300">
                    {liveConcierge.status === 'connecting'
                      ? 'Connessione audio bidirezionale...'
                      : liveConcierge.status === 'live'
                        ? liveConcierge.aiSpeaking
                          ? 'Concierge AI sta parlando...'
                          : liveConcierge.muted
                            ? 'Microfono disattivato'
                            : 'In ascolto dal microfono'
                        : 'Sessione vocale in attesa'}
                  </span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {formatDuration(liveConcierge.elapsedSeconds)}
                  </span>
                </div>

                <div
                  className="h-16 flex items-center justify-center gap-1.5"
                  aria-hidden="true"
                >
                  {equalizerBars.map((idx) => {
                    const centerDist = Math.abs(idx - 11.5) / 11.5;
                    const baseFactor = Math.max(0.2, 1 - centerDist * 0.7);
                    const liveEnergy =
                      liveConcierge.status !== 'live'
                        ? 0.14
                        : liveConcierge.aiSpeaking
                          ? Math.min(
                              1,
                              0.35 +
                                baseFactor *
                                  (0.45 + 0.25 * Math.sin(idx * 0.9 + liveConcierge.elapsedSeconds * 3))
                            )
                          : Math.min(
                              1,
                              0.14 + liveConcierge.inputLevel * baseFactor * 1.15
                            );
                    return (
                      <div
                        key={idx}
                        style={{
                          transform: `scaleY(${liveEnergy.toFixed(2)})`,
                        }}
                        className={`w-1.5 h-12 rounded-full origin-center transition-transform duration-100 ${
                          liveConcierge.status === 'live'
                            ? liveConcierge.aiSpeaking
                              ? 'bg-indigo-400'
                              : 'bg-emerald-400'
                            : 'bg-slate-700'
                        }`}
                      />
                    );
                  })}
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    {liveMode === 'interpreter'
                      ? 'Motore: Gemini Live Translate (16kHz → 24kHz)'
                      : 'Motore: Gemini Live Audio + Creazione Task'}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <VolumeIcon className="w-3.5 h-3.5" />
                    24 kHz
                  </span>
                </div>
              </div>

              {liveConcierge.errorMessage && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {liveConcierge.errorMessage}
                </div>
              )}
            </div>

            {/* Primary Call Controls */}
            <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
              {liveConcierge.status === 'live' ||
              liveConcierge.status === 'connecting' ? (
                <>
                  <button
                    type="button"
                    onClick={() => liveConcierge.setMuted((prev) => !prev)}
                    className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors btn-tactile ${
                      liveConcierge.muted
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                    }`}
                  >
                    {liveConcierge.muted ? (
                      <MicOffIcon className="w-4 h-4" />
                    ) : (
                      <MicIcon className="w-4 h-4" />
                    )}
                    <span>{liveConcierge.muted ? 'Riattiva Mic' : 'Muta Mic'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={liveConcierge.stopSession}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 transition-colors btn-tactile"
                  >
                    <PhoneCallIcon className="w-4 h-4" />
                    <span>Termina Sessione</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    void liveConcierge.startSession({
                      mode: liveMode,
                      voiceName,
                      targetLanguageCode,
                    })
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm shadow-indigo-600/20 transition-colors btn-tactile"
                >
                  <MicIcon className="w-4 h-4" />
                  <span>
                    {liveMode === 'interpreter'
                      ? 'Avvia Interprete Vocale Simultaneo'
                      : 'Avvia Concierge AI Vocale Live'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* RIGHT STUDIO: Live Transcript Feed & Quick Multilingual Triggers */}
          <div className="lg:col-span-7 surface-card rounded-2xl p-6 flex flex-col justify-between gap-4 min-h-[540px]">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Trascrizione Live &amp; Azioni Concierge
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Trascrizione in tempo reale di input vocale, risposte audio e task operativi creati automaticamente.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {liveConcierge.transcripts.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={liveConcierge.clearTranscripts}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors"
                    >
                      Pulisci
                    </button>
                    <button
                      type="button"
                      onClick={handleArchiveVoiceTranscriptToInbox}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition-colors"
                    >
                      <MessageIcon className="w-3.5 h-3.5" />
                      <span>Salva in Inbox</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Transcript Messages */}
            <div className="flex-1 overflow-y-auto space-y-3 max-h-[340px] pr-1">
              {liveConcierge.transcripts.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <p className="text-sm font-semibold text-slate-800">
                    Pronto per la conversazione vocale
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                    Premi &ldquo;Avvia Concierge AI Vocale Live&rdquo; e parla in qualsiasi lingua (Italiano, Inglese, Francese, Tedesco, Spagnolo). Puoi anche chiedere di registrare un task operativo a voce.
                  </p>
                </div>
              ) : (
                liveConcierge.transcripts.map((entry) => (
                  <div
                    key={entry.id}
                    className={`p-3.5 rounded-xl text-xs leading-relaxed ${
                      entry.speaker === 'tool'
                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                        : entry.speaker === 'ai'
                          ? 'bg-indigo-50/70 border border-indigo-200/70 text-slate-900'
                          : 'bg-slate-50 border border-slate-200/80 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                      <span className="font-semibold text-slate-700">
                        {entry.speaker === 'user'
                          ? 'Ospite / Staff'
                          : entry.speaker === 'ai'
                            ? liveMode === 'interpreter'
                              ? `Traduzione Vocale (${targetLanguageCode.toUpperCase()})`
                              : `Concierge AI (${voiceName})`
                            : 'Azione Operativa Automatica'}
                      </span>
                      <span className="font-mono tabular-nums">
                        {entry.timestamp}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap">{entry.text}</p>
                  </div>
                ))
              )}
            </div>

            {/* Quick Voice Test Scenarios & Text Turn Input (Concierge Mode) */}
            {liveMode === 'concierge' && (
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-500">
                    Test rapido multilingua (invia un turno nella sessione live attiva):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_VOICE_SCENARIOS.map((sc) => (
                      <button
                        key={sc.label}
                        type="button"
                        disabled={liveConcierge.status !== 'live'}
                        onClick={() => liveConcierge.sendQuickTextTurn(sc.text)}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors"
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>
                </div>

                <form onSubmit={handleSendLiveText} className="flex items-center gap-2">
                  <input
                    type="text"
                    disabled={liveConcierge.status !== 'live'}
                    value={liveTextInput}
                    onChange={(e) => setLiveTextInput(e.target.value)}
                    placeholder={
                      liveConcierge.status === 'live'
                        ? 'Oppure scrivi una richiesta da far leggere/rispondere a voce dal Concierge...'
                        : 'Avvia la sessione vocale per parlare o inviare turni live...'
                    }
                    className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 disabled:bg-slate-50"
                  />
                  <button
                    type="submit"
                    disabled={
                      liveConcierge.status !== 'live' || !liveTextInput.trim()
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition-colors"
                  >
                    <SendIcon className="w-3.5 h-3.5" />
                    <span>Invia</span>
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Register / Simulate Incoming Multilingual Guest Message */}
      {newIncomingOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-inbox-msg-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg animate-modal-in overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3
                id="new-inbox-msg-title"
                className="font-display text-base font-bold text-slate-900"
              >
                Registra Nuovo Messaggio Ospite
              </h3>
              <button
                type="button"
                onClick={() => setNewIncomingOpen(false)}
                aria-label="Chiudi finestra"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateIncomingThread} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nome Ospite
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="es. Kenji Takahashi"
                    value={newGuestName}
                    onChange={(e) => setNewGuestName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Canale di Provenienza
                  </label>
                  <select
                    value={newChannel}
                    onChange={(e) => setNewChannel(e.target.value as InboxChannel)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="whatsapp">WhatsApp Business</option>
                    <option value="booking">Booking.com</option>
                    <option value="airbnb">Airbnb Messaggi</option>
                    <option value="email">Email Diretta</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Camera Associata
                </label>
                <select
                  value={newRoomId}
                  onChange={(e) => setNewRoomId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Richiesta Generica / Preventivo</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id} · {r.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Testo Messaggio (in qualsiasi lingua)
                </label>
                <textarea
                  rows={4}
                  required
                  placeholder="Incolla o scrivi un messaggio in inglese, tedesco, francese, spagnolo, giapponese..."
                  value={newMessageText}
                  onChange={(e) => setNewMessageText(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white resize-none"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Gemini rileverà automaticamente lingua, traduzione italiana, intento e bozza di risposta nativa.
                </p>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewIncomingOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={creatingIncoming}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg disabled:opacity-60"
                >
                  Salva &amp; Analizza con AI
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ConciergeInboxHub;
