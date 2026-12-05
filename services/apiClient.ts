import { auth } from './firebase';

/** fetch che allega l'ID token Firebase dell'utente staff loggato (se presente). */
export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  try {
    const token = await auth.currentUser?.getIdToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
  } catch {
    // utente non autenticato: la richiesta parte senza token
  }
  return fetch(input, { ...init, headers });
}
