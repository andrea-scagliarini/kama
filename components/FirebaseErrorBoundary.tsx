import React from 'react';
import {
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
} from '../services/firebase';

interface FirebaseErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isQuotaError: boolean;
  isPermissionError: boolean;
}

interface FirebaseErrorBoundaryProps {
  children: React.ReactNode;
}

class FirebaseErrorBoundary extends React.Component<
  FirebaseErrorBoundaryProps,
  FirebaseErrorBoundaryState
> {
  declare props: Readonly<FirebaseErrorBoundaryProps>;
  declare state: FirebaseErrorBoundaryState;
  declare setState: (state: Partial<FirebaseErrorBoundaryState>) => void;

  constructor(props: FirebaseErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isQuotaError: false,
      isPermissionError: false,
    };
  }

  static getDerivedStateFromError(error: Error): FirebaseErrorBoundaryState {
    const raw = error?.message ?? 'Errore imprevisto nella sincronizzazione cloud.';
    const isQuotaError =
      raw.includes('Quota exceeded') ||
      raw.includes('Free daily') ||
      raw.includes('resource-exhausted');
    const isPermissionError =
      raw.includes('Missing or insufficient permissions') ||
      raw.includes('permission-denied');

    let readable = raw;
    try {
      const parsed = JSON.parse(raw) as { error?: string; path?: string };
      if (parsed.error) {
        readable = parsed.path ? `${parsed.error} (${parsed.path})` : parsed.error;
      }
    } catch {
      // Keep original string
    }

    return {
      hasError: true,
      errorMessage: readable,
      isQuotaError,
      isPermissionError,
    };
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const upgradeUrl = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore/databases/${FIRESTORE_DATABASE_ID}/data?openUpgradeDialog=true`;

    return (
      <div className="min-h-screen app-canvas-bg flex items-center justify-center p-6">
        <div className="surface-card max-w-lg w-full rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900">
            {this.state.isQuotaError
              ? 'Limite quota giornaliera Firestore raggiunto'
              : this.state.isPermissionError
                ? 'Permessi insufficienti per questa operazione'
                : 'Errore di sincronizzazione Firebase'}
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            {this.state.errorMessage}
          </p>

          {this.state.isQuotaError && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
              <p>
                La quota gratuita giornaliera si ripristina a mezzanotte (ora del Pacifico). Puoi consultare i limiti o effettuare l’upgrade dal pannello Firebase:
              </p>
              <a
                href={upgradeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block font-semibold underline text-amber-950"
              >
                Apri Console Firestore →
              </a>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() =>
                this.setState({
                  hasError: false,
                  errorMessage: '',
                  isQuotaError: false,
                  isPermissionError: false,
                })
              }
              className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors btn-tactile"
            >
              Riprova
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export default FirebaseErrorBoundary;
