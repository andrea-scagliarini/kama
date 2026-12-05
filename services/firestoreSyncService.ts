import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AutomatedTask,
  Booking,
  Guest,
  MaintenanceTicket,
  MemberStatus,
  PropertyDocument,
  PropertyInviteRecord,
  PropertyLocationConfig,
  PropertyMemberRecord,
  Room,
  RoomStatus,
  StaffRole,
  UpsellOrder,
  UpsellOrderStatus,
  UpsellServiceItem,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  clampNumber,
  DEFAULT_PROPERTY_ID,
  sanitizeFirestoreId,
  SUPER_ADMIN_EMAIL,
  truncateString,
} from './rbacService';

export interface AuthBootstrapResult {
  authorized: boolean;
  role: StaffRole | null;
  propertyId: string;
  propertySeeded: boolean;
  claimedInviteRole?: Exclude<StaffRole, 'owner'>;
  propertyLocation?: PropertyLocationConfig;
}

const formatTimestampLabel = (ts: unknown): string | undefined => {
  if (ts instanceof Timestamp) {
    return ts.toDate().toLocaleDateString('it-IT', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  return undefined;
};

export async function bootstrapUserAndMembership(
  user: User,
  defaultLocation: PropertyLocationConfig
): Promise<AuthBootstrapResult> {
  const uid = sanitizeFirestoreId(user.uid, 'user');
  const email = (user.email ?? '').trim().toLowerCase();
  const displayName = truncateString(user.displayName || email.split('@')[0] || 'Utente', 120);
  const photoURL = truncateString(user.photoURL, 500);
  const propertyId = DEFAULT_PROPERTY_ID;

  // 1. Ensure private user profile (/users/{uid})
  const userDocPath = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid,
        email: truncateString(email, 180),
        displayName,
        ...(photoURL ? { photoURL } : {}),
        activePropertyId: propertyId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        ...(photoURL ? { photoURL } : {}),
        activePropertyId: propertyId,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userDocPath);
  }

  const isBootstrappedSuperAdmin =
    Boolean(user.emailVerified) && email === SUPER_ADMIN_EMAIL;

  // 2. Ensure property root exists for Super Admin, or read existing property
  const propertyRef = doc(db, 'properties', propertyId);
  let propertySeeded = false;
  let propertyLocation: PropertyLocationConfig | undefined;

  // Check existing membership first
  const memberRef = doc(db, 'properties', propertyId, 'members', uid);
  let memberRole: StaffRole | null = null;
  let memberActive = false;

  try {
    const memberSnap = await getDoc(memberRef);
    if (memberSnap.exists()) {
      const mData = memberSnap.data();
      memberRole = mData.role as StaffRole;
      memberActive = mData.status === 'active';
    }
  } catch {
    // Non-members may get permission denied on non-existent doc; proceed to invite/superadmin check
  }

  // 3. If not an active member yet, check pending invite keyed by email
  let claimedInviteRole: Exclude<StaffRole, 'owner'> | undefined;
  if (!memberActive && !isBootstrappedSuperAdmin && email) {
    const inviteRef = doc(db, 'properties', propertyId, 'invites', email);
    try {
      const inviteSnap = await getDoc(inviteRef);
      if (inviteSnap.exists()) {
        const inv = inviteSnap.data();
        if (inv.status === 'pending' && inv.email === email) {
          const assignedRole = inv.role as Exclude<StaffRole, 'owner'>;
          const batch = writeBatch(db);
          batch.set(memberRef, {
            uid,
            email: truncateString(email, 180),
            displayName: truncateString(inv.displayName || displayName, 120),
            role: assignedRole,
            status: 'active',
            invitedByUid: String(inv.invitedByUid),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.update(inviteRef, {
            status: 'accepted',
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
          memberRole = assignedRole;
          memberActive = true;
          claimedInviteRole = assignedRole;
        }
      }
    } catch {
      // No invite or unauthorized
    }
  }

  // 4. Bootstrap property + owner member doc if Super Admin
  if (isBootstrappedSuperAdmin) {
    try {
      const propSnap = await getDoc(propertyRef);
      if (!propSnap.exists()) {
        await setDoc(propertyRef, {
          name: truncateString(defaultLocation.name, 120),
          address: truncateString(defaultLocation.address, 240),
          lat: clampNumber(defaultLocation.lat, -90, 90),
          lng: clampNumber(defaultLocation.lng, -180, 180),
          ownerUid: uid,
          seeded: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        propertySeeded = false;
      } else {
        const pData = propSnap.data();
        propertySeeded = Boolean(pData.seeded);
        propertyLocation = {
          name: String(pData.name ?? defaultLocation.name),
          address: String(pData.address ?? defaultLocation.address),
          lat: Number(pData.lat ?? defaultLocation.lat),
          lng: Number(pData.lng ?? defaultLocation.lng),
        };
      }

      if (!memberActive) {
        await setDoc(memberRef, {
          uid,
          email: truncateString(email, 180),
          displayName,
          role: 'owner',
          status: 'active',
          invitedByUid: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      memberRole = 'owner';
      memberActive = true;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `properties/${propertyId}`);
    }
  } else if (memberActive) {
    try {
      const propSnap = await getDoc(propertyRef);
      if (propSnap.exists()) {
        const pData = propSnap.data();
        propertySeeded = Boolean(pData.seeded);
        propertyLocation = {
          name: String(pData.name ?? defaultLocation.name),
          address: String(pData.address ?? defaultLocation.address),
          lat: Number(pData.lat ?? defaultLocation.lat),
          lng: Number(pData.lng ?? defaultLocation.lng),
        };
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `properties/${propertyId}`);
    }
  }

  return {
    authorized: memberActive && memberRole !== null,
    role: memberActive ? memberRole : null,
    propertyId,
    propertySeeded,
    claimedInviteRole,
    propertyLocation,
  };
}

// --- INITIAL ONE-TIME EXPLICIT CLOUD SEEDING (GUARDED BY seeded FLAG) ---
export async function seedInitialPropertyDataToCloud(
  propertyId: string,
  payload: {
    rooms: Room[];
    guests: Guest[];
    bookings: Booking[];
    maintenanceTickets: MaintenanceTicket[];
    automatedTasks: AutomatedTask[];
    upsellServices: UpsellServiceItem[];
    upsellOrders: UpsellOrder[];
    documents: PropertyDocument[];
  }
): Promise<void> {
  const path = `properties/${propertyId}`;
  try {
    // Batch 1: Rooms & Guests (parent refs for bookings)
    const batch1 = writeBatch(db);
    payload.rooms.slice(0, 10).forEach((room) => {
      const rId = sanitizeFirestoreId(room.id, 'room');
      batch1.set(doc(db, 'properties', propertyId, 'rooms', rId), {
        name: truncateString(room.name, 100),
        type: room.type,
        price: clampNumber(room.price, 0, 50000),
        status: room.status,
        ...(room.imageUrl ? { imageUrl: truncateString(room.imageUrl, 500) } : {}),
        ...(typeof room.floor === 'number'
          ? { floor: clampNumber(room.floor, -5, 100) }
          : {}),
        ...(typeof room.maxGuests === 'number'
          ? { maxGuests: clampNumber(room.maxGuests, 1, 20) }
          : {}),
        ...(typeof room.sizeSqm === 'number'
          ? { sizeSqm: clampNumber(room.sizeSqm, 5, 500) }
          : {}),
        ...(Array.isArray(room.features)
          ? {
              features: room.features
                .slice(0, 12)
                .map((f) => truncateString(f, 60)),
            }
          : {}),
        updatedAt: serverTimestamp(),
      });
    });

    payload.guests.slice(0, 10).forEach((guest) => {
      const gId = sanitizeFirestoreId(guest.id, 'guest');
      batch1.set(doc(db, 'properties', propertyId, 'guests', gId), {
        firstName: truncateString(guest.firstName, 80),
        lastName: truncateString(guest.lastName, 80),
        email: truncateString(guest.email, 180),
        phone: truncateString(guest.phone, 40),
        ...(guest.city ? { city: truncateString(guest.city, 80) } : {}),
        ...(guest.notes ? { notes: truncateString(guest.notes, 500) } : {}),
        updatedAt: serverTimestamp(),
      });
    });
    await batch1.commit();

    // Batch 2: Bookings, Tickets, Tasks, Upsells, Documents + seeded sentinel
    const batch2 = writeBatch(db);
    payload.bookings.slice(0, 10).forEach((b) => {
      const bId = sanitizeFirestoreId(b.id, 'booking');
      batch2.set(doc(db, 'properties', propertyId, 'bookings', bId), {
        roomId: sanitizeFirestoreId(b.roomId, 'room'),
        guestId: sanitizeFirestoreId(b.guestId, 'guest'),
        checkIn: b.checkIn.slice(0, 10),
        checkOut: b.checkOut.slice(0, 10),
        totalPrice: clampNumber(b.totalPrice, 0, 500000),
        status: b.status,
        guestsCount: clampNumber(b.guestsCount, 1, 20),
        updatedAt: serverTimestamp(),
      });
    });

    payload.maintenanceTickets.slice(0, 10).forEach((t) => {
      const tId = sanitizeFirestoreId(t.id, 'ticket');
      batch2.set(doc(db, 'properties', propertyId, 'maintenanceTickets', tId), {
        roomId: sanitizeFirestoreId(t.roomId, 'room'),
        title: truncateString(t.title, 160),
        category: t.category,
        priority: t.priority,
        status: t.status,
        reportedAt: truncateString(t.reportedAt, 20),
        ...(t.resolvedAt ? { resolvedAt: truncateString(t.resolvedAt, 20) } : {}),
        assignedTo: truncateString(t.assignedTo, 120),
        estimatedCost: clampNumber(t.estimatedCost, 0, 100000),
        notes: truncateString(t.notes, 600),
        updatedAt: serverTimestamp(),
      });
    });

    payload.automatedTasks.slice(0, 10).forEach((task) => {
      const id = sanitizeFirestoreId(task.id, 'task');
      batch2.set(doc(db, 'properties', propertyId, 'automatedTasks', id), {
        ruleId: sanitizeFirestoreId(task.ruleId, 'rule'),
        title: truncateString(task.title, 180),
        targetLabel: truncateString(task.targetLabel, 180),
        ...(task.roomId ? { roomId: sanitizeFirestoreId(task.roomId, 'room') } : {}),
        category: task.category,
        status: task.status,
        createdAtLabel: truncateString(task.createdAt, 60),
        dueAt: truncateString(task.dueAt, 80),
        updatedAt: serverTimestamp(),
      });
    });

    payload.upsellServices.slice(0, 10).forEach((svc) => {
      const id = sanitizeFirestoreId(svc.id, 'upsell');
      batch2.set(doc(db, 'properties', propertyId, 'upsellServices', id), {
        title: truncateString(svc.title, 140),
        description: truncateString(svc.description, 400),
        category: svc.category,
        priceEur: clampNumber(svc.priceEur, 0, 10000),
        unitLabel: truncateString(svc.unitLabel, 60),
        leadTimeHint: truncateString(svc.leadTimeHint, 120),
        active: Boolean(svc.active),
        ...(typeof svc.popular === 'boolean' ? { popular: svc.popular } : {}),
        updatedAt: serverTimestamp(),
      });
    });

    payload.upsellOrders.slice(0, 10).forEach((ord) => {
      const id = sanitizeFirestoreId(ord.id, 'order');
      batch2.set(doc(db, 'properties', propertyId, 'upsellOrders', id), {
        bookingId: sanitizeFirestoreId(ord.bookingId, 'booking'),
        guestId: sanitizeFirestoreId(ord.guestId, 'guest'),
        roomId: sanitizeFirestoreId(ord.roomId, 'room'),
        serviceId: sanitizeFirestoreId(ord.serviceId, 'service'),
        serviceTitle: truncateString(ord.serviceTitle, 160),
        quantity: clampNumber(ord.quantity, 1, 50),
        unitPriceEur: clampNumber(ord.unitPriceEur, 0, 10000),
        totalEur: clampNumber(ord.totalEur, 0, 500000),
        preferredTimeOrNote: truncateString(ord.preferredTimeOrNote, 240),
        status: 'pending',
        createdAtLabel: truncateString(ord.createdAt, 60),
        updatedAt: serverTimestamp(),
      });
    });

    payload.documents.slice(0, 10).forEach((d) => {
      const id = sanitizeFirestoreId(d.id, 'doc');
      batch2.set(doc(db, 'properties', propertyId, 'documents', id), {
        title: truncateString(d.title, 180),
        category: d.category,
        status: d.status,
        referenceCode: truncateString(d.referenceCode, 80),
        uploadedAt: truncateString(d.uploadedAt, 20),
        ...(d.expiresAt ? { expiresAt: truncateString(d.expiresAt, 20) } : {}),
        ...(d.guestId ? { guestId: sanitizeFirestoreId(d.guestId, 'guest') } : {}),
        ...(d.bookingId ? { bookingId: sanitizeFirestoreId(d.bookingId, 'booking') } : {}),
        ...(d.roomId ? { roomId: sanitizeFirestoreId(d.roomId, 'room') } : {}),
        fileName: truncateString(d.fileName, 160),
        fileSizeLabel: truncateString(d.fileSizeLabel, 40),
        mimeType: truncateString(d.mimeType, 100),
        ...(typeof d.questuraSent === 'boolean' ? { questuraSent: d.questuraSent } : {}),
        ...(d.notes ? { notes: truncateString(d.notes, 600) } : {}),
        updatedAt: serverTimestamp(),
      });
    });

    batch2.update(doc(db, 'properties', propertyId), {
      seeded: true,
      updatedAt: serverTimestamp(),
    });

    await batch2.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- BOUNDED REAL-TIME SUBSCRIPTIONS (ONLY ATTACHED WHEN AUTH + ROLE READY) ---
export function subscribePropertyCollection<T>(
  propertyId: string,
  subcollection: string,
  mapper: (id: string, data: Record<string, unknown>) => T,
  onData: (items: T[]) => void,
  maxDocs = 100
): () => void {
  const colPath = `properties/${propertyId}/${subcollection}`;
  const q = query(collection(db, 'properties', propertyId, subcollection), limit(maxDocs));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((snap) =>
        mapper(snap.id, snap.data() as Record<string, unknown>)
      );
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  );
}

// --- COLLECTION MAPPERS ---
export const mapRoomDoc = (id: string, d: Record<string, unknown>): Room => ({
  id,
  name: String(d.name ?? ''),
  type: (d.type as Room['type']) ?? 'double',
  price: Number(d.price ?? 0),
  status: (d.status as RoomStatus) ?? 'available',
  imageUrl: d.imageUrl ? String(d.imageUrl) : undefined,
  floor: typeof d.floor === 'number' ? d.floor : undefined,
  maxGuests: typeof d.maxGuests === 'number' ? d.maxGuests : undefined,
  sizeSqm: typeof d.sizeSqm === 'number' ? d.sizeSqm : undefined,
  features: Array.isArray(d.features) ? d.features.map(String) : undefined,
});

export const mapGuestDoc = (id: string, d: Record<string, unknown>): Guest => ({
  id,
  firstName: String(d.firstName ?? ''),
  lastName: String(d.lastName ?? ''),
  email: String(d.email ?? ''),
  phone: String(d.phone ?? ''),
  city: d.city ? String(d.city) : undefined,
  notes: d.notes ? String(d.notes) : undefined,
});

export const mapBookingDoc = (id: string, d: Record<string, unknown>): Booking => ({
  id,
  roomId: String(d.roomId ?? ''),
  guestId: String(d.guestId ?? ''),
  checkIn: String(d.checkIn ?? ''),
  checkOut: String(d.checkOut ?? ''),
  totalPrice: Number(d.totalPrice ?? 0),
  status: (d.status as Booking['status']) ?? 'confirmed',
  guestsCount: Number(d.guestsCount ?? 2),
});

export const mapMaintenanceDoc = (
  id: string,
  d: Record<string, unknown>
): MaintenanceTicket => ({
  id,
  roomId: String(d.roomId ?? 'common'),
  title: String(d.title ?? ''),
  category: (d.category as MaintenanceTicket['category']) ?? 'furniture',
  priority: (d.priority as MaintenanceTicket['priority']) ?? 'medium',
  status: (d.status as MaintenanceTicket['status']) ?? 'open',
  reportedAt: String(d.reportedAt ?? ''),
  resolvedAt: d.resolvedAt ? String(d.resolvedAt) : undefined,
  assignedTo: String(d.assignedTo ?? ''),
  estimatedCost: Number(d.estimatedCost ?? 0),
  notes: String(d.notes ?? ''),
});

export const mapTaskDoc = (id: string, d: Record<string, unknown>): AutomatedTask => ({
  id,
  ruleId: String(d.ruleId ?? 'manual'),
  title: String(d.title ?? ''),
  targetLabel: String(d.targetLabel ?? ''),
  roomId: d.roomId ? String(d.roomId) : undefined,
  category: (d.category as AutomatedTask['category']) ?? 'cleaning',
  status: (d.status as AutomatedTask['status']) ?? 'pending',
  createdAt: String(d.createdAtLabel ?? ''),
  dueAt: String(d.dueAt ?? ''),
});

export const mapUpsellServiceDoc = (
  id: string,
  d: Record<string, unknown>
): UpsellServiceItem => ({
  id,
  title: String(d.title ?? ''),
  description: String(d.description ?? ''),
  category: (d.category as UpsellServiceItem['category']) ?? 'comfort',
  priceEur: Number(d.priceEur ?? 0),
  unitLabel: String(d.unitLabel ?? ''),
  leadTimeHint: String(d.leadTimeHint ?? ''),
  active: Boolean(d.active),
  popular: typeof d.popular === 'boolean' ? d.popular : undefined,
});

export const mapUpsellOrderDoc = (
  id: string,
  d: Record<string, unknown>
): UpsellOrder => ({
  id,
  bookingId: String(d.bookingId ?? ''),
  guestId: String(d.guestId ?? ''),
  roomId: String(d.roomId ?? ''),
  serviceId: String(d.serviceId ?? ''),
  serviceTitle: String(d.serviceTitle ?? ''),
  quantity: Number(d.quantity ?? 1),
  unitPriceEur: Number(d.unitPriceEur ?? 0),
  totalEur: Number(d.totalEur ?? 0),
  preferredTimeOrNote: String(d.preferredTimeOrNote ?? ''),
  status: (d.status as UpsellOrderStatus) ?? 'pending',
  createdAt: String(d.createdAtLabel ?? ''),
});

export const mapDocumentDoc = (
  id: string,
  d: Record<string, unknown>
): PropertyDocument => ({
  id,
  title: String(d.title ?? ''),
  category: (d.category as PropertyDocument['category']) ?? 'alloggiati',
  status: (d.status as PropertyDocument['status']) ?? 'pending',
  referenceCode: String(d.referenceCode ?? ''),
  uploadedAt: String(d.uploadedAt ?? ''),
  expiresAt: d.expiresAt ? String(d.expiresAt) : undefined,
  guestId: d.guestId ? String(d.guestId) : undefined,
  bookingId: d.bookingId ? String(d.bookingId) : undefined,
  roomId: d.roomId ? String(d.roomId) : undefined,
  fileName: String(d.fileName ?? ''),
  fileSizeLabel: String(d.fileSizeLabel ?? ''),
  mimeType: String(d.mimeType ?? 'application/pdf'),
  questuraSent: typeof d.questuraSent === 'boolean' ? d.questuraSent : undefined,
  notes: d.notes ? String(d.notes) : undefined,
});

export const mapMemberDoc = (
  id: string,
  d: Record<string, unknown>
): PropertyMemberRecord => ({
  uid: String(d.uid ?? id),
  email: String(d.email ?? ''),
  displayName: String(d.displayName ?? ''),
  role: (d.role as StaffRole) ?? 'receptionist',
  status: (d.status as MemberStatus) ?? 'active',
  invitedByUid: String(d.invitedByUid ?? ''),
  createdAtLabel: formatTimestampLabel(d.createdAt),
});

export const mapInviteDoc = (
  id: string,
  d: Record<string, unknown>
): PropertyInviteRecord => ({
  email: String(d.email ?? id),
  displayName: String(d.displayName ?? ''),
  role: (d.role as Exclude<StaffRole, 'owner'>) ?? 'receptionist',
  status: (d.status as PropertyInviteRecord['status']) ?? 'pending',
  invitedByUid: String(d.invitedByUid ?? ''),
  createdAtLabel: formatTimestampLabel(d.createdAt),
});

// --- TARGETED CLOUD MUTATIONS (SERVER TIMESTAMPS + STRICT ERROR WRAPPING) ---
export async function updateRoomStatusCloud(
  propertyId: string,
  roomId: string,
  status: RoomStatus
): Promise<void> {
  const id = sanitizeFirestoreId(roomId, 'room');
  const path = `properties/${propertyId}/rooms/${id}`;
  try {
    await updateDoc(doc(db, 'properties', propertyId, 'rooms', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateRoomPricesCloud(
  propertyId: string,
  updates: { roomId: string; price: number }[]
): Promise<void> {
  const path = `properties/${propertyId}/rooms`;
  try {
    const batch = writeBatch(db);
    updates.forEach(({ roomId, price }) => {
      const id = sanitizeFirestoreId(roomId, 'room');
      batch.update(doc(db, 'properties', propertyId, 'rooms', id), {
        price: clampNumber(price, 0, 50000),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createGuestCloud(propertyId: string, guest: Guest): Promise<void> {
  const id = sanitizeFirestoreId(guest.id, 'guest');
  const path = `properties/${propertyId}/guests/${id}`;
  try {
    await setDoc(doc(db, 'properties', propertyId, 'guests', id), {
      firstName: truncateString(guest.firstName, 80),
      lastName: truncateString(guest.lastName, 80),
      email: truncateString(guest.email, 180),
      phone: truncateString(guest.phone, 40),
      ...(guest.city ? { city: truncateString(guest.city, 80) } : {}),
      ...(guest.notes ? { notes: truncateString(guest.notes, 500) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createBookingCloud(propertyId: string, booking: Booking): Promise<void> {
  const id = sanitizeFirestoreId(booking.id, 'booking');
  const path = `properties/${propertyId}/bookings/${id}`;
  try {
    await setDoc(doc(db, 'properties', propertyId, 'bookings', id), {
      roomId: sanitizeFirestoreId(booking.roomId, 'room'),
      guestId: sanitizeFirestoreId(booking.guestId, 'guest'),
      checkIn: booking.checkIn.slice(0, 10),
      checkOut: booking.checkOut.slice(0, 10),
      totalPrice: clampNumber(booking.totalPrice, 0, 500000),
      status: booking.status,
      guestsCount: clampNumber(booking.guestsCount, 1, 20),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBookingCloud(propertyId: string, booking: Booking): Promise<void> {
  const id = sanitizeFirestoreId(booking.id, 'booking');
  const path = `properties/${propertyId}/bookings/${id}`;
  try {
    await updateDoc(doc(db, 'properties', propertyId, 'bookings', id), {
      checkIn: booking.checkIn.slice(0, 10),
      checkOut: booking.checkOut.slice(0, 10),
      totalPrice: clampNumber(booking.totalPrice, 0, 500000),
      status: booking.status,
      guestsCount: clampNumber(booking.guestsCount, 1, 20),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function upsertMaintenanceTicketCloud(
  propertyId: string,
  ticket: MaintenanceTicket,
  isUpdate: boolean
): Promise<void> {
  const id = sanitizeFirestoreId(ticket.id, 'ticket');
  const path = `properties/${propertyId}/maintenanceTickets/${id}`;
  try {
    const ref = doc(db, 'properties', propertyId, 'maintenanceTickets', id);
    if (isUpdate) {
      await updateDoc(ref, {
        status: ticket.status,
        ...(ticket.resolvedAt ? { resolvedAt: truncateString(ticket.resolvedAt, 20) } : {}),
        notes: truncateString(ticket.notes, 600),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        roomId: sanitizeFirestoreId(ticket.roomId, 'room'),
        title: truncateString(ticket.title, 160),
        category: ticket.category,
        priority: ticket.priority,
        status: ticket.status,
        reportedAt: truncateString(ticket.reportedAt, 20),
        ...(ticket.resolvedAt ? { resolvedAt: truncateString(ticket.resolvedAt, 20) } : {}),
        assignedTo: truncateString(ticket.assignedTo, 120),
        estimatedCost: clampNumber(ticket.estimatedCost, 0, 100000),
        notes: truncateString(ticket.notes, 600),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isUpdate ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function deleteMaintenanceTicketCloud(
  propertyId: string,
  ticketId: string
): Promise<void> {
  const id = sanitizeFirestoreId(ticketId, 'ticket');
  const path = `properties/${propertyId}/maintenanceTickets/${id}`;
  try {
    await deleteDoc(doc(db, 'properties', propertyId, 'maintenanceTickets', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createAutomatedTaskCloud(
  propertyId: string,
  task: AutomatedTask
): Promise<void> {
  const id = sanitizeFirestoreId(task.id, 'task');
  const path = `properties/${propertyId}/automatedTasks/${id}`;
  try {
    await setDoc(doc(db, 'properties', propertyId, 'automatedTasks', id), {
      ruleId: sanitizeFirestoreId(task.ruleId, 'rule'),
      title: truncateString(task.title, 180),
      targetLabel: truncateString(task.targetLabel, 180),
      ...(task.roomId ? { roomId: sanitizeFirestoreId(task.roomId, 'room') } : {}),
      category: task.category,
      status: task.status,
      createdAtLabel: truncateString(task.createdAt, 60),
      dueAt: truncateString(task.dueAt, 80),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAutomatedTaskStatusCloud(
  propertyId: string,
  taskId: string,
  status: AutomatedTask['status']
): Promise<void> {
  const id = sanitizeFirestoreId(taskId, 'task');
  const path = `properties/${propertyId}/automatedTasks/${id}`;
  try {
    await updateDoc(doc(db, 'properties', propertyId, 'automatedTasks', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAutomatedTaskCloud(
  propertyId: string,
  taskId: string
): Promise<void> {
  const id = sanitizeFirestoreId(taskId, 'task');
  const path = `properties/${propertyId}/automatedTasks/${id}`;
  try {
    await deleteDoc(doc(db, 'properties', propertyId, 'automatedTasks', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createUpsellServiceCloud(
  propertyId: string,
  service: UpsellServiceItem
): Promise<void> {
  const id = sanitizeFirestoreId(service.id, 'upsell');
  const path = `properties/${propertyId}/upsellServices/${id}`;
  try {
    await setDoc(doc(db, 'properties', propertyId, 'upsellServices', id), {
      title: truncateString(service.title, 140),
      description: truncateString(service.description, 400),
      category: service.category,
      priceEur: clampNumber(service.priceEur, 0, 10000),
      unitLabel: truncateString(service.unitLabel, 60),
      leadTimeHint: truncateString(service.leadTimeHint, 120),
      active: Boolean(service.active),
      ...(typeof service.popular === 'boolean' ? { popular: service.popular } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleUpsellServiceCloud(
  propertyId: string,
  serviceId: string,
  active: boolean
): Promise<void> {
  const id = sanitizeFirestoreId(serviceId, 'upsell');
  const path = `properties/${propertyId}/upsellServices/${id}`;
  try {
    await updateDoc(doc(db, 'properties', propertyId, 'upsellServices', id), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createUpsellOrderCloud(
  propertyId: string,
  order: UpsellOrder
): Promise<void> {
  const id = sanitizeFirestoreId(order.id, 'order');
  const path = `properties/${propertyId}/upsellOrders/${id}`;
  try {
    await setDoc(doc(db, 'properties', propertyId, 'upsellOrders', id), {
      bookingId: sanitizeFirestoreId(order.bookingId, 'booking'),
      guestId: sanitizeFirestoreId(order.guestId, 'guest'),
      roomId: sanitizeFirestoreId(order.roomId, 'room'),
      serviceId: sanitizeFirestoreId(order.serviceId, 'service'),
      serviceTitle: truncateString(order.serviceTitle, 160),
      quantity: clampNumber(order.quantity, 1, 50),
      unitPriceEur: clampNumber(order.unitPriceEur, 0, 10000),
      totalEur: clampNumber(order.totalEur, 0, 500000),
      preferredTimeOrNote: truncateString(order.preferredTimeOrNote, 240),
      status: 'pending',
      createdAtLabel: truncateString(order.createdAt, 60),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUpsellOrderStatusCloud(
  propertyId: string,
  orderId: string,
  status: UpsellOrderStatus
): Promise<void> {
  const id = sanitizeFirestoreId(orderId, 'order');
  const path = `properties/${propertyId}/upsellOrders/${id}`;
  try {
    await updateDoc(doc(db, 'properties', propertyId, 'upsellOrders', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function upsertDocumentCloud(
  propertyId: string,
  docItem: PropertyDocument,
  isUpdate: boolean
): Promise<void> {
  const id = sanitizeFirestoreId(docItem.id, 'doc');
  const path = `properties/${propertyId}/documents/${id}`;
  try {
    const ref = doc(db, 'properties', propertyId, 'documents', id);
    if (isUpdate) {
      await updateDoc(ref, {
        title: truncateString(docItem.title, 180),
        category: docItem.category,
        status: docItem.status,
        referenceCode: truncateString(docItem.referenceCode, 80),
        ...(docItem.expiresAt ? { expiresAt: truncateString(docItem.expiresAt, 20) } : {}),
        ...(typeof docItem.questuraSent === 'boolean'
          ? { questuraSent: docItem.questuraSent }
          : {}),
        ...(docItem.notes ? { notes: truncateString(docItem.notes, 600) } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        title: truncateString(docItem.title, 180),
        category: docItem.category,
        status: docItem.status,
        referenceCode: truncateString(docItem.referenceCode, 80),
        uploadedAt: truncateString(docItem.uploadedAt, 20),
        ...(docItem.expiresAt ? { expiresAt: truncateString(docItem.expiresAt, 20) } : {}),
        ...(docItem.guestId
          ? { guestId: sanitizeFirestoreId(docItem.guestId, 'guest') }
          : {}),
        ...(docItem.bookingId
          ? { bookingId: sanitizeFirestoreId(docItem.bookingId, 'booking') }
          : {}),
        ...(docItem.roomId ? { roomId: sanitizeFirestoreId(docItem.roomId, 'room') } : {}),
        fileName: truncateString(docItem.fileName, 160),
        fileSizeLabel: truncateString(docItem.fileSizeLabel, 40),
        mimeType: truncateString(docItem.mimeType, 100),
        ...(typeof docItem.questuraSent === 'boolean'
          ? { questuraSent: docItem.questuraSent }
          : {}),
        ...(docItem.notes ? { notes: truncateString(docItem.notes, 600) } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isUpdate ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function deleteDocumentCloud(
  propertyId: string,
  docId: string
): Promise<void> {
  const id = sanitizeFirestoreId(docId, 'doc');
  const path = `properties/${propertyId}/documents/${id}`;
  try {
    await deleteDoc(doc(db, 'properties', propertyId, 'documents', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updatePropertyLocationCloud(
  propertyId: string,
  location: PropertyLocationConfig
): Promise<void> {
  const path = `properties/${propertyId}`;
  try {
    await updateDoc(doc(db, 'properties', propertyId), {
      name: truncateString(location.name, 120),
      address: truncateString(location.address, 240),
      lat: clampNumber(location.lat, -90, 90),
      lng: clampNumber(location.lng, -180, 180),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- MULTI-ROLE TEAM MANAGEMENT (OWNER-ONLY) ---
export async function inviteStaffMemberCloud(
  propertyId: string,
  email: string,
  displayName: string,
  role: Exclude<StaffRole, 'owner'>,
  invitedByUid: string
): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  const path = `properties/${propertyId}/invites/${normalizedEmail}`;
  try {
    await setDoc(doc(db, 'properties', propertyId, 'invites', normalizedEmail), {
      email: truncateString(normalizedEmail, 180),
      displayName: truncateString(displayName || normalizedEmail.split('@')[0], 120),
      role,
      status: 'pending',
      invitedByUid: sanitizeFirestoreId(invitedByUid, 'owner'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMemberRoleOrStatusCloud(
  propertyId: string,
  memberUid: string,
  updates: { role?: StaffRole; status?: MemberStatus; displayName?: string }
): Promise<void> {
  const id = sanitizeFirestoreId(memberUid, 'member');
  const path = `properties/${propertyId}/members/${id}`;
  try {
    await updateDoc(doc(db, 'properties', propertyId, 'members', id), {
      ...(updates.role ? { role: updates.role } : {}),
      ...(updates.status ? { status: updates.status } : {}),
      ...(updates.displayName
        ? { displayName: truncateString(updates.displayName, 120) }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeMemberCloud(
  propertyId: string,
  memberUid: string
): Promise<void> {
  const id = sanitizeFirestoreId(memberUid, 'member');
  const path = `properties/${propertyId}/members/${id}`;
  try {
    await deleteDoc(doc(db, 'properties', propertyId, 'members', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function revokeInviteCloud(
  propertyId: string,
  email: string
): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  const path = `properties/${propertyId}/invites/${normalizedEmail}`;
  try {
    await deleteDoc(doc(db, 'properties', propertyId, 'invites', normalizedEmail));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
