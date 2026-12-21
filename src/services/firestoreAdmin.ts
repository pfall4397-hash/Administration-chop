import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentSnapshot,
} from 'firebase/firestore';
import { db } from '../firebase';
import type {
  MerchantSubscription,
  Order,
  OrderStatus,
  PaymentRecordStatus,
  PaymentStatus,
  Product,
  ReportRecord,
  RoleChangeRequest,
  Shop,
  SubscriptionPayment,
  UserRole,
} from '../types/admin';
import { clampStr, formatXOF, sanitizeId, toJsDate } from '../utils/format';

export async function updateUserRoleInFirestore(uid: string, role: UserRole) {
  await updateDoc(doc(db, 'users', uid), {
    role,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteUserProfileInFirestore(uid: string) {
  await deleteDoc(doc(db, 'users', uid));
}

export async function addAdminToFirestoreRegistry(uid: string, email?: string) {
  await setDoc(doc(db, 'admins', sanitizeId(uid)), {
    uid: sanitizeId(uid),
    ...(email ? { email: clampStr(email, 120) } : {}),
    createdAt: serverTimestamp(),
  });
}

export async function removeAdminFromFirestoreRegistry(uid: string) {
  await deleteDoc(doc(db, 'admins', sanitizeId(uid)));
}

export async function updateShopInFirestore(
  shopId: string,
  patch: Partial<Pick<Shop, 'isVerified' | 'isActive' | 'name' | 'description' | 'phone' | 'email' | 'city' | 'waveBusinessUrl' | 'category'>>,
) {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof patch.isVerified === 'boolean') payload.isVerified = patch.isVerified;
  if (typeof patch.isActive === 'boolean') payload.isActive = patch.isActive;
  if (typeof patch.name === 'string') payload.name = clampStr(patch.name, 80);
  if (typeof patch.description === 'string') payload.description = clampStr(patch.description, 600);
  if (typeof patch.phone === 'string') payload.phone = clampStr(patch.phone, 30);
  if (typeof patch.email === 'string') payload.email = clampStr(patch.email, 120);
  if (typeof patch.city === 'string') payload.city = clampStr(patch.city, 80);
  if (typeof patch.waveBusinessUrl === 'string') payload.waveBusinessUrl = clampStr(patch.waveBusinessUrl, 300);
  if (typeof patch.category === 'string') payload.category = clampStr(patch.category, 50);

  await updateDoc(doc(db, 'shops', shopId), payload);
}

export async function deleteShopInFirestore(shopId: string) {
  await deleteDoc(doc(db, 'shops', shopId));
}

export async function updateProductInFirestore(
  productId: string,
  patch: Partial<Pick<Product, 'title' | 'price' | 'stock' | 'status' | 'category'>>,
) {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof patch.title === 'string') payload.title = clampStr(patch.title, 120);
  if (typeof patch.price === 'number' && Number.isFinite(patch.price)) payload.price = Math.max(0, Math.min(50000000, Math.round(patch.price)));
  if (typeof patch.stock === 'number' && Number.isFinite(patch.stock)) payload.stock = Math.max(0, Math.min(100000, Math.round(patch.stock)));
  if (patch.status) payload.status = patch.status;
  if (patch.category) payload.category = patch.category;
  await updateDoc(doc(db, 'products', productId), payload);
}

export async function deleteProductInFirestore(productId: string) {
  await deleteDoc(doc(db, 'products', productId));
}

export async function updateOrderInFirestore(
  orderId: string,
  patch: {
    orderStatus?: OrderStatus;
    paymentStatus?: PaymentStatus;
    courierId?: string;
    courierName?: string;
  },
) {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.orderStatus) payload.orderStatus = patch.orderStatus;
  if (patch.paymentStatus) payload.paymentStatus = patch.paymentStatus;
  if (typeof patch.courierId === 'string') payload.courierId = sanitizeId(patch.courierId);
  if (typeof patch.courierName === 'string') payload.courierName = clampStr(patch.courierName, 80);
  await updateDoc(doc(db, 'orders', orderId), payload);
}

async function resolveOrderPaymentDoc(order: Order): Promise<DocumentSnapshot | null> {
  if (order.paymentId) {
    const snap = await getDoc(doc(db, 'payments', order.paymentId)).catch(() => null);
    if (snap?.exists()) return snap;
  }
  const deterministic = await getDoc(doc(db, 'payments', sanitizeId(`pay_${order.id}`))).catch(() => null);
  if (deterministic?.exists()) return deterministic;
  const legacy = await getDocs(query(collection(db, 'payments'), where('orderId', '==', order.id), limit(1))).catch(() => null);
  return legacy && !legacy.empty ? legacy.docs[0] : null;
}

export async function refundOrderAtomically(order: Order, adminUid: string) {
  const payDoc = await resolveOrderPaymentDoc(order);
  const batch = writeBatch(db);

  batch.update(doc(db, 'orders', order.id), {
    orderStatus: 'refunded',
    paymentStatus: 'refunded',
    updatedAt: serverTimestamp(),
  });

  if (payDoc?.exists() && payDoc.data()?.status !== 'refunded') {
    batch.update(payDoc.ref, {
      status: 'refunded',
      updatedAt: serverTimestamp(),
    });
  }

  const notifId = sanitizeId(`notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    recipientId: order.buyerId,
    senderId: sanitizeId(adminUid),
    orderId: order.id,
    title: `Commande #${order.id.slice(-8)} remboursée`,
    body: clampStr(`Remboursement administrateur de ${formatXOF(order.totalAmount)} validé pour ${order.shopName}.`, 300),
    type: 'order',
    linkTab: 'profil',
    read: false,
    createdAt: serverTimestamp(),
  });

  await batch.commit();
}

export async function updatePaymentStatusInFirestore(paymentId: string, status: PaymentRecordStatus) {
  await updateDoc(doc(db, 'payments', paymentId), {
    status,
    updatedAt: serverTimestamp(),
  });
}

export async function saveCommissionRateInFirestore(rateDecimal: number, adminUid: string) {
  const safe = Math.max(0, Math.min(0.3, Number.isFinite(rateDecimal) ? rateDecimal : 0.05));
  await setDoc(
    doc(db, 'platformSettings', 'global'),
    {
      commissionRate: safe,
      updatedBy: sanitizeId(adminUid),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
  return safe;
}

export async function updateReportInFirestore(reportId: string, status: ReportRecord['status'], adminNote?: string) {
  const payload: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (typeof adminNote === 'string') {
    payload.adminNote = clampStr(adminNote, 500);
  }
  await updateDoc(doc(db, 'reports', reportId), payload);
}

export async function reviewRoleRequestAtomically(
  reqItem: RoleChangeRequest,
  decision: 'approved' | 'rejected',
  adminNote: string,
  adminUid: string,
) {
  const note = clampStr(adminNote, 500);
  const batch = writeBatch(db);

  batch.update(doc(db, 'roleRequests', reqItem.id), {
    status: decision,
    adminNote: note,
    reviewedBy: sanitizeId(adminUid),
    updatedAt: serverTimestamp(),
  });

  if (decision === 'approved') {
    batch.update(doc(db, 'users', reqItem.userId), {
      role: 'merchant',
      updatedAt: serverTimestamp(),
    });
  }

  const notifId = sanitizeId(`notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    recipientId: reqItem.userId,
    senderId: sanitizeId(adminUid),
    title: decision === 'approved' ? 'Demande Commerçant approuvée' : 'Demande Commerçant refusée',
    body: clampStr(
      decision === 'approved'
        ? `Votre compte est désormais Commerçant pour « ${reqItem.shopName} ». Vous pouvez créer votre boutique.`
        : `Votre demande pour « ${reqItem.shopName} » a été refusée.${note ? ` Motif : ${note}` : ''}`,
      300,
    ),
    type: 'system',
    linkTab: decision === 'approved' ? 'publier' : 'profil',
    read: false,
    createdAt: serverTimestamp(),
  });

  await batch.commit();
}

export async function sendAdminNotification(payload: {
  recipientId: string;
  senderId: string;
  title: string;
  body: string;
  type: 'order' | 'message' | 'payment' | 'system' | 'call';
  linkTab?: string;
}) {
  const notifId = sanitizeId(`notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  await setDoc(doc(db, 'notifications', notifId), {
    id: notifId,
    recipientId: sanitizeId(payload.recipientId),
    senderId: sanitizeId(payload.senderId),
    title: clampStr(payload.title, 120),
    body: clampStr(payload.body, 300),
    type: payload.type,
    ...(payload.linkTab ? { linkTab: clampStr(payload.linkTab, 40) } : {}),
    read: false,
    createdAt: serverTimestamp(),
  });
  return notifId;
}

export async function sendBroadcastNotification(
  recipientIds: string[],
  senderId: string,
  title: string,
  body: string,
  type: 'system' | 'order' | 'payment' = 'system',
) {
  const uniqueIds = Array.from(new Set(recipientIds.filter(Boolean)));
  const chunkSize = 400;
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const batch = writeBatch(db);
    for (const rid of uniqueIds.slice(i, i + chunkSize)) {
      const notifId = sanitizeId(`notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientId: sanitizeId(rid),
        senderId: sanitizeId(senderId),
        title: clampStr(title, 120),
        body: clampStr(body, 300),
        type,
        linkTab: 'profil',
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }
  return uniqueIds.length;
}

export async function markNotificationReadInFirestore(notificationId: string) {
  await updateDoc(doc(db, 'notifications', sanitizeId(notificationId)), {
    read: true,
  });
}

export async function markAllNotificationsReadInFirestore(notificationIds: string[]) {
  const uniqueIds = Array.from(new Set(notificationIds.filter(Boolean)));
  const chunkSize = 400;
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const batch = writeBatch(db);
    for (const id of uniqueIds.slice(i, i + chunkSize)) {
      batch.update(doc(db, 'notifications', sanitizeId(id)), { read: true });
    }
    await batch.commit();
  }
  return uniqueIds.length;
}

export async function saveSubscriptionPriceInFirestore(params: {
  amountXof: number;
  previousPriceXof: number;
  commissionRate: number;
  adminUid: string;
  adminEmail: string;
  note?: string;
}) {
  const safePrice = Math.max(100, Math.min(1000000, Math.round(params.amountXof)));
  const safeRate = Math.max(0, Math.min(0.3, Number.isFinite(params.commissionRate) ? params.commissionRate : 0.05));
  const batch = writeBatch(db);

  batch.set(
    doc(db, 'platformSettings', 'global'),
    {
      commissionRate: safeRate,
      subscriptionAmountXof: safePrice,
      updatedBy: sanitizeId(params.adminUid),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  const logId = sanitizeId(`sublog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  batch.set(doc(db, 'subscriptionAuditLogs', logId), {
    id: logId,
    merchantId: 'global',
    adminId: sanitizeId(params.adminUid),
    adminEmail: clampStr(params.adminEmail || '', 120),
    action: 'price_change',
    note: clampStr(params.note || `Tarif mensuel modifié de ${formatXOF(params.previousPriceXof)} à ${formatXOF(safePrice)}`, 500),
    previousPriceXof: Math.max(0, Math.round(params.previousPriceXof)),
    nextPriceXof: safePrice,
    createdAt: serverTimestamp(),
  });

  await batch.commit();
  return safePrice;
}

export async function applyMerchantSubscriptionActionAtomically(params: {
  merchantId: string;
  existing: MerchantSubscription | null;
  action: 'activate' | 'extend_30d' | 'suspend';
  amountXof: number;
  adminUid: string;
  adminEmail: string;
  note?: string;
}) {
  const merchantId = sanitizeId(params.merchantId);
  const subRef = doc(db, 'merchantSubscriptions', merchantId);
  const nowMs = Date.now();
  const dayMs = 86400 * 1000;
  const durationDays = 30;
  const safeAmount = Math.max(100, Math.min(1000000, Math.round(params.amountXof || 5000)));
  const prevStatus = params.existing?.status || 'none';
  const existingExpiresMs = toJsDate(params.existing?.expiresAt)?.getTime() || 0;

  let nextStatus: MerchantSubscription['status'];
  let nextTrialStatus: MerchantSubscription['trialStatus'] = params.existing?.trialStatus || 'none';
  let startAt = params.existing?.startAt ? Timestamp.fromDate(toJsDate(params.existing.startAt) || new Date(nowMs)) : null;
  let expiresAt = params.existing?.expiresAt ? Timestamp.fromDate(toJsDate(params.existing.expiresAt) || new Date(nowMs)) : null;

  if (params.action === 'suspend') {
    nextStatus = 'suspended';
  } else {
    nextStatus = 'active';
    nextTrialStatus = params.existing?.hasUsedTrial ? 'converted' : 'none';
    const baseMs = params.action === 'extend_30d' && existingExpiresMs > nowMs ? existingExpiresMs : nowMs;
    startAt = params.action === 'extend_30d' && startAt ? startAt : Timestamp.fromMillis(nowMs);
    expiresAt = Timestamp.fromMillis(baseMs + durationDays * dayMs);
  }

  const batch = writeBatch(db);

  if (params.existing) {
    batch.update(subRef, {
      status: nextStatus,
      amount: safeAmount,
      currency: 'XOF',
      durationDays,
      startAt,
      expiresAt,
      nextPaymentAt: expiresAt,
      trialStatus: nextTrialStatus,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(subRef, {
      merchantId,
      status: nextStatus,
      amount: safeAmount,
      currency: 'XOF',
      durationDays,
      startAt,
      expiresAt,
      nextPaymentAt: expiresAt,
      lastPaymentId: null,
      trialStatus: nextTrialStatus,
      trialDurationDays: 7,
      trialStartAt: null,
      trialEndAt: null,
      hasUsedTrial: false,
      sentReminders: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const logId = sanitizeId(`sublog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  batch.set(doc(db, 'subscriptionAuditLogs', logId), {
    id: logId,
    merchantId,
    adminId: sanitizeId(params.adminUid),
    adminEmail: clampStr(params.adminEmail || '', 120),
    action: params.action,
    note: clampStr(
      params.note ||
        (params.action === 'suspend'
          ? 'Abonnement suspendu par l’administrateur'
          : params.action === 'extend_30d'
            ? 'Abonnement prolongé de 30 jours'
            : 'Abonnement activé pour 30 jours'),
      500,
    ),
    previousStatus: prevStatus,
    nextStatus,
    createdAt: serverTimestamp(),
  });

  await batch.commit();
}

export async function updateSubscriptionPaymentStatusInFirestore(
  paymentId: string,
  status: SubscriptionPayment['status'],
) {
  await updateDoc(doc(db, 'subscriptionPayments', sanitizeId(paymentId)), {
    status,
    ...(status === 'succeeded' ? { paidAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  });
}


