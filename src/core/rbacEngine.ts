import {
  recordDailyWaste,
  recordMovement,
  recordOutletInvoice,
  recordSale,
  upsertInventoryItem,
  deleteInventoryItem,
} from './inventoryEngine';
import type { AppSection, AppState, UnitCode, WarehouseId } from './types';
import type {
  AccountStatus,
  CloudSyncOperation,
  ManagerAccount,
  PermissionCategory,
  PermissionDefinition,
  PermissionKey,
  PermissionLevel,
  PermissionMap,
  PermissionTemplate,
  QueuedSyncOperation,
  SyncOpType,
} from './rbacTypes';

export const SUPER_ADMIN_EMAIL = 'sevoobasha@gmail.com';
export const APP_VERSION = '3.0.0';

export const ACCOUNT_STATUS_META: Record<
  AccountStatus,
  { label: string; badgeClass: string }
> = {
  new: { label: 'جديد', badgeClass: 'border-sky-400/40 bg-sky-500/15 text-sky-200' },
  pending: {
    label: 'مستني الاعتماد',
    badgeClass: 'border-amber-400/45 bg-amber-500/15 text-amber-200',
  },
  verified: {
    label: 'موثق وشغّال',
    badgeClass: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
  },
  suspended: { label: 'موقوف', badgeClass: 'border-orange-400/45 bg-orange-500/15 text-orange-200' },
  cancelled: { label: 'ملغي', badgeClass: 'border-rose-500/45 bg-rose-500/15 text-rose-200' },
};

export const PERMISSION_LEVEL_META: Record<
  PermissionLevel,
  { label: string; shortLabel: string; rank: number; cls: string }
> = {
  denied: { label: 'ممنوع', shortLabel: 'ممنوع', rank: 0, cls: 'bg-rose-500/15 text-rose-200 border-rose-500/40' },
  view_only: {
    label: 'مشاهدة فقط',
    shortLabel: 'مشاهدة',
    rank: 1,
    cls: 'bg-sky-500/15 text-sky-200 border-sky-400/40',
  },
  create: {
    label: 'إضافة وتسجيل',
    shortLabel: 'إضافة',
    rank: 2,
    cls: 'bg-amber-500/15 text-amber-200 border-amber-400/40',
  },
  edit: { label: 'تعديل', shortLabel: 'تعديل', rank: 3, cls: 'bg-purple-500/15 text-purple-200 border-purple-400/40' },
  approve: {
    label: 'اعتماد',
    shortLabel: 'اعتماد',
    rank: 4,
    cls: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40',
  },
  allowed: {
    label: 'مسموح بالكامل',
    shortLabel: 'مسموح',
    rank: 5,
    cls: 'bg-emerald-600/25 text-emerald-100 border-emerald-400/55',
  },
};

export const PERMISSION_CATEGORIES: { id: PermissionCategory; label: string }[] = [
  { id: 'inventory', label: 'إدارة المخزون' },
  { id: 'invoices_purchases', label: 'الفواتير والمشتريات' },
  { id: 'stocktake', label: 'الجرد' },
  { id: 'sales', label: 'المبيعات' },
  { id: 'waste', label: 'الهالك' },
  { id: 'admin', label: 'الإدارة' },
];

export const PERMISSION_DEFINITIONS: PermissionDefinition[] = [
  // إدارة المخزون
  { key: 'items_view', category: 'inventory', label: 'مشاهدة الأصناف', description: 'يشوف قائمة الخامات والأصناف' },
  { key: 'items_add', category: 'inventory', label: 'إضافة صنف', description: 'يضيف خامات جديدة' },
  { key: 'items_edit', category: 'inventory', label: 'تعديل صنف', description: 'يعدّل بيانات وأسعار الأصناف' },
  { key: 'items_delete', category: 'inventory', label: 'حذف صنف', description: 'يمسح صنف من القائمة' },
  { key: 'stock_view', category: 'inventory', label: 'مشاهدة أرصدة المخزون', description: 'يشوف كميات كل مخزن' },
  { key: 'stock_edit', category: 'inventory', label: 'تعديل الأرصدة', description: 'يعمل تسوية مباشرة للأرصدة' },
  // الفواتير والمشتريات
  { key: 'outlet_invoices_create', category: 'invoices_purchases', label: 'تسجيل فواتير المنفذ', description: 'يسجّل فواتير المنفذ الواردة' },
  { key: 'outlet_invoices_view', category: 'invoices_purchases', label: 'مشاهدة الفواتير', description: 'يستعرض فواتير المنفذ' },
  { key: 'outlet_invoices_edit', category: 'invoices_purchases', label: 'تعديل الفواتير', description: 'يعدّل فاتورة منفذ محفوظة' },
  { key: 'purchases_create', category: 'invoices_purchases', label: 'تسجيل مشتريات خارجية', description: 'يضيف شراء جديد للمخزن الرئيسي' },
  { key: 'transfers_create', category: 'invoices_purchases', label: 'تسجيل تحويلات المخازن', description: 'يصرف خامات بين المخازن' },
  { key: 'dispatches_approve', category: 'invoices_purchases', label: 'اعتماد عمليات الصرف', description: 'يعتمد الصرف والتحويلات' },
  // الجرد
  { key: 'stocktake_morning', category: 'stocktake', label: 'جرد صباحي', description: 'يسجّل جرد الشيفت الصباحي' },
  { key: 'stocktake_evening', category: 'stocktake', label: 'جرد مسائي', description: 'يسجّل جرد الشيفت المسائي' },
  { key: 'stocktake_view', category: 'stocktake', label: 'مشاهدة الجرد', description: 'يشوف تقارير الجرد السابقة' },
  { key: 'stocktake_edit', category: 'stocktake', label: 'تعديل الجرد', description: 'يعدّل أرقام الجرد' },
  { key: 'shift_close', category: 'stocktake', label: 'إغلاق الشيفت', description: 'يقفل الشيفت ويسلّم العهدة' },
  { key: 'stocktake_approve', category: 'stocktake', label: 'اعتماد الجرد', description: 'يعتمد التسويات والفروقات' },
  // المبيعات
  { key: 'sales_create', category: 'sales', label: 'تسجيل المبيعات', description: 'يدخّل مبيعات الكافية' },
  { key: 'sales_view', category: 'sales', label: 'مشاهدة المبيعات', description: 'يشوف سجل المبيعات' },
  { key: 'sales_edit', category: 'sales', label: 'تعديل المبيعات', description: 'يعدّل أو يلغي بيعة' },
  { key: 'sales_reports_view', category: 'sales', label: 'مشاهدة تقارير المبيعات', description: 'يشوف تحليلات المبيعات' },
  // الهالك
  { key: 'waste_create', category: 'waste', label: 'تسجيل الهالك', description: 'يسجّل أي خامة هالكة' },
  { key: 'waste_view', category: 'waste', label: 'مشاهدة الهالك', description: 'يشوف سجل الهالك' },
  { key: 'waste_edit', category: 'waste', label: 'تعديل الهالك', description: 'يعدّل تسجيل هالك' },
  { key: 'waste_approve', category: 'waste', label: 'اعتماد الهالك', description: 'يراجع ويعتمد الهالك' },
  // الإدارة
  { key: 'shifts_view', category: 'admin', label: 'مشاهدة جدول الشيفتات', description: 'يشوف سجل الشيفتات' },
  { key: 'shifts_edit', category: 'admin', label: 'تعديل جدول الشيفتات', description: 'يفتح أو يعدّل الشيفتات' },
  { key: 'ops_log_view', category: 'admin', label: 'مشاهدة سجل العمليات', description: 'يشوف كل التسجيلات' },
  { key: 'reports_export', category: 'admin', label: 'تصدير التقارير', description: 'يصدّر Excel وPDF' },
  { key: 'excel_import', category: 'admin', label: 'استيراد Excel', description: 'يرفع ملفات Excel' },
  { key: 'ai_tools_use', category: 'admin', label: 'استخدام أدوات الذكاء الاصطناعي', description: 'يستخدم استيراد الـ AI واسأل بياناتك' },
];

export const OP_TYPE_LABELS: Record<SyncOpType, string> = {
  outlet_invoice: 'فاتورة منفذ',
  purchase: 'شراء من بره',
  transfer: 'تحويل مخزن',
  issue: 'صرف خامة',
  waste: 'تسجيل هالك',
  stocktake_morning: 'جرد صباحي',
  stocktake_evening: 'جرد مسائي',
  sale: 'تسجيل مبيعات',
  item_upsert: 'إضافة/تعديل صنف',
  item_delete: 'مسح صنف',
  recipe_upsert: 'تعديل وصفة',
  shift_open: 'فتح شيفت',
  shift_close: 'قفل شيفت',
};

export function createPermissions(defaultLevel: PermissionLevel): PermissionMap {
  const map = {} as PermissionMap;
  for (const def of PERMISSION_DEFINITIONS) {
    map[def.key] = defaultLevel;
  }
  return map;
}

export function buildAllAllowedPermissions(): PermissionMap {
  return createPermissions('allowed');
}

export function buildDefaultTemplates(nowIso = new Date().toISOString()): PermissionTemplate[] {
  const branchManager = createPermissions('allowed');
  branchManager.items_delete = 'denied';
  branchManager.stock_edit = 'view_only';
  branchManager.excel_import = 'denied';
  branchManager.ai_tools_use = 'allowed';

  const supervisor = createPermissions('view_only');
  supervisor.outlet_invoices_create = 'create';
  supervisor.transfers_create = 'create';
  supervisor.stocktake_morning = 'create';
  supervisor.stocktake_evening = 'create';
  supervisor.sales_create = 'create';
  supervisor.waste_create = 'create';
  supervisor.shifts_view = 'view_only';
  supervisor.ops_log_view = 'view_only';
  supervisor.items_add = 'denied';
  supervisor.items_edit = 'denied';
  supervisor.items_delete = 'denied';
  supervisor.stock_edit = 'denied';
  supervisor.purchases_create = 'denied';
  supervisor.dispatches_approve = 'denied';
  supervisor.stocktake_approve = 'denied';
  supervisor.waste_approve = 'denied';
  supervisor.reports_export = 'denied';
  supervisor.excel_import = 'denied';
  supervisor.ai_tools_use = 'denied';

  const cashier = createPermissions('denied');
  cashier.items_view = 'view_only';
  cashier.stock_view = 'view_only';
  cashier.sales_create = 'create';
  cashier.sales_view = 'view_only';
  cashier.waste_create = 'create';
  cashier.waste_view = 'view_only';
  cashier.shifts_view = 'view_only';

  const storekeeper = createPermissions('denied');
  storekeeper.items_view = 'view_only';
  storekeeper.items_add = 'create';
  storekeeper.items_edit = 'edit';
  storekeeper.stock_view = 'view_only';
  storekeeper.outlet_invoices_create = 'create';
  storekeeper.outlet_invoices_view = 'view_only';
  storekeeper.purchases_create = 'create';
  storekeeper.transfers_create = 'create';
  storekeeper.dispatches_approve = 'approve';
  storekeeper.stocktake_morning = 'create';
  storekeeper.stocktake_evening = 'create';
  storekeeper.stocktake_view = 'view_only';
  storekeeper.stocktake_approve = 'approve';
  storekeeper.waste_create = 'create';
  storekeeper.waste_view = 'view_only';
  storekeeper.ops_log_view = 'view_only';

  return [
    {
      templateId: 'tpl_branch_manager',
      name: 'مدير فرع',
      description: 'صلاحيات إدارة كاملة للفرع بدون حذف الأصناف أو إدارة الحسابات.',
      permissions: branchManager,
      isSystem: true,
      updatedByUid: 'system',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      templateId: 'tpl_supervisor',
      name: 'مشرف',
      description: 'يسجّل الجرد والمبيعات والهالك والفواتير بدون تعديل الأصناف أو الاعتماد.',
      permissions: supervisor,
      isSystem: true,
      updatedByUid: 'system',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      templateId: 'tpl_cashier',
      name: 'كاشير',
      description: 'يسجّل المبيعات والهالك ويشوف المخزون بس.',
      permissions: cashier,
      isSystem: true,
      updatedByUid: 'system',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      templateId: 'tpl_storekeeper',
      name: 'مسؤول مخزن',
      description: 'إدارة المخزون والمشتريات والتحويلات والجرد واعتماد الصرف.',
      permissions: storekeeper,
      isSystem: true,
      updatedByUid: 'system',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export function isSuperAdminAccount(account: ManagerAccount | null | undefined): boolean {
  return Boolean(account && account.role === 'super_admin' && account.status === 'verified');
}

export function isVerifiedEmailSuperAdmin(email?: string | null, emailVerified?: boolean): boolean {
  return Boolean(
    emailVerified && email && email.trim().toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase()
  );
}

export function hasPermission(
  account: ManagerAccount | null | undefined,
  key: PermissionKey,
  minLevel: PermissionLevel = 'view_only'
): boolean {
  if (!account) return false;
  if (account.role === 'super_admin') return true;
  if (account.status !== 'verified') return false;

  const actual = account.permissions[key] ?? 'denied';
  if (actual === 'denied') return false;
  if (actual === 'allowed') return true;

  const actualRank = PERMISSION_LEVEL_META[actual]?.rank ?? 0;
  const requiredRank = PERMISSION_LEVEL_META[minLevel]?.rank ?? 1;
  return actualRank >= requiredRank;
}

export function canPerformOpType(account: ManagerAccount | null | undefined, opType: SyncOpType): boolean {
  if (!account) return false;
  if (account.role === 'super_admin') return true;
  if (account.status !== 'verified') return false;

  switch (opType) {
    case 'outlet_invoice':
      return hasPermission(account, 'outlet_invoices_create', 'create');
    case 'purchase':
      return hasPermission(account, 'purchases_create', 'create');
    case 'transfer':
    case 'issue':
      return hasPermission(account, 'transfers_create', 'create');
    case 'waste':
      return hasPermission(account, 'waste_create', 'create');
    case 'stocktake_morning':
      return hasPermission(account, 'stocktake_morning', 'create');
    case 'stocktake_evening':
      return hasPermission(account, 'stocktake_evening', 'create');
    case 'sale':
      return hasPermission(account, 'sales_create', 'create');
    case 'item_upsert':
      return (
        hasPermission(account, 'items_add', 'create') ||
        hasPermission(account, 'items_edit', 'edit')
      );
    case 'item_delete':
      return hasPermission(account, 'items_delete', 'allowed');
    case 'recipe_upsert':
      return hasPermission(account, 'items_edit', 'edit');
    case 'shift_open':
      return hasPermission(account, 'shifts_edit', 'edit');
    case 'shift_close':
      return hasPermission(account, 'shift_close', 'create');
    default:
      return false;
  }
}

export function canAccessSection(
  account: ManagerAccount | null | undefined,
  section: AppSection | 'ask_data' | 'admin_panel'
): boolean {
  if (section === 'admin_panel') {
    return isSuperAdminAccount(account);
  }
  if (!account) return false;
  if (account.role === 'super_admin') return true;
  if (account.status !== 'verified') return false;

  switch (section) {
    case 'dashboard':
      return true;
    case 'inventory':
      return hasPermission(account, 'items_view', 'view_only') || hasPermission(account, 'stock_view', 'view_only');
    case 'outlet_invoices':
      return (
        hasPermission(account, 'outlet_invoices_view', 'view_only') ||
        hasPermission(account, 'outlet_invoices_create', 'create')
      );
    case 'movements':
      return (
        hasPermission(account, 'purchases_create', 'create') ||
        hasPermission(account, 'transfers_create', 'create') ||
        hasPermission(account, 'stock_view', 'view_only')
      );
    case 'recipes':
      return hasPermission(account, 'items_view', 'view_only') || hasPermission(account, 'items_edit', 'edit');
    case 'sales':
      return hasPermission(account, 'sales_view', 'view_only') || hasPermission(account, 'sales_create', 'create');
    case 'stocktake':
      return (
        hasPermission(account, 'stocktake_view', 'view_only') ||
        hasPermission(account, 'stocktake_morning', 'create') ||
        hasPermission(account, 'stocktake_evening', 'create')
      );
    case 'shifts':
      return hasPermission(account, 'shifts_view', 'view_only') || hasPermission(account, 'shifts_edit', 'edit');
    case 'alerts_po':
      return hasPermission(account, 'stock_view', 'view_only') || hasPermission(account, 'purchases_create', 'create');
    case 'operations_log':
      return hasPermission(account, 'ops_log_view', 'view_only');
    case 'reports':
      return (
        hasPermission(account, 'sales_reports_view', 'view_only') ||
        hasPermission(account, 'reports_export', 'view_only')
      );
    case 'ai_import':
      return hasPermission(account, 'ai_tools_use', 'create') || hasPermission(account, 'excel_import', 'create');
    case 'ask_data':
      return hasPermission(account, 'ai_tools_use', 'view_only');
    case 'backup':
      return hasPermission(account, 'reports_export', 'view_only');
    default:
      return false;
  }
}

export function dedupeByIdempotencyKey<T extends { idempotencyKey: string }>(ops: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const op of ops) {
    if (!op.idempotencyKey || seen.has(op.idempotencyKey)) continue;
    seen.add(op.idempotencyKey);
    out.push(op);
  }
  return out;
}

/**
 * Detects potential conflicts when two different users/devices submit competing
 * operations against the same entity (e.g., same item/invoice/stocktake) within
 * a 30-minute window or with conflicting revisions.
 */
export function detectOperationConflict(
  incomingOp: Pick<QueuedSyncOperation, 'opId' | 'opType' | 'itemName' | 'actorUid' | 'deviceId' | 'occurredAt' | 'payload'>,
  existingOps: Array<Pick<CloudSyncOperation, 'opId' | 'opType' | 'itemName' | 'actorUid' | 'actorName' | 'deviceId' | 'occurredAt' | 'payload'>>
): { isConflict: boolean; reason?: string } {
  const targetId = typeof incomingOp.payload.targetEntityId === 'string'
    ? incomingOp.payload.targetEntityId
    : typeof incomingOp.payload.itemId === 'string'
      ? incomingOp.payload.itemId
      : '';
  const incomingTime = Date.parse(incomingOp.occurredAt || '') || Date.now();
  const WINDOW_MS = 30 * 60 * 1000;

  for (const ex of existingOps) {
    if (ex.opId === incomingOp.opId) continue;
    if (ex.actorUid === incomingOp.actorUid && ex.deviceId === incomingOp.deviceId) continue;

    const exTargetId = typeof ex.payload?.targetEntityId === 'string'
      ? ex.payload.targetEntityId
      : typeof ex.payload?.itemId === 'string'
        ? ex.payload.itemId
        : '';

    const sameTarget = Boolean(
      (targetId && exTargetId && targetId === exTargetId) ||
      (incomingOp.itemName && ex.itemName && incomingOp.itemName === ex.itemName)
    );
    if (!sameTarget) continue;

    const sameClass =
      ex.opType === incomingOp.opType ||
      (ex.opType.startsWith('stocktake_') && incomingOp.opType.startsWith('stocktake_')) ||
      (ex.opType === 'item_upsert' && incomingOp.opType === 'item_delete') ||
      (ex.opType === 'item_delete' && incomingOp.opType === 'item_upsert');

    if (!sameClass) continue;

    const exTime = Date.parse(ex.occurredAt || '') || 0;
    if (Math.abs(incomingTime - exTime) <= WINDOW_MS) {
      return {
        isConflict: true,
        reason: `تعارض محتمل مع عملية أخرى من ${ex.actorName} على نفس الصنف/الكيان (${incomingOp.itemName || targetId}) خلال نفس الفترة.`,
      };
    }
  }
  return { isConflict: false };
}

/**
 * Applies a synced manager operation idempotently into the real AppState
 * so it appears inside Outlet Invoices, Movements, Sales, Inventory, etc.
 */
export function applyIncomingOperationToState(
  state: AppState,
  op: Pick<CloudSyncOperation, 'opId' | 'idempotencyKey' | 'opType' | 'actorName' | 'payload' | 'occurredAt'>
): { nextState: AppState; applied: boolean } {
  // Idempotency guard against audit log markers
  const marker = `sync:${op.idempotencyKey}`;
  if (state.auditLog.some((a) => a.entityId === marker)) {
    return { nextState: state, applied: false };
  }

  let next = state;
  const p = op.payload || {};

  try {
    if (op.opType === 'outlet_invoice' && Array.isArray(p.lines) && p.lines.length > 0) {
      next = recordOutletInvoice(state, {
        invoiceNumber: String(p.invoiceNumber || op.opId.slice(0, 8)),
        outletName: String(p.outletName || 'المنفذ'),
        lines: (p.lines as Array<{ itemId: string; quantity: number; unit: UnitCode; unitCost?: number }>).map(
          (l) => ({
            itemId: String(l.itemId),
            quantity: Number(l.quantity) || 0,
            unit: l.unit,
            unitCost: Number(l.unitCost) || 0,
          })
        ),
        employee: op.actorName,
        notes: String(p.notes || 'مستلمة تلقائيًا من جهاز المدير'),
      });
    } else if (op.opType === 'purchase' || op.opType === 'transfer' || op.opType === 'issue') {
      const itemId = String(p.itemId || '');
      const qty = Number(p.inputQuantity ?? p.quantity ?? 0);
      const unit = String(p.inputUnit || p.unit || 'g') as UnitCode;
      if (itemId && qty > 0 && state.items.some((i) => i.id === itemId)) {
        next = recordMovement(state, {
          type: op.opType,
          itemId,
          inputQuantity: qty,
          inputUnit: unit,
          fromWarehouse: p.fromWarehouse as WarehouseId | undefined,
          toWarehouse: p.toWarehouse as WarehouseId | undefined,
          totalPurchaseCost: p.totalPurchaseCost !== undefined ? Number(p.totalPurchaseCost) : undefined,
          supplier: typeof p.supplier === 'string' ? p.supplier : undefined,
          employee: op.actorName,
          reason: String(p.reason || 'مستلمة تلقائيًا من مزامنة المدير'),
        });
      } else {
        return { nextState: state, applied: false };
      }
    } else if (op.opType === 'waste') {
      const itemId = String(p.itemId || '');
      const qty = Number(p.quantity ?? p.inputQuantity ?? 0);
      const unit = String(p.unit || p.inputUnit || 'g') as UnitCode;
      if (itemId && qty > 0 && state.items.some((i) => i.id === itemId)) {
        next = recordDailyWaste(state, {
          wasteId: op.idempotencyKey,
          itemId,
          quantity: qty,
          unit,
          warehouseId: (p.warehouseId as WarehouseId) || 'cafe',
          reason: String(p.reason || 'هالك مرسل من جهاز المدير'),
          employee: op.actorName,
        });
      } else {
        return { nextState: state, applied: false };
      }
    } else if (op.opType === 'sale') {
      const productId = String(p.productId || '');
      const qty = Number(p.quantitySold ?? p.quantity ?? 0);
      if (productId && qty > 0 && state.recipes.some((r) => r.id === productId)) {
        next = recordSale(state, {
          productId,
          quantitySold: qty,
          warehouseId: (p.warehouseId as WarehouseId) || 'cafe',
          employee: op.actorName,
          notes: String(p.notes || 'بيعة مرسلة من جهاز المدير'),
        });
      } else {
        return { nextState: state, applied: false };
      }
    } else if (op.opType === 'item_upsert') {
      if (typeof p.name === 'string' && p.name.trim()) {
        next = upsertInventoryItem(
          state,
          {
            id: typeof p.id === 'string' ? p.id : undefined,
            name: p.name.trim(),
            category: (p.category as 'coffee') || 'other',
            unit: (p.unit as UnitCode) || 'g',
            minStock: Number(p.minStock) || 0,
            avgCost: Number(p.avgCost) || 0,
            supplier: String(p.supplier || ''),
            isEssential: Boolean(p.isEssential),
            notes: typeof p.notes === 'string' ? p.notes : '',
          },
          op.actorName
        );
      } else {
        return { nextState: state, applied: false };
      }
    } else if (op.opType === 'item_delete') {
      const itemId = String(p.itemId || '');
      if (itemId && state.items.some((i) => i.id === itemId)) {
        next = deleteInventoryItem(state, itemId, op.actorName);
      } else {
        return { nextState: state, applied: false };
      }
    } else {
      return { nextState: state, applied: false };
    }
  } catch {
    return { nextState: state, applied: false };
  }

  // Record idempotency marker in local auditLog so we never apply twice
  const nowIso = new Date().toISOString();
  next = {
    ...next,
    lastSavedAt: nowIso,
    auditLog: [
      {
        id: `aud_sync_${op.opId}`,
        action: 'update',
        entityType: 'cloud_sync',
        entityId: marker,
        summary: `استلام ومزامنة عملية (${OP_TYPE_LABELS[op.opType]}) من ${op.actorName}`,
        employee: op.actorName,
        createdAt: nowIso,
      },
      ...next.auditLog,
    ],
  };

  return { nextState: next, applied: true };
}
