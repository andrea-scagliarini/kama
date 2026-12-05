import { auth } from '../services/firebase';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LiveTranscriptEntry,
  LiveVoiceMode,
  LiveVoiceName,
  PropertyLocationConfig,
  Room,
  UpsellServiceItem,
} from '../types';

export type LiveConnectionStatus = 'idle' | 'connecting' | 'live' | 'error';

export interface LiveToolActionPayload {
  name: string;
  args: {
    title: string;
    roomId: string;
    category: 'cleaning' | 'communication' | 'maintenance' | 'security';
    dueAt: string;
  };
}

interface UseLiveConciergeOptions {
  rooms: Room[];
  upsellServices: UpsellServiceItem[];
  propertyLocation: PropertyLocationConfig;
  onToolAction?: (action: LiveToolActionPayload) => void;
}

function float32ToPcm16Base64(input: Float32Array): string {
  const buffer = new ArrayBuffer(input.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < input.length; i++) {
    const sample = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLength = binary.length;
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

const nowTimeLabel = () =>
  new Date().toLocaleTimeString('it-IT', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

export function useLiveConcierge({
  rooms,
  upsellServices,
  propertyLocation,
  onToolAction,
}: UseLiveConciergeOptions) {
  const [status, setStatus] = useState<LiveConnectionStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [inputLevel, setInputLevel] = useState(0);
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [transcripts, setTranscripts] = useState<LiveTranscriptEntry[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Refs prevent stale closures in WebSocket / onaudioprocess / timer callbacks
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const mutedRef = useRef<boolean>(false);
  const onToolActionRef = useRef(onToolAction);
  const speakingTimerRef = useRef<number | null>(null);

  mutedRef.current = muted;
  onToolActionRef.current = onToolAction;

  const appendOrMergeTranscript = useCallback(
    (speaker: 'user' | 'ai' | 'tool', text: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      setTranscripts((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.speaker === speaker && speaker !== 'tool') {
          const needsSpace =
            !last.text.endsWith(' ') && !cleaned.startsWith(' ') && !/^[.,!?;:]/.test(cleaned);
          const merged = `${last.text}${needsSpace ? ' ' : ''}${cleaned}`;
          return [...prev.slice(0, -1), { ...last, text: merged }];
        }
        return [
          ...prev,
          {
            id: `tr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            speaker,
            text: cleaned,
            timestamp: nowTimeLabel(),
          },
        ];
      });
    },
    []
  );

  const flushPlaybackQueue = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // Ignore already stopped sources
      }
    });
    activeSourcesRef.current = [];
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    setAiSpeaking(false);
  }, []);

  const schedulePcm24kPlayback = useCallback((base64Pcm: string) => {
    const outCtx = outputCtxRef.current;
    if (!outCtx) return;
    if (outCtx.state === 'suspended') {
      void outCtx.resume();
    }

    const samples = pcm16Base64ToFloat32(base64Pcm);
    if (samples.length === 0) return;

    const audioBuffer = outCtx.createBuffer(1, samples.length, 24000);
    audioBuffer.copyToChannel(samples, 0);

    const source = outCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(outCtx.destination);

    const now = outCtx.currentTime;
    const startAt = Math.max(now + 0.01, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + audioBuffer.duration;
    activeSourcesRef.current.push(source);

    setAiSpeaking(true);
    source.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
      if (activeSourcesRef.current.length === 0) {
        if (speakingTimerRef.current) window.clearTimeout(speakingTimerRef.current);
        speakingTimerRef.current = window.setTimeout(() => {
          if (activeSourcesRef.current.length === 0) {
            setAiSpeaking(false);
          }
        }, 180);
      }
    };
  }, []);

  const stopSession = useCallback(() => {
    flushPlaybackQueue();

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      processorRef.current = null;
    }

    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      sourceNodeRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }

    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'stop' }));
        }
        wsRef.current.close();
      } catch {
        // Ignore WS close error
      }
      wsRef.current = null;
    }

    setInputLevel(0);
    setAiSpeaking(false);
    setStatus('idle');
  }, [flushPlaybackQueue]);

  useEffect(() => {
    if (status !== 'live') {
      setElapsedSeconds(0);
      return;
    }
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [status]);

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, [stopSession]);

  const startSession = useCallback(
    async (config: {
      mode: LiveVoiceMode;
      voiceName: LiveVoiceName;
      targetLanguageCode: string;
    }) => {
      stopSession();
      setErrorMessage(null);
      setStatus('connecting');

      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error(
            'Il browser non supporta l’acquisizione microfono in questo contesto.'
          );
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        mediaStreamRef.current = stream;

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;

        // Strict Live API Audio Format: 16kHz input capture, 24kHz model output playback
        const inputCtx = new AudioCtx({ sampleRate: 16000 });
        const outputCtx = new AudioCtx({ sampleRate: 24000 });
        inputCtxRef.current = inputCtx;
        outputCtxRef.current = outputCtx;
        nextStartTimeRef.current = outputCtx.currentTime;

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const idToken = (await auth.currentUser?.getIdToken()) ?? '';
        const ws = new WebSocket(
          `${protocol}//${window.location.host}/api/live-concierge?token=${encodeURIComponent(idToken)}`
        );
        wsRef.current = ws;

        ws.onopen = () => {
          ws.send(
            JSON.stringify({
              type: 'start',
              mode: config.mode,
              voiceName: config.voiceName,
              targetLanguageCode: config.targetLanguageCode,
              propertyContext: {
                propertyName: propertyLocation.name,
                propertyAddress: propertyLocation.address,
                rooms: rooms.map((r) => ({
                  id: r.id,
                  name: r.name,
                  price: r.price,
                  status: r.status,
                })),
                upsellServices: upsellServices
                  .filter((s) => s.active)
                  .map((s) => ({
                    title: s.title,
                    priceEur: s.priceEur,
                  })),
              },
            })
          );
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data as string) as {
              type?: string;
              data?: string;
              text?: string;
              message?: string;
              name?: string;
              args?: LiveToolActionPayload['args'];
            };

            if (msg.type === 'ready') {
              setStatus('live');
              const source = inputCtx.createMediaStreamSource(stream);
              const processor = inputCtx.createScriptProcessor(4096, 1, 1);
              sourceNodeRef.current = source;
              processorRef.current = processor;

              processor.onaudioprocess = (e) => {
                if (
                  mutedRef.current ||
                  !wsRef.current ||
                  wsRef.current.readyState !== WebSocket.OPEN
                ) {
                  setInputLevel(0);
                  return;
                }
                const channelData = e.inputBuffer.getChannelData(0);
                let sumSquares = 0;
                for (let i = 0; i < channelData.length; i++) {
                  sumSquares += channelData[i] * channelData[i];
                }
                const rms = Math.sqrt(sumSquares / channelData.length);
                setInputLevel(Math.min(1, rms * 5.5));

                const base64 = float32ToPcm16Base64(channelData);
                wsRef.current.send(JSON.stringify({ type: 'audio', data: base64 }));
              };

              source.connect(processor);
              processor.connect(inputCtx.destination);
              return;
            }

            if (msg.type === 'audio' && msg.data) {
              schedulePcm24kPlayback(msg.data);
              return;
            }

            if (msg.type === 'interrupted') {
              flushPlaybackQueue();
              return;
            }

            if (msg.type === 'inputTranscript' && msg.text) {
              appendOrMergeTranscript('user', msg.text);
              return;
            }

            if (msg.type === 'outputTranscript' && msg.text) {
              appendOrMergeTranscript('ai', msg.text);
              return;
            }

            if (msg.type === 'toolAction' && msg.name && msg.args) {
              appendOrMergeTranscript(
                'tool',
                `Task creato automaticamente: ${msg.args.title}${msg.args.roomId ? ` (Camera ${msg.args.roomId})` : ''}`
              );
              onToolActionRef.current?.({
                name: msg.name,
                args: msg.args,
              });
              return;
            }

            if (msg.type === 'error') {
              setErrorMessage(
                msg.message || 'Errore nella sessione vocale Gemini Live.'
              );
              setStatus('error');
              return;
            }

            if (msg.type === 'closed') {
              setStatus('idle');
            }
          } catch {
            // Ignore malformed JSON frames
          }
        };

        ws.onerror = () => {
          setErrorMessage('Connessione WebSocket al Concierge Vocale non riuscita.');
          setStatus('error');
        };

        ws.onclose = () => {
          setStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
        };
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Impossibile avviare il microfono o la sessione Live.';
        stopSession();
        setErrorMessage(message);
        setStatus('error');
      }
    },
    [
      appendOrMergeTranscript,
      flushPlaybackQueue,
      propertyLocation.address,
      propertyLocation.name,
      rooms,
      schedulePcm24kPlayback,
      stopSession,
      upsellServices,
    ]
  );

  const sendQuickTextTurn = useCallback(
    (text: string) => {
      const cleaned = text.trim();
      if (!cleaned || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        return;
      }
      appendOrMergeTranscript('user', cleaned);
      wsRef.current.send(JSON.stringify({ type: 'text', text: cleaned }));
    },
    [appendOrMergeTranscript]
  );

  const clearTranscripts = useCallback(() => {
    setTranscripts([]);
  }, []);

  return {
    status,
    errorMessage,
    muted,
    setMuted,
    inputLevel,
    aiSpeaking,
    transcripts,
    elapsedSeconds,
    startSession,
    stopSession,
    sendQuickTextTurn,
    clearTranscripts,
  };
}
