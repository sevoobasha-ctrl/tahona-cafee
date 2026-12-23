export type PermissionLevel =
  | 'allowed'
  | 'denied'
  | 'view_only'
  | 'create'
  | 'edit'
  | 'approve';

export type PermissionKey =
  // إدارة المخزون
  | 'items_view'
  | 'items_add'
  | 'items_edit'
  | 'items_delete'
  | 'stock_view'
  | 'stock_edit'
  // الفواتير والمشتريات
  | 'outlet_invoices_create'
  | 'outlet_invoices_view'
  | 'outlet_invoices_edit'
  | 'purchases_create'
  | 'transfers_create'
  | 'dispatches_approve'
  // الجرد
  | 'stocktake_morning'
  | 'stocktake_evening'
  | 'stocktake_view'
  | 'stocktake_edit'
  | 'shift_close'
  | 'stocktake_approve'
  // المبيعات
  | 'sales_create'
  | 'sales_view'
  | 'sales_edit'
  | 'sales_reports_view'
  // الهالك
  | 'waste_create'
  | 'waste_view'
  | 'waste_edit'
  | 'waste_approve'
  // الإدارة
  | 'shifts_view'
  | 'shifts_edit'
  | 'ops_log_view'
  | 'reports_export'
  | 'excel_import'
  | 'ai_tools_use';

export type PermissionCategory =
  | 'inventory'
  | 'invoices_purchases'
  | 'stocktake'
  | 'sales'
  | 'waste'
  | 'admin';

export interface PermissionDefinition {
  key: PermissionKey;
  category: PermissionCategory;
  label: string;
  description: string;
}

export type PermissionMap = Record<PermissionKey, PermissionLevel>;

export type AccountRole = 'super_admin' | 'manager';

export type AccountStatus = 'new' | 'pending' | 'verified' | 'suspended' | 'cancelled';

export interface ManagerAccount {
  accountId: string;
  displayName: string;
  username: string;
  email: string;
  phone?: string;
  branch: string;
  jobTitle: string;
  role: AccountRole;
  status: AccountStatus;
  templateId?: string;
  permissions: PermissionMap;
  maxDevices: number;
  allowedDeviceIds?: string[];
  linkedUid?: string;
  inviteCode?: string;
  notes?: string;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface PermissionTemplate {
  templateId: string;
  name: string;
  description?: string;
  permissions: PermissionMap;
  isSystem: boolean;
  updatedByUid: string;
  createdAt: string;
  updatedAt: string;
}

export type DeviceType = 'mobile' | 'tablet' | 'desktop';
export type DeviceStatus = 'active' | 'blocked' | 'revoked';

export interface DeviceRecord {
  deviceId: string;
  accountId: string;
  linkedUid: string;
  userName: string;
  deviceName: string;
  deviceType: DeviceType;
  appVersion: string;
  status: DeviceStatus;
  lastOnlineAt?: string;
  lastSyncAt?: string;
  pendingCount: number;
  createdAt: string;
  updatedAt: string;
}

export type SyncOpType =
  | 'outlet_invoice'
  | 'purchase'
  | 'transfer'
  | 'issue'
  | 'waste'
  | 'stocktake_morning'
  | 'stocktake_evening'
  | 'sale'
  | 'item_upsert'
  | 'item_delete'
  | 'recipe_upsert'
  | 'shift_open'
  | 'shift_close';

export type LocalSyncStatus = 'pending' | 'syncing' | 'synced' | 'conflict' | 'failed';
export type CloudSyncStatus = 'synced' | 'conflict' | 'approved' | 'rejected';

export interface SyncEditEntry {
  editedAt: string;
  actorName: string;
  note: string;
}

export interface QueuedSyncOperation {
  opId: string;
  idempotencyKey: string;
  accountId: string;
  actorUid: string;
  actorName: string;
  branch: string;
  deviceId: string;
  opType: SyncOpType;
  itemName?: string;
  summary: string;
  quantity?: number;
  unit?: string;
  payload: Record<string, unknown>;
  revision: number;
  occurredAt: string;
  recordedAt: string;
  syncStatus: LocalSyncStatus;
  attempts: number;
  lastError?: string;
  conflictReason?: string;
  editHistory: SyncEditEntry[];
}

export interface CloudSyncOperation {
  opId: string;
  idempotencyKey: string;
  accountId: string;
  actorUid: string;
  actorName: string;
  branch: string;
  deviceId: string;
  opType: SyncOpType;
  itemName?: string;
  summary: string;
  quantity?: number;
  unit?: string;
  payload: Record<string, unknown>;
  revision: number;
  occurredAt: string;
  recordedAt: string;
  syncedAt: string;
  syncStatus: CloudSyncStatus;
  conflictReason?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  editHistory?: SyncEditEntry[];
  updatedAt: string;
}

export interface CloudAuditLog {
  logId: string;
  actorUid: string;
  actorName: string;
  action: string;
  targetType: string;
  targetId?: string;
  summary: string;
  oldValue?: string;
  newValue?: string;
  createdAt: string;
}

export type ConnectivityBadgeState = 'synced' | 'syncing' | 'offline' | 'error';

export interface SyncStatusSummary {
  badge: ConnectivityBadgeState;
  isOnline: boolean;
  pendingCount: number;
  conflictCount: number;
  failedCount: number;
  lastSyncAt?: string;
  lastError?: string;
}
