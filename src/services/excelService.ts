import * as XLSX from 'xlsx';
import {
  APP_STATE_VERSION,
  CATEGORY_LABEL_MAP,
  MOVEMENT_TYPE_META,
  PO_STATUS_META,
  SHIFT_TYPE_LABEL,
  UNIT_LABEL_MAP,
  WAREHOUSE_MAP,
} from '../core/constants';
import { appendAudit, getTotalItemBalance } from '../core/inventoryEngine';
import type {
  AppState,
  AuditEntry,
  InventoryItem,
  Movement,
  OutletInvoice,
  PurchaseOrderDraft,
  RecipeProduct,
  SaleEntry,
  ShiftRecord,
  SmartAlert,
  StocktakeSession,
  WarehouseId,
} from '../core/types';
import { validateAndHydrateState } from './storageAdapter';

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function buildFullBackupWorkbookBuffer(state: AppState): ArrayBuffer {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Meta & Settings
  const metaRows = [
    {
      version: APP_STATE_VERSION,
      exportedAt: new Date().toISOString(),
      cafeName: state.settings.cafeName,
      currency: state.settings.currency,
      defaultEmployee: state.settings.defaultEmployee,
      userRole: state.settings.userRole || 'manager',
      varianceReviewThresholdPercent: state.settings.varianceReviewThresholdPercent,
      isTrainingMode: state.settings.isTrainingMode ? 'TRUE' : 'FALSE',
      itemsCount: state.items.length,
      movementsCount: state.movements.length,
      recipesCount: state.recipes.length,
      salesCount: state.sales.length,
      stocktakesCount: state.stocktakes.length,
      shiftsCount: state.shifts.length,
      outletInvoicesCount: (state.outletInvoices || []).length,
      purchaseOrdersCount: (state.purchaseOrders || []).length,
    },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(metaRows), 'Meta');

  // Sheet 2: Items
  const itemRows = state.items.map((it) => ({
    id: it.id,
    name: it.name,
    category: it.category,
    categoryLabel: CATEGORY_LABEL_MAP[it.category] || it.category,
    unit: it.unit,
    unitLabel: UNIT_LABEL_MAP[it.unit] || it.unit,
    bal_main: it.balances.main || 0,
    bal_cafe: it.balances.cafe || 0,
    bal_bar: it.balances.bar || 0,
    bal_kitchen: it.balances.kitchen || 0,
    totalBalance: getTotalItemBalance(it),
    minStock: it.minStock,
    avgCost: it.avgCost,
    supplier: it.supplier,
    isEssential: it.isEssential ? 'TRUE' : 'FALSE',
    notes: it.notes || '',
    createdAt: it.createdAt,
    updatedAt: it.updatedAt,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(itemRows), 'Items');

  // Sheet 3: Movements
  const movementRows = state.movements.map((m) => ({
    id: m.id,
    type: m.type,
    typeLabel: MOVEMENT_TYPE_META[m.type]?.label || m.type,
    itemId: m.itemId,
    itemName: m.itemName,
    quantity: m.quantity,
    signedDelta: m.signedDelta ?? '',
    inputQuantity: m.inputQuantity,
    inputUnit: m.inputUnit,
    fromWarehouse: m.fromWarehouse || '',
    toWarehouse: m.toWarehouse || '',
    unitCost: m.unitCost,
    totalValue: m.totalValue,
    supplier: m.supplier || '',
    employee: m.employee,
    reason: m.reason || '',
    shiftId: m.shiftId || '',
    sourceSaleId: m.sourceSaleId || '',
    sourceWasteId: m.sourceWasteId || '',
    sourceInvoiceId: m.sourceInvoiceId || '',
    sourceStocktakeId: m.sourceStocktakeId || '',
    sourcePurchaseOrderId: m.sourcePurchaseOrderId || '',
    createdAt: m.createdAt,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(movementRows), 'Movements');

  // Sheet 4: OutletInvoices
  const invoiceRows = (state.outletInvoices || []).map((inv) => ({
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    outletName: inv.outletName,
    totalValue: inv.totalValue,
    employee: inv.employee,
    shiftId: inv.shiftId || '',
    notes: inv.notes || '',
    linesJson: JSON.stringify(inv.lines),
    editHistoryJson: JSON.stringify(inv.editHistory || []),
    createdAt: inv.createdAt,
    updatedAt: inv.updatedAt,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(invoiceRows), 'OutletInvoices');

  // Sheet 5: PurchaseOrders
  const poRows = (state.purchaseOrders || []).map((po) => ({
    id: po.id,
    poNumber: po.poNumber,
    supplier: po.supplier,
    status: po.status,
    statusLabel: PO_STATUS_META[po.status]?.label || po.status,
    totalEstimatedCost: po.totalEstimatedCost,
    employee: po.employee,
    notes: po.notes || '',
    linesJson: JSON.stringify(po.lines),
    createdAt: po.createdAt,
    updatedAt: po.updatedAt,
    receivedAt: po.receivedAt || '',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(poRows), 'PurchaseOrders');

  // Sheet 6: Recipes
  const recipeRows = state.recipes.map((r) => ({
    id: r.id,
    name: r.name,
    category: r.category,
    salePrice: r.salePrice,
    defaultWarehouse: r.defaultWarehouse,
    ingredientsCount: r.ingredients.length,
    ingredientsJson: JSON.stringify(r.ingredients),
    notes: r.notes || '',
    updatedAt: r.updatedAt,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(recipeRows), 'Recipes');

  // Sheet 7: Sales
  const saleRows = state.sales.map((s) => ({
    id: s.id,
    productId: s.productId,
    productName: s.productName,
    quantitySold: s.quantitySold,
    unitSalePrice: s.unitSalePrice,
    totalRevenue: s.totalRevenue,
    warehouseId: s.warehouseId,
    shiftId: s.shiftId || '',
    employee: s.employee,
    consumptionApplied: s.consumptionApplied ? 'TRUE' : 'FALSE',
    recipeMissingWarning: s.recipeMissingWarning ? 'TRUE' : 'FALSE',
    breakdownJson: JSON.stringify(s.breakdown),
    notes: s.notes || '',
    createdAt: s.createdAt,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(saleRows), 'Sales');

  // Sheet 8: Stocktakes
  const stocktakeRows = state.stocktakes.map((stk) => ({
    id: stk.id,
    warehouseId: stk.warehouseId,
    shiftId: stk.shiftId || '',
    employee: stk.employee,
    notes: stk.notes || '',
    totalShortageValue: stk.totalShortageValue,
    totalSurplusValue: stk.totalSurplusValue,
    netVarianceValue: stk.netVarianceValue,
    appliedAdjustments: stk.appliedAdjustments ? 'TRUE' : 'FALSE',
    linesJson: JSON.stringify(stk.lines),
    createdAt: stk.createdAt,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(stocktakeRows), 'Stocktakes');

  // Sheet 9: Shifts
  const shiftRows = state.shifts.map((sh) => ({
    id: sh.id,
    type: sh.type,
    typeLabel: SHIFT_TYPE_LABEL[sh.type] || sh.type,
    status: sh.status,
    openedAt: sh.openedAt,
    closedAt: sh.closedAt || '',
    openingEmployee: sh.openingEmployee,
    closingEmployee: sh.closingEmployee || '',
    carriedFromShiftId: sh.carriedFromShiftId || '',
    handoverDiscrepanciesJson: JSON.stringify(sh.handoverDiscrepancies || []),
    openingBalancesJson: JSON.stringify(sh.openingBalances),
    closingBalancesJson: sh.closingBalances ? JSON.stringify(sh.closingBalances) : '',
    countsJson: JSON.stringify(sh.counts),
    totalShortageValue: sh.totalShortageValue ?? '',
    totalSurplusValue: sh.totalSurplusValue ?? '',
    netVarianceValue: sh.netVarianceValue ?? '',
    openingNotes: sh.openingNotes || '',
    closingNotes: sh.closingNotes || '',
    varianceReasons: sh.varianceReasons || '',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(shiftRows), 'Shifts');

  // Sheet 10: Alerts
  const alertRows = (state.alerts || []).map((a) => ({
    id: a.id,
    itemId: a.itemId,
    itemName: a.itemName,
    supplier: a.supplier,
    currentBalance: a.currentBalance,
    minStock: a.minStock,
    unit: a.unit,
    severity: a.severity,
    message: a.message,
    acknowledged: a.acknowledged ? 'TRUE' : 'FALSE',
    poDraftId: a.poDraftId || '',
    createdAt: a.createdAt,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(alertRows), 'Alerts');

  // Sheet 11: AuditLog
  const auditRows = state.auditLog.map((a) => ({
    id: a.id,
    action: a.action,
    entityType: a.entityType,
    entityId: a.entityId || '',
    itemId: a.itemId || '',
    itemName: a.itemName || '',
    shiftId: a.shiftId || '',
    summary: a.summary,
    details: a.details || '',
    employee: a.employee,
    createdAt: a.createdAt,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(auditRows), 'AuditLog');

  // Sheet 12: Warehouses reference
  const whRows = (Object.keys(WAREHOUSE_MAP) as WarehouseId[]).map((id) => ({
    id,
    name: WAREHOUSE_MAP[id].name,
    description: WAREHOUSE_MAP[id].description,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(whRows), 'Warehouses');

  return XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
}

export function downloadFullBackupExcel(state: AppState): string {
  const buf = buildFullBackupWorkbookBuffer(state);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `cafe-inventory-backup-${dateStamp}.xlsx`;
  triggerBrowserDownload(
    new Blob([buf], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    filename
  );
  return filename;
}

export function parseFullBackupWorkbookBuffer(buffer: ArrayBuffer): {
  state: AppState;
  summary: {
    items: number;
    movements: number;
    recipes: number;
    sales: number;
    stocktakes: number;
    shifts: number;
    outletInvoices: number;
    purchaseOrders: number;
    auditLog: number;
  };
} {
  const wb = XLSX.read(buffer, { type: 'array' });
  const requiredSheets = ['Meta', 'Items'];
  for (const sheetName of requiredSheets) {
    if (!wb.Sheets[sheetName]) {
      throw new Error(
        `ملف Excel غير صالح أو لا يطابق هيكل النسخة الاحتياطية (ورقة "${sheetName}" مفقودة).`
      );
    }
  }

  const readSheet = (name: string): Record<string, unknown>[] => {
    const ws = wb.Sheets[name];
    if (!ws) return [];
    return XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
  };

  const meta = readSheet('Meta')[0] || {};
  const rawItems = readSheet('Items');
  const rawMovements = readSheet('Movements');
  const rawInvoices = readSheet('OutletInvoices');
  const rawPOs = readSheet('PurchaseOrders');
  const rawRecipes = readSheet('Recipes');
  const rawSales = readSheet('Sales');
  const rawStocktakes = readSheet('Stocktakes');
  const rawShifts = readSheet('Shifts');
  const rawAlerts = readSheet('Alerts');
  const rawAudits = readSheet('AuditLog');

  const items: InventoryItem[] = rawItems
    .filter((r) => String(r.id || '').trim() && String(r.name || '').trim())
    .map((r) => ({
      id: String(r.id),
      name: String(r.name),
      category: String(r.category || 'other') as InventoryItem['category'],
      unit: String(r.unit || 'pcs') as InventoryItem['unit'],
      balances: {
        main: Number(r.bal_main) || 0,
        cafe: Number(r.bal_cafe) || 0,
        bar: Number(r.bal_bar) || 0,
        kitchen: Number(r.bal_kitchen) || 0,
      },
      minStock: Number(r.minStock) || 0,
      avgCost: Number(r.avgCost) || 0,
      supplier: String(r.supplier || ''),
      isEssential: String(r.isEssential).toUpperCase() === 'TRUE' || r.isEssential === true,
      notes: String(r.notes || ''),
      createdAt: String(r.createdAt || new Date().toISOString()),
      updatedAt: String(r.updatedAt || new Date().toISOString()),
    }));

  const movements: Movement[] = rawMovements
    .filter((r) => String(r.id || '').trim() && String(r.itemId || '').trim())
    .map((r) => ({
      id: String(r.id),
      type: String(r.type) as Movement['type'],
      itemId: String(r.itemId),
      itemName: String(r.itemName || ''),
      quantity: Number(r.quantity) || 0,
      signedDelta: r.signedDelta === '' ? undefined : Number(r.signedDelta),
      inputQuantity: Number(r.inputQuantity) || Number(r.quantity) || 0,
      inputUnit: String(r.inputUnit || 'pcs') as Movement['inputUnit'],
      fromWarehouse: String(r.fromWarehouse || '')
        ? (String(r.fromWarehouse) as WarehouseId)
        : undefined,
      toWarehouse: String(r.toWarehouse || '')
        ? (String(r.toWarehouse) as WarehouseId)
        : undefined,
      unitCost: Number(r.unitCost) || 0,
      totalValue: Number(r.totalValue) || 0,
      supplier: String(r.supplier || '') || undefined,
      employee: String(r.employee || 'غير محدد'),
      reason: String(r.reason || ''),
      shiftId: String(r.shiftId || '') || undefined,
      sourceSaleId: String(r.sourceSaleId || '') || undefined,
      sourceWasteId: String(r.sourceWasteId || '') || undefined,
      sourceInvoiceId: String(r.sourceInvoiceId || '') || undefined,
      sourceStocktakeId: String(r.sourceStocktakeId || '') || undefined,
      sourcePurchaseOrderId: String(r.sourcePurchaseOrderId || '') || undefined,
      createdAt: String(r.createdAt || new Date().toISOString()),
    }));

  const outletInvoices: OutletInvoice[] = rawInvoices
    .filter((r) => String(r.id || '').trim())
    .map((r) => ({
      id: String(r.id),
      invoiceNumber: String(r.invoiceNumber || ''),
      outletName: String(r.outletName || 'المنفذ'),
      totalValue: Number(r.totalValue) || 0,
      employee: String(r.employee || 'غير محدد'),
      shiftId: String(r.shiftId || '') || undefined,
      notes: String(r.notes || ''),
      lines: safeJsonParse(r.linesJson, []),
      editHistory: safeJsonParse(r.editHistoryJson, []),
      createdAt: String(r.createdAt || new Date().toISOString()),
      updatedAt: String(r.updatedAt || new Date().toISOString()),
    }));

  const purchaseOrders: PurchaseOrderDraft[] = rawPOs
    .filter((r) => String(r.id || '').trim())
    .map((r) => ({
      id: String(r.id),
      poNumber: String(r.poNumber || ''),
      supplier: String(r.supplier || ''),
      status: String(r.status || 'draft') as PurchaseOrderDraft['status'],
      totalEstimatedCost: Number(r.totalEstimatedCost) || 0,
      employee: String(r.employee || 'غير محدد'),
      notes: String(r.notes || ''),
      lines: safeJsonParse(r.linesJson, []),
      createdAt: String(r.createdAt || new Date().toISOString()),
      updatedAt: String(r.updatedAt || new Date().toISOString()),
      receivedAt: String(r.receivedAt || '') || undefined,
    }));

  const recipes: RecipeProduct[] = rawRecipes
    .filter((r) => String(r.id || '').trim() && String(r.name || '').trim())
    .map((r) => ({
      id: String(r.id),
      name: String(r.name),
      category: String(r.category || 'أخرى'),
      salePrice: Number(r.salePrice) || 0,
      defaultWarehouse: String(r.defaultWarehouse || 'cafe') as WarehouseId,
      ingredients: safeJsonParse(r.ingredientsJson, []),
      notes: String(r.notes || ''),
      updatedAt: String(r.updatedAt || new Date().toISOString()),
    }));

  const sales: SaleEntry[] = rawSales
    .filter((r) => String(r.id || '').trim())
    .map((r) => ({
      id: String(r.id),
      productId: String(r.productId || ''),
      productName: String(r.productName || ''),
      quantitySold: Number(r.quantitySold) || 0,
      unitSalePrice: Number(r.unitSalePrice) || 0,
      totalRevenue: Number(r.totalRevenue) || 0,
      warehouseId: String(r.warehouseId || 'cafe') as WarehouseId,
      shiftId: String(r.shiftId || '') || undefined,
      employee: String(r.employee || 'غير محدد'),
      consumptionApplied: String(r.consumptionApplied).toUpperCase() === 'TRUE' || r.consumptionApplied === true,
      recipeMissingWarning:
        String(r.recipeMissingWarning).toUpperCase() === 'TRUE' || r.recipeMissingWarning === true,
      breakdown: safeJsonParse(r.breakdownJson, []),
      notes: String(r.notes || ''),
      createdAt: String(r.createdAt || new Date().toISOString()),
    }));

  const stocktakes: StocktakeSession[] = rawStocktakes
    .filter((r) => String(r.id || '').trim())
    .map((r) => ({
      id: String(r.id),
      warehouseId: String(r.warehouseId || 'all') as WarehouseId | 'all',
      shiftId: String(r.shiftId || '') || undefined,
      employee: String(r.employee || 'غير محدد'),
      notes: String(r.notes || ''),
      totalShortageValue: Number(r.totalShortageValue) || 0,
      totalSurplusValue: Number(r.totalSurplusValue) || 0,
      netVarianceValue: Number(r.netVarianceValue) || 0,
      appliedAdjustments:
        String(r.appliedAdjustments).toUpperCase() === 'TRUE' || r.appliedAdjustments === true,
      lines: safeJsonParse(r.linesJson, []),
      createdAt: String(r.createdAt || new Date().toISOString()),
    }));

  const shifts: ShiftRecord[] = rawShifts
    .filter((r) => String(r.id || '').trim())
    .map((r) => ({
      id: String(r.id),
      type: String(r.type || 'morning') as ShiftRecord['type'],
      status: String(r.status || 'closed') as ShiftRecord['status'],
      openedAt: String(r.openedAt || new Date().toISOString()),
      closedAt: String(r.closedAt || '') || undefined,
      openingEmployee: String(r.openingEmployee || 'غير محدد'),
      closingEmployee: String(r.closingEmployee || '') || undefined,
      carriedFromShiftId: String(r.carriedFromShiftId || '') || undefined,
      handoverDiscrepancies: safeJsonParse(r.handoverDiscrepanciesJson, []),
      openingBalances: safeJsonParse(r.openingBalancesJson, {}),
      closingBalances: r.closingBalancesJson
        ? safeJsonParse(r.closingBalancesJson, undefined)
        : undefined,
      counts: safeJsonParse(r.countsJson, []),
      totalShortageValue: r.totalShortageValue === '' ? undefined : Number(r.totalShortageValue),
      totalSurplusValue: r.totalSurplusValue === '' ? undefined : Number(r.totalSurplusValue),
      netVarianceValue: r.netVarianceValue === '' ? undefined : Number(r.netVarianceValue),
      openingNotes: String(r.openingNotes || ''),
      closingNotes: String(r.closingNotes || ''),
      varianceReasons: String(r.varianceReasons || ''),
    }));

  const alerts: SmartAlert[] = rawAlerts
    .filter((r) => String(r.id || '').trim())
    .map((r) => ({
      id: String(r.id),
      itemId: String(r.itemId || ''),
      itemName: String(r.itemName || ''),
      supplier: String(r.supplier || ''),
      currentBalance: Number(r.currentBalance) || 0,
      minStock: Number(r.minStock) || 0,
      unit: String(r.unit || 'pcs') as SmartAlert['unit'],
      severity: String(r.severity) === 'critical' ? 'critical' : 'low',
      message: String(r.message || ''),
      acknowledged: String(r.acknowledged).toUpperCase() === 'TRUE' || r.acknowledged === true,
      poDraftId: String(r.poDraftId || '') || undefined,
      createdAt: String(r.createdAt || new Date().toISOString()),
    }));

  const auditLog: AuditEntry[] = rawAudits
    .filter((r) => String(r.id || '').trim())
    .map((r) => ({
      id: String(r.id),
      action: String(r.action || 'update') as AuditEntry['action'],
      entityType: String(r.entityType || 'system'),
      entityId: String(r.entityId || '') || undefined,
      itemId: String(r.itemId || '') || undefined,
      itemName: String(r.itemName || '') || undefined,
      shiftId: String(r.shiftId || '') || undefined,
      summary: String(r.summary || ''),
      details: String(r.details || '') || undefined,
      employee: String(r.employee || 'غير محدد'),
      createdAt: String(r.createdAt || new Date().toISOString()),
    }));

  const state = validateAndHydrateState({
    version: APP_STATE_VERSION,
    lastSavedAt: new Date().toISOString(),
    settings: {
      cafeName: String(meta.cafeName || 'جرد الكافية'),
      currency: String(meta.currency || 'ج.م'),
      defaultEmployee: String(meta.defaultEmployee || 'المدير المسؤول'),
      userRole: String(meta.userRole) === 'staff' ? 'staff' : 'manager',
      varianceReviewThresholdPercent: Number(meta.varianceReviewThresholdPercent) || 5,
      isTrainingMode: String(meta.isTrainingMode).toUpperCase() === 'TRUE',
    },
    items,
    movements,
    outletInvoices,
    purchaseOrders,
    recipes,
    sales,
    stocktakes,
    shifts,
    alerts,
    auditLog,
  });

  state.auditLog = appendAudit(
    state,
    'backup_import',
    'backup',
    `استيراد نسخة احتياطية Excel (${items.length} صنف، ${movements.length} حركة، ${outletInvoices.length} فاتورة منفذ)`,
    state.settings.defaultEmployee
  );

  return {
    state,
    summary: {
      items: items.length,
      movements: movements.length,
      recipes: recipes.length,
      sales: sales.length,
      stocktakes: stocktakes.length,
      shifts: shifts.length,
      outletInvoices: outletInvoices.length,
      purchaseOrders: purchaseOrders.length,
      auditLog: auditLog.length,
    },
  };
}

export function exportReportToExcel(
  sheetTitle: string,
  headers: string[],
  rows: (string | number)[][],
  filenameBase: string
): void {
  const wb = XLSX.utils.book_new();
  const data = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(data);
  if (!ws['!views']) ws['!views'] = [{}];
  (ws['!views'][0] as Record<string, unknown>).rightToLeft = true;
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(h.length + 6, 16) }));
  XLSX.utils.book_append_sheet(wb, ws, sheetTitle.slice(0, 30));

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerBrowserDownload(
    new Blob([out], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `${filenameBase}-${dateStamp}.xlsx`
  );
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
