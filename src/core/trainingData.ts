import { APP_STATE_VERSION } from './constants';
import {
  createInitialEmptyState,
  createPurchaseOrderFromItem,
  openShift,
  recordDailyWaste,
  recordMovement,
  recordOutletInvoice,
  recordSale,
  upsertInventoryItem,
  upsertRecipe,
} from './inventoryEngine';
import type { AppState } from './types';

/**
 * Generates a clearly-flagged TRAINING dataset (never presented as real cafe data).
 * Only triggered when the user explicitly clicks "تحميل بيانات تدريبية".
 */
export function buildTrainingSampleState(currency = 'ج.م'): AppState {
  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();
  const yesterday = new Date(now.getTime() - 24 * 3600 * 1000);
  yesterday.setHours(14, 0, 0, 0);
  const yesterdayIso = yesterday.toISOString();

  let state = createInitialEmptyState();
  state = {
    ...state,
    version: APP_STATE_VERSION,
    settings: {
      cafeName: 'كافيه الميدان (بيانات تدريبية)',
      currency,
      defaultEmployee: 'أحمد محمود',
      userRole: 'manager',
      varianceReviewThresholdPercent: 5,
      isTrainingMode: true,
    },
  };

  state = upsertInventoryItem(
    state,
    {
      name: 'بن إسبريسو مختص',
      category: 'coffee',
      unit: 'g',
      minStock: 2500,
      avgCost: 0.75,
      supplier: 'محمصة النخبة',
      isEssential: true,
      notes: 'تخزين في وعاء محكم الإغلاق',
      initialBalances: { main: 1200, cafe: 900, bar: 0, kitchen: 0 },
    },
    'أحمد محمود',
    hoursAgo(48)
  );

  state = upsertInventoryItem(
    state,
    {
      name: 'لبن طازج كامل الدسم',
      category: 'dairy',
      unit: 'ml',
      minStock: 10000,
      avgCost: 0.042,
      supplier: 'مزارع الوادي',
      isEssential: true,
      initialBalances: { main: 12000, cafe: 18000, bar: 2000, kitchen: 1000 },
    },
    'أحمد محمود',
    hoursAgo(48)
  );

  state = upsertInventoryItem(
    state,
    {
      name: 'سكر أبيض ناعم',
      category: 'sugar_syrups',
      unit: 'g',
      minStock: 2000,
      avgCost: 0.035,
      supplier: 'شركة التموين الحديثة',
      isEssential: true,
      initialBalances: { main: 5000, cafe: 1500, bar: 500, kitchen: 1000 },
    },
    'أحمد محمود',
    hoursAgo(48)
  );

  state = upsertInventoryItem(
    state,
    {
      name: 'أكواب ورقية 12 أونز',
      category: 'packaging',
      unit: 'pcs',
      minStock: 180,
      avgCost: 1.8,
      supplier: 'باك برو للتغليف',
      isEssential: true,
      initialBalances: { main: 100, cafe: 60, bar: 20, kitchen: 0 },
    },
    'أحمد محمود',
    hoursAgo(48)
  );

  state = upsertInventoryItem(
    state,
    {
      name: 'أغطية أكواب 12 أونز',
      category: 'packaging',
      unit: 'pcs',
      minStock: 100,
      avgCost: 0.7,
      supplier: 'باك برو للتغليف',
      isEssential: true,
      initialBalances: { main: 400, cafe: 120, bar: 50, kitchen: 0 },
    },
    'أحمد محمود',
    hoursAgo(48)
  );

  state = upsertInventoryItem(
    state,
    {
      name: 'سيرب فانيليا',
      category: 'sugar_syrups',
      unit: 'ml',
      minStock: 750,
      avgCost: 0.22,
      supplier: 'بيت النكهات',
      isEssential: false,
      initialBalances: { main: 1500, cafe: 600, bar: 300, kitchen: 0 },
    },
    'أحمد محمود',
    hoursAgo(48)
  );

  state = upsertInventoryItem(
    state,
    {
      name: 'كرواسون زبدة مجمد',
      category: 'kitchen',
      unit: 'pcs',
      minStock: 20,
      avgCost: 14,
      supplier: 'مخبوزات لابور',
      isEssential: false,
      initialBalances: { main: 18, cafe: 0, bar: 0, kitchen: 12 },
    },
    'أحمد محمود',
    hoursAgo(48)
  );

  const byName = (n: string) => state.items.find((i) => i.name === n)!.id;

  // Recipes (training only)
  state = upsertRecipe(
    state,
    {
      name: 'لاتيه ساخن (تدريبي)',
      category: 'إسبريسو وقهوة ساخنة',
      salePrice: 65,
      defaultWarehouse: 'cafe',
      ingredients: [
        { itemId: byName('بن إسبريسو مختص'), quantity: 18, unit: 'g' },
        { itemId: byName('لبن طازج كامل الدسم'), quantity: 200, unit: 'ml' },
        { itemId: byName('سكر أبيض ناعم'), quantity: 10, unit: 'g' },
        { itemId: byName('أكواب ورقية 12 أونز'), quantity: 1, unit: 'pcs' },
        { itemId: byName('أغطية أكواب 12 أونز'), quantity: 1, unit: 'pcs' },
      ],
      notes: 'وصفة تدريبية قابلة للتعديل الكامل من قبل مسؤول الكافيه',
    },
    'أحمد محمود',
    hoursAgo(36)
  );

  state = upsertRecipe(
    state,
    {
      name: 'آيس سبانيش لاتيه (بدون وصفة)',
      category: 'قهوة باردة',
      salePrice: 78,
      defaultWarehouse: 'bar',
      ingredients: [],
      notes: 'مثال لصنف لم تُسجّل مقاديره بعد',
    },
    'أحمد محمود',
    hoursAgo(36)
  );

  const latteId = state.recipes.find((r) => r.name.includes('لاتيه ساخن'))!.id;

  // Yesterday's sales & waste (for daily comparisons + insights!)
  state = recordSale(
    state,
    {
      productId: latteId,
      quantitySold: 28,
      warehouseId: 'cafe',
      employee: 'منى حسن',
      notes: 'مبيعات أمس (تدريبي)',
      createdAt: yesterdayIso,
    },
    yesterdayIso
  );

  state = recordDailyWaste(state, {
    itemId: byName('لبن طازج كامل الدسم'),
    quantity: 1,
    unit: 'l',
    warehouseId: 'cafe',
    reason: 'انتهاء صلاحية / تلف',
    employee: 'منى حسن',
    createdAt: yesterdayIso,
  });

  // Open today's Morning Shift
  state = openShift(
    state,
    {
      type: 'morning',
      employee: 'أحمد محمود',
      notes: 'شيفت صباحي تدريبي لتجربة الفواتير والجرد والتنبيهات',
    },
    hoursAgo(5)
  );

  // Outlet Invoice (auto-adds directly to `cafe`!)
  state = recordOutletInvoice(
    state,
    {
      invoiceNumber: 'INV-1042',
      outletName: 'منفذ محمصة النخبة',
      lines: [
        {
          itemId: byName('بن إسبريسو مختص'),
          quantity: 1,
          unit: 'kg',
          unitCost: 760,
        },
        {
          itemId: byName('أكواب ورقية 12 أونز'),
          quantity: 100,
          unit: 'pcs',
          unitCost: 1.85,
        },
      ],
      employee: 'أحمد محمود',
      notes: 'توريد صباحي عبر فاتورة المنفذ (تدريبي)',
      createdAt: hoursAgo(4.5),
    },
    hoursAgo(4.5)
  );

  // External Purchase → Main warehouse
  state = recordMovement(
    state,
    {
      type: 'purchase',
      itemId: byName('لبن طازج كامل الدسم'),
      inputQuantity: 6,
      inputUnit: 'l',
      toWarehouse: 'main',
      totalPurchaseCost: 252,
      supplier: 'مزارع الوادي',
      employee: 'أحمد محمود',
      reason: 'شراء خارجي للمخزن الرئيسي (تدريبي)',
      createdAt: hoursAgo(4),
    },
    hoursAgo(4)
  );

  // Dispatch from Main → Cafe
  state = recordMovement(
    state,
    {
      type: 'transfer',
      itemId: byName('سكر أبيض ناعم'),
      inputQuantity: 1,
      inputUnit: 'kg',
      fromWarehouse: 'main',
      toWarehouse: 'cafe',
      employee: 'سارة علي',
      reason: 'صرف من المخزن الرئيسي للكافيه (تدريبي)',
      createdAt: hoursAgo(3.5),
    },
    hoursAgo(3.5)
  );

  // Today's sales (higher than yesterday -> positive insight!)
  state = recordSale(
    state,
    {
      productId: latteId,
      quantitySold: 40,
      warehouseId: 'cafe',
      employee: 'سارة علي',
      notes: 'مبيعات الفترة الصباحية (تدريبي)',
      createdAt: hoursAgo(2),
    },
    hoursAgo(2)
  );

  // Today's waste (lower than yesterday -> positive waste insight!)
  state = recordDailyWaste(state, {
    itemId: byName('لبن طازج كامل الدسم'),
    quantity: 0.4,
    unit: 'l',
    warehouseId: 'cafe',
    reason: 'انسكاب أو كسر أثناء التشغيل',
    employee: 'سارة علي',
    createdAt: hoursAgo(1.5),
  });

  // Pre-create one sample draft PO from low-stock coffee item
  state = createPurchaseOrderFromItem(
    state,
    byName('بن إسبريسو مختص'),
    'أحمد محمود',
    5000,
    hoursAgo(1)
  );

  return {
    ...state,
    auditLog: [
      {
        id: 'aud_training_flag',
        action: 'training_load',
        entityType: 'system',
        summary: 'تم تحميل بيانات تدريبية تجريبية فقط',
        details: 'هذه الأرقام مخصصة للتدريب واختبار المزايا الجديدة وليست بيانات فعلية للكافيه.',
        employee: 'المستخدم',
        createdAt: now.toISOString(),
      },
      ...state.auditLog,
    ],
  };
}
