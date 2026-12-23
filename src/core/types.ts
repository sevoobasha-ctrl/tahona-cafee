export type WarehouseId = 'main' | 'cafe' | 'bar' | 'kitchen';

export type UnitCode = 'g' | 'kg' | 'ml' | 'l' | 'pcs' | 'box' | 'pack';

export type UnitDimension = 'weight' | 'volume' | 'count';

export type ItemCategory =
  | 'coffee'
  | 'dairy'
  | 'sugar_syrups'
  | 'packaging'
  | 'kitchen'
  | 'bar'
  | 'cleaning'
  | 'other';

export type MovementType =
  | 'purchase'
  | 'outlet_invoice'
  | 'issue'
  | 'transfer'
  | 'return_in'
  | 'return_out'
  | 'waste'
  | 'adjustment'
  | 'consumption';

export type ShiftType = 'morning' | 'evening';

export type VarianceStatus = 'matched' | 'shortage' | 'surplus' | 'needs_review';

export type ReportPeriod = 'daily' | 'weekly' | 'monthly' | 'all';

export type ReportKey =
  | 'stocktake'
  | 'movements'
  | 'in_out'
  | 'sales_daily'
  | 'consumption'
  | 'variance'
  | 'purchases'
  | 'waste'
  | 'shifts';

export type AppSection =
  | 'dashboard'
  | 'inventory'
  | 'outlet_invoices'
  | 'movements'
  | 'recipes'
  | 'sales'
  | 'stocktake'
  | 'shifts'
  | 'alerts_po'
  | 'operations_log'
  | 'ai_import'
  | 'reports'
  | 'backup';

export type UserRole = 'manager' | 'staff';

export interface WarehouseInfo {
  id: WarehouseId;
  name: string;
  shortName: string;
  description: string;
}

export interface InventoryItem {
  id: string;
  name: string;
  category: ItemCategory;
  unit: UnitCode;
  balances: Record<WarehouseId, number>;
  minStock: number;
  avgCost: number; // cost per 1 base unit
  supplier: string;
  isEssential: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Movement {
  id: string;
  type: MovementType;
  itemId: string;
  itemName: string;
  quantity: number; // ALWAYS positive in item's base unit (except adjustment which uses signedDelta)
  signedDelta?: number; // used for adjustment rows
  inputQuantity: number; // original user-entered quantity
  inputUnit: UnitCode; // original user-entered unit
  fromWarehouse?: WarehouseId;
  toWarehouse?: WarehouseId;
  unitCost: number; // cost per base unit at time of movement
  totalValue: number; // abs monetary value
  supplier?: string;
  employee: string;
  reason?: string;
  shiftId?: string;
  sourceSaleId?: string; // links consumption rows to sale for idempotency
  sourceWasteId?: string; // links waste rows for idempotency (prevent double deduction)
  sourceInvoiceId?: string; // links outlet invoice rows
  sourceStocktakeId?: string;
  sourcePurchaseOrderId?: string;
  createdAt: string;
}

export interface EditHistoryRecord {
  id: string;
  editedAt: string;
  employee: string;
  summary: string;
}

export interface OutletInvoiceLine {
  itemId: string;
  itemName: string;
  quantity: number;
  unit: UnitCode;
  baseQuantity: number;
  baseUnit: UnitCode;
  unitCost: number; // cost per input unit
  lineTotal: number;
}

export interface OutletInvoice {
  id: string;
  invoiceNumber: string;
  outletName: string;
  lines: OutletInvoiceLine[];
  totalValue: number;
  employee: string;
  shiftId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  editHistory: EditHistoryRecord[];
}

export type PurchaseOrderStatus = 'draft' | 'ordered' | 'received' | 'cancelled';

export interface PurchaseOrderLine {
  itemId: string;
  itemName: string;
  currentBalance: number;
  minStock: number;
  quantity: number;
  unit: UnitCode;
  estimatedUnitCost: number;
  estimatedTotal: number;
}

export interface PurchaseOrderDraft {
  id: string;
  poNumber: string;
  supplier: string;
  status: PurchaseOrderStatus;
  lines: PurchaseOrderLine[];
  totalEstimatedCost: number;
  employee: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  receivedAt?: string;
}

export interface SmartAlert {
  id: string;
  itemId: string;
  itemName: string;
  supplier: string;
  currentBalance: number;
  minStock: number;
  unit: UnitCode;
  severity: 'critical' | 'low';
  message: string;
  acknowledged: boolean;
  poDraftId?: string;
  createdAt: string;
}

export interface RecipeIngredient {
  itemId: string;
  quantity: number;
  unit: UnitCode;
}

export interface RecipeProduct {
  id: string;
  name: string;
  category: string;
  salePrice: number;
  defaultWarehouse: WarehouseId;
  ingredients: RecipeIngredient[];
  notes?: string;
  updatedAt: string;
}

export interface ConsumptionBreakdownLine {
  itemId: string;
  itemName: string;
  baseUnit: UnitCode;
  perUnitBaseQty: number;
  totalBaseQty: number;
  cost: number;
}

export interface SaleEntry {
  id: string;
  productId: string;
  productName: string;
  quantitySold: number;
  unitSalePrice: number;
  totalRevenue: number;
  warehouseId: WarehouseId;
  shiftId?: string;
  employee: string;
  consumptionApplied: boolean;
  recipeMissingWarning: boolean;
  breakdown: ConsumptionBreakdownLine[];
  notes?: string;
  createdAt: string;
}

export interface StocktakeEntry {
  itemId: string;
  itemName: string;
  unit: UnitCode;
  warehouseId: WarehouseId;
  openingBalance: number;
  inbound: number;
  outbound: number;
  consumed: number;
  waste: number; // separated cleanly from outbound (never double-counted!)
  expectedBalance: number;
  actualBalance: number | null;
  actualInputUnit?: UnitCode;
  variance: number; // actual - expected
  variancePercent: number;
  varianceValue: number;
  status: VarianceStatus;
  avgCost: number;
  note?: string;
}

export interface StocktakeSession {
  id: string;
  warehouseId: WarehouseId | 'all';
  shiftId?: string;
  employee: string;
  notes?: string;
  lines: StocktakeEntry[];
  totalShortageValue: number;
  totalSurplusValue: number;
  netVarianceValue: number;
  appliedAdjustments: boolean;
  createdAt: string;
}

export interface ShiftCountInput {
  itemId: string;
  warehouseId: WarehouseId;
  actualBalance: number; // in base unit
  note?: string;
  reviewedAt: string;
}

export interface HandoverDiscrepancy {
  itemId: string;
  itemName: string;
  warehouseId: WarehouseId;
  unit: UnitCode;
  previousClosingBalance: number;
  actualOpeningBalance: number;
  difference: number;
  reason?: string;
  recordedAt: string;
}

export interface ShiftRecord {
  id: string;
  type: ShiftType;
  status: 'open' | 'closed';
  openedAt: string;
  closedAt?: string;
  openingEmployee: string;
  closingEmployee?: string;
  openingBalances: Record<string, Record<WarehouseId, number>>;
  closingBalances?: Record<string, Record<WarehouseId, number>>;
  carriedFromShiftId?: string;
  handoverDiscrepancies?: HandoverDiscrepancy[];
  counts: ShiftCountInput[];
  totalShortageValue?: number;
  totalSurplusValue?: number;
  netVarianceValue?: number;
  openingNotes?: string;
  closingNotes?: string;
  varianceReasons?: string;
}

export type AuditAction =
  | 'create'
  | 'update'
  | 'delete'
  | 'movement'
  | 'outlet_invoice'
  | 'purchase_order'
  | 'sale'
  | 'sale_reversal'
  | 'waste'
  | 'stocktake'
  | 'shift_open'
  | 'shift_close'
  | 'handover_diff'
  | 'backup_export'
  | 'backup_import'
  | 'ai_import'
  | 'ai_import_rollback'
  | 'training_load'
  | 'reset';

export interface AuditEntry {
  id: string;
  action: AuditAction;
  entityType: string;
  entityId?: string;
  itemId?: string;
  itemName?: string;
  shiftId?: string;
  summary: string;
  details?: string;
  employee: string;
  createdAt: string;
}

export interface DailyInsight {
  id: string;
  kind: 'alert' | 'warning' | 'positive' | 'info';
  title: string;
  message: string;
  actionSection?: AppSection;
  actionLabel?: string;
  itemId?: string;
}

export interface SupplierRecord {
  id: string;
  name: string;
  phone?: string;
  notes?: string;
  updatedAt: string;
}

export type AiImportSection =
  | 'items'
  | 'stock_balances'
  | 'outlet_invoices'
  | 'purchases'
  | 'transfers'
  | 'sales'
  | 'morning_stocktake'
  | 'evening_stocktake'
  | 'waste'
  | 'recipes'
  | 'suppliers'
  | 'unknown';

export type AiRecordResolution = 'create_new' | 'merge_existing' | 'update_existing' | 'skip';

export interface AiImportDuplicateFlag {
  kind: 'exact_item' | 'possible_synonym' | 'duplicate_invoice' | 'duplicate_movement' | 'balance_conflict' | 'unit_mismatch' | 'unconfirmed_pack_size' | 'missing_data';
  severity: 'info' | 'warning' | 'error';
  message: string;
  matchedEntityId?: string;
  matchedEntityName?: string;
}

export interface AiImportRecipeIngredientDraft {
  itemName: string;
  quantity: number;
  unit: string;
}

export interface AiImportRecord {
  id: string;
  sourceFileName: string;
  sourceSheetName?: string;
  rowIndex?: number;
  detectedSection: AiImportSection;
  targetSection: AiImportSection; // editable by user before commit
  confidence: number; // 0..1
  reasoning: string;
  rawText?: string;
  // Normalized extracted fields
  name: string; // item name / product name / supplier name
  category?: ItemCategory;
  quantity?: number | null;
  unit?: string; // raw or normalized unit code
  normalizedUnit?: UnitCode;
  packSize?: number | null; // explicit pieces per box/pack (never guessed!)
  warehouseId?: WarehouseId;
  fromWarehouse?: WarehouseId;
  toWarehouse?: WarehouseId;
  date?: string; // ISO date string or YYYY-MM-DD
  unitPrice?: number | null;
  totalPrice?: number | null;
  minStock?: number | null;
  supplier?: string;
  invoiceNumber?: string;
  employee?: string;
  reason?: string;
  notes?: string;
  phone?: string;
  ingredients?: AiImportRecipeIngredientDraft[];
  // Local safety enrichment
  flags: AiImportDuplicateFlag[];
  resolution: AiRecordResolution;
  matchedItemId?: string;
  matchedEntityId?: string;
  needsReview: boolean;
  approved: boolean;
  // Optional error message if failed during apply
  applyError?: string;
}

export interface AiImportFileSummary {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sheetNames?: string[];
  rowCount: number;
  archiveId?: string;
}

export interface AiImportAnalysisResponse {
  model: string;
  summary: string;
  crossFileRelations: string[];
  warnings: string[];
  records: AiImportRecord[];
  ununderstoodNotes: string[];
  totalRowsScanned: number;
}

export interface AiImportResultReport {
  importedCount: number;
  newItemsCount: number;
  updatedCount: number;
  skippedDuplicatesCount: number;
  needsReviewCount: number;
  errors: string[];
  bySection: Record<string, number>;
}

export interface AiImportRollbackSnapshot {
  items: InventoryItem[];
  movements: Movement[];
  recipes: RecipeProduct[];
  sales: SaleEntry[];
  stocktakes: StocktakeSession[];
  shifts: ShiftRecord[];
  outletInvoices: OutletInvoice[];
  purchaseOrders: PurchaseOrderDraft[];
  alerts: SmartAlert[];
  suppliers: SupplierRecord[];
}

export interface AiImportHistoryEntry {
  id: string;
  createdAt: string;
  employee: string;
  model: string;
  files: AiImportFileSummary[];
  report: AiImportResultReport;
  rolledBack: boolean;
  rolledBackAt?: string;
  rollbackSnapshot?: AiImportRollbackSnapshot;
}

export interface AppSettings {
  cafeName: string;
  currency: string;
  defaultEmployee: string;
  userRole: UserRole;
  varianceReviewThresholdPercent: number;
  isTrainingMode: boolean;
}

export interface AppState {
  version: number;
  lastSavedAt: string;
  settings: AppSettings;
  items: InventoryItem[];
  movements: Movement[];
  recipes: RecipeProduct[];
  sales: SaleEntry[];
  stocktakes: StocktakeSession[];
  shifts: ShiftRecord[];
  outletInvoices: OutletInvoice[];
  purchaseOrders: PurchaseOrderDraft[];
  alerts: SmartAlert[];
  suppliers: SupplierRecord[];
  aiImportHistory: AiImportHistoryEntry[];
  auditLog: AuditEntry[];
}
