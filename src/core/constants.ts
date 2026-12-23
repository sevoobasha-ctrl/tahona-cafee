import type {
  AiImportSection,
  ItemCategory,
  MovementType,
  PurchaseOrderStatus,
  ReportKey,
  ShiftType,
  UnitCode,
  VarianceStatus,
  WarehouseId,
  WarehouseInfo,
} from './types';

export const APP_STATE_VERSION = 2;

export const WAREHOUSES: WarehouseInfo[] = [
  {
    id: 'main',
    name: 'المخزن الرئيسي',
    shortName: 'الرئيسي',
    description: 'الاستلام المركزي والمشتريات الخارجية من الموردين',
  },
  {
    id: 'cafe',
    name: 'مخزون الكافيه',
    shortName: 'الكافيه',
    description: 'فواتير المنفذ، خامات الإسبريسو، والتشغيل اليومي',
  },
  {
    id: 'bar',
    name: 'مخزن البار',
    shortName: 'البار',
    description: 'المشروبات الباردة والعصائر والسيرب والثلج',
  },
  {
    id: 'kitchen',
    name: 'مخزن المطبخ',
    shortName: 'المطبخ',
    description: 'المخبوزات، الحلويات، ومكونات الأطعمة',
  },
];

export const WAREHOUSE_MAP: Record<WarehouseId, WarehouseInfo> = {
  main: WAREHOUSES[0],
  cafe: WAREHOUSES[1],
  bar: WAREHOUSES[2],
  kitchen: WAREHOUSES[3],
};

export const WAREHOUSE_IDS: WarehouseId[] = ['main', 'cafe', 'bar', 'kitchen'];

export const ITEM_CATEGORIES: { id: ItemCategory; label: string }[] = [
  { id: 'coffee', label: 'حبوب وبن وقهوة' },
  { id: 'dairy', label: 'ألبان وكريمة' },
  { id: 'sugar_syrups', label: 'سكريات ونكهات' },
  { id: 'packaging', label: 'أكواب وأغطية وتغليف' },
  { id: 'bar', label: 'خامات البار والعصائر' },
  { id: 'kitchen', label: 'خامات المطبخ والحلويات' },
  { id: 'cleaning', label: 'مستلزمات نظافة' },
  { id: 'other', label: 'أصناف أخرى' },
];

export const CATEGORY_LABEL_MAP: Record<ItemCategory, string> = ITEM_CATEGORIES.reduce(
  (acc, c) => {
    acc[c.id] = c.label;
    return acc;
  },
  {} as Record<ItemCategory, string>
);

export const UNITS: { code: UnitCode; label: string; shortLabel: string }[] = [
  { code: 'g', label: 'جرام', shortLabel: 'جم' },
  { code: 'kg', label: 'كيلوجرام', shortLabel: 'كجم' },
  { code: 'ml', label: 'مليلتر', shortLabel: 'مل' },
  { code: 'l', label: 'لتر', shortLabel: 'لتر' },
  { code: 'pcs', label: 'قطعة / كوب', shortLabel: 'قطعة' },
  { code: 'pack', label: 'عبوة / باكت', shortLabel: 'عبوة' },
  { code: 'box', label: 'علبة / كرتونة', shortLabel: 'علبة' },
];

export const UNIT_LABEL_MAP: Record<UnitCode, string> = UNITS.reduce(
  (acc, u) => {
    acc[u.code] = u.label;
    return acc;
  },
  {} as Record<UnitCode, string>
);

export const UNIT_SHORT_MAP: Record<UnitCode, string> = UNITS.reduce(
  (acc, u) => {
    acc[u.code] = u.shortLabel;
    return acc;
  },
  {} as Record<UnitCode, string>
);

export const MOVEMENT_TYPE_META: Record<
  MovementType,
  { label: string; textClass: string; directionLabel: string }
> = {
  purchase: { label: 'مشتريات خارجية', textClass: 'text-emerald-400', directionLabel: 'وارد' },
  outlet_invoice: { label: 'فاتورة منفذ', textClass: 'text-teal-300', directionLabel: 'وارد منفذ' },
  issue: { label: 'صرف خامات', textClass: 'text-amber-300', directionLabel: 'منصرف' },
  transfer: { label: 'تحويل / صرف للكافيه', textClass: 'text-sky-400', directionLabel: 'تحويل' },
  return_in: { label: 'مرتجع داخلي للمخزن', textClass: 'text-emerald-300', directionLabel: 'وارد' },
  return_out: { label: 'مرتجع للمورد', textClass: 'text-orange-300', directionLabel: 'منصرف' },
  waste: { label: 'هالك يومي', textClass: 'text-rose-400', directionLabel: 'هالك' },
  adjustment: { label: 'تسوية جرد', textClass: 'text-[#DFBC73]', directionLabel: 'تسوية' },
  consumption: { label: 'استهلاك مبيعات', textClass: 'text-[#C6BCB0]', directionLabel: 'استهلاك' },
};

export const SHIFT_TYPE_LABEL: Record<ShiftType, string> = {
  morning: 'الشيفت الصباحي',
  evening: 'الشيفت المسائي',
};

export const PO_STATUS_META: Record<PurchaseOrderStatus, { label: string; textClass: string; bgClass: string }> = {
  draft: { label: 'مسودة', textClass: 'text-[#EAD097]', bgClass: 'bg-[#C9A255]/15 border-[#C9A255]/35' },
  ordered: { label: 'تم الإرسال للمورد', textClass: 'text-sky-300', bgClass: 'bg-sky-500/15 border-sky-500/35' },
  received: { label: 'تم الاستلام بالمخزن', textClass: 'text-emerald-300', bgClass: 'bg-emerald-500/15 border-emerald-500/35' },
  cancelled: { label: 'ملغي', textClass: 'text-rose-300', bgClass: 'bg-rose-500/15 border-rose-500/35' },
};

export const VARIANCE_STATUS_META: Record<
  VarianceStatus,
  { label: string; textClass: string; bgClass: string; borderClass: string }
> = {
  matched: {
    label: 'مطابق',
    textClass: 'text-emerald-400',
    bgClass: 'bg-emerald-500/10',
    borderClass: 'border-emerald-500/30',
  },
  shortage: {
    label: 'عجز',
    textClass: 'text-rose-400',
    bgClass: 'bg-rose-500/10',
    borderClass: 'border-rose-500/30',
  },
  surplus: {
    label: 'زيادة',
    textClass: 'text-sky-400',
    bgClass: 'bg-sky-500/10',
    borderClass: 'border-sky-500/30',
  },
  needs_review: {
    label: 'يحتاج مراجعة',
    textClass: 'text-amber-300',
    bgClass: 'bg-amber-500/10',
    borderClass: 'border-amber-500/30',
  },
};

export const REPORT_DEFINITIONS: { key: ReportKey; label: string; description: string }[] = [
  { key: 'stocktake', label: 'تقرير الجرد', description: 'أرصدة المخازن الحالية والمتوقعة والفعلية' },
  { key: 'movements', label: 'حركة المخزون', description: 'جميع حركات الوارد والمنصرف والتحويل والتسويات' },
  { key: 'in_out', label: 'الوارد والمنصرف', description: 'ملخص فواتير المنفذ والمشتريات والصرف لكل خامة' },
  { key: 'sales_daily', label: 'المبيعات والمقارنة اليومية', description: 'مقارنة مبيعات واستهلاك اليوم باليوم السابق' },
  { key: 'consumption', label: 'الاستهلاك', description: 'الاستهلاك الفعلي المحسوب من المبيعات والوصفات' },
  { key: 'variance', label: 'العجز والزيادة', description: 'ملخص الفروقات الكمية والمالية مع فصل الهالك' },
  { key: 'purchases', label: 'المشتريات', description: 'المشتريات الخارجية وفواتير المنفذ والموردين' },
  { key: 'waste', label: 'الهالك', description: 'الهالك اليومي وأسبابه وقيمته المالية ومقارنته بالأمس' },
  { key: 'shifts', label: 'أداء الشيفتات', description: 'سجل الشيفت الصباحي والمسائي وفروقات التسليم والاستلام' },
];

export const RECIPE_PRODUCT_CATEGORIES = [
  'إسبريسو وقهوة ساخنة',
  'قهوة باردة',
  'مشروبات ساخنة',
  'عصائر وسموذي',
  'مخبوزات وحلويات',
  'أخرى',
];

export const WASTE_REASON_OPTIONS = [
  'انسكاب أو كسر أثناء التشغيل',
  'انتهاء صلاحية / تلف',
  'خطأ في التحضير',
  'جودة غير مطابقة',
  'فقد / تبخير / هدر طبيعي',
  'أخرى',
];

export const DEFAULT_CURRENCY_OPTIONS = ['ج.م', 'ر.س', 'د.إ', 'د.ك', '$'];

export const AI_IMPORT_SECTION_META: Record<
  AiImportSection,
  { label: string; targetDesc: string; textClass: string; bgClass: string; borderClass: string }
> = {
  items: {
    label: 'الأصناف',
    targetDesc: 'قاعدة بيانات الأصناف',
    textClass: 'text-[#EAD097]',
    bgClass: 'bg-[#C9A255]/15',
    borderClass: 'border-[#C9A255]/35',
  },
  stock_balances: {
    label: 'أرصدة المخزون',
    targetDesc: 'أرصدة الأصناف والمخازن',
    textClass: 'text-sky-300',
    bgClass: 'bg-sky-500/10',
    borderClass: 'border-sky-500/30',
  },
  outlet_invoices: {
    label: 'فواتير المنفذ',
    targetDesc: 'سجل فواتير المنفذ (مخزون الكافيه)',
    textClass: 'text-teal-300',
    bgClass: 'bg-teal-500/10',
    borderClass: 'border-teal-500/30',
  },
  purchases: {
    label: 'المشتريات الخارجية',
    targetDesc: 'سجل المشتريات (المخزن الرئيسي)',
    textClass: 'text-emerald-300',
    bgClass: 'bg-emerald-500/10',
    borderClass: 'border-emerald-500/30',
  },
  transfers: {
    label: 'التحويلات',
    targetDesc: 'حركة المخازن والتحويلات',
    textClass: 'text-indigo-300',
    bgClass: 'bg-indigo-500/10',
    borderClass: 'border-indigo-500/30',
  },
  sales: {
    label: 'المبيعات',
    targetDesc: 'سجل المبيعات والاستهلاك',
    textClass: 'text-emerald-400',
    bgClass: 'bg-emerald-500/10',
    borderClass: 'border-emerald-500/30',
  },
  morning_stocktake: {
    label: 'الجرد الصباحي',
    targetDesc: 'جرد الشيفت الصباحي',
    textClass: 'text-amber-300',
    bgClass: 'bg-amber-500/10',
    borderClass: 'border-amber-500/30',
  },
  evening_stocktake: {
    label: 'الجرد المسائي',
    targetDesc: 'جرد الشيفت المسائي',
    textClass: 'text-orange-300',
    bgClass: 'bg-orange-500/10',
    borderClass: 'border-orange-500/30',
  },
  waste: {
    label: 'الهالك',
    targetDesc: 'سجل الهالك والتالف',
    textClass: 'text-rose-300',
    bgClass: 'bg-rose-500/10',
    borderClass: 'border-rose-500/30',
  },
  recipes: {
    label: 'الوصفات',
    targetDesc: 'قاعدة بيانات الوصفات',
    textClass: 'text-purple-300',
    bgClass: 'bg-purple-500/10',
    borderClass: 'border-purple-500/30',
  },
  suppliers: {
    label: 'الموردون',
    targetDesc: 'سجل الموردين',
    textClass: 'text-cyan-300',
    bgClass: 'bg-cyan-500/10',
    borderClass: 'border-cyan-500/30',
  },
  unknown: {
    label: 'غير مفهوم',
    targetDesc: 'يحتاج تصنيفًا يدويًا أو تخطي',
    textClass: 'text-zinc-300',
    bgClass: 'bg-zinc-500/10',
    borderClass: 'border-zinc-500/30',
  },
};

export const AI_IMPORT_SECTIONS: AiImportSection[] = [
  'items',
  'stock_balances',
  'outlet_invoices',
  'purchases',
  'transfers',
  'sales',
  'morning_stocktake',
  'evening_stocktake',
  'waste',
  'recipes',
  'suppliers',
  'unknown',
];
