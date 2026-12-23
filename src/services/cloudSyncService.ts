import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  APP_VERSION,
  buildAllAllowedPermissions,
  buildDefaultTemplates,
  detectOperationConflict,
  isVerifiedEmailSuperAdmin,
  OP_TYPE_LABELS,
  SUPER_ADMIN_EMAIL,
} from '../core/rbacEngine';
import type {
  AccountStatus,
  CloudAuditLog,
  CloudSyncOperation,
  CloudSyncStatus,
  DeviceRecord,
  DeviceStatus,
  ManagerAccount,
  PermissionMap,
  PermissionTemplate,
  QueuedSyncOperation,
  SyncOpType,
} from '../core/rbacTypes';
import type { AppState } from '../core/types';
import {
  db,
  handleFirestoreError,
  isOfflineFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  generateSafeId,
  listQueuedOperations,
  putQueuedOperation,
  saveLocalDeviceMeta,
  type LocalDeviceMeta,
} from './offlineDb';

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'seconds' in val) {
    return new Date(Number((val as { seconds: number }).seconds) * 1000).toISOString();
  }
  return new Date().toISOString();
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      out[k] = v.map((item) =>
        item && typeof item === 'object' && !Array.isArray(item) && !(item instanceof Timestamp)
          ? stripUndefined(item as Record<string, unknown>)
          : item
      );
    } else if (
      v &&
      typeof v === 'object' &&
      !(v instanceof Timestamp) &&
      Object.getPrototypeOf(v) === Object.prototype
    ) {
      out[k] = stripUndefined(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function boundPayload(payload: Record<string, unknown>): Record<string, unknown> {
  const clean = stripUndefined(payload);
  const entries = Object.entries(clean).slice(0, 55);
  return Object.fromEntries(entries);
}

// ------------------------------------------------------------------
// Auth & Account Resolution
// ------------------------------------------------------------------

export async function resolveSignedInAccount(user: {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
}): Promise<ManagerAccount | null> {
  const nowIso = new Date().toISOString();
  const emailLower = (user.email || '').trim().toLowerCase();

  // Bootstrapped Super Admin account (enforced identically by firestore.rules)
  if (isVerifiedEmailSuperAdmin(emailLower, user.emailVerified)) {
    const adminAcc: ManagerAccount = {
      accountId: `admin_${user.uid}`.slice(0, 64),
      displayName: user.displayName || 'SUPER ADMIN',
      username: 'super_admin',
      email: SUPER_ADMIN_EMAIL,
      branch: 'الإدارة المركزية',
      jobTitle: 'الأدمن الرئيسي (Super Admin)',
      role: 'super_admin',
      status: 'verified',
      permissions: buildAllAllowedPermissions(),
      maxDevices: 20,
      linkedUid: user.uid,
      createdByUid: user.uid,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    return adminAcc;
  }

  // Try manager account matched by linkedUid first
  try {
    const byUidSnap = await getDocs(
      query(collection(db, 'managerAccounts'), where('linkedUid', '==', user.uid), limit(1))
    );
    if (!byUidSnap.empty) {
      return mapDocToManagerAccount(byUidSnap.docs[0].data());
    }

    // Otherwise check pre-created account matching verified email and bind linkedUid once
    if (user.emailVerified && emailLower) {
      const byEmailSnap = await getDocs(
        query(collection(db, 'managerAccounts'), where('email', '==', emailLower), limit(1))
      );
      if (!byEmailSnap.empty) {
        const d = byEmailSnap.docs[0];
        const data = d.data();
        if (!data.linkedUid || data.linkedUid === '') {
          await updateDoc(doc(db, 'managerAccounts', d.id), {
            linkedUid: user.uid,
            updatedAt: serverTimestamp(),
          });
          data.linkedUid = user.uid;
        }
        return mapDocToManagerAccount(data);
      }
    }
    return null;
  } catch (err) {
    if (!isOfflineFirestoreError(err)) {
      handleFirestoreError(err, OperationType.LIST, 'managerAccounts');
    }
    throw err;
  }
}

function mapDocToManagerAccount(data: Record<string, unknown>): ManagerAccount {
  return {
    accountId: String(data.accountId || ''),
    displayName: String(data.displayName || ''),
    username: String(data.username || ''),
    email: String(data.email || ''),
    phone: typeof data.phone === 'string' ? data.phone : undefined,
    branch: String(data.branch || 'الفرع الرئيسي'),
    jobTitle: String(data.jobTitle || 'مدير'),
    role: data.role === 'super_admin' ? 'super_admin' : 'manager',
    status: (data.status as AccountStatus) || 'new',
    templateId: typeof data.templateId === 'string' ? data.templateId : undefined,
    permissions: (data.permissions as PermissionMap) || buildAllAllowedPermissions(),
    maxDevices: Number(data.maxDevices) || 2,
    allowedDeviceIds: Array.isArray(data.allowedDeviceIds)
      ? data.allowedDeviceIds.filter((x): x is string => typeof x === 'string')
      : [],
    linkedUid: typeof data.linkedUid === 'string' ? data.linkedUid : undefined,
    inviteCode: typeof data.inviteCode === 'string' ? data.inviteCode : undefined,
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    createdByUid: String(data.createdByUid || ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

// ------------------------------------------------------------------
// Device Registration & Heartbeat
// ------------------------------------------------------------------

export function buildCloudDeviceId(userUid: string, localDeviceId: string): string {
  const uidPart = userUid.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 12);
  const devPart = localDeviceId.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 80);
  return `${devPart}_${uidPart}`.slice(0, 120);
}

export async function registerOrUpdateCloudDevice(
  userUid: string,
  account: ManagerAccount,
  meta: LocalDeviceMeta,
  pendingCount: number
): Promise<{ device: DeviceRecord | null; blocked: boolean }> {
  const cloudDeviceId = buildCloudDeviceId(userUid, meta.deviceId);
  const path = `devices/${cloudDeviceId}`;
  const nowIso = new Date().toISOString();
  try {
    const ref = doc(db, 'devices', cloudDeviceId);
    let exists = false;
    let existingData: Record<string, unknown> | null = null;
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        exists = true;
        existingData = snap.data();
      }
    } catch (readErr) {
      if (!isOfflineFirestoreError(readErr)) {
        // Proceed to create only if read failed due to missing doc rule edge case
        exists = false;
      } else {
        throw readErr;
      }
    }

    if (exists && existingData) {
      const status = (existingData.status as DeviceStatus) || 'active';
      if (status !== 'active') {
        return {
          device: mapDocToDevice(existingData),
          blocked: true,
        };
      }
      await updateDoc(ref, {
        lastOnlineAt: nowIso,
        lastSyncAt: meta.lastSyncAt || nowIso,
        pendingCount: Math.max(0, pendingCount),
        appVersion: APP_VERSION,
        updatedAt: serverTimestamp(),
      });
      await saveLocalDeviceMeta({ ...meta, lastOnlineAt: nowIso });
      return {
        device: {
          ...mapDocToDevice(existingData),
          lastOnlineAt: nowIso,
          lastSyncAt: meta.lastSyncAt || nowIso,
          pendingCount,
          appVersion: APP_VERSION,
        },
        blocked: false,
      };
    }

    const payload = stripUndefined({
      deviceId: cloudDeviceId,
      accountId: account.accountId,
      linkedUid: userUid,
      userName: account.displayName.slice(0, 120) || 'مستخدم',
      deviceName: meta.deviceName.slice(0, 120),
      deviceType: meta.deviceType,
      appVersion: APP_VERSION,
      status: 'active',
      lastOnlineAt: nowIso,
      lastSyncAt: meta.lastSyncAt,
      pendingCount: Math.max(0, pendingCount),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(ref, payload);
    await saveLocalDeviceMeta({ ...meta, lastOnlineAt: nowIso });
    return {
      device: {
        deviceId: cloudDeviceId,
        accountId: account.accountId,
        linkedUid: userUid,
        userName: account.displayName,
        deviceName: meta.deviceName,
        deviceType: meta.deviceType,
        appVersion: APP_VERSION,
        status: 'active',
        lastOnlineAt: nowIso,
        lastSyncAt: meta.lastSyncAt,
        pendingCount,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      blocked: false,
    };
  } catch (err) {
    if (!isOfflineFirestoreError(err)) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
    return { device: null, blocked: false };
  }
}

function mapDocToDevice(data: Record<string, unknown>): DeviceRecord {
  return {
    deviceId: String(data.deviceId || ''),
    accountId: String(data.accountId || ''),
    linkedUid: String(data.linkedUid || ''),
    userName: String(data.userName || ''),
    deviceName: String(data.deviceName || ''),
    deviceType:
      data.deviceType === 'mobile' || data.deviceType === 'tablet' ? data.deviceType : 'desktop',
    appVersion: String(data.appVersion || APP_VERSION),
    status:
      data.status === 'blocked' || data.status === 'revoked' ? data.status : 'active',
    lastOnlineAt: typeof data.lastOnlineAt === 'string' ? data.lastOnlineAt : undefined,
    lastSyncAt: typeof data.lastSyncAt === 'string' ? data.lastSyncAt : undefined,
    pendingCount: Number(data.pendingCount) || 0,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

// ------------------------------------------------------------------
// Audit Logs (Append-Only)
// ------------------------------------------------------------------

export async function appendCloudAuditLog(input: {
  actorUid: string;
  actorName: string;
  action: string;
  targetType: string;
  targetId?: string;
  summary: string;
  oldValue?: string;
  newValue?: string;
}): Promise<void> {
  const logId = generateSafeId('log');
  const path = `auditLogs/${logId}`;
  try {
    await setDoc(
      doc(db, 'auditLogs', logId),
      stripUndefined({
        logId,
        actorUid: input.actorUid,
        actorName: input.actorName.slice(0, 120) || 'مستخدم',
        action: input.action.slice(0, 80),
        targetType: input.targetType.slice(0, 60),
        targetId: input.targetId?.slice(0, 128),
        summary: input.summary.slice(0, 500),
        oldValue: input.oldValue?.slice(0, 2000),
        newValue: input.newValue?.slice(0, 2000),
        createdAt: serverTimestamp(),
      })
    );
  } catch (err) {
    if (!isOfflineFirestoreError(err)) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }
}

// ------------------------------------------------------------------
// Super Admin CRUD Operations
// ------------------------------------------------------------------

export async function fetchAdminOverviewData(): Promise<{
  accounts: ManagerAccount[];
  templates: PermissionTemplate[];
  devices: DeviceRecord[];
  syncOps: CloudSyncOperation[];
  auditLogs: CloudAuditLog[];
}> {
  const [accSnap, tplSnap, devSnap, opSnap, logSnap] = await Promise.all([
    getDocs(collection(db, 'managerAccounts')),
    getDocs(collection(db, 'permissionTemplates')),
    getDocs(collection(db, 'devices')),
    getDocs(query(collection(db, 'syncOperations'), orderBy('syncedAt', 'desc'), limit(200))),
    getDocs(query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(150))),
  ]);

  const accounts = accSnap.docs
    .map((d) => mapDocToManagerAccount(d.data()))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  let templates: PermissionTemplate[] = tplSnap.docs.map((d) => {
    const data = d.data();
    return {
      templateId: String(data.templateId || d.id),
      name: String(data.name || ''),
      description: typeof data.description === 'string' ? data.description : undefined,
      permissions: (data.permissions as PermissionMap) || buildAllAllowedPermissions(),
      isSystem: Boolean(data.isSystem),
      updatedByUid: String(data.updatedByUid || ''),
      createdAt: toIsoString(data.createdAt),
      updatedAt: toIsoString(data.updatedAt),
    };
  });
  if (templates.length === 0) {
    templates = buildDefaultTemplates();
  }

  const devices = devSnap.docs
    .map((d) => mapDocToDevice(d.data()))
    .sort((a, b) => (b.lastOnlineAt || '').localeCompare(a.lastOnlineAt || ''));

  const syncOps = opSnap.docs.map((d) => {
    const data = d.data();
    return {
      opId: String(data.opId || d.id),
      idempotencyKey: String(data.idempotencyKey || d.id),
      accountId: String(data.accountId || ''),
      actorUid: String(data.actorUid || ''),
      actorName: String(data.actorName || ''),
      branch: String(data.branch || ''),
      deviceId: String(data.deviceId || ''),
      opType: data.opType as SyncOpType,
      itemName: typeof data.itemName === 'string' ? data.itemName : undefined,
      summary: String(data.summary || ''),
      quantity: typeof data.quantity === 'number' ? data.quantity : undefined,
      unit: typeof data.unit === 'string' ? data.unit : undefined,
      payload: (data.payload as Record<string, unknown>) || {},
      revision: Number(data.revision) || 1,
      occurredAt: String(data.occurredAt || ''),
      recordedAt: String(data.recordedAt || ''),
      syncedAt: toIsoString(data.syncedAt),
      syncStatus: (data.syncStatus as CloudSyncStatus) || 'synced',
      conflictReason: typeof data.conflictReason === 'string' ? data.conflictReason : undefined,
      reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
      reviewedAt: typeof data.reviewedAt === 'string' ? data.reviewedAt : undefined,
      editHistory: Array.isArray(data.editHistory) ? data.editHistory : [],
      updatedAt: toIsoString(data.updatedAt),
    } satisfies CloudSyncOperation;
  });

  const auditLogs = logSnap.docs.map((d) => {
    const data = d.data();
    return {
      logId: String(data.logId || d.id),
      actorUid: String(data.actorUid || ''),
      actorName: String(data.actorName || ''),
      action: String(data.action || ''),
      targetType: String(data.targetType || ''),
      targetId: typeof data.targetId === 'string' ? data.targetId : undefined,
      summary: String(data.summary || ''),
      oldValue: typeof data.oldValue === 'string' ? data.oldValue : undefined,
      newValue: typeof data.newValue === 'string' ? data.newValue : undefined,
      createdAt: toIsoString(data.createdAt),
    } satisfies CloudAuditLog;
  });

  return { accounts, templates, devices, syncOps, auditLogs };
}

export async function adminSeedDefaultTemplates(adminUid: string): Promise<PermissionTemplate[]> {
  const defaults = buildDefaultTemplates();
  for (const tpl of defaults) {
    await setDoc(
      doc(db, 'permissionTemplates', tpl.templateId),
      stripUndefined({
        templateId: tpl.templateId,
        name: tpl.name,
        description: tpl.description,
        permissions: tpl.permissions,
        isSystem: tpl.isSystem,
        updatedByUid: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }
  return defaults;
}

export async function adminSavePermissionTemplate(
  adminUid: string,
  adminName: string,
  tpl: PermissionTemplate,
  isNew: boolean
): Promise<void> {
  const path = `permissionTemplates/${tpl.templateId}`;
  try {
    if (isNew) {
      await setDoc(
        doc(db, 'permissionTemplates', tpl.templateId),
        stripUndefined({
          templateId: tpl.templateId,
          name: tpl.name.slice(0, 80),
          description: tpl.description?.slice(0, 300),
          permissions: tpl.permissions,
          isSystem: tpl.isSystem,
          updatedByUid: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      await updateDoc(doc(db, 'permissionTemplates', tpl.templateId), {
        name: tpl.name.slice(0, 80),
        description: (tpl.description || '').slice(0, 300),
        permissions: tpl.permissions,
        updatedByUid: adminUid,
        updatedAt: serverTimestamp(),
      });
    }
    await appendCloudAuditLog({
      actorUid: adminUid,
      actorName: adminName,
      action: isNew ? 'template_create' : 'template_update',
      targetType: 'permissionTemplate',
      targetId: tpl.templateId,
      summary: `${isNew ? 'إنشاء' : 'تعديل'} قالب صلاحيات: ${tpl.name}`,
    });
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
    throw err;
  }
}

export async function adminCreateManagerAccount(
  adminUid: string,
  adminName: string,
  input: {
    displayName: string;
    username: string;
    email: string;
    phone?: string;
    branch: string;
    jobTitle: string;
    status: AccountStatus;
    templateId?: string;
    permissions: PermissionMap;
    maxDevices: number;
    allowedDeviceIds?: string[];
    inviteCode?: string;
    notes?: string;
  }
): Promise<ManagerAccount> {
  const accountId = generateSafeId('acc');
  const nowIso = new Date().toISOString();
  const normalizedEmail = input.email.trim().toLowerCase();
  const path = `managerAccounts/${accountId}`;
  const docData = stripUndefined({
    accountId,
    displayName: input.displayName.trim().slice(0, 120),
    username: input.username.trim().slice(0, 60),
    email: normalizedEmail.slice(0, 180),
    phone: input.phone?.trim().slice(0, 40) || undefined,
    branch: input.branch.trim().slice(0, 120),
    jobTitle: input.jobTitle.trim().slice(0, 80),
    role: 'manager',
    status: input.status,
    templateId: input.templateId?.slice(0, 64),
    permissions: input.permissions,
    maxDevices: Math.max(1, Math.min(20, Math.round(input.maxDevices || 2))),
    allowedDeviceIds: (input.allowedDeviceIds || []).filter(Boolean).slice(0, 20),
    inviteCode: input.inviteCode?.trim().slice(0, 64),
    notes: input.notes?.trim().slice(0, 1000),
    createdByUid: adminUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'managerAccounts', accountId), docData);
    await appendCloudAuditLog({
      actorUid: adminUid,
      actorName: adminName,
      action: 'account_create',
      targetType: 'managerAccount',
      targetId: accountId,
      summary: `إضافة حساب جديد: ${input.displayName} (${normalizedEmail})`,
      newValue: `الفرع: ${input.branch} | الحالة: ${input.status}`,
    });
    return {
      accountId,
      displayName: input.displayName.trim(),
      username: input.username.trim(),
      email: normalizedEmail,
      phone: input.phone?.trim(),
      branch: input.branch.trim(),
      jobTitle: input.jobTitle.trim(),
      role: 'manager',
      status: input.status,
      templateId: input.templateId,
      permissions: input.permissions,
      maxDevices: Math.max(1, Math.min(20, Math.round(input.maxDevices || 2))),
      allowedDeviceIds: input.allowedDeviceIds || [],
      inviteCode: input.inviteCode?.trim(),
      notes: input.notes?.trim(),
      createdByUid: adminUid,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
    throw err;
  }
}

export async function adminUpdateManagerAccount(
  adminUid: string,
  adminName: string,
  account: ManagerAccount,
  patch: Partial<
    Pick<
      ManagerAccount,
      | 'displayName'
      | 'branch'
      | 'jobTitle'
      | 'phone'
      | 'status'
      | 'templateId'
      | 'permissions'
      | 'maxDevices'
      | 'allowedDeviceIds'
      | 'notes'
    >
  >,
  auditSummary: string
): Promise<ManagerAccount> {
  const path = `managerAccounts/${account.accountId}`;
  const updated: ManagerAccount = {
    ...account,
    ...patch,
    updatedAt: new Date().toISOString(),
  };

  try {
    await updateDoc(
      doc(db, 'managerAccounts', account.accountId),
      stripUndefined({
        displayName: updated.displayName.slice(0, 120),
        branch: updated.branch.slice(0, 120),
        jobTitle: updated.jobTitle.slice(0, 80),
        phone: updated.phone?.slice(0, 40),
        status: updated.status,
        templateId: updated.templateId?.slice(0, 64),
        permissions: updated.permissions,
        maxDevices: Math.max(1, Math.min(20, Math.round(updated.maxDevices))),
        allowedDeviceIds: (updated.allowedDeviceIds || []).slice(0, 20),
        notes: updated.notes?.slice(0, 1000),
        updatedAt: serverTimestamp(),
      })
    );

    // Sync denormalized managerAccess/{uid} whenever the manager already linked a Google UID
    if (updated.linkedUid && updated.role === 'manager') {
      await setDoc(doc(db, 'managerAccess', updated.linkedUid), {
        uid: updated.linkedUid,
        accountId: updated.accountId,
        role: 'manager',
        status: updated.status,
        branch: updated.branch.slice(0, 120),
        permissions: updated.permissions,
        maxDevices: Math.max(1, Math.min(20, Math.round(updated.maxDevices))),
        updatedAt: serverTimestamp(),
      });
    }

    await appendCloudAuditLog({
      actorUid: adminUid,
      actorName: adminName,
      action: 'account_update',
      targetType: 'managerAccount',
      targetId: account.accountId,
      summary: auditSummary,
      oldValue: `الحالة: ${account.status}`,
      newValue: `الحالة: ${updated.status}`,
    });
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    throw err;
  }
}

export async function adminUpdateDeviceStatus(
  adminUid: string,
  adminName: string,
  device: DeviceRecord,
  newStatus: DeviceStatus
): Promise<void> {
  const path = `devices/${device.deviceId}`;
  try {
    await updateDoc(doc(db, 'devices', device.deviceId), {
      status: newStatus,
      updatedAt: serverTimestamp(),
    });
    await appendCloudAuditLog({
      actorUid: adminUid,
      actorName: adminName,
      action: 'device_status',
      targetType: 'device',
      targetId: device.deviceId,
      summary: `تغيير حالة الجهاز (${device.deviceName}) إلى ${newStatus === 'active' ? 'مفعّل' : newStatus === 'blocked' ? 'محظور' : 'ملغي'}`,
      oldValue: device.status,
      newValue: newStatus,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    throw err;
  }
}

export async function adminDeleteDevice(
  adminUid: string,
  adminName: string,
  device: DeviceRecord
): Promise<void> {
  const path = `devices/${device.deviceId}`;
  try {
    await deleteDoc(doc(db, 'devices', device.deviceId));
    await appendCloudAuditLog({
      actorUid: adminUid,
      actorName: adminName,
      action: 'device_delete',
      targetType: 'device',
      targetId: device.deviceId,
      summary: `فك ربط ومسح الجهاز: ${device.deviceName} (${device.userName})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
    throw err;
  }
}

export async function adminReviewSyncOperation(
  adminUid: string,
  adminName: string,
  op: CloudSyncOperation,
  decision: 'approved' | 'rejected',
  note?: string
): Promise<void> {
  const path = `syncOperations/${op.opId}`;
  const nowIso = new Date().toISOString();
  const nextHistory = [
    ...(op.editHistory || []).slice(-18),
    {
      editedAt: nowIso,
      actorName: adminName,
      note: note || (decision === 'approved' ? 'تم اعتماد العملية من الأدمن' : 'تم رفض العملية من الأدمن'),
    },
  ];
  try {
    await updateDoc(doc(db, 'syncOperations', op.opId), {
      syncStatus: decision,
      reviewedBy: adminName.slice(0, 128),
      reviewedAt: nowIso,
      editHistory: nextHistory,
      updatedAt: serverTimestamp(),
    });
    await appendCloudAuditLog({
      actorUid: adminUid,
      actorName: adminName,
      action: decision === 'approved' ? 'sync_op_approve' : 'sync_op_reject',
      targetType: 'syncOperation',
      targetId: op.opId,
      summary: `${decision === 'approved' ? 'اعتماد' : 'رفض'} عملية ${OP_TYPE_LABELS[op.opType]} من ${op.actorName}`,
      newValue: op.summary,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    throw err;
  }
}

// ------------------------------------------------------------------
// Outgoing Queue Sync Engine (Idempotent + Conflict Detection)
// ------------------------------------------------------------------

export async function flushSyncQueueToCloud(params: {
  userUid: string;
  account: ManagerAccount;
  deviceMeta: LocalDeviceMeta;
}): Promise<{
  syncedCount: number;
  conflictCount: number;
  failedCount: number;
  lastError?: string;
  lastSyncAt?: string;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const queue = await listQueuedOperations();
    return {
      syncedCount: 0,
      conflictCount: queue.filter((q) => q.syncStatus === 'conflict').length,
      failedCount: queue.filter((q) => q.syncStatus === 'failed').length,
    };
  }

  const queue = await listQueuedOperations();
  const pending = queue.filter((q) => q.syncStatus === 'pending' || q.syncStatus === 'failed');
  if (pending.length === 0) {
    return {
      syncedCount: 0,
      conflictCount: queue.filter((q) => q.syncStatus === 'conflict').length,
      failedCount: 0,
      lastSyncAt: params.deviceMeta.lastSyncAt,
    };
  }

  // Pull recent ops to run conflict detection before upload
  let recentCloudOps: CloudSyncOperation[] = [];
  try {
    const q = query(
      collection(db, 'syncOperations'),
      where('actorUid', '==', params.userUid),
      limit(40)
    );
    const snap = await getDocs(q);
    recentCloudOps = snap.docs.map((d) => d.data() as unknown as CloudSyncOperation);
  } catch {
    // non-fatal; server still enforces rules & idempotency via doc ID
  }

  let syncedCount = 0;
  let conflictCount = 0;
  let failedCount = 0;
  let lastError: string | undefined;

  for (const op of pending) {
    const safeOpId = op.opId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
    const opRef = doc(db, 'syncOperations', safeOpId);
    try {
      await putQueuedOperation({ ...op, syncStatus: 'syncing', attempts: op.attempts + 1 });

      // Idempotency check: if doc already exists on cloud, mark local synced without duplicate write
      const existingSnap = await getDoc(opRef);
      if (existingSnap.exists()) {
        await putQueuedOperation({
          ...op,
          syncStatus: 'synced',
          lastError: undefined,
        });
        syncedCount += 1;
        continue;
      }

      const conflict = detectOperationConflict(op, recentCloudOps);
      const targetCloudStatus: CloudSyncStatus = conflict.isConflict ? 'conflict' : 'synced';

      const docData = stripUndefined({
        opId: safeOpId,
        idempotencyKey: op.idempotencyKey.slice(0, 128),
        accountId: (op.accountId || params.account.accountId).slice(0, 128),
        actorUid: params.userUid,
        actorName: (op.actorName || params.account.displayName).slice(0, 120),
        branch: (op.branch || params.account.branch).slice(0, 120),
        deviceId: buildCloudDeviceId(params.userUid, params.deviceMeta.deviceId),
        opType: op.opType,
        itemName: op.itemName?.slice(0, 200),
        summary: op.summary.slice(0, 500) || OP_TYPE_LABELS[op.opType],
        quantity: typeof op.quantity === 'number' && Number.isFinite(op.quantity) ? op.quantity : undefined,
        unit: op.unit?.slice(0, 40),
        payload: boundPayload(op.payload),
        revision: Math.max(1, Math.min(10000, Math.round(op.revision || 1))),
        occurredAt: op.occurredAt.slice(0, 64),
        recordedAt: op.recordedAt.slice(0, 64),
        syncedAt: serverTimestamp(),
        syncStatus: targetCloudStatus,
        conflictReason: conflict.reason?.slice(0, 400),
        editHistory: (op.editHistory || []).slice(-20),
        updatedAt: serverTimestamp(),
      });

      await setDoc(opRef, docData);
      await putQueuedOperation({
        ...op,
        syncStatus: conflict.isConflict ? 'conflict' : 'synced',
        conflictReason: conflict.reason,
        lastError: undefined,
      });

      if (conflict.isConflict) {
        conflictCount += 1;
      } else {
        syncedCount += 1;
      }
    } catch (err) {
      failedCount += 1;
      const info = handleFirestoreError(err, OperationType.CREATE, `syncOperations/${safeOpId}`);
      lastError = isOfflineFirestoreError(err)
        ? 'مفيش نت دلوقتي — العملية محفوظة وهتتبعت أول ما النت يرجع.'
        : info.error.includes('permission') || info.error.includes('PERMISSION_DENIED')
          ? 'صلاحية حسابك مش بتسمح بإرسال العملية دي.'
          : 'فشل مؤقت في إرسال العملية — هتتجرب تاني.';
      await putQueuedOperation({
        ...op,
        syncStatus: isOfflineFirestoreError(err) ? 'pending' : 'failed',
        attempts: op.attempts + 1,
        lastError,
      });
    }
  }

  const nowIso = new Date().toISOString();
  const remainingPending = (await listQueuedOperations()).filter(
    (q) => q.syncStatus === 'pending' || q.syncStatus === 'failed'
  ).length;
  const updatedMeta: LocalDeviceMeta = {
    ...params.deviceMeta,
    lastSyncAt: nowIso,
    lastOnlineAt: nowIso,
  };
  await saveLocalDeviceMeta(updatedMeta);
  await registerOrUpdateCloudDevice(params.userUid, params.account, updatedMeta, remainingPending);

  return {
    syncedCount,
    conflictCount,
    failedCount,
    lastError,
    lastSyncAt: nowIso,
  };
}

// ------------------------------------------------------------------
// Diff Extractor: Captures operations from ANY existing App view
// ------------------------------------------------------------------

export function extractQueuedOpsFromStateDiff(
  prev: AppState,
  next: AppState,
  ctx: {
    accountId: string;
    actorUid: string;
    actorName: string;
    branch: string;
    deviceId: string;
  }
): QueuedSyncOperation[] {
  const nowIso = new Date().toISOString();
  const out: QueuedSyncOperation[] = [];

  const makeOp = (
    opType: SyncOpType,
    idempotencyKey: string,
    summary: string,
    payload: Record<string, unknown>,
    extra?: { itemName?: string; quantity?: number; unit?: string }
  ): QueuedSyncOperation => ({
    opId: generateSafeId('op'),
    idempotencyKey,
    accountId: ctx.accountId,
    actorUid: ctx.actorUid,
    actorName: ctx.actorName,
    branch: ctx.branch,
    deviceId: ctx.deviceId,
    opType,
    itemName: extra?.itemName,
    summary,
    quantity: extra?.quantity,
    unit: extra?.unit,
    payload,
    revision: 1,
    occurredAt: nowIso,
    recordedAt: nowIso,
    syncStatus: 'pending',
    attempts: 0,
    editHistory: [],
  });

  // 1. New Outlet Invoices
  const prevInvIds = new Set(prev.outletInvoices.map((i) => i.id));
  for (const inv of next.outletInvoices) {
    if (!prevInvIds.has(inv.id)) {
      out.push(
        makeOp(
          'outlet_invoice',
          `inv_${inv.id}`,
          `فاتورة منفذ رقم ${inv.invoiceNumber} (${inv.lines.length} أصناف)`,
          {
            targetEntityId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            outletName: inv.outletName,
            lines: inv.lines.map((l) => ({
              itemId: l.itemId,
              quantity: l.quantity,
              unit: l.unit,
              unitCost: l.unitCost,
            })),
            notes: inv.notes || '',
          },
          { itemName: inv.outletName, quantity: inv.totalValue, unit: 'ج.م' }
        )
      );
    }
  }

  // 2. New Movements (purchase / transfer / issue / waste — skip consumption/outlet_invoice auto-children)
  const prevMovIds = new Set(prev.movements.map((m) => m.id));
  for (const m of next.movements) {
    if (prevMovIds.has(m.id)) continue;
    if (
      m.type === 'purchase' ||
      m.type === 'transfer' ||
      m.type === 'issue' ||
      m.type === 'waste'
    ) {
      out.push(
        makeOp(
          m.type,
          `mov_${m.id}`,
          `${OP_TYPE_LABELS[m.type]}: ${m.itemName} (${m.inputQuantity} ${m.inputUnit})`,
          {
            targetEntityId: m.itemId,
            itemId: m.itemId,
            inputQuantity: m.inputQuantity,
            inputUnit: m.inputUnit,
            fromWarehouse: m.fromWarehouse,
            toWarehouse: m.toWarehouse,
            warehouseId: m.fromWarehouse || m.toWarehouse || 'cafe',
            totalPurchaseCost: m.totalValue,
            supplier: m.supplier || '',
            reason: m.reason || '',
          },
          { itemName: m.itemName, quantity: m.inputQuantity, unit: m.inputUnit }
        )
      );
    }
  }

  // 3. New Sales
  const prevSaleIds = new Set(prev.sales.map((s) => s.id));
  for (const s of next.sales) {
    if (!prevSaleIds.has(s.id)) {
      out.push(
        makeOp(
          'sale',
          `sale_${s.id}`,
          `مبيعات: ${s.productName} × ${s.quantitySold}`,
          {
            targetEntityId: s.productId,
            productId: s.productId,
            quantitySold: s.quantitySold,
            warehouseId: s.warehouseId,
            notes: s.notes || '',
          },
          { itemName: s.productName, quantity: s.quantitySold, unit: 'قطعة' }
        )
      );
    }
  }

  // 4. New or Updated Items
  const prevItemsMap = new Map(prev.items.map((i) => [i.id, i]));
  for (const it of next.items) {
    const old = prevItemsMap.get(it.id);
    if (!old) {
      out.push(
        makeOp(
          'item_upsert',
          `item_new_${it.id}`,
          `إضافة صنف جديد: ${it.name}`,
          {
            targetEntityId: it.id,
            id: it.id,
            name: it.name,
            category: it.category,
            unit: it.unit,
            minStock: it.minStock,
            avgCost: it.avgCost,
            supplier: it.supplier,
            isEssential: it.isEssential,
            notes: it.notes || '',
          },
          { itemName: it.name, quantity: it.minStock, unit: it.unit }
        )
      );
    } else if (
      old.name !== it.name ||
      old.minStock !== it.minStock ||
      old.avgCost !== it.avgCost ||
      old.supplier !== it.supplier
    ) {
      out.push(
        makeOp(
          'item_upsert',
          `item_upd_${it.id}_${Date.now()}`,
          `تعديل صنف: ${it.name}`,
          {
            targetEntityId: it.id,
            id: it.id,
            name: it.name,
            category: it.category,
            unit: it.unit,
            minStock: it.minStock,
            avgCost: it.avgCost,
            supplier: it.supplier,
            isEssential: it.isEssential,
            notes: it.notes || '',
          },
          { itemName: it.name, quantity: it.minStock, unit: it.unit }
        )
      );
    }
  }

  // 5. Deleted Items
  const nextItemIds = new Set(next.items.map((i) => i.id));
  for (const old of prev.items) {
    if (!nextItemIds.has(old.id)) {
      out.push(
        makeOp(
          'item_delete',
          `item_del_${old.id}`,
          `حذف صنف: ${old.name}`,
          { targetEntityId: old.id, itemId: old.id },
          { itemName: old.name }
        )
      );
    }
  }

  // 6. New Stocktakes
  const prevStkIds = new Set(prev.stocktakes.map((s) => s.id));
  for (const stk of next.stocktakes) {
    if (!prevStkIds.has(stk.id)) {
      const hour = new Date(stk.createdAt).getHours();
      const opType: SyncOpType = hour < 15 ? 'stocktake_morning' : 'stocktake_evening';
      out.push(
        makeOp(
          opType,
          `stk_${stk.id}`,
          `${OP_TYPE_LABELS[opType]} (${stk.lines.length} أصناف) — صافي الفرق: ${stk.netVarianceValue.toFixed(1)}`,
          {
            targetEntityId: stk.id,
            warehouseId: stk.warehouseId,
            lineCount: stk.lines.length,
            totalShortageValue: stk.totalShortageValue,
            totalSurplusValue: stk.totalSurplusValue,
            netVarianceValue: stk.netVarianceValue,
          },
          { itemName: 'جرد', quantity: stk.lines.length, unit: 'صنف' }
        )
      );
    }
  }

  // 7. Shift Open / Close
  const prevShifts = new Map(prev.shifts.map((sh) => [sh.id, sh]));
  for (const sh of next.shifts) {
    const old = prevShifts.get(sh.id);
    if (!old) {
      out.push(
        makeOp(
          'shift_open',
          `sh_open_${sh.id}`,
          `فتح شيفت ${sh.type === 'morning' ? 'صباحي' : 'مسائي'}`,
          { targetEntityId: sh.id, shiftType: sh.type, notes: sh.openingNotes || '' },
          { itemName: sh.type === 'morning' ? 'شيفت صباحي' : 'شيفت مسائي' }
        )
      );
    } else if (old.status === 'open' && sh.status === 'closed') {
      out.push(
        makeOp(
          'shift_close',
          `sh_close_${sh.id}`,
          `قفل شيفت ${sh.type === 'morning' ? 'صباحي' : 'مسائي'}`,
          {
            targetEntityId: sh.id,
            shiftType: sh.type,
            netVarianceValue: sh.netVarianceValue || 0,
            closingNotes: sh.closingNotes || '',
          },
          { itemName: sh.type === 'morning' ? 'شيفت صباحي' : 'شيفت مسائي' }
        )
      );
    }
  }

  return out;
}
