import React, { useEffect, useState } from 'react';
import { generateWelcomeEmail, analyzeRequests } from '../services/geminiService';
import { Booking, Guest, Room } from '../types';
import { CopyIcon, MailIcon, MessageIcon, SparklesIcon } from './Icons';

interface AIAssistantProps {
  guests: Guest[];
  bookings: Booking[];
  rooms: Room[];
  selectedGuestId?: string | null;
  onNotify: (message: string) => void;
}

const AIAssistant: React.FC<AIAssistantProps> = ({
  guests,
  bookings,
  rooms,
  selectedGuestId,
  onNotify,
}) => {
  const [guestId, setGuestId] = useState<string>(
    selectedGuestId || guests[0]?.id || ''
  );
  const [result, setResult] = useState('');
  const [loading, setLoading] = useState(false);
  const [requestText, setRequestText] = useState('');

  useEffect(() => {
    if (selectedGuestId) {
      setGuestId(selectedGuestId);
    }
  }, [selectedGuestId]);

  const activeGuest = guests.find((g) => g.id === guestId) ?? guests[0];

  const handleGenerateWelcome = async () => {
    if (!activeGuest) return;
    setLoading(true);
    const matchingBooking =
      bookings.find((b) => b.guestId === activeGuest.id) ?? bookings[0];
    const matchingRoom =
      rooms.find((r) => r.id === matchingBooking?.roomId) ?? rooms[0];

    const email = await generateWelcomeEmail(
      activeGuest,
      matchingBooking,
      matchingRoom
    );
    setResult(email);
    setLoading(false);
  };

  const handleAnalyzeRequest = async () => {
    if (!requestText.trim()) return;
    setLoading(true);
    const suggestion = await analyzeRequests(requestText.trim());
    setResult(suggestion);
    setLoading(false);
  };

  const handleCopy = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result);
    onNotify('Testo copiato negli appunti');
  };

  return (
    <div className="space-y-6 animate-view-enter">
      <header>
        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Assistente Ospitalità
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Genera comunicazioni personalizzate di benvenuto e risposte rapide alle richieste degli ospiti
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <div className="space-y-6">
          <section className="bg-white p-6 rounded-xl border border-slate-200 transition-all duration-200 hover:border-slate-300">
            <div className="flex items-center gap-2.5 mb-2">
              <span className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                <MailIcon className="w-4 h-4" />
              </span>
              <h3 className="font-display text-base font-bold text-slate-900">
                Email di Benvenuto Personalizzata
              </h3>
            </div>
            <p className="text-xs text-slate-500 mb-4 leading-relaxed">
              Seleziona un ospite registrato per generare una lettera d&apos;accoglienza con orari di colazione e istruzioni d&apos;accesso.
            </p>

            <div className="mb-4">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Ospite destinatario
              </label>
              <select
                value={guestId}
                onChange={(e) => setGuestId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {guests.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.firstName} {g.lastName} · {g.email}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleGenerateWelcome}
              disabled={loading || !activeGuest}
              className="w-full inline-flex items-center justify-center gap-2 bg-indigo-600 text-white py-2.5 px-4 rounded-lg text-xs font-semibold hover:bg-indigo-700 transition-colors disabled:opacity-50"
            >
              <SparklesIcon className="w-3.5 h-3.5" />
              {loading
                ? 'Generazione in corso...'
                : `Genera Email per ${activeGuest?.firstName ?? ''} ${activeGuest?.lastName ?? ''}`}
            </button>
          </section>

          <section className="bg-white p-6 rounded-xl border border-slate-200 transition-all duration-200 hover:border-slate-300">
            <div className="flex items-center gap-2.5 mb-2">
              <span className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <MessageIcon className="w-4 h-4" />
              </span>
              <h3 className="font-display text-base font-bold text-slate-900">
                Risposta a Richieste Speciali
              </h3>
            </div>
            <p className="text-xs text-slate-500 mb-4 leading-relaxed">
              Incolla una domanda ricevuta via WhatsApp o email per ottenere una risposta curata e pronta all&apos;invio.
            </p>
            <textarea
              value={requestText}
              onChange={(e) => setRequestText(e.target.value)}
              placeholder="Es. Buongiorno, è possibile effettuare il check-in alle 22:30 e trovare un cuscino extra?"
              className="w-full h-32 p-3.5 bg-slate-50 border border-slate-200 rounded-lg mb-4 text-sm focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all outline-none resize-none"
            />
            <button
              type="button"
              onClick={handleAnalyzeRequest}
              disabled={loading || !requestText.trim()}
              className="w-full bg-slate-900 text-white py-2.5 px-4 rounded-lg text-xs font-semibold hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
              {loading ? 'Elaborazione risposta...' : 'Analizza e Suggerisci Risposta'}
            </button>
          </section>
        </div>

        <section className="bg-slate-950 text-slate-100 p-6 sm:p-8 rounded-xl border border-slate-800 min-h-[420px] flex flex-col">
          <div className="flex justify-between items-center pb-4 mb-5 border-b border-slate-800/80">
            <div className="flex items-center gap-2">
              <SparklesIcon className="w-4 h-4 text-indigo-400" />
              <h3 className="font-display text-sm font-semibold text-white">
                Bozza Messaggio
              </h3>
            </div>
            {result && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 rounded-lg transition-colors"
              >
                <CopyIcon className="w-3.5 h-3.5" />
                Copia testo
              </button>
            )}
          </div>

          <div className="flex-1 overflow-auto whitespace-pre-wrap text-sm leading-relaxed text-slate-300">
            {loading ? (
              <div className="space-y-3 animate-pulse pt-2">
                <div className="h-3 bg-slate-800 rounded w-3/4" />
                <div className="h-3 bg-slate-800 rounded w-full" />
                <div className="h-3 bg-slate-800 rounded w-5/6" />
                <div className="h-3 bg-slate-800 rounded w-2/3" />
              </div>
            ) : result ? (
              result
            ) : (
              <p className="text-slate-400 text-sm">
                Seleziona un ospite o inserisci una richiesta a sinistra per generare una comunicazione pronta da inviare.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default AIAssistant;
