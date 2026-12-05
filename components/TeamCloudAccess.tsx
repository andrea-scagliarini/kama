import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
  CloudAuthState,
  MemberStatus,
  PropertyInviteRecord,
  PropertyMemberRecord,
  StaffRole,
} from '../types';
import {
  DEFAULT_PROPERTY_ID,
  getRolePermissions,
  ROLE_META,
} from '../services/rbacService';
import {
  CheckIcon,
  PlusIcon,
  ShieldCheckIcon,
  TrashIcon,
  UploadIcon,
  UsersIcon,
} from './Icons';

interface TeamCloudAccessProps {
  firebaseUser: User | null;
  cloudAuthState: CloudAuthState;
  currentRole: StaffRole | null;
  propertyName: string;
  propertySeeded: boolean;
  members: PropertyMemberRecord[];
  invites: PropertyInviteRecord[];
  signingIn: boolean;
  seedingCloud: boolean;
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onRetryBootstrap: () => Promise<void>;
  onSeedCloudData: () => Promise<void>;
  onInviteMember: (
    email: string,
    displayName: string,
    role: Exclude<StaffRole, 'owner'>
  ) => Promise<void>;
  onUpdateMember: (
    memberUid: string,
    updates: { role?: StaffRole; status?: MemberStatus }
  ) => Promise<void>;
  onRemoveMember: (memberUid: string) => Promise<void>;
  onRevokeInvite: (email: string) => Promise<void>;
}

const ASSIGNABLE_ROLES: Exclude<StaffRole, 'owner'>[] = [
  'manager',
  'receptionist',
  'housekeeping',
  'accountant',
];

const ALL_ROLES: StaffRole[] = [
  'owner',
  'manager',
  'receptionist',
  'housekeeping',
  'accountant',
];

const TeamCloudAccess: React.FC<TeamCloudAccessProps> = ({
  firebaseUser,
  cloudAuthState,
  currentRole,
  propertyName,
  propertySeeded,
  members,
  invites,
  signingIn,
  seedingCloud,
  onSignInGoogle,
  onSignOut,
  onRetryBootstrap,
  onSeedCloudData,
  onInviteMember,
  onUpdateMember,
  onRemoveMember,
  onRevokeInvite,
}) => {
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] =
    useState<Exclude<StaffRole, 'owner'>>('receptionist');
  const [submittingInvite, setSubmittingInvite] = useState(false);

  const permissions = currentRole ? getRolePermissions(currentRole) : null;

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inviteEmail.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) return;
    setSubmittingInvite(true);
    try {
      await onInviteMember(cleaned, inviteName.trim(), inviteRole);
      setInviteEmail('');
      setInviteName('');
    } finally {
      setSubmittingInvite(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Team, Ruoli &amp; Database Cloud
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Autenticazione Google con controllo accessi multi-ruolo (RBAC) e sincronizzazione reale su Cloud Firestore per {propertyName}.
          </p>
        </div>

        {firebaseUser && (
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="self-start lg:self-auto px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 transition-colors btn-tactile"
          >
            Disconnetti Account
          </button>
        )}
      </div>

      {/* STATE 1: SIGNED OUT */}
      {cloudAuthState === 'signed-out' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 surface-card rounded-2xl p-6 sm:p-8 space-y-5">
            <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <ShieldCheckIcon className="w-6 h-6" />
            </div>

            <div className="space-y-2">
              <h2 className="font-display text-xl font-bold text-slate-900">
                Attiva il Database Cloud &amp; Accessi Multi-Ruolo
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Accedi con il tuo account Google per sincronizzare camere, prenotazioni, ospiti, manutenzioni, task e ordini upselling su Cloud Firestore in tempo reale tra tutti i dispositivi dello staff.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => void onSignInGoogle()}
                disabled={signingIn}
                className="inline-flex items-center gap-2.5 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 shadow-sm shadow-indigo-600/20 transition-colors btn-tactile"
              >
                <ShieldCheckIcon className="w-4 h-4" />
                <span>{signingIn ? 'Accesso in corso...' : 'Accedi con Google'}</span>
              </button>
              <span className="text-xs text-slate-500">
                Autenticazione sicura tramite Firebase Auth
              </span>
            </div>
          </div>

          <div className="lg:col-span-5 surface-card rounded-2xl p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900">
              Ruoli configurabili nel team
            </h3>
            <div className="space-y-3">
              {ALL_ROLES.map((roleId) => {
                const meta = ROLE_META[roleId];
                return (
                  <div
                    key={roleId}
                    className="pb-2.5 border-b border-slate-100 last:border-b-0 last:pb-0"
                  >
                    <p className="text-xs font-semibold text-slate-900">{meta.label}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                      {meta.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* STATE 2: LOADING */}
      {cloudAuthState === 'loading' && (
        <div className="surface-card rounded-2xl p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-800">
            Verifica credenziali e permessi su Firestore...
          </p>
          <p className="text-xs text-slate-500">
            Connessione al database cloud della struttura in corso.
          </p>
        </div>
      )}

      {/* STATE 3: UNAUTHORIZED (SIGNED IN WITHOUT INVITE) */}
      {cloudAuthState === 'unauthorized' && firebaseUser && (
        <div className="surface-card rounded-2xl p-6 sm:p-8 max-w-2xl space-y-4">
          <h2 className="font-display text-xl font-bold text-slate-900">
            Account non ancora associato alla struttura
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Hai effettuato l’accesso come{' '}
            <strong className="text-slate-900">{firebaseUser.email}</strong>, ma questo indirizzo non risulta ancora invitato nel team di{' '}
            <strong className="text-slate-900">{propertyName}</strong>.
          </p>
          <p className="text-xs text-slate-500 leading-relaxed">
            Chiedi al Titolare della struttura di inviarti un invito inserendo esattamente questa email nella sezione Team &amp; Cloud DB, poi clicca su &ldquo;Verifica Invito&rdquo;.
          </p>
          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => void onRetryBootstrap()}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors btn-tactile"
            >
              Verifica Invito
            </button>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors btn-tactile"
            >
              Cambia Account Google
            </button>
          </div>
        </div>
      )}

      {/* STATE 4: READY & AUTHENTICATED */}
      {cloudAuthState === 'ready' && firebaseUser && currentRole && permissions && (
        <div className="space-y-6">
          {/* Active Profile + Cloud Seed Control */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 surface-card rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                {firebaseUser.photoURL ? (
                  <img
                    src={firebaseUser.photoURL}
                    alt={firebaseUser.displayName ?? 'Profilo'}
                    className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-indigo-600 text-white font-display font-bold flex items-center justify-center shrink-0">
                    {(firebaseUser.displayName || firebaseUser.email || 'U')
                      .slice(0, 2)
                      .toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-display text-base font-bold text-slate-900 truncate">
                    {firebaseUser.displayName || 'Utente Google'}
                  </p>
                  <p className="text-xs text-slate-500 truncate">{firebaseUser.email}</p>
                  <p className="text-xs font-semibold text-indigo-700 mt-1">
                    Ruolo attivo: {ROLE_META[currentRole].label} · Struttura {DEFAULT_PROPERTY_ID}
                  </p>
                </div>
              </div>

              <div className="text-left sm:text-right shrink-0">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <CheckIcon className="w-3.5 h-3.5" />
                  {propertySeeded ? 'Sync Firestore Attiva' : 'Connesso a Firestore'}
                </span>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Regole RBAC server-side attive
                </p>
              </div>
            </div>

            <div className="lg:col-span-5 surface-card rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-3">
              {!propertySeeded ? (
                <>
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Inizializza Dati sul Cloud Firestore
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      Il database cloud è pronto ma vuoto. Carica una sola volta le camere, prenotazioni, ospiti, servizi extra e documenti attuali su Firestore.
                    </p>
                  </div>
                  {permissions.canManageTeam ? (
                    <button
                      type="button"
                      onClick={() => void onSeedCloudData()}
                      disabled={seedingCloud}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 transition-colors btn-tactile"
                    >
                      <UploadIcon className="w-3.5 h-3.5" />
                      <span>
                        {seedingCloud
                          ? 'Caricamento su Firestore...'
                          : 'Sincronizza Dati Iniziali nel Cloud'}
                      </span>
                    </button>
                  ) : (
                    <p className="text-xs text-amber-700 font-medium">
                      In attesa che il Titolare inizializzi i dati cloud della struttura.
                    </p>
                  )}
                </>
              ) : (
                <>
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Persistenza Cloud Multi-Dispositivo Attiva
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      Ogni aggiornamento su camere, prenotazioni, ospiti, manutenzioni, task, upselling e documenti viene salvato e sincronizzato in tempo reale su Firestore.
                    </p>
                  </div>
                  <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                    Membri registrati: {members.length} · Inviti pendenti:{' '}
                    {invites.filter((i) => i.status === 'pending').length}
                  </p>
                </>
              )}
            </div>
          </div>

          {/* TEAM MEMBERS & INVITES (VISIBLE TO OWNER / MANAGER) */}
          {(permissions.canManageTeam || currentRole === 'manager') && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              {/* Invite Collaborator Form (Owner Only) */}
              <div className="xl:col-span-5 surface-card rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2.5">
                  <UsersIcon className="w-4 h-4 text-indigo-600" />
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900">
                      Invita Collaboratore
                    </h2>
                    <p className="text-xs text-slate-500">
                      Assegna un ruolo prima del primo accesso Google del collega.
                    </p>
                  </div>
                </div>

                {permissions.canManageTeam ? (
                  <form onSubmit={handleInviteSubmit} className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Email Google del collaboratore
                      </label>
                      <input
                        type="email"
                        required
                        placeholder="es. reception@villaalbamarina.it"
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Nome e Cognome
                      </label>
                      <input
                        type="text"
                        placeholder="es. Sara Conti"
                        value={inviteName}
                        onChange={(e) => setInviteName(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Ruolo Operativo
                      </label>
                      <select
                        value={inviteRole}
                        onChange={(e) =>
                          setInviteRole(e.target.value as Exclude<StaffRole, 'owner'>)
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      >
                        {ASSIGNABLE_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_META[r].label}
                          </option>
                        ))}
                      </select>
                      <p className="text-[11px] text-slate-500 mt-1">
                        {ROLE_META[inviteRole].description}
                      </p>
                    </div>
                    <button
                      type="submit"
                      disabled={submittingInvite}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 transition-colors btn-tactile"
                    >
                      <PlusIcon className="w-3.5 h-3.5" />
                      <span>{submittingInvite ? 'Invio invito...' : 'Crea Invito Ruolo'}</span>
                    </button>
                  </form>
                ) : (
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Solo il Titolare (Owner) può invitare nuovi collaboratori o modificare i ruoli del team.
                  </p>
                )}

                {/* Pending Invites */}
                {permissions.canManageTeam && invites.length > 0 && (
                  <div className="pt-4 border-t border-slate-100 space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-800">
                      Inviti Registrati ({invites.length})
                    </h3>
                    <div className="divide-y divide-slate-100">
                      {invites.map((inv) => (
                        <div
                          key={inv.email}
                          className="py-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">
                              {inv.displayName || inv.email}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {inv.email} · {ROLE_META[inv.role].shortLabel} ·{' '}
                              <span
                                className={
                                  inv.status === 'accepted'
                                    ? 'text-emerald-700 font-semibold'
                                    : 'text-amber-700 font-semibold'
                                }
                              >
                                {inv.status === 'accepted' ? 'Accettato' : 'In attesa'}
                              </span>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void onRevokeInvite(inv.email)}
                            aria-label={`Rimuovi invito ${inv.email}`}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors shrink-0"
                          >
                            <TrashIcon className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Active Team Members List */}
              <div className="xl:col-span-7 surface-card rounded-2xl p-5 sm:p-6 space-y-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Membri della Struttura ({members.length})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    La sospensione o il cambio di ruolo ha effetto immediato sia sull’interfaccia che sulle regole Firestore.
                  </p>
                </div>

                <div className="divide-y divide-slate-100">
                  {members.map((m) => {
                    const isSelf = m.uid === firebaseUser.uid;
                    return (
                      <div
                        key={m.uid}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {m.displayName} {isSelf ? '(Tu)' : ''}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {m.email}
                            {m.createdAtLabel ? ` · dal ${m.createdAtLabel}` : ''}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {permissions.canManageTeam && !isSelf ? (
                            <>
                              <select
                                aria-label={`Ruolo di ${m.displayName}`}
                                value={m.role}
                                onChange={(e) =>
                                  void onUpdateMember(m.uid, {
                                    role: e.target.value as StaffRole,
                                  })
                                }
                                className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white"
                              >
                                {ALL_ROLES.map((r) => (
                                  <option key={r} value={r}>
                                    {ROLE_META[r].shortLabel}
                                  </option>
                                ))}
                              </select>

                              <button
                                type="button"
                                onClick={() =>
                                  void onUpdateMember(m.uid, {
                                    status:
                                      m.status === 'active' ? 'suspended' : 'active',
                                  })
                                }
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                  m.status === 'active'
                                    ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                    : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                                }`}
                              >
                                {m.status === 'active' ? 'Attivo' : 'Sospeso'}
                              </button>

                              <button
                                type="button"
                                onClick={() => void onRemoveMember(m.uid)}
                                aria-label={`Rimuovi ${m.displayName}`}
                                className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors"
                              >
                                <TrashIcon className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <span className="text-xs font-semibold text-indigo-700">
                              {ROLE_META[m.role].label}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ROLE PERMISSIONS MATRIX */}
          <div className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Matrice Permessi Multi-Ruolo (RBAC)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                I permessi sono verificati lato server da Cloud Firestore Security Rules.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 pr-4 font-semibold">Ruolo</th>
                    <th className="py-2.5 px-3 font-semibold">Camere &amp; Tariffe</th>
                    <th className="py-2.5 px-3 font-semibold">Prenotazioni</th>
                    <th className="py-2.5 px-3 font-semibold">Dati Ospiti (PII)</th>
                    <th className="py-2.5 px-3 font-semibold">Pulizie &amp; Task</th>
                    <th className="py-2.5 px-3 font-semibold">Finanze &amp; Fisco</th>
                    <th className="py-2.5 pl-3 font-semibold">Team &amp; Ruoli</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ALL_ROLES.map((roleId) => {
                    const p = getRolePermissions(roleId);
                    const isCurrent = roleId === currentRole;
                    return (
                      <tr
                        key={roleId}
                        className={isCurrent ? 'bg-indigo-50/50 font-medium' : ''}
                      >
                        <td className="py-3 pr-4 font-semibold text-slate-900 whitespace-nowrap">
                          {ROLE_META[roleId].label}
                          {isCurrent ? ' · Attivo' : ''}
                        </td>
                        <td className="py-3 px-3 text-slate-600">
                          {p.canManageRooms
                            ? 'Completo'
                            : p.canUpdateRoomStatus
                              ? 'Solo stato'
                              : 'Lettura'}
                        </td>
                        <td className="py-3 px-3 text-slate-600">
                          {p.canManageBookings ? 'Crea / Modifica' : 'Solo lettura'}
                        </td>
                        <td className="py-3 px-3 text-slate-600">
                          {p.canManageGuests
                            ? 'Completo'
                            : p.canReadGuestsPii
                              ? 'Solo lettura'
                              : 'Protetto (Nascosto)'}
                        </td>
                        <td className="py-3 px-3 text-slate-600">
                          {p.canToggleTasks ? 'Operativo' : '—'}
                        </td>
                        <td className="py-3 px-3 text-slate-600">
                          {p.canViewFinances ? 'Accesso' : '—'}
                        </td>
                        <td className="py-3 pl-3 text-slate-600">
                          {p.canManageTeam ? 'Admin' : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TeamCloudAccess;
