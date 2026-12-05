import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { analyzeGuestSentiment } from '../services/geminiService';
import {
  GuestReview,
  ReviewSource,
  Room,
  SentimentPolarity,
} from '../types';
import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  HeartPulseIcon,
  SparklesIcon,
  WrenchIcon,
} from './Icons';

interface SentimentAnalysisProps {
  reviews: GuestReview[];
  rooms: Room[];
  onAddReview: (review: GuestReview) => void;
  onMarkReplied: (reviewId: string) => void;
  onCreateMaintenanceFromReview: (review: GuestReview) => void;
  onNotify: (message: string) => void;
}

const SENTIMENT_META: Record<
  SentimentPolarity,
  { label: string; dotColor: string; textColor: string; chartColor: string }
> = {
  positive: {
    label: 'Positivo',
    dotColor: 'bg-emerald-600',
    textColor: 'text-emerald-700',
    chartColor: '#059669',
  },
  neutral: {
    label: 'Neutro',
    dotColor: 'bg-amber-500',
    textColor: 'text-amber-700',
    chartColor: '#d97706',
  },
  negative: {
    label: 'Critico',
    dotColor: 'bg-rose-600',
    textColor: 'text-rose-700',
    chartColor: '#e11d48',
  },
};

const SOURCES: ReviewSource[] = ['Booking.com', 'Airbnb', 'Diretta', 'Google'];

const SentimentAnalysis: React.FC<SentimentAnalysisProps> = ({
  reviews,
  rooms,
  onAddReview,
  onMarkReplied,
  onCreateMaintenanceFromReview,
  onNotify,
}) => {
  const [sentimentFilter, setSentimentFilter] = useState<'all' | SentimentPolarity>('all');
  const [replyFilter, setReplyFilter] = useState<'all' | 'pending' | 'replied'>('all');

  // Analyzer form state
  const [guestName, setGuestName] = useState('');
  const [roomId, setRoomId] = useState<string>(rooms[0]?.id ?? '101');
  const [source, setSource] = useState<ReviewSource>('Booking.com');
  const [rating, setRating] = useState<number>(4);
  const [reviewText, setReviewText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const getRoomName = (id: string) => {
    const found = rooms.find((r) => r.id === id);
    return found ? `${found.id} · ${found.name}` : id;
  };

  const kpis = useMemo(() => {
    if (reviews.length === 0) {
      return {
        avgScore: 0,
        positivePct: 0,
        needsActionCount: 0,
        responseRate: 0,
      };
    }
    const avgScore = Math.round(
      reviews.reduce((sum, r) => sum + r.score, 0) / reviews.length
    );
    const positiveCount = reviews.filter((r) => r.sentiment === 'positive').length;
    const positivePct = Math.round((positiveCount / reviews.length) * 100);
    const needsActionCount = reviews.filter(
      (r) => r.sentiment === 'negative' || !r.replied
    ).length;
    const repliedCount = reviews.filter((r) => r.replied).length;
    const responseRate = Math.round((repliedCount / reviews.length) * 100);
    return { avgScore, positivePct, needsActionCount, responseRate };
  }, [reviews]);

  const distributionData = useMemo(() => {
    const counts: Record<SentimentPolarity, number> = {
      positive: 0,
      neutral: 0,
      negative: 0,
    };
    reviews.forEach((r) => {
      counts[r.sentiment] += 1;
    });
    return (['positive', 'neutral', 'negative'] as SentimentPolarity[]).map((key) => ({
      name: SENTIMENT_META[key].label,
      value: counts[key],
      color: SENTIMENT_META[key].chartColor,
    }));
  }, [reviews]);

  const topicBreakdownData = useMemo(() => {
    const map = new Map<string, { topic: string; positive: number; negative: number; neutral: number }>();
    reviews.forEach((r) => {
      r.topics.forEach((t) => {
        const current = map.get(t.topic) ?? {
          topic: t.topic,
          positive: 0,
          negative: 0,
          neutral: 0,
        };
        current[t.sentiment] += 1;
        map.set(t.topic, current);
      });
    });
    return Array.from(map.values())
      .sort((a, b) => b.positive + b.negative + b.neutral - (a.positive + a.negative + a.neutral))
      .slice(0, 6);
  }, [reviews]);

  const filteredReviews = useMemo(() => {
    return reviews.filter((r) => {
      if (sentimentFilter !== 'all' && r.sentiment !== sentimentFilter) return false;
      if (replyFilter === 'pending' && r.replied) return false;
      if (replyFilter === 'replied' && !r.replied) return false;
      return true;
    });
  }, [reviews, sentimentFilter, replyFilter]);

  const handleAnalyzeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reviewText.trim();
    if (!trimmed) return;

    setAnalyzing(true);
    setAnalyzeError(null);

    try {
      const selectedRoom = rooms.find((r) => r.id === roomId);
      const roomLabel = selectedRoom ? `${selectedRoom.id} ${selectedRoom.name}` : roomId;
      const resolvedGuest = guestName.trim() || 'Ospite struttura';

      const result = await analyzeGuestSentiment(trimmed, resolvedGuest, roomLabel);

      const newReview: GuestReview = {
        id: `rev-${Date.now()}`,
        guestName: resolvedGuest,
        roomId,
        source,
        date: new Date().toISOString().slice(0, 10),
        rating,
        sentiment: result.sentiment,
        score: Math.max(0, Math.min(100, Math.round(result.score))),
        text: trimmed,
        summary: result.summary,
        topics: result.topics ?? [],
        suggestedAction: result.suggestedAction,
        suggestedReply: result.suggestedReply,
        replied: false,
        maintenanceTicketCreated: false,
      };

      onAddReview(newReview);
      setGuestName('');
      setReviewText('');
      onNotify(`Sentiment analizzato: ${SENTIMENT_META[newReview.sentiment].label} (${newReview.score}/100)`);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Impossibile completare l’analisi AI del sentiment.';
      setAnalyzeError(message);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCopyReply = async (review: GuestReview) => {
    if (!review.suggestedReply) return;
    try {
      await navigator.clipboard.writeText(review.suggestedReply);
      setCopiedId(review.id);
      setTimeout(() => setCopiedId(null), 2200);
      onNotify('Risposta suggerita copiata negli appunti');
    } catch {
      onNotify('Impossibile accedere agli appunti');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'ID',
      'Data',
      'Ospite',
      'Camera',
      'Canale',
      'Voto',
      'Sentiment',
      'Punteggio (/100)',
      'Sintesi',
      'Risposto',
    ];
    const escapeCsv = (v: string | number) => {
      const s = String(v);
      return s.includes(';') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = filteredReviews.map((r) =>
      [
        r.id,
        r.date,
        r.guestName,
        getRoomName(r.roomId),
        r.source,
        r.rating,
        SENTIMENT_META[r.sentiment].label,
        r.score,
        r.summary,
        r.replied ? 'Sì' : 'No',
      ].map(escapeCsv)
    );
    const csv = '\uFEFF' + [headers.map(escapeCsv), ...rows].map((r) => r.join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sentiment-ospiti-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify(`Esportate ${filteredReviews.length} recensioni analizzate`);
  };

  return (
    <div className="space-y-6 animate-view-enter">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Analisi Sentiment Ospiti
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Valutazione AI di recensioni e messaggi, estrazione temi chiave, risposte suggerite ed escalation manutentiva
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <DownloadIcon className="w-3.5 h-3.5" />
          Esporta Report CSV
        </button>
      </header>

      {/* KPI Strip */}
      <section aria-label="Indicatori sentiment ospiti" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">Indice Sentiment Medio</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {kpis.avgScore}
            <span className="text-sm font-medium text-slate-400"> / 100</span>
          </div>
          <div className="text-xs text-slate-500 mt-1">Media ponderata su {reviews.length} feedback</div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">Recensioni Positive</div>
          <div className="text-2xl font-bold text-emerald-700 font-mono tabular-nums">
            {kpis.positivePct}%
          </div>
          <div className="text-xs text-slate-500 mt-1">Ospiti pienamente soddisfatti</div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">Feedback da Gestire</div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums ${
              kpis.needsActionCount > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {kpis.needsActionCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">Senza risposta o con criticità</div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">Tasso di Risposta</div>
          <div className="text-2xl font-bold text-indigo-700 font-mono tabular-nums">
            {kpis.responseRate}%
          </div>
          <div className="text-xs text-slate-500 mt-1">Riscontri inviati agli ospiti</div>
        </div>
      </section>

      {/* AI Analyzer + Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* AI Analyzer Form */}
        <section className="xl:col-span-5 bg-white p-6 rounded-xl border border-slate-200 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
                <SparklesIcon className="w-4 h-4 text-indigo-600" />
                <span>Analizza Nuova Recensione o Messaggio</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                L’AI calcola il punteggio sentiment, estrae i temi e prepara la risposta
              </p>
            </div>
          </div>

          <form onSubmit={handleAnalyzeSubmit} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nome ospite
                </label>
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Es. Marco Ferri"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Camera
                </label>
                <select
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id} · {r.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Portale / Canale
                </label>
                <select
                  value={source}
                  onChange={(e) => setSource(e.target.value as ReviewSource)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  {SOURCES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Valutazione (1–5)
                </label>
                <select
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  {[5, 4, 3, 2, 1].map((v) => (
                    <option key={v} value={v}>
                      {v} / 5 stelle
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Testo recensione o messaggio ospite *
              </label>
              <textarea
                rows={4}
                required
                value={reviewText}
                onChange={(e) => setReviewText(e.target.value)}
                placeholder="Incolla qui la recensione ricevuta su Booking, Airbnb, Google o WhatsApp..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-none"
              />
            </div>

            {analyzeError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
              >
                {analyzeError}
              </div>
            )}

            <button
              type="submit"
              disabled={analyzing || !reviewText.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
            >
              <HeartPulseIcon className="w-4 h-4" />
              {analyzing ? 'Analisi AI in corso...' : 'Analizza Sentiment con AI'}
            </button>
          </form>
        </section>

        {/* Charts Panel */}
        <section className="xl:col-span-7 bg-white p-6 rounded-xl border border-slate-200 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Distribuzione Sentiment
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Ripartizione dei feedback raccolti
              </p>
              <div className="h-52 mt-3">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={distributionData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={3}
                    >
                      {distributionData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                      formatter={(value: number) => [`${value} recensioni`, 'Conteggio']}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex items-center justify-center gap-4 text-xs mt-1">
                {distributionData.map((item) => (
                  <span key={item.name} className="inline-flex items-center gap-1.5 text-slate-600">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span>{item.name}</span>
                    <strong className="font-mono tabular-nums text-slate-900">{item.value}</strong>
                  </span>
                ))}
              </div>
            </div>

            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Temi più Menzionati
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Frequenza positiva, neutra e critica per area
              </p>
              <div className="h-56 mt-3">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={topicBreakdownData}
                    layout="vertical"
                    margin={{ top: 4, right: 12, left: 4, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis
                      type="category"
                      dataKey="topic"
                      width={82}
                      tick={{ fontSize: 11, fill: '#334155' }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="positive" name="Positivi" stackId="a" fill="#059669" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="neutral" name="Neutri" stackId="a" fill="#d97706" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="negative" name="Critici" stackId="a" fill="#e11d48" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Reviews Feed */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Registro Recensioni e Analisi
            </h3>
            <p className="text-xs text-slate-500">
              {filteredReviews.length} {filteredReviews.length === 1 ? 'feedback visualizzato' : 'feedback visualizzati'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filtra stato risposta"
              value={replyFilter}
              onChange={(e) => setReplyFilter(e.target.value as 'all' | 'pending' | 'replied')}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
            >
              <option value="all">Tutte le risposte</option>
              <option value="pending">Da rispondere</option>
              <option value="replied">Già risposte</option>
            </select>

            <div
              role="group"
              aria-label="Filtra per sentiment"
              className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80"
            >
              {[
                { id: 'all' as const, label: 'Tutte' },
                { id: 'positive' as const, label: 'Positive' },
                { id: 'neutral' as const, label: 'Neutre' },
                { id: 'negative' as const, label: 'Critiche' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSentimentFilter(tab.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                    sentimentFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredReviews.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-900">Nessun feedback corrispondente</p>
            <p className="text-xs text-slate-500 mt-1">
              Modifica i filtri o analizza una nuova recensione dal pannello superiore.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredReviews.map((review) => {
              const sMeta = SENTIMENT_META[review.sentiment];
              return (
                <article key={review.id} className="p-6 space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`inline-flex items-center gap-1.5 font-semibold ${sMeta.textColor}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${sMeta.dotColor}`} aria-hidden="true" />
                          {sMeta.label}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          {review.score}/100
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-slate-600">
                          {review.rating}/5 ★
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-slate-600 font-medium">{review.source}</span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-slate-500">{review.date}</span>
                      </div>

                      <h4 className="font-display text-base font-bold text-slate-900">
                        {review.guestName}{' '}
                        <span className="text-xs font-normal text-slate-500">
                          ({getRoomName(review.roomId)})
                        </span>
                      </h4>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {review.sentiment !== 'positive' && (
                        <button
                          type="button"
                          disabled={review.maintenanceTicketCreated}
                          onClick={() => onCreateMaintenanceFromReview(review)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg transition-colors disabled:opacity-50"
                        >
                          <WrenchIcon className="w-3.5 h-3.5" />
                          {review.maintenanceTicketCreated
                            ? 'Ticket manutenzione creato'
                            : 'Crea ticket manutenzione'}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={review.replied}
                        onClick={() => onMarkReplied(review.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                          review.replied
                            ? 'text-emerald-700 bg-emerald-50 cursor-default'
                            : 'text-indigo-700 bg-indigo-50 hover:bg-indigo-100'
                        }`}
                      >
                        <CheckIcon className="w-3.5 h-3.5" />
                        {review.replied ? 'Risposta inviata' : 'Segna risposta inviata'}
                      </button>
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed">
                    &ldquo;{review.text}&rdquo;
                  </p>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                    <span className="text-slate-500">
                      <strong className="text-slate-700">Sintesi:</strong> {review.summary}
                    </span>
                    {review.topics.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        {review.topics.map((t, idx) => {
                          const tMeta = SENTIMENT_META[t.sentiment];
                          return (
                            <span
                              key={`${review.id}-${t.topic}-${idx}`}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-medium ${tMeta.textColor}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${tMeta.dotColor}`} aria-hidden="true" />
                              {t.topic}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {(review.suggestedAction || review.suggestedReply) && (
                    <div className="pt-3 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                      {review.suggestedAction && (
                        <div>
                          <span className="font-semibold text-slate-700 block mb-1">
                            Azione operativa consigliata
                          </span>
                          <p className="text-slate-600">{review.suggestedAction}</p>
                        </div>
                      )}

                      {review.suggestedReply && (
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-semibold text-slate-700">
                              Bozza risposta ospite
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyReply(review)}
                              className="inline-flex items-center gap-1 text-indigo-700 hover:text-indigo-800 font-semibold"
                            >
                              <CopyIcon className="w-3 h-3" />
                              {copiedId === review.id ? 'Copiata' : 'Copia testo'}
                            </button>
                          </div>
                          <p className="text-slate-600 leading-relaxed">
                            {review.suggestedReply}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

export default SentimentAnalysis;
