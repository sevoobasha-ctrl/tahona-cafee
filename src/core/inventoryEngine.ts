import {
  APP_STATE_VERSION,
  MOVEMENT_TYPE_META,
  SHIFT_TYPE_LABEL,
  WAREHOUSE_IDS,
  WAREHOUSE_MAP,
} from './constants';
import type {
  AppState,
  AuditAction,
  AuditEntry,
  ConsumptionBreakdownLine,
  EditHistoryRecord,
  HandoverDiscrepancy,
  InventoryItem,
  ItemCategory,
  Movement,
  MovementType,
  OutletInvoice,
  OutletInvoiceLine,
  PurchaseOrderDraft,
  PurchaseOrderLine,
  RecipeIngredient,
  RecipeProduct,
  ReportPeriod,
  SaleEntry,
  ShiftRecord,
  ShiftType,
  SmartAlert,
  StocktakeEntry,
  StocktakeSession,
  UnitCode,
  VarianceStatus,
  WarehouseId,
} from './types';
import { convertUnit, createId, formatQty, roundMoney, roundQty } from './units';

export const QTY_EPSILON = 0.001;

export function createEmptyBalances(): Record<WarehouseId, number> {
  return { main: 0, cafe: 0, bar: 0, kitchen: 0 };
}

export function getTotalItemBalance(item: InventoryItem): number {
  return roundQty(
    WAREHOUSE_IDS.reduce((sum, wId) => sum + (Number(item.balances[wId]) || 0), 0)
  );
}

export function getItemTotalValue(item: InventoryItem): number {
  return roundMoney(getTotalItemBalance(item) * (Number(item.avgCost) || 0));
}

export function getActiveShift(state: AppState): ShiftRecord | null {
  return state.shifts.find((s) => s.status === 'open') ?? null;
}

export function getLastClosedShift(state: AppState): ShiftRecord | null {
  return state.shifts.find((s) => s.status === 'closed') ?? null;
}

export function createInitialEmptyState(): AppState {
  return {
    version: APP_STATE_VERSION,
    lastSavedAt: new Date().toISOString(),
    settings: {
      cafeName: 'جرد الكافية',
      currency: 'ج.م',
      defaultEmployee: 'المدير المسؤول',
      userRole: 'manager',
      varianceReviewThresholdPercent: 5,
      isTrainingMode: false,
    },
    items: [],
    movements: [],
    recipes: [],
    sales: [],
    stocktakes: [],
    shifts: [],
    outletInvoices: [],
    purchaseOrders: [],
    alerts: [],
    suppliers: [],
    aiImportHistory: [],
    auditLog: [],
  };
}

export function appendAudit(
  state: AppState,
  action: AuditAction,
  entityType: string,
  summary: string,
  employee: string,
  entityId?: string,
  details?: string,
  now = new Date().toISOString(),
  extra?: { itemId?: string; itemName?: string; shiftId?: string }
): AuditEntry[] {
  const activeShift = getActiveShift(state);
  const entry: AuditEntry = {
    id: createId('aud'),
    action,
    entityType,
    entityId,
    itemId: extra?.itemId,
    itemName: extra?.itemName,
    shiftId: extra?.shiftId ?? activeShift?.id,
    summary,
    details,
    employee: employee.trim() || state.settings.defaultEmployee || 'غير محدد',
    createdAt: now,
  };
  return [entry, ...state.auditLog].slice(0, 2000);
}

/**
 * Automatically monitors every item's minStock and refreshes Smart Alerts.
 * Preserves acknowledged flag and poDraftId when an alert remains active.
 */
export function syncSmartAlerts(state: AppState, now = new Date().toISOString()): AppState {
  const prevByItemId = new Map<string, SmartAlert>();
  for (const a of state.alerts || []) {
    prevByItemId.set(a.itemId, a);
  }

  const nextAlerts: SmartAlert[] = [];
  for (const item of state.items) {
    if (!(item.minStock > 0)) continue;
    const total = getTotalItemBalance(item);
    if (total <= item.minStock + QTY_EPSILON) {
      const existing = prevByItemId.get(item.id);
      const severity: 'critical' | 'low' = total <= QTY_EPSILON ? 'critical' : 'low';
      const message =
        severity === 'critical'
          ? `نفد رصيد "${item.name}" بالكامل (الحد الأدنى: ${formatQty(item.minStock, item.unit)}).`
          : `انخفض رصيد "${item.name}" إلى ${formatQty(total, item.unit)} (الحد الأدنى: ${formatQty(item.minStock, item.unit)}).`;

      nextAlerts.push({
        id: existing ? existing.id : createId('alt'),
        itemId: item.id,
        itemName: item.name,
        supplier: item.supplier || 'مورد غير محدد',
        currentBalance: total,
        minStock: item.minStock,
        unit: item.unit,
        severity,
        message,
        acknowledged: existing && existing.severity === severity ? existing.acknowledged : false,
        poDraftId: existing?.poDraftId,
        createdAt: existing ? existing.createdAt : now,
      });
    }
  }

  return {
    ...state,
    alerts: nextAlerts,
  };
}

export function acknowledgeAlert(state: AppState, alertId: string): AppState {
  return {
    ...state,
    alerts: state.alerts.map((a) => (a.id === alertId ? { ...a, acknowledged: true } : a)),
  };
}

export function snapshotBalances(
  items: InventoryItem[]
): Record<string, Record<WarehouseId, number>> {
  const snap: Record<string, Record<WarehouseId, number>> = {};
  for (const item of items) {
    snap[item.id] = {
      main: roundQty(item.balances.main || 0),
      cafe: roundQty(item.balances.cafe || 0),
      bar: roundQty(item.balances.bar || 0),
      kitchen: roundQty(item.balances.kitchen || 0),
    };
  }
  return snap;
}

export interface UpsertItemInput {
  id?: string;
  name: string;
  category: ItemCategory;
  unit: UnitCode;
  minStock: number;
  avgCost: number;
  supplier: string;
  isEssential: boolean;
  notes?: string;
  initialBalances?: Partial<Record<WarehouseId, number>>;
}

export function upsertInventoryItem(
  state: AppState,
  input: UpsertItemInput,
  employee: string,
  now = new Date().toISOString()
): AppState {
  const cleanName = input.name.trim();
  if (!cleanName) throw new Error('اسم الصنف مطلوب.');
  if (input.minStock < 0) throw new Error('الحد الأدنى للمخزون لا يمكن أن يكون سالبًا.');
  if (input.avgCost < 0) throw new Error('متوسط سعر الشراء لا يمكن أن يكون سالبًا.');

  const duplicate = state.items.find(
    (it) => it.name.trim().toLowerCase() === cleanName.toLowerCase() && it.id !== input.id
  );
  if (duplicate) throw new Error(`يوجد صنف مسجل بالفعل بنفس الاسم: "${cleanName}".`);

  if (input.id) {
    const existing = state.items.find((it) => it.id === input.id);
    if (!existing) throw new Error('الصنف المطلوب تعديله غير موجود.');

    const updatedItem: InventoryItem = {
      ...existing,
      name: cleanName,
      category: input.category,
      unit: existing.unit,
      minStock: roundQty(input.minStock),
      avgCost: roundMoney(input.avgCost),
      supplier: input.supplier.trim(),
      isEssential: Boolean(input.isEssential),
      notes: input.notes?.trim() || '',
      updatedAt: now,
    };

    return syncSmartAlerts(
      {
        ...state,
        lastSavedAt: now,
        items: state.items.map((it) => (it.id === input.id ? updatedItem : it)),
        auditLog: appendAudit(
          state,
          'update',
          'inventory_item',
          `تعديل بيانات الصنف: ${cleanName}`,
          employee,
          updatedItem.id,
          `الحد الأدنى: ${updatedItem.minStock} · متوسط التكلفة: ${updatedItem.avgCost}`,
          now,
          { itemId: updatedItem.id, itemName: cleanName }
        ),
      },
      now
    );
  }

  const balances = createEmptyBalances();
  for (const wId of WAREHOUSE_IDS) {
    const val = roundQty(Number(input.initialBalances?.[wId]) || 0);
    if (val < 0) throw new Error('الرصيد الافتتاحي لا يمكن أن يكون سالبًا.');
    balances[wId] = val;
  }

  const newItem: InventoryItem = {
    id: createId('itm'),
    name: cleanName,
    category: input.category,
    unit: input.unit,
    balances,
    minStock: roundQty(input.minStock),
    avgCost: roundMoney(input.avgCost),
    supplier: input.supplier.trim(),
    isEssential: Boolean(input.isEssential),
    notes: input.notes?.trim() || '',
    createdAt: now,
    updatedAt: now,
  };

  const totalOpening = getTotalItemBalance(newItem);
  const shifts = state.shifts.map((sh) => {
    if (sh.status === 'open') {
      return {
        ...sh,
        openingBalances: {
          ...sh.openingBalances,
          [newItem.id]: { ...balances },
        },
      };
    }
    return sh;
  });

  return syncSmartAlerts(
    {
      ...state,
      lastSavedAt: now,
      items: [newItem, ...state.items],
      shifts,
      auditLog: appendAudit(
        state,
        'create',
        'inventory_item',
        `إضافة صنف جديد: ${cleanName}`,
        employee,
        newItem.id,
        totalOpening > 0 ? `رصيد افتتاحي إجمالي: ${totalOpening} ${newItem.unit}` : 'بدون رصيد افتتاحي',
        now,
        { itemId: newItem.id, itemName: cleanName }
      ),
    },
    now
  );
}

export function deleteInventoryItem(
  state: AppState,
  itemId: string,
  employee: string,
  now = new Date().toISOString()
): AppState {
  const existing = state.items.find((it) => it.id === itemId);
  if (!existing) throw new Error('الصنف غير موجود.');

  const usedInRecipes = state.recipes.filter((r) =>
    r.ingredients.some((ing) => ing.itemId === itemId)
  );
  if (usedInRecipes.length > 0) {
    const names = usedInRecipes.map((r) => r.name).join('، ');
    throw new Error(`لا يمكن حذف الصنف لأنه مستخدم في الوصفات التالية: ${names}.`);
  }

  return syncSmartAlerts(
    {
      ...state,
      lastSavedAt: now,
      items: state.items.filter((it) => it.id !== itemId),
      auditLog: appendAudit(
        state,
        'delete',
        'inventory_item',
        `حذف الصنف: ${existing.name}`,
        employee,
        existing.id,
        `آخر رصيد إجمالي قبل الحذف: ${getTotalItemBalance(existing)} ${existing.unit}`,
        now,
        { itemId: existing.id, itemName: existing.name }
      ),
    },
    now
  );
}

export interface RecordMovementInput {
  type: Exclude<MovementType, 'consumption' | 'adjustment'>;
  itemId: string;
  inputQuantity: number;
  inputUnit: UnitCode;
  fromWarehouse?: WarehouseId;
  toWarehouse?: WarehouseId;
  totalPurchaseCost?: number;
  unitPurchasePrice?: number;
  supplier?: string;
  employee: string;
  reason?: string;
  sourceWasteId?: string;
  sourceInvoiceId?: string;
  sourcePurchaseOrderId?: string;
  createdAt?: string;
}

export function recordMovement(
  state: AppState,
  input: RecordMovementInput,
  now = input.createdAt || new Date().toISOString()
): AppState {
  const item = state.items.find((it) => it.id === input.itemId);
  if (!item) throw new Error('الصنف المحدد غير موجود.');
  if (!Number.isFinite(input.inputQuantity) || input.inputQuantity <= 0) {
    throw new Error('يجب إدخال كمية أكبر من الصفر.');
  }

  // Strict idempotency for daily waste
  if (
    input.type === 'waste' &&
    input.sourceWasteId &&
    state.movements.some((m) => m.sourceWasteId === input.sourceWasteId)
  ) {
    throw new Error('تم خصم عملية الهالك هذه مسبقًا — لا يمكن تكرار الخصم مرتين.');
  }

  const baseQty = convertUnit(input.inputQuantity, input.inputUnit, item.unit);
  if (baseQty <= 0) throw new Error('الكمية المحولة غير صالحة.');

  const cleanEmployee = input.employee.trim() || state.settings.defaultEmployee || 'غير محدد';
  const activeShift = getActiveShift(state);
  const nextBalances: Record<WarehouseId, number> = { ...item.balances };
  let nextAvgCost = item.avgCost;
  let nextSupplier = item.supplier;
  let movementUnitCost = item.avgCost;
  let totalValue = roundMoney(baseQty * item.avgCost);

  if (input.type === 'purchase' || input.type === 'outlet_invoice') {
    const targetWh: WarehouseId =
      input.type === 'outlet_invoice'
        ? 'cafe'
        : input.toWarehouse || 'main';
    const batchCost =
      input.totalPurchaseCost !== undefined && input.totalPurchaseCost > 0
        ? roundMoney(input.totalPurchaseCost)
        : input.unitPurchasePrice !== undefined && input.unitPurchasePrice >= 0
          ? roundMoney(input.unitPurchasePrice * input.inputQuantity)
          : roundMoney(baseQty * item.avgCost);

    if (batchCost < 0) throw new Error('التكلفة لا يمكن أن تكون سالبة.');

    const currentTotalQty = Math.max(0, getTotalItemBalance(item));
    const currentTotalVal = currentTotalQty * (item.avgCost || 0);
    movementUnitCost = baseQty > 0 ? batchCost / baseQty : item.avgCost;
    totalValue = batchCost;

    if (currentTotalQty + baseQty > 0 && batchCost > 0) {
      nextAvgCost = roundMoney((currentTotalVal + batchCost) / (currentTotalQty + baseQty));
    } else if (batchCost > 0 && currentTotalQty === 0) {
      nextAvgCost = roundMoney(movementUnitCost);
    }

    nextBalances[targetWh] = roundQty((nextBalances[targetWh] || 0) + baseQty);
    if (input.supplier?.trim()) {
      nextSupplier = input.supplier.trim();
    }
    input = { ...input, toWarehouse: targetWh };
  } else if (input.type === 'return_in') {
    if (!input.toWarehouse) throw new Error('يرجى تحديد المخزن المستلم للمرتجع.');
    nextBalances[input.toWarehouse] = roundQty((nextBalances[input.toWarehouse] || 0) + baseQty);
  } else if (input.type === 'issue' || input.type === 'return_out' || input.type === 'waste') {
    const sourceWh: WarehouseId = input.fromWarehouse || 'cafe';
    const available = roundQty(nextBalances[sourceWh] || 0);
    if (baseQty > available + QTY_EPSILON) {
      throw new Error(
        `الرصيد غير كافٍ في ${WAREHOUSE_MAP[sourceWh].name}. المتاح: ${available} ${item.unit}، المطلوب: ${baseQty} ${item.unit}.`
      );
    }
    nextBalances[sourceWh] = Math.max(0, roundQty(available - baseQty));
    input = { ...input, fromWarehouse: sourceWh };
  } else if (input.type === 'transfer') {
    if (!input.fromWarehouse || !input.toWarehouse) {
      throw new Error('يرجى تحديد المخزن المصدر والمخزن المستلم للتحويل.');
    }
    if (input.fromWarehouse === input.toWarehouse) {
      throw new Error('لا يمكن التحويل من المخزن إلى نفس المخزن.');
    }
    const available = roundQty(nextBalances[input.fromWarehouse] || 0);
    if (baseQty > available + QTY_EPSILON) {
      throw new Error(
        `الرصيد غير كافٍ للتحويل من ${WAREHOUSE_MAP[input.fromWarehouse].name}. المتاح: ${available} ${item.unit}، المطلوب: ${baseQty} ${item.unit}.`
      );
    }
    nextBalances[input.fromWarehouse] = Math.max(0, roundQty(available - baseQty));
    nextBalances[input.toWarehouse] = roundQty((nextBalances[input.toWarehouse] || 0) + baseQty);
  }

  const movement: Movement = {
    id: createId('mov'),
    type: input.type,
    itemId: item.id,
    itemName: item.name,
    quantity: baseQty,
    inputQuantity: roundQty(input.inputQuantity),
    inputUnit: input.inputUnit,
    fromWarehouse: input.fromWarehouse,
    toWarehouse: input.toWarehouse,
    unitCost: roundQty(movementUnitCost),
    totalValue,
    supplier:
      input.supplier?.trim() ||
      (input.type === 'purchase' || input.type === 'outlet_invoice' ? nextSupplier : undefined),
    employee: cleanEmployee,
    reason: input.reason?.trim() || '',
    shiftId: activeShift?.id,
    sourceWasteId: input.type === 'waste' ? input.sourceWasteId || createId('wst') : undefined,
    sourceInvoiceId: input.sourceInvoiceId,
    sourcePurchaseOrderId: input.sourcePurchaseOrderId,
    createdAt: now,
  };

  const updatedItem: InventoryItem = {
    ...item,
    balances: nextBalances,
    avgCost: nextAvgCost,
    supplier: nextSupplier,
    updatedAt: now,
  };

  const routeDesc =
    input.type === 'transfer' && input.fromWarehouse && input.toWarehouse
      ? `من ${WAREHOUSE_MAP[input.fromWarehouse].name} إلى ${WAREHOUSE_MAP[input.toWarehouse].name}`
      : input.toWarehouse
        ? `إلى ${WAREHOUSE_MAP[input.toWarehouse].name}`
        : input.fromWarehouse
          ? `من ${WAREHOUSE_MAP[input.fromWarehouse].name}`
          : '';

  const auditAction: AuditAction =
    input.type === 'waste'
      ? 'waste'
      : input.type === 'outlet_invoice'
        ? 'outlet_invoice'
        : 'movement';

  return syncSmartAlerts(
    {
      ...state,
      lastSavedAt: now,
      items: state.items.map((it) => (it.id === item.id ? updatedItem : it)),
      movements: [movement, ...state.movements],
      auditLog: appendAudit(
        state,
        auditAction,
        input.type === 'waste' ? 'waste' : 'movement',
        `${MOVEMENT_TYPE_META[input.type].label}: ${item.name} (${input.inputQuantity} ${input.inputUnit})`,
        cleanEmployee,
        movement.id,
        [routeDesc, input.reason?.trim()].filter(Boolean).join(' · '),
        now,
        { itemId: item.id, itemName: item.name, shiftId: activeShift?.id }
      ),
    },
    now
  );
}

/**
 * Convenience idempotent daily waste logger.
 */
export function recordDailyWaste(
  state: AppState,
  input: {
    wasteId?: string;
    itemId: string;
    quantity: number;
    unit: UnitCode;
    warehouseId?: WarehouseId;
    reason: string;
    employee: string;
    createdAt?: string;
  }
): AppState {
  if (!input.reason.trim()) throw new Error('يرجى تحديد سبب الهالك.');
  return recordMovement(
    state,
    {
      type: 'waste',
      itemId: input.itemId,
      inputQuantity: input.quantity,
      inputUnit: input.unit,
      fromWarehouse: input.warehouseId || 'cafe',
      reason: input.reason.trim(),
      employee: input.employee,
      sourceWasteId: input.wasteId || createId('wst'),
      createdAt: input.createdAt,
    },
    input.createdAt || new Date().toISOString()
  );
}

/* ============================================================
 *  OUTLET INVOICES (فواتير المنفذ) → auto-adds to `cafe` stock
 * ============================================================ */

export interface OutletInvoiceLineInput {
  itemId: string;
  quantity: number;
  unit: UnitCode;
  unitCost: number;
}

export interface CreateOutletInvoiceInput {
  invoiceNumber: string;
  outletName: string;
  lines: OutletInvoiceLineInput[];
  employee: string;
  notes?: string;
  createdAt?: string;
}

export function recordOutletInvoice(
  state: AppState,
  input: CreateOutletInvoiceInput,
  now = input.createdAt || new Date().toISOString()
): AppState {
  const cleanNum = input.invoiceNumber.trim();
  if (!cleanNum) throw new Error('رقم فاتورة المنفذ مطلوب.');
  if (input.lines.length === 0) throw new Error('أضف صنفًا واحدًا على الأقل في فاتورة المنفذ.');

  const cleanEmployee = input.employee.trim() || state.settings.defaultEmployee || 'غير محدد';
  const activeShift = getActiveShift(state);
  const invoiceId = createId('inv');

  let workingState = state;
  const builtLines: OutletInvoiceLine[] = [];
  let totalValue = 0;

  for (const rawLine of input.lines) {
    const item = workingState.items.find((it) => it.id === rawLine.itemId);
    if (!item) throw new Error('أحد أصناف الفاتورة غير موجود.');
    if (!Number.isFinite(rawLine.quantity) || rawLine.quantity <= 0) {
      throw new Error(`كمية الصنف "${item.name}" يجب أن تكون أكبر من الصفر.`);
    }
    const baseQty = convertUnit(rawLine.quantity, rawLine.unit, item.unit);
    const unitCost = Math.max(0, roundMoney(rawLine.unitCost || 0));
    const lineTotal = unitCost > 0 ? roundMoney(rawLine.quantity * unitCost) : roundMoney(baseQty * item.avgCost);
    totalValue = roundMoney(totalValue + lineTotal);

    builtLines.push({
      itemId: item.id,
      itemName: item.name,
      quantity: roundQty(rawLine.quantity),
      unit: rawLine.unit,
      baseQuantity: baseQty,
      baseUnit: item.unit,
      unitCost,
      lineTotal,
    });

    workingState = recordMovement(
      workingState,
      {
        type: 'outlet_invoice',
        itemId: item.id,
        inputQuantity: rawLine.quantity,
        inputUnit: rawLine.unit,
        toWarehouse: 'cafe',
        totalPurchaseCost: lineTotal,
        supplier: input.outletName.trim() || 'المنفذ',
        employee: cleanEmployee,
        reason: `فاتورة منفذ رقم ${cleanNum}`,
        sourceInvoiceId: invoiceId,
        createdAt: now,
      },
      now
    );
  }

  const invoice: OutletInvoice = {
    id: invoiceId,
    invoiceNumber: cleanNum,
    outletName: input.outletName.trim() || 'المنفذ الرئيسي',
    lines: builtLines,
    totalValue,
    employee: cleanEmployee,
    shiftId: activeShift?.id,
    notes: input.notes?.trim() || '',
    createdAt: now,
    updatedAt: now,
    editHistory: [],
  };

  return syncSmartAlerts(
    {
      ...workingState,
      lastSavedAt: now,
      outletInvoices: [invoice, ...(workingState.outletInvoices || [])],
      auditLog: appendAudit(
        workingState,
        'outlet_invoice',
        'outlet_invoice',
        `تسجيل فاتورة منفذ رقم ${cleanNum} (${builtLines.length} أصناف)`,
        cleanEmployee,
        invoiceId,
        `أضيفت تلقائيًا إلى مخزون الكافيه · الإجمالي: ${totalValue}`,
        now,
        { shiftId: activeShift?.id }
      ),
    },
    now
  );
}

/**
 * Edits an existing Outlet Invoice (requires manager permission),
 * recalculating exact balance deltas on `cafe` and preserving full edit history.
 */
export function updateOutletInvoice(
  state: AppState,
  input: {
    invoiceId: string;
    invoiceNumber: string;
    outletName: string;
    lines: OutletInvoiceLineInput[];
    employee: string;
    notes?: string;
    editReason: string;
  },
  now = new Date().toISOString()
): AppState {
  if (state.settings.userRole !== 'manager') {
    throw new Error('تعديل فواتير المنفذ يتطلب صلاحية المدير المسؤول.');
  }
  const existing = (state.outletInvoices || []).find((inv) => inv.id === input.invoiceId);
  if (!existing) throw new Error('فاتورة المنفذ غير موجودة.');
  if (input.lines.length === 0) throw new Error('يجب أن تحتوي الفاتورة على صنف واحد على الأقل.');

  const cleanEmployee = input.employee.trim() || state.settings.defaultEmployee || 'المدير المسؤول';
  const itemsById = new Map(state.items.map((it) => [it.id, { ...it, balances: { ...it.balances } }]));
  const adjustmentMovements: Movement[] = [];

  // Map previous base quantities per item
  const oldQtyByItem = new Map<string, number>();
  for (const l of existing.lines) {
    oldQtyByItem.set(l.itemId, roundQty((oldQtyByItem.get(l.itemId) || 0) + l.baseQuantity));
  }

  const nextLines: OutletInvoiceLine[] = [];
  const newQtyByItem = new Map<string, number>();
  let totalValue = 0;

  for (const raw of input.lines) {
    const item = itemsById.get(raw.itemId);
    if (!item) throw new Error('أحد الأصناف غير موجود.');
    if (!Number.isFinite(raw.quantity) || raw.quantity <= 0) {
      throw new Error(`كمية الصنف "${item.name}" يجب أن تكون أكبر من الصفر.`);
    }
    const baseQty = convertUnit(raw.quantity, raw.unit, item.unit);
    const unitCost = Math.max(0, roundMoney(raw.unitCost || 0));
    const lineTotal = unitCost > 0 ? roundMoney(raw.quantity * unitCost) : roundMoney(baseQty * item.avgCost);
    totalValue = roundMoney(totalValue + lineTotal);

    nextLines.push({
      itemId: item.id,
      itemName: item.name,
      quantity: roundQty(raw.quantity),
      unit: raw.unit,
      baseQuantity: baseQty,
      baseUnit: item.unit,
      unitCost,
      lineTotal,
    });
    newQtyByItem.set(item.id, roundQty((newQtyByItem.get(item.id) || 0) + baseQty));
  }

  const allItemIds = new Set([...oldQtyByItem.keys(), ...newQtyByItem.keys()]);
  for (const itemId of allItemIds) {
    const item = itemsById.get(itemId);
    if (!item) continue;
    const oldQty = oldQtyByItem.get(itemId) || 0;
    const newQty = newQtyByItem.get(itemId) || 0;
    const delta = roundQty(newQty - oldQty);
    if (Math.abs(delta) <= QTY_EPSILON) continue;

    const currentCafe = roundQty(item.balances.cafe || 0);
    if (currentCafe + delta < -QTY_EPSILON) {
      throw new Error(
        `لا يمكن تقليل فاتورة "${item.name}" بهذا المقدار لأن جزءًا من الكمية تم استهلاكه بالفعل. المتاح في الكافيه: ${currentCafe} ${item.unit}.`
      );
    }
    item.balances.cafe = Math.max(0, roundQty(currentCafe + delta));
    item.updatedAt = now;

    adjustmentMovements.push({
      id: createId('mov'),
      type: 'adjustment',
      itemId: item.id,
      itemName: item.name,
      quantity: Math.abs(delta),
      signedDelta: delta,
      inputQuantity: Math.abs(delta),
      inputUnit: item.unit,
      toWarehouse: delta > 0 ? 'cafe' : undefined,
      fromWarehouse: delta < 0 ? 'cafe' : undefined,
      unitCost: item.avgCost,
      totalValue: roundMoney(Math.abs(delta) * item.avgCost),
      employee: cleanEmployee,
      reason: `تعديل فاتورة منفذ رقم ${input.invoiceNumber}: ${input.editReason || 'تصحيح بيانات'}`,
      sourceInvoiceId: existing.id,
      shiftId: existing.shiftId,
      createdAt: now,
    });
  }

  const historyEntry: EditHistoryRecord = {
    id: createId('edh'),
    editedAt: now,
    employee: cleanEmployee,
    summary: input.editReason.trim() || `تعديل الفاتورة (الإجمالي: ${existing.totalValue} ← ${totalValue})`,
  };

  const updatedInvoice: OutletInvoice = {
    ...existing,
    invoiceNumber: input.invoiceNumber.trim() || existing.invoiceNumber,
    outletName: input.outletName.trim() || existing.outletName,
    lines: nextLines,
    totalValue,
    notes: input.notes?.trim() || '',
    updatedAt: now,
    editHistory: [historyEntry, ...(existing.editHistory || [])],
  };

  return syncSmartAlerts(
    {
      ...state,
      lastSavedAt: now,
      items: state.items.map((it) => itemsById.get(it.id) || it),
      movements: [...adjustmentMovements, ...state.movements],
      outletInvoices: state.outletInvoices.map((inv) =>
        inv.id === existing.id ? updatedInvoice : inv
      ),
      auditLog: appendAudit(
        state,
        'update',
        'outlet_invoice',
        `تعديل فاتورة منفذ رقم ${updatedInvoice.invoiceNumber}`,
        cleanEmployee,
        updatedInvoice.id,
        historyEntry.summary,
        now
      ),
    },
    now
  );
}

/* ============================================================
 *  DRAFT PURCHASE ORDERS (مسودات أوامر الشراء للموردين)
 * ============================================================ */

export function createPurchaseOrderFromItem(
  state: AppState,
  itemId: string,
  employee: string,
  suggestedQuantity?: number,
  now = new Date().toISOString()
): AppState {
  const item = state.items.find((it) => it.id === itemId);
  if (!item) throw new Error('الصنف غير موجود.');
  const current = getTotalItemBalance(item);
  const targetQty =
    suggestedQuantity && suggestedQuantity > 0
      ? roundQty(suggestedQuantity)
      : roundQty(Math.max(item.minStock * 2 - current, item.minStock || 1));

  const line: PurchaseOrderLine = {
    itemId: item.id,
    itemName: item.name,
    currentBalance: current,
    minStock: item.minStock,
    quantity: targetQty,
    unit: item.unit,
    estimatedUnitCost: item.avgCost,
    estimatedTotal: roundMoney(targetQty * item.avgCost),
  };

  const poCount = (state.purchaseOrders || []).length + 1;
  const po: PurchaseOrderDraft = {
    id: createId('po'),
    poNumber: `PO-${new Date().getFullYear()}-${String(poCount).padStart(3, '0')}`,
    supplier: item.supplier || 'مورد غير محدد',
    status: 'draft',
    lines: [line],
    totalEstimatedCost: line.estimatedTotal,
    employee: employee.trim() || state.settings.defaultEmployee,
    notes: `تم إنشاؤه تلقائيًا من تنبيه نقص مخزون "${item.name}".`,
    createdAt: now,
    updatedAt: now,
  };

  return {
    ...state,
    lastSavedAt: now,
    purchaseOrders: [po, ...(state.purchaseOrders || [])],
    alerts: (state.alerts || []).map((a) =>
      a.itemId === item.id ? { ...a, poDraftId: po.id, acknowledged: true } : a
    ),
    auditLog: appendAudit(
      state,
      'purchase_order',
      'purchase_order',
      `إنشاء مسودة أمر شراء ${po.poNumber} للمورد ${po.supplier}`,
      po.employee,
      po.id,
      `${item.name} — كمية مقترحة: ${targetQty} ${item.unit}`,
      now,
      { itemId: item.id, itemName: item.name }
    ),
  };
}

export function createPurchaseOrderDraft(
  state: AppState,
  input: {
    supplier: string;
    lines: { itemId: string; quantity: number; estimatedUnitCost?: number }[];
    employee: string;
    notes?: string;
  },
  now = new Date().toISOString()
): AppState {
  if (input.lines.length === 0) throw new Error('أضف صنفًا واحدًا على الأقل في أمر الشراء.');
  const cleanEmployee = input.employee.trim() || state.settings.defaultEmployee;
  const lines: PurchaseOrderLine[] = [];
  let total = 0;

  for (const raw of input.lines) {
    const item = state.items.find((it) => it.id === raw.itemId);
    if (!item) continue;
    const qty = roundQty(Number(raw.quantity) || 0);
    if (qty <= 0) throw new Error(`كمية الطلب لـ "${item.name}" يجب أن تكون أكبر من الصفر.`);
    const estCost = raw.estimatedUnitCost !== undefined ? Math.max(0, raw.estimatedUnitCost) : item.avgCost;
    const lineTotal = roundMoney(qty * estCost);
    total = roundMoney(total + lineTotal);
    lines.push({
      itemId: item.id,
      itemName: item.name,
      currentBalance: getTotalItemBalance(item),
      minStock: item.minStock,
      quantity: qty,
      unit: item.unit,
      estimatedUnitCost: estCost,
      estimatedTotal: lineTotal,
    });
  }

  const poCount = (state.purchaseOrders || []).length + 1;
  const po: PurchaseOrderDraft = {
    id: createId('po'),
    poNumber: `PO-${new Date().getFullYear()}-${String(poCount).padStart(3, '0')}`,
    supplier: input.supplier.trim() || 'مورد غير محدد',
    status: 'draft',
    lines,
    totalEstimatedCost: total,
    employee: cleanEmployee,
    notes: input.notes?.trim() || '',
    createdAt: now,
    updatedAt: now,
  };

  const orderedItemIds = new Set(lines.map((l) => l.itemId));
  return {
    ...state,
    lastSavedAt: now,
    purchaseOrders: [po, ...(state.purchaseOrders || [])],
    alerts: (state.alerts || []).map((a) =>
      orderedItemIds.has(a.itemId) ? { ...a, poDraftId: po.id } : a
    ),
    auditLog: appendAudit(
      state,
      'purchase_order',
      'purchase_order',
      `إنشاء مسودة أمر شراء ${po.poNumber} (${lines.length} أصناف)`,
      cleanEmployee,
      po.id,
      `المورد: ${po.supplier} · التكلفة التقديرية: ${total}`,
      now
    ),
  };
}

export function updatePurchaseOrderStatus(
  state: AppState,
  poId: string,
  status: 'ordered' | 'cancelled',
  employee: string,
  now = new Date().toISOString()
): AppState {
  const po = (state.purchaseOrders || []).find((p) => p.id === poId);
  if (!po) throw new Error('أمر الشراء غير موجود.');
  if (po.status === 'received') throw new Error('لا يمكن تغيير حالة أمر شراء تم استلامه بالفعل.');

  return {
    ...state,
    lastSavedAt: now,
    purchaseOrders: state.purchaseOrders.map((p) =>
      p.id === poId ? { ...p, status, updatedAt: now } : p
    ),
    auditLog: appendAudit(
      state,
      'purchase_order',
      'purchase_order',
      status === 'ordered' ? `تأكيد إرسال أمر الشراء ${po.poNumber}` : `إلغاء أمر الشراء ${po.poNumber}`,
      employee,
      poId,
      undefined,
      now
    ),
  };
}

/**
 * Receives a Purchase Order directly into `main` (المخزن الرئيسي) atomically.
 */
export function receivePurchaseOrderDraft(
  state: AppState,
  poId: string,
  employee: string,
  now = new Date().toISOString()
): AppState {
  const po = (state.purchaseOrders || []).find((p) => p.id === poId);
  if (!po) throw new Error('أمر الشراء غير موجود.');
  if (po.status === 'received') throw new Error('تم استلام أمر الشراء هذا مسبقًا.');
  if (po.status === 'cancelled') throw new Error('لا يمكن استلام أمر شراء ملغي.');

  let workingState = state;
  for (const line of po.lines) {
    workingState = recordMovement(
      workingState,
      {
        type: 'purchase',
        itemId: line.itemId,
        inputQuantity: line.quantity,
        inputUnit: line.unit,
        toWarehouse: 'main',
        totalPurchaseCost: line.estimatedTotal,
        supplier: po.supplier,
        employee,
        reason: `استلام أمر شراء ${po.poNumber}`,
        sourcePurchaseOrderId: po.id,
        createdAt: now,
      },
      now
    );
  }

  return syncSmartAlerts(
    {
      ...workingState,
      lastSavedAt: now,
      purchaseOrders: workingState.purchaseOrders.map((p) =>
        p.id === poId ? { ...p, status: 'received', receivedAt: now, updatedAt: now } : p
      ),
      auditLog: appendAudit(
        workingState,
        'purchase_order',
        'purchase_order',
        `استلام أمر الشراء ${po.poNumber} بالمخزن الرئيسي`,
        employee,
        poId,
        `تمت إضافة ${po.lines.length} أصناف إلى المخزن الرئيسي`,
        now
      ),
    },
    now
  );
}

/* ============================================================
 *  RECIPES & SALES CONSUMPTION
 * ============================================================ */

export interface UpsertRecipeInput {
  id?: string;
  name: string;
  category: string;
  salePrice: number;
  defaultWarehouse: WarehouseId;
  ingredients: RecipeIngredient[];
  notes?: string;
}

export function upsertRecipe(
  state: AppState,
  input: UpsertRecipeInput,
  employee: string,
  now = new Date().toISOString()
): AppState {
  const cleanName = input.name.trim();
  if (!cleanName) throw new Error('اسم الصنف / المشروب مطلوب.');
  if (input.salePrice < 0) throw new Error('سعر البيع لا يمكن أن يكون سالبًا.');

  const cleanIngredients: RecipeIngredient[] = [];
  const seen = new Set<string>();
  for (const ing of input.ingredients) {
    const item = state.items.find((it) => it.id === ing.itemId);
    if (!item) throw new Error('أحد مكونات الوصفة غير موجود في قائمة الخامات.');
    if (!Number.isFinite(ing.quantity) || ing.quantity <= 0) {
      throw new Error(`كمية المكوّن "${item.name}" يجب أن تكون أكبر من الصفر.`);
    }
    convertUnit(ing.quantity, ing.unit, item.unit);
    if (seen.has(ing.itemId)) {
      throw new Error(`تم تكرار الخامة "${item.name}" داخل نفس الوصفة.`);
    }
    seen.add(ing.itemId);
    cleanIngredients.push({
      itemId: ing.itemId,
      quantity: roundQty(ing.quantity),
      unit: ing.unit,
    });
  }

  const existing = input.id ? state.recipes.find((r) => r.id === input.id) : undefined;
  const recipe: RecipeProduct = {
    id: existing ? existing.id : createId('rec'),
    name: cleanName,
    category: input.category.trim() || 'إسبريسو وقهوة ساخنة',
    salePrice: roundMoney(input.salePrice),
    defaultWarehouse: input.defaultWarehouse,
    ingredients: cleanIngredients,
    notes: input.notes?.trim() || '',
    updatedAt: now,
  };

  return {
    ...state,
    lastSavedAt: now,
    recipes: existing
      ? state.recipes.map((r) => (r.id === existing.id ? recipe : r))
      : [recipe, ...state.recipes],
    auditLog: appendAudit(
      state,
      existing ? 'update' : 'create',
      'recipe',
      existing ? `تعديل وصفة: ${cleanName}` : `إضافة صنف بيع / وصفة: ${cleanName}`,
      employee,
      recipe.id,
      cleanIngredients.length === 0
        ? 'بدون مقادير مسجلة (سيظهر تنبيه عند البيع)'
        : `عدد المكونات: ${cleanIngredients.length}`,
      now
    ),
  };
}

export function deleteRecipe(
  state: AppState,
  recipeId: string,
  employee: string,
  now = new Date().toISOString()
): AppState {
  const existing = state.recipes.find((r) => r.id === recipeId);
  if (!existing) throw new Error('الوصفة غير موجودة.');
  return {
    ...state,
    lastSavedAt: now,
    recipes: state.recipes.filter((r) => r.id !== recipeId),
    auditLog: appendAudit(
      state,
      'delete',
      'recipe',
      `حذف وصفة الصنف: ${existing.name}`,
      employee,
      existing.id,
      undefined,
      now
    ),
  };
}

export interface ConsumptionPreview {
  recipe: RecipeProduct;
  recipeMissingWarning: boolean;
  lines: (ConsumptionBreakdownLine & { available: number; shortfall: number })[];
  totalCost: number;
  hasShortfall: boolean;
}

export function previewSaleConsumption(
  state: AppState,
  productId: string,
  quantitySold: number,
  warehouseId: WarehouseId
): ConsumptionPreview {
  const recipe = state.recipes.find((r) => r.id === productId);
  if (!recipe) throw new Error('الصنف المحدد غير موجود.');
  if (!Number.isFinite(quantitySold) || quantitySold <= 0) {
    throw new Error('عدد الأكواب / الوحدات المباعة يجب أن يكون أكبر من الصفر.');
  }

  const lines: (ConsumptionBreakdownLine & { available: number; shortfall: number })[] = [];
  let totalCost = 0;
  let hasShortfall = false;

  for (const ing of recipe.ingredients) {
    const item = state.items.find((it) => it.id === ing.itemId);
    if (!item) continue;
    const perUnitBaseQty = convertUnit(ing.quantity, ing.unit, item.unit);
    const totalBaseQty = roundQty(perUnitBaseQty * quantitySold);
    const cost = roundMoney(totalBaseQty * item.avgCost);
    const available = roundQty(item.balances[warehouseId] || 0);
    const shortfall = totalBaseQty > available + QTY_EPSILON ? roundQty(totalBaseQty - available) : 0;
    if (shortfall > 0) hasShortfall = true;
    totalCost = roundMoney(totalCost + cost);
    lines.push({
      itemId: item.id,
      itemName: item.name,
      baseUnit: item.unit,
      perUnitBaseQty,
      totalBaseQty,
      cost,
      available,
      shortfall,
    });
  }

  return {
    recipe,
    recipeMissingWarning: recipe.ingredients.length === 0,
    lines,
    totalCost,
    hasShortfall,
  };
}

export interface RecordSaleInput {
  id?: string;
  productId: string;
  quantitySold: number;
  warehouseId: WarehouseId;
  employee: string;
  notes?: string;
  createdAt?: string;
  allowPartialWithoutRecipe?: boolean;
}

export function recordSale(
  state: AppState,
  input: RecordSaleInput,
  now = input.createdAt || new Date().toISOString()
): AppState {
  const saleId = input.id || createId('sal');

  if (
    state.sales.some((s) => s.id === saleId && s.consumptionApplied) ||
    state.movements.some((m) => m.sourceSaleId === saleId)
  ) {
    throw new Error('تم خصم استهلاك عملية البيع هذه مسبقًا — لا يمكن تكرار الخصم مرتين.');
  }

  const preview = previewSaleConsumption(
    state,
    input.productId,
    input.quantitySold,
    input.warehouseId
  );

  if (preview.hasShortfall) {
    const first = preview.lines.find((l) => l.shortfall > 0)!;
    throw new Error(
      `الرصيد غير كافٍ في ${WAREHOUSE_MAP[input.warehouseId].name} للخامة "${first.itemName}". المتاح: ${first.available} ${first.baseUnit}، المطلوب: ${first.totalBaseQty} ${first.baseUnit}.`
    );
  }

  const cleanEmployee = input.employee.trim() || state.settings.defaultEmployee || 'غير محدد';
  const activeShift = getActiveShift(state);
  const itemsById = new Map(state.items.map((it) => [it.id, { ...it, balances: { ...it.balances } }]));
  const newMovements: Movement[] = [];

  for (const line of preview.lines) {
    const item = itemsById.get(line.itemId)!;
    const nextBalance = Math.max(0, roundQty((item.balances[input.warehouseId] || 0) - line.totalBaseQty));
    item.balances[input.warehouseId] = nextBalance;
    item.updatedAt = now;

    newMovements.push({
      id: createId('mov'),
      type: 'consumption',
      itemId: item.id,
      itemName: item.name,
      quantity: line.totalBaseQty,
      inputQuantity: line.totalBaseQty,
      inputUnit: line.baseUnit,
      fromWarehouse: input.warehouseId,
      unitCost: item.avgCost,
      totalValue: line.cost,
      employee: cleanEmployee,
      reason: `استهلاك بيع ${input.quantitySold} × ${preview.recipe.name}`,
      shiftId: activeShift?.id,
      sourceSaleId: saleId,
      createdAt: now,
    });
  }

  const sale: SaleEntry = {
    id: saleId,
    productId: preview.recipe.id,
    productName: preview.recipe.name,
    quantitySold: roundQty(input.quantitySold),
    unitSalePrice: preview.recipe.salePrice,
    totalRevenue: roundMoney(preview.recipe.salePrice * input.quantitySold),
    warehouseId: input.warehouseId,
    shiftId: activeShift?.id,
    employee: cleanEmployee,
    consumptionApplied: !preview.recipeMissingWarning,
    recipeMissingWarning: preview.recipeMissingWarning,
    breakdown: preview.lines.map(({ itemId, itemName, baseUnit, perUnitBaseQty, totalBaseQty, cost }) => ({
      itemId,
      itemName,
      baseUnit,
      perUnitBaseQty,
      totalBaseQty,
      cost,
    })),
    notes: input.notes?.trim() || '',
    createdAt: now,
  };

  return syncSmartAlerts(
    {
      ...state,
      lastSavedAt: now,
      items: state.items.map((it) => itemsById.get(it.id) || it),
      movements: [...newMovements, ...state.movements],
      sales: [sale, ...state.sales],
      auditLog: appendAudit(
        state,
        'sale',
        'sale',
        `تسجيل مبيعات: ${input.quantitySold} × ${preview.recipe.name}`,
        cleanEmployee,
        sale.id,
        preview.recipeMissingWarning
          ? 'تنبيه: الصنف بدون وصفة مسجلة — لم يتم خصم خامات'
          : `تم خصم ${newMovements.length} خامات من ${WAREHOUSE_MAP[input.warehouseId].name}`,
        now,
        { shiftId: activeShift?.id }
      ),
    },
    now
  );
}

export function reverseSale(
  state: AppState,
  saleId: string,
  employee: string,
  reason = 'إلغاء عملية بيع وإعادة الخامات للمخزن',
  now = new Date().toISOString()
): AppState {
  const sale = state.sales.find((s) => s.id === saleId);
  if (!sale) throw new Error('عملية البيع غير موجودة.');

  const cleanEmployee = employee.trim() || state.settings.defaultEmployee || 'غير محدد';
  const activeShift = getActiveShift(state);
  const itemsById = new Map(state.items.map((it) => [it.id, { ...it, balances: { ...it.balances } }]));
  const reversalMovements: Movement[] = [];

  if (sale.consumptionApplied) {
    for (const line of sale.breakdown) {
      const item = itemsById.get(line.itemId);
      if (!item) continue;
      item.balances[sale.warehouseId] = roundQty(
        (item.balances[sale.warehouseId] || 0) + line.totalBaseQty
      );
      item.updatedAt = now;

      reversalMovements.push({
        id: createId('mov'),
        type: 'return_in',
        itemId: item.id,
        itemName: item.name,
        quantity: line.totalBaseQty,
        inputQuantity: line.totalBaseQty,
        inputUnit: line.baseUnit,
        toWarehouse: sale.warehouseId,
        unitCost: item.avgCost,
        totalValue: line.cost,
        employee: cleanEmployee,
        reason: `عكس بيع: ${sale.quantitySold} × ${sale.productName} (${reason})`,
        shiftId: activeShift?.id,
        createdAt: now,
      });
    }
  }

  return syncSmartAlerts(
    {
      ...state,
      lastSavedAt: now,
      items: state.items.map((it) => itemsById.get(it.id) || it),
      movements: [...reversalMovements, ...state.movements],
      sales: state.sales.filter((s) => s.id !== saleId),
      auditLog: appendAudit(
        state,
        'sale_reversal',
        'sale',
        `إلغاء عملية بيع: ${sale.quantitySold} × ${sale.productName}`,
        cleanEmployee,
        saleId,
        reason,
        now,
        { shiftId: activeShift?.id }
      ),
    },
    now
  );
}

/* ============================================================
 *  STOCKTAKE — EXACT FORMULA WITH SEPARATED WASTE TERM:
 *  Expected = Opening + Inbound - Outbound - Consumed - Waste
 * ============================================================ */

export function classifyVariance(
  expected: number,
  actual: number | null,
  reviewThresholdPercent = 5
): { variance: number; variancePercent: number; status: VarianceStatus } {
  if (actual === null || !Number.isFinite(actual)) {
    return { variance: 0, variancePercent: 0, status: 'needs_review' };
  }
  const variance = roundQty(actual - expected);
  const absVar = Math.abs(variance);

  if (absVar <= QTY_EPSILON) {
    return { variance: 0, variancePercent: 0, status: 'matched' };
  }

  const variancePercent =
    Math.abs(expected) > QTY_EPSILON
      ? roundMoney((variance / Math.abs(expected)) * 100)
      : actual > 0
        ? 100
        : -100;

  if (Math.abs(variancePercent) > Math.max(reviewThresholdPercent * 4, 25) && Math.abs(expected) > QTY_EPSILON) {
    return { variance, variancePercent, status: 'needs_review' };
  }

  return {
    variance,
    variancePercent,
    status: variance < 0 ? 'shortage' : 'surplus',
  };
}

export interface ComputedStocktakeLine {
  item: InventoryItem;
  warehouseId: WarehouseId;
  openingBalance: number;
  inbound: number; // purchase + outlet_invoice + return_in + transfer in
  outbound: number; // issue + return_out + transfer out (waste separated!)
  consumed: number; // theoretical recipe consumption from sales
  waste: number; // recorded daily waste (counted EXACTLY ONCE)
  expectedBalance: number;
}

export function computeExpectedStocktakeLines(
  state: AppState,
  warehouseFilter: WarehouseId | 'all',
  shiftId?: string
): ComputedStocktakeLine[] {
  const warehouses = warehouseFilter === 'all' ? WAREHOUSE_IDS : [warehouseFilter];
  const shift = shiftId ? state.shifts.find((s) => s.id === shiftId) : undefined;
  const relevantMovements = shift
    ? state.movements.filter((m) => m.shiftId === shift.id)
    : state.movements;

  const lines: ComputedStocktakeLine[] = [];

  for (const item of state.items) {
    for (const wId of warehouses) {
      let inbound = 0;
      let outbound = 0;
      let consumed = 0;
      let waste = 0;
      let adjustments = 0;

      for (const m of relevantMovements) {
        if (m.itemId !== item.id) continue;
        if (m.type === 'purchase' || m.type === 'outlet_invoice' || m.type === 'return_in') {
          if (m.toWarehouse === wId) inbound += m.quantity;
        } else if (m.type === 'issue' || m.type === 'return_out') {
          if (m.fromWarehouse === wId) outbound += m.quantity;
        } else if (m.type === 'waste') {
          if (m.fromWarehouse === wId) waste += m.quantity;
        } else if (m.type === 'transfer') {
          if (m.toWarehouse === wId) inbound += m.quantity;
          if (m.fromWarehouse === wId) outbound += m.quantity;
        } else if (m.type === 'consumption') {
          if (m.fromWarehouse === wId) consumed += m.quantity;
        } else if (m.type === 'adjustment') {
          if (m.toWarehouse === wId || m.fromWarehouse === wId) {
            adjustments += m.signedDelta ?? 0;
          }
        }
      }

      inbound = roundQty(inbound);
      outbound = roundQty(outbound);
      consumed = roundQty(consumed);
      waste = roundQty(waste);
      adjustments = roundQty(adjustments);

      let openingBalance: number;
      if (shift) {
        openingBalance = roundQty(shift.openingBalances[item.id]?.[wId] ?? 0);
      } else {
        const current = roundQty(item.balances[wId] || 0);
        // current = opening + inbound - outbound - consumed - waste + adjustments
        openingBalance = Math.max(
          0,
          roundQty(current - inbound + outbound + consumed + waste - adjustments)
        );
      }

      // Exact requested accounting formula (waste subtracted once, never double-counted):
      const expectedBalance = roundQty(openingBalance + inbound - outbound - consumed - waste);

      lines.push({
        item,
        warehouseId: wId,
        openingBalance,
        inbound,
        outbound,
        consumed,
        waste,
        expectedBalance,
      });
    }
  }

  return lines;
}

export function buildStocktakeEntry(
  computed: ComputedStocktakeLine,
  actualBalance: number | null,
  note = '',
  reviewThresholdPercent = 5,
  actualInputUnit?: UnitCode
): StocktakeEntry {
  const { variance, variancePercent, status } = classifyVariance(
    computed.expectedBalance,
    actualBalance,
    reviewThresholdPercent
  );
  const varianceValue =
    actualBalance === null ? 0 : roundMoney(variance * (computed.item.avgCost || 0));

  return {
    itemId: computed.item.id,
    itemName: computed.item.name,
    unit: computed.item.unit,
    warehouseId: computed.warehouseId,
    openingBalance: computed.openingBalance,
    inbound: computed.inbound,
    outbound: computed.outbound,
    consumed: computed.consumed,
    waste: computed.waste,
    expectedBalance: computed.expectedBalance,
    actualBalance: actualBalance === null ? null : roundQty(actualBalance),
    actualInputUnit,
    variance,
    variancePercent,
    varianceValue,
    status,
    avgCost: computed.item.avgCost,
    note: note.trim(),
  };
}

export interface SaveStocktakeInput {
  warehouseId: WarehouseId | 'all';
  shiftId?: string;
  employee: string;
  notes?: string;
  lines: StocktakeEntry[];
  applyAdjustments: boolean;
}

export function saveStocktakeSession(
  state: AppState,
  input: SaveStocktakeInput,
  now = new Date().toISOString()
): AppState {
  const countedLines = input.lines.filter((l) => l.actualBalance !== null);
  if (countedLines.length === 0) {
    throw new Error('يرجى إدخال الرصيد الفعلي لصنف واحد على الأقل قبل حفظ الجرد.');
  }

  const sessionId = createId('stk');
  const cleanEmployee = input.employee.trim() || state.settings.defaultEmployee || 'غير محدد';
  let totalShortageValue = 0;
  let totalSurplusValue = 0;

  for (const line of countedLines) {
    if (line.varianceValue < 0) totalShortageValue += Math.abs(line.varianceValue);
    if (line.varianceValue > 0) totalSurplusValue += line.varianceValue;
  }

  totalShortageValue = roundMoney(totalShortageValue);
  totalSurplusValue = roundMoney(totalSurplusValue);
  const netVarianceValue = roundMoney(totalSurplusValue - totalShortageValue);

  const itemsById = new Map(state.items.map((it) => [it.id, { ...it, balances: { ...it.balances } }]));
  const adjustmentMovements: Movement[] = [];

  if (input.applyAdjustments) {
    for (const line of countedLines) {
      if (line.actualBalance === null) continue;
      const item = itemsById.get(line.itemId);
      if (!item) continue;
      const currentBal = roundQty(item.balances[line.warehouseId] || 0);
      const actualBal = roundQty(line.actualBalance);
      const signedDelta = roundQty(actualBal - currentBal);
      if (Math.abs(signedDelta) <= QTY_EPSILON) continue;

      item.balances[line.warehouseId] = Math.max(0, actualBal);
      item.updatedAt = now;

      adjustmentMovements.push({
        id: createId('mov'),
        type: 'adjustment',
        itemId: item.id,
        itemName: item.name,
        quantity: Math.abs(signedDelta),
        signedDelta,
        inputQuantity: Math.abs(signedDelta),
        inputUnit: item.unit,
        toWarehouse: signedDelta > 0 ? line.warehouseId : undefined,
        fromWarehouse: signedDelta < 0 ? line.warehouseId : undefined,
        unitCost: item.avgCost,
        totalValue: roundMoney(Math.abs(signedDelta) * item.avgCost),
        employee: cleanEmployee,
        reason: line.note || `تسوية جرد فعلي (${signedDelta > 0 ? 'زيادة' : 'عجز'})`,
        shiftId: input.shiftId,
        sourceStocktakeId: sessionId,
        createdAt: now,
      });
    }
  }

  const session: StocktakeSession = {
    id: sessionId,
    warehouseId: input.warehouseId,
    shiftId: input.shiftId,
    employee: cleanEmployee,
    notes: input.notes?.trim() || '',
    lines: countedLines,
    totalShortageValue,
    totalSurplusValue,
    netVarianceValue,
    appliedAdjustments: input.applyAdjustments,
    createdAt: now,
  };

  const nextShifts = state.shifts.map((sh) => {
    if (input.shiftId && sh.id === input.shiftId && sh.status === 'open') {
      const countsMap = new Map(
        sh.counts.map((c) => [`${c.itemId}::${c.warehouseId}`, c])
      );
      for (const line of countedLines) {
        if (line.actualBalance === null) continue;
        countsMap.set(`${line.itemId}::${line.warehouseId}`, {
          itemId: line.itemId,
          warehouseId: line.warehouseId,
          actualBalance: line.actualBalance,
          note: line.note,
          reviewedAt: now,
        });
      }
      return { ...sh, counts: Array.from(countsMap.values()) };
    }
    return sh;
  });

  return syncSmartAlerts(
    {
      ...state,
      lastSavedAt: now,
      items: state.items.map((it) => itemsById.get(it.id) || it),
      movements: [...adjustmentMovements, ...state.movements],
      stocktakes: [session, ...state.stocktakes],
      shifts: nextShifts,
      auditLog: appendAudit(
        state,
        'stocktake',
        'stocktake',
        `حفظ جلسة جرد (${countedLines.length} صنف)${input.applyAdjustments ? ' مع اعتماد التسويات' : ''}`,
        cleanEmployee,
        sessionId,
        `صافي الفروقات: ${netVarianceValue}`,
        now,
        { shiftId: input.shiftId }
      ),
    },
    now
  );
}

/* ============================================================
 *  SHIFTS — Morning ↔ Evening Carryover & Handover Variance
 * ============================================================ */

export function openShift(
  state: AppState,
  input: {
    type: ShiftType;
    employee: string;
    notes?: string;
    handoverOverrides?: {
      itemId: string;
      warehouseId: WarehouseId;
      actualBalance: number;
      reason?: string;
    }[];
  },
  now = new Date().toISOString()
): AppState {
  if (getActiveShift(state)) {
    throw new Error('يوجد شيفت مفتوح بالفعل. يجب إغلاق الشيفت الحالي قبل فتح شيفت جديد.');
  }
  const cleanEmployee = input.employee.trim();
  if (!cleanEmployee) throw new Error('يجب إدخال اسم الموظف المسؤول عن استلام وفتح الشيفت.');

  const lastClosed = getLastClosedShift(state);
  const openingBalances = snapshotBalances(state.items);
  const handoverDiscrepancies: HandoverDiscrepancy[] = [];
  const itemsById = new Map(state.items.map((it) => [it.id, { ...it, balances: { ...it.balances } }]));
  const diffMovements: Movement[] = [];

  for (const ov of input.handoverOverrides || []) {
    const item = itemsById.get(ov.itemId);
    if (!item) continue;
    if (!Number.isFinite(ov.actualBalance) || ov.actualBalance < 0) continue;
    const prevBal = roundQty(openingBalances[item.id]?.[ov.warehouseId] ?? item.balances[ov.warehouseId] ?? 0);
    const actualBal = roundQty(ov.actualBalance);
    const diff = roundQty(actualBal - prevBal);
    if (Math.abs(diff) <= QTY_EPSILON) continue;

    handoverDiscrepancies.push({
      itemId: item.id,
      itemName: item.name,
      warehouseId: ov.warehouseId,
      unit: item.unit,
      previousClosingBalance: prevBal,
      actualOpeningBalance: actualBal,
      difference: diff,
      reason: ov.reason?.trim() || 'فرق عند تسليم واستلام الشيفت',
      recordedAt: now,
    });

    openingBalances[item.id] = {
      ...(openingBalances[item.id] || createEmptyBalances()),
      [ov.warehouseId]: actualBal,
    };
    item.balances[ov.warehouseId] = actualBal;
    item.updatedAt = now;

    diffMovements.push({
      id: createId('mov'),
      type: 'adjustment',
      itemId: item.id,
      itemName: item.name,
      quantity: Math.abs(diff),
      signedDelta: diff,
      inputQuantity: Math.abs(diff),
      inputUnit: item.unit,
      toWarehouse: diff > 0 ? ov.warehouseId : undefined,
      fromWarehouse: diff < 0 ? ov.warehouseId : undefined,
      unitCost: item.avgCost,
      totalValue: roundMoney(Math.abs(diff) * item.avgCost),
      employee: cleanEmployee,
      reason: `فرق استلام ${SHIFT_TYPE_LABEL[input.type]}: ${ov.reason?.trim() || 'مراجعة تسليم'}`,
      createdAt: now,
    });
  }

  const shift: ShiftRecord = {
    id: createId('shf'),
    type: input.type,
    status: 'open',
    openedAt: now,
    openingEmployee: cleanEmployee,
    openingBalances,
    carriedFromShiftId: lastClosed?.id,
    handoverDiscrepancies,
    counts: [],
    openingNotes: input.notes?.trim() || '',
  };

  let auditLog = appendAudit(
    state,
    'shift_open',
    'shift',
    `فتح ${SHIFT_TYPE_LABEL[input.type]}`,
    cleanEmployee,
    shift.id,
    lastClosed
      ? `تم ترحيل الأرصدة تلقائيًا من ${SHIFT_TYPE_LABEL[lastClosed.type]}${handoverDiscrepancies.length > 0 ? ` مع تسجيل ${handoverDiscrepancies.length} فروقات استلام` : ''}`
      : `تم ترحيل أرصدة ${state.items.length} صنف كبداية شيفت`,
    now,
    { shiftId: shift.id }
  );

  if (handoverDiscrepancies.length > 0) {
    auditLog = [
      {
        id: createId('aud'),
        action: 'handover_diff',
        entityType: 'shift',
        entityId: shift.id,
        shiftId: shift.id,
        summary: `تسجيل ${handoverDiscrepancies.length} فروقات تسليم واستلام عند فتح ${SHIFT_TYPE_LABEL[input.type]}`,
        details: handoverDiscrepancies
          .map((d) => `${d.itemName}: ${d.difference > 0 ? '+' : ''}${d.difference} ${d.unit}`)
          .join(' · '),
        employee: cleanEmployee,
        createdAt: now,
      },
      ...auditLog,
    ];
  }

  return syncSmartAlerts(
    {
      ...state,
      lastSavedAt: now,
      items: state.items.map((it) => itemsById.get(it.id) || it),
      movements: [...diffMovements.map((m) => ({ ...m, shiftId: shift.id })), ...state.movements],
      shifts: [shift, ...state.shifts],
      auditLog,
    },
    now
  );
}

export function updateShiftCount(
  state: AppState,
  shiftId: string,
  itemId: string,
  warehouseId: WarehouseId,
  actualBalance: number,
  note = '',
  now = new Date().toISOString()
): AppState {
  if (actualBalance < 0) throw new Error('الرصيد الفعلي لا يمكن أن يكون سالبًا.');
  const shift = state.shifts.find((s) => s.id === shiftId && s.status === 'open');
  if (!shift) throw new Error('لا يوجد شيفت مفتوح لتسجيل المراجعة.');

  const filtered = shift.counts.filter(
    (c) => !(c.itemId === itemId && c.warehouseId === warehouseId)
  );
  const nextShift: ShiftRecord = {
    ...shift,
    counts: [
      ...filtered,
      {
        itemId,
        warehouseId,
        actualBalance: roundQty(actualBalance),
        note: note.trim(),
        reviewedAt: now,
      },
    ],
  };

  return {
    ...state,
    lastSavedAt: now,
    shifts: state.shifts.map((s) => (s.id === shiftId ? nextShift : s)),
  };
}

export function getUnreviewedEssentialItems(state: AppState, shift: ShiftRecord): InventoryItem[] {
  const reviewedItemIds = new Set(shift.counts.map((c) => c.itemId));
  return state.items.filter((item) => item.isEssential && !reviewedItemIds.has(item.id));
}

export function closeShift(
  state: AppState,
  input: {
    shiftId: string;
    closingEmployee: string;
    closingNotes?: string;
    varianceReasons?: string;
    applyCountAdjustments?: boolean;
  },
  now = new Date().toISOString()
): AppState {
  const shift = state.shifts.find((s) => s.id === input.shiftId);
  if (!shift) throw new Error('الشيفت المطلوب غير موجود.');
  if (shift.status === 'closed') throw new Error('هذا الشيفت مغلق بالفعل.');

  const cleanEmployee = input.closingEmployee.trim();
  if (!cleanEmployee) throw new Error('يجب إدخال اسم الموظف المسؤول عن تسليم وإغلاق الشيفت.');

  const unreviewed = getUnreviewedEssentialItems(state, shift);
  if (unreviewed.length > 0) {
    const names = unreviewed.map((it) => it.name).join('، ');
    throw new Error(
      `لا يمكن إغلاق الشيفت قبل مراجعة وجرد الأصناف الأساسية التالية: ${names}.`
    );
  }

  let workingState = state;
  const computedLines = computeExpectedStocktakeLines(workingState, 'all', shift.id);
  const countMap = new Map(
    shift.counts.map((c) => [`${c.itemId}::${c.warehouseId}`, c])
  );

  let totalShortageValue = 0;
  let totalSurplusValue = 0;
  const entriesForAdjustment: StocktakeEntry[] = [];

  for (const computed of computedLines) {
    const reviewed = countMap.get(`${computed.item.id}::${computed.warehouseId}`);
    if (!reviewed) continue;
    const entry = buildStocktakeEntry(
      computed,
      reviewed.actualBalance,
      reviewed.note || '',
      state.settings.varianceReviewThresholdPercent
    );
    entriesForAdjustment.push(entry);
    if (entry.varianceValue < 0) totalShortageValue += Math.abs(entry.varianceValue);
    if (entry.varianceValue > 0) totalSurplusValue += entry.varianceValue;
  }

  if (input.applyCountAdjustments && entriesForAdjustment.length > 0) {
    workingState = saveStocktakeSession(
      workingState,
      {
        warehouseId: 'all',
        shiftId: shift.id,
        employee: cleanEmployee,
        notes: `جرد إغلاق ${SHIFT_TYPE_LABEL[shift.type]}`,
        lines: entriesForAdjustment,
        applyAdjustments: true,
      },
      now
    );
  }

  const closedSnapshot = snapshotBalances(workingState.items);
  totalShortageValue = roundMoney(totalShortageValue);
  totalSurplusValue = roundMoney(totalSurplusValue);
  const netVarianceValue = roundMoney(totalSurplusValue - totalShortageValue);

  const closedShift: ShiftRecord = {
    ...shift,
    status: 'closed',
    closedAt: now,
    closingEmployee: cleanEmployee,
    closingBalances: closedSnapshot,
    totalShortageValue,
    totalSurplusValue,
    netVarianceValue,
    closingNotes: input.closingNotes?.trim() || '',
    varianceReasons: input.varianceReasons?.trim() || '',
  };

  return syncSmartAlerts(
    {
      ...workingState,
      lastSavedAt: now,
      shifts: workingState.shifts.map((s) => (s.id === shift.id ? closedShift : s)),
      auditLog: appendAudit(
        workingState,
        'shift_close',
        'shift',
        `إغلاق ${SHIFT_TYPE_LABEL[shift.type]}`,
        cleanEmployee,
        shift.id,
        `العجز: ${totalShortageValue} · الزيادة: ${totalSurplusValue} · تم حفظ أرصدة الترحيل للشيفت القادم`,
        now,
        { shiftId: shift.id }
      ),
    },
    now
  );
}

export function isWithinPeriod(iso: string, period: ReportPeriod, nowDate = new Date()): boolean {
  if (period === 'all') return true;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  const diffMs = nowDate.getTime() - d.getTime();
  const dayMs = 24 * 60 * 60 * 1000;

  if (period === 'daily') {
    return (
      d.getFullYear() === nowDate.getFullYear() &&
      d.getMonth() === nowDate.getMonth() &&
      d.getDate() === nowDate.getDate()
    );
  }
  if (period === 'weekly') return diffMs <= 7 * dayMs && diffMs >= -dayMs;
  if (period === 'monthly') return diffMs <= 30 * dayMs && diffMs >= -dayMs;
  return true;
}

export interface DashboardMetrics {
  totalInventoryValue: number;
  lowStockItems: InventoryItem[];
  activeAlertsCount: number;
  draftPoCount: number;
  totalPurchases: number;
  totalOutletInvoicesValue: number;
  totalWaste: number;
  totalShortage: number;
  totalSurplus: number;
  netVariance: number;
  recipesWithoutIngredients: RecipeProduct[];
  valueByWarehouse: { warehouseId: WarehouseId; name: string; value: number }[];
  topConsumedItems: { itemId: string; name: string; unit: UnitCode; quantity: number; cost: number }[];
  activeShift: ShiftRecord | null;
}

export function computeDashboardMetrics(state: AppState): DashboardMetrics {
  let totalInventoryValue = 0;
  const warehouseValueMap: Record<WarehouseId, number> = {
    main: 0,
    cafe: 0,
    bar: 0,
    kitchen: 0,
  };

  for (const item of state.items) {
    for (const wId of WAREHOUSE_IDS) {
      const val = (item.balances[wId] || 0) * (item.avgCost || 0);
      warehouseValueMap[wId] += val;
      totalInventoryValue += val;
    }
  }

  const lowStockItems = state.items.filter(
    (item) => item.minStock > 0 && getTotalItemBalance(item) <= item.minStock + QTY_EPSILON
  );

  let totalPurchases = 0;
  let totalOutletInvoicesValue = 0;
  let totalWaste = 0;
  const consumptionMap = new Map<
    string,
    { itemId: string; name: string; unit: UnitCode; quantity: number; cost: number }
  >();

  for (const m of state.movements) {
    if (m.type === 'purchase') totalPurchases += m.totalValue;
    if (m.type === 'outlet_invoice') totalOutletInvoicesValue += m.totalValue;
    if (m.type === 'waste') totalWaste += m.totalValue;
    if (m.type === 'consumption') {
      const item = state.items.find((it) => it.id === m.itemId);
      const existing = consumptionMap.get(m.itemId) || {
        itemId: m.itemId,
        name: m.itemName,
        unit: item?.unit || m.inputUnit,
        quantity: 0,
        cost: 0,
      };
      existing.quantity = roundQty(existing.quantity + m.quantity);
      existing.cost = roundMoney(existing.cost + m.totalValue);
      consumptionMap.set(m.itemId, existing);
    }
  }

  let totalShortage = 0;
  let totalSurplus = 0;
  for (const stk of state.stocktakes) {
    totalShortage += stk.totalShortageValue;
    totalSurplus += stk.totalSurplusValue;
  }

  const topConsumedItems = Array.from(consumptionMap.values())
    .sort((a, b) => b.cost - a.cost || b.quantity - a.quantity)
    .slice(0, 6);

  return {
    totalInventoryValue: roundMoney(totalInventoryValue),
    lowStockItems,
    activeAlertsCount: (state.alerts || []).filter((a) => !a.acknowledged).length,
    draftPoCount: (state.purchaseOrders || []).filter((p) => p.status === 'draft').length,
    totalPurchases: roundMoney(totalPurchases),
    totalOutletInvoicesValue: roundMoney(totalOutletInvoicesValue),
    totalWaste: roundMoney(totalWaste),
    totalShortage: roundMoney(totalShortage),
    totalSurplus: roundMoney(totalSurplus),
    netVariance: roundMoney(totalSurplus - totalShortage),
    recipesWithoutIngredients: state.recipes.filter((r) => r.ingredients.length === 0),
    valueByWarehouse: WAREHOUSE_IDS.map((wId) => ({
      warehouseId: wId,
      name: WAREHOUSE_MAP[wId].shortName,
      value: roundMoney(warehouseValueMap[wId]),
    })),
    topConsumedItems,
    activeShift: getActiveShift(state),
  };
}
