import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStocktakeEntry,
  closeShift,
  computeExpectedStocktakeLines,
  createInitialEmptyState,
  createPurchaseOrderFromItem,
  getActiveShift,
  getTotalItemBalance,
  openShift,
  receivePurchaseOrderDraft,
  recordDailyWaste,
  recordMovement,
  recordOutletInvoice,
  recordSale,
  saveStocktakeSession,
  updateOutletInvoice,
  updateShiftCount,
  upsertInventoryItem,
  upsertRecipe,
} from './inventoryEngine';
import {
  computeDailySalesComparison,
  computeDailyWasteComparison,
  generateDailyInsights,
} from './insightsEngine';
import { convertUnit } from './units';
import {
  buildFullBackupWorkbookBuffer,
  parseFullBackupWorkbookBuffer,
} from '../services/excelService';
import { validateAndHydrateState } from '../services/storageAdapter';

test('unit conversions convert kg<->g and l<->ml and reject incompatible units', () => {
  assert.equal(convertUnit(1, 'kg', 'g'), 1000);
  assert.equal(convertUnit(720, 'g', 'kg'), 0.72);
  assert.equal(convertUnit(1.5, 'l', 'ml'), 1500);
  assert.equal(convertUnit(250, 'ml', 'l'), 0.25);
  assert.throws(() => convertUnit(100, 'g', 'ml'));
  assert.throws(() => convertUnit(1, 'box', 'pcs'));
});

test('Update Test 1: Outlet invoice adds coffee directly to cafe stock, editable by manager with editHistory', () => {
  let state = createInitialEmptyState();
  state = upsertInventoryItem(
    state,
    {
      name: 'بن إسبريسو',
      category: 'coffee',
      unit: 'g',
      minStock: 1500,
      avgCost: 0.75,
      supplier: 'المنفذ',
      isEssential: true,
      initialBalances: { main: 0, cafe: 500 },
    },
    'أحمد'
  );
  const coffeeId = state.items[0].id;

  state = recordOutletInvoice(state, {
    invoiceNumber: 'OUT-101',
    outletName: 'منفذ النخبة',
    lines: [{ itemId: coffeeId, quantity: 2, unit: 'kg', unitCost: 760 }],
    employee: 'أحمد',
  });

  // 500 + 2000 = 2500 g in cafe, main untouched (0)
  assert.equal(state.items[0].balances.cafe, 2500);
  assert.equal(state.items[0].balances.main, 0);
  assert.equal(state.outletInvoices.length, 1);

  const invId = state.outletInvoices[0].id;

  // Manager can edit invoice from 2 kg -> 2.5 kg (+500g delta)
  state = updateOutletInvoice(state, {
    invoiceId: invId,
    invoiceNumber: 'OUT-101',
    outletName: 'منفذ النخبة',
    lines: [{ itemId: coffeeId, quantity: 2.5, unit: 'kg', unitCost: 760 }],
    employee: 'أحمد',
    editReason: 'إضافة نصف كيلو إضافي حسب الوزن الفعلي',
  });
  assert.equal(state.items[0].balances.cafe, 3000);
  assert.equal(state.outletInvoices[0].editHistory.length, 1);

  // Staff role is blocked from editing invoices
  const staffState = { ...state, settings: { ...state.settings, userRole: 'staff' as const } };
  assert.throws(() =>
    updateOutletInvoice(staffState, {
      invoiceId: invId,
      invoiceNumber: 'OUT-101',
      outletName: 'منفذ النخبة',
      lines: [{ itemId: coffeeId, quantity: 1, unit: 'kg', unitCost: 760 }],
      employee: 'سارة',
      editReason: 'تعديل غير مصرح',
    })
  );
});

test('Update Test 2 & 3: External purchase goes to main warehouse, dispatch updates both warehouses atomically', () => {
  let state = createInitialEmptyState();
  state = upsertInventoryItem(
    state,
    {
      name: 'لبن طازج',
      category: 'dairy',
      unit: 'ml',
      minStock: 4000,
      avgCost: 0.04,
      supplier: 'مزارع الوادي',
      isEssential: true,
    },
    'أحمد'
  );
  const milkId = state.items[0].id;

  // External purchase -> main warehouse (10 L = 10000 ml)
  state = recordMovement(state, {
    type: 'purchase',
    itemId: milkId,
    inputQuantity: 10,
    inputUnit: 'l',
    toWarehouse: 'main',
    totalPurchaseCost: 420,
    supplier: 'مزارع الوادي',
    employee: 'أحمد',
  });
  assert.equal(state.items[0].balances.main, 10000);
  assert.equal(state.items[0].balances.cafe, 0);

  // Dispatch 3 L from main -> cafe
  state = recordMovement(state, {
    type: 'transfer',
    itemId: milkId,
    inputQuantity: 3,
    inputUnit: 'l',
    fromWarehouse: 'main',
    toWarehouse: 'cafe',
    employee: 'سارة',
  });
  assert.equal(state.items[0].balances.main, 7000);
  assert.equal(state.items[0].balances.cafe, 3000);
});

test('Update Test 4 & 5: Sales consumption + daily waste deducted ONCE in exact expected formula', () => {
  let state = createInitialEmptyState();
  state = upsertInventoryItem(
    state,
    {
      name: 'لبن',
      category: 'dairy',
      unit: 'ml',
      minStock: 2000,
      avgCost: 0.04,
      supplier: 'مزارع الوادي',
      isEssential: true,
      initialBalances: { cafe: 10000 },
    },
    'أحمد'
  );
  const milkId = state.items[0].id;

  state = upsertRecipe(
    state,
    {
      name: 'لاتيه',
      category: 'إسبريسو وقهوة ساخنة',
      salePrice: 60,
      defaultWarehouse: 'cafe',
      ingredients: [{ itemId: milkId, quantity: 200, unit: 'ml' }],
    },
    'أحمد'
  );

  state = openShift(state, { type: 'morning', employee: 'أحمد' });
  const shift = getActiveShift(state)!;

  // Sell 10 lattes = 2000 ml consumed
  state = recordSale(state, {
    id: 'sale_10',
    productId: state.recipes[0].id,
    quantitySold: 10,
    warehouseId: 'cafe',
    employee: 'سارة',
  });

  // Record 500 ml waste with idempotency ID
  state = recordDailyWaste(state, {
    wasteId: 'wst_once',
    itemId: milkId,
    quantity: 0.5,
    unit: 'l',
    warehouseId: 'cafe',
    reason: 'انسكاب',
    employee: 'سارة',
  });

  // Duplicate waste ID MUST throw
  assert.throws(() =>
    recordDailyWaste(state, {
      wasteId: 'wst_once',
      itemId: milkId,
      quantity: 0.5,
      unit: 'l',
      warehouseId: 'cafe',
      reason: 'تكرار بالخطأ',
      employee: 'سارة',
    })
  );

  // Verify real balance = 10000 - 2000 - 500 = 7500
  assert.equal(state.items[0].balances.cafe, 7500);

  // Verify stocktake expected formula separates waste and does NOT double-count it:
  // Opening(10000) + In(0) - Out(0) - Consumed(2000) - Waste(500) = Expected(7500)
  const line = computeExpectedStocktakeLines(state, 'cafe', shift.id).find(
    (l) => l.item.id === milkId
  )!;
  assert.equal(line.outbound, 0);
  assert.equal(line.consumed, 2000);
  assert.equal(line.waste, 500);
  assert.equal(line.expectedBalance, 7500);

  // Actual count = 7300 -> shortage of -200 ml (-8 currency)
  const entry = buildStocktakeEntry(line, 7300, 'فرق جرد');
  assert.equal(entry.variance, -200);
  assert.equal(entry.varianceValue, -8);
  assert.equal(entry.status, 'shortage');
});

test('Update Test 6 & 7: Morning close carries over to Evening with handover discrepancy recording', () => {
  let state = createInitialEmptyState();
  state = upsertInventoryItem(
    state,
    {
      name: 'بن أساسي',
      category: 'coffee',
      unit: 'g',
      minStock: 200,
      avgCost: 0.8,
      supplier: 'محمصة',
      isEssential: true,
      initialBalances: { cafe: 1000 },
    },
    'أحمد'
  );
  const itemId = state.items[0].id;

  state = openShift(state, { type: 'morning', employee: 'أحمد' });
  const morning = getActiveShift(state)!;
  assert.throws(() => closeShift(state, { shiftId: morning.id, closingEmployee: 'أحمد' }));

  state = updateShiftCount(state, morning.id, itemId, 'cafe', 950, 'جرد نهاية الصباح');
  state = closeShift(state, {
    shiftId: morning.id,
    closingEmployee: 'أحمد',
    applyCountAdjustments: true,
  });

  // Open evening shift with actual handover count 920 (-30g handover discrepancy)
  state = openShift(state, {
    type: 'evening',
    employee: 'سارة',
    handoverOverrides: [
      { itemId, warehouseId: 'cafe', actualBalance: 920, reason: 'فرق وزن أثناء الاستلام' },
    ],
  });
  const evening = getActiveShift(state)!;
  assert.equal(evening.carriedFromShiftId, morning.id);
  assert.equal(evening.openingBalances[itemId].cafe, 920);
  assert.equal(evening.handoverDiscrepancies?.length, 1);
  assert.equal(evening.handoverDiscrepancies?.[0].difference, -30);
});

test('Smart Alerts & Draft Purchase Order creation and receiving into main warehouse', () => {
  let state = createInitialEmptyState();
  state = upsertInventoryItem(
    state,
    {
      name: 'أكواب 12oz',
      category: 'packaging',
      unit: 'pcs',
      minStock: 100,
      avgCost: 2,
      supplier: 'باك برو',
      isEssential: true,
      initialBalances: { main: 40, cafe: 20 },
    },
    'أحمد'
  );
  const cupsId = state.items[0].id;

  // Balance 60 <= minStock 100 -> smart alert auto-created!
  assert.equal(state.alerts.length, 1);
  assert.equal(state.alerts[0].severity, 'low');

  // Create draft PO from alert
  state = createPurchaseOrderFromItem(state, cupsId, 'أحمد', 200);
  assert.equal(state.purchaseOrders.length, 1);
  assert.equal(state.purchaseOrders[0].status, 'draft');
  const poId = state.purchaseOrders[0].id;

  // Receive PO -> adds 200 pcs into main warehouse & auto-resolves low-stock alert!
  state = receivePurchaseOrderDraft(state, poId, 'أحمد');
  assert.equal(state.purchaseOrders[0].status, 'received');
  assert.equal(state.items[0].balances.main, 240);
  assert.equal(getTotalItemBalance(state.items[0]), 260);
  assert.equal(state.alerts.length, 0);
});

test('Daily Sales, Waste comparisons, Insights engine & v1->v2 Excel round-trip migration', () => {
  const now = new Date();
  const yesterday = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();

  let state = createInitialEmptyState();
  state = upsertInventoryItem(
    state,
    {
      name: 'لبن',
      category: 'dairy',
      unit: 'ml',
      minStock: 500,
      avgCost: 0.04,
      supplier: 'الوادي',
      isEssential: false,
      initialBalances: { cafe: 10000 },
    },
    'أحمد'
  );
  const milkId = state.items[0].id;
  state = upsertRecipe(
    state,
    {
      name: 'لاتيه',
      category: 'إسبريسو وقهوة ساخنة',
      salePrice: 50,
      defaultWarehouse: 'cafe',
      ingredients: [{ itemId: milkId, quantity: 200, unit: 'ml' }],
    },
    'أحمد'
  );
  state = recordSale(state, {
    productId: state.recipes[0].id,
    quantitySold: 10,
    warehouseId: 'cafe',
    employee: 'أحمد',
    createdAt: yesterday,
  });
  state = recordSale(state, {
    productId: state.recipes[0].id,
    quantitySold: 20,
    warehouseId: 'cafe',
    employee: 'أحمد',
    createdAt: now.toISOString(),
  });
  state = recordDailyWaste(state, {
    itemId: milkId,
    quantity: 1,
    unit: 'l',
    reason: 'انتهاء صلاحية',
    employee: 'أحمد',
    createdAt: yesterday,
  });
  state = recordDailyWaste(state, {
    itemId: milkId,
    quantity: 0.5,
    unit: 'l',
    reason: 'انسكاب',
    employee: 'أحمد',
    createdAt: now.toISOString(),
  });

  const salesComp = computeDailySalesComparison(state, now);
  assert.equal(salesComp.todayRevenue, 1000);
  assert.equal(salesComp.yesterdayRevenue, 500);
  assert.equal(salesComp.revenueChangePercent, 100);

  const wasteComp = computeDailyWasteComparison(state, now);
  assert.equal(wasteComp.todayWasteValue, 20);
  assert.equal(wasteComp.yesterdayWasteValue, 40);
  assert.ok(wasteComp.diffValue < 0);

  const insights = generateDailyInsights(state, now);
  assert.ok(insights.length >= 2);

  // Full Excel round-trip preserves everything
  const buf = buildFullBackupWorkbookBuffer(state);
  const { state: restored } = parseFullBackupWorkbookBuffer(buf);
  assert.equal(restored.items.length, 1);
  assert.equal(restored.sales.length, 2);

  // Safe v1 migration test (missing new arrays must NOT crash or wipe items)
  const legacyV1 = {
    version: 1,
    items: state.items,
    movements: state.movements,
    recipes: state.recipes,
    sales: state.sales,
  };
  const migrated = validateAndHydrateState(legacyV1);
  assert.equal(migrated.items.length, 1);
  assert.deepEqual(migrated.outletInvoices, []);
  assert.deepEqual(migrated.purchaseOrders, []);
});
