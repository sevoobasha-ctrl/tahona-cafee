import {
  appendAudit,
  buildStocktakeEntry,
  computeExpectedStocktakeLines,
  recordDailyWaste,
  recordMovement,
  recordOutletInvoice,
  recordSale,
  saveStocktakeSession,
  syncSmartAlerts,
  upsertInventoryItem,
  upsertRecipe,
} from './inventoryEngine';
import type {
  AiImportAnalysisResponse,
  AiImportDuplicateFlag,
  AiImportFileSummary,
  AiImportHistoryEntry,
  AiImportRecord,
  AiImportResultReport,
  AiImportRollbackSnapshot,
  AiImportSection,
  AiRecordResolution,
  AppState,
  InventoryItem,
  SupplierRecord,
  UnitCode,
  WarehouseId,
} from './types';
import { convertUnit, createId, roundMoney, roundQty } from './units';

/**
 * Known multi-language / spelling synonym groups for coffee shop inventory.
 * IMPORTANT: These NEVER auto-merge; they only flag candidates for user review!
 */
const SYNONYM_GROUPS: string[][] = [
  ['لبن', 'حليب', 'milk', 'fresh milk', 'لبن طازج', 'حليب طازج'],
  ['سكر', 'sugar', 'سكر ابيض', 'سكر ناعم'],
  ['بن', 'قهوه', 'coffee', 'espresso', 'اسبريسو', 'بن اسبريسو'],
  ['كوب', 'اكواب', 'كاس', 'cup', 'cups'],
  ['غطاء', 'اغطيه', 'lid', 'lids'],
  ['سيرب', 'شراب', 'syrup', 'فانيليا', 'vanilla'],
  ['مياه', 'ماء', 'water'],
  ['شاي', 'tea'],
  ['شوكولاته', 'كاكاو', 'chocolate', 'cocoa'],
  ['كرواسون', 'croissant'],
  ['ثلج', 'ice'],
];

export function normalizeArabicName(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // remove tashkeel
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\-_()\/\\,.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeUnitString(raw?: string): UnitCode | undefined {
  if (!raw) return undefined;
  const u = normalizeArabicName(raw);
  if (['g', 'gm', 'gram', 'grams', 'جم', 'جرام', 'غرام', 'غ'].includes(u)) return 'g';
  if (['kg', 'kilo', 'kilogram', 'كجم', 'كيلو', 'كيلوجرام', 'كيلوغرام', 'كج'].includes(u)) return 'kg';
  if (['ml', 'milliliter', 'مل', 'ملي', 'ملليلتر'].includes(u)) return 'ml';
  if (['l', 'lt', 'ltr', 'liter', 'litre', 'لتر', 'لترات'].includes(u)) return 'l';
  if (['pcs', 'pc', 'piece', 'pieces', 'قطعه', 'قطعة', 'حبه', 'حبة', 'كوب', 'عدد', 'وحده'].includes(u)) return 'pcs';
  if (['box', 'carton', 'كرتونه', 'كرتونة', 'صندوق', 'علبه', 'علبة', 'بوكس'].includes(u)) return 'box';
  if (['pack', 'pkt', 'bag', 'packet', 'عبوه', 'عبوة', 'باكت', 'باكيت', 'كيس', 'ظرف'].includes(u)) return 'pack';
  return undefined;
}

export interface ItemMatchResult {
  kind: 'none' | 'exact' | 'possible_synonym';
  item?: InventoryItem;
  reason?: string;
}

/**
 * Matches a candidate item name against existing items conservatively.
 * - Exact normalized match -> 'exact'
 * - Distinct variants like "بن تركي" vs "بن تركي فاتح" -> 'possible_synonym' (never auto-merged!)
 * - Known synonyms like "لبن" vs "حليب" vs "Milk" -> 'possible_synonym' (never auto-merged!)
 */
export function checkItemMatch(candidateName: string, existingItems: InventoryItem[]): ItemMatchResult {
  const normCand = normalizeArabicName(candidateName);
  if (!normCand) return { kind: 'none' };

  for (const item of existingItems) {
    if (normalizeArabicName(item.name) === normCand) {
      return { kind: 'exact', item };
    }
  }

  // Check synonym groups
  for (const group of SYNONYM_GROUPS) {
    const normGroup = group.map(normalizeArabicName);
    const candMatchesGroup = normGroup.some(
      (g) => normCand === g || normCand.includes(g) || g.includes(normCand)
    );
    if (!candMatchesGroup) continue;

    for (const item of existingItems) {
      const normItem = normalizeArabicName(item.name);
      const itemMatchesGroup = normGroup.some(
        (g) => normItem === g || normItem.includes(g) || g.includes(normItem)
      );
      if (itemMatchesGroup) {
        return {
          kind: 'possible_synonym',
          item,
          reason: `تشابه محتمل في المسمى مع "${item.name}" (${candidateName}). لن يتم الدمج إلا بعد تأكيدك.`,
        };
      }
    }
  }

  // Conservative substring/prefix match (e.g., "بن تركي" vs "بن تركي فاتح")
  for (const item of existingItems) {
    const normItem = normalizeArabicName(item.name);
    if (
      normCand.length >= 4 &&
      normItem.length >= 4 &&
      (normItem.includes(normCand) || normCand.includes(normItem))
    ) {
      return {
        kind: 'possible_synonym',
        item,
        reason: `الاسمان متقاربان: "${candidateName}" و"${item.name}" — قد يكونان صنفين مختلفين، يرجى المراجعة قبل الدمج.`,
      };
    }
  }

  return { kind: 'none' };
}

export interface UnitEvaluation {
  convertible: boolean;
  convertedQty?: number;
  needsPackSize?: boolean;
  reason?: string;
}

/**
 * Evaluates conversion safely:
 * - kg <-> g and l <-> ml: exact auto-conversion.
 * - box/pack -> pcs: ONLY if explicit packSize > 0 is provided. Never guesses!
 */
export function evaluateUnitConversion(
  quantity: number,
  fromUnit: UnitCode | undefined,
  toUnit: UnitCode,
  packSize?: number | null
): UnitEvaluation {
  if (!fromUnit) {
    return { convertible: true, convertedQty: roundQty(quantity) };
  }
  if (fromUnit === toUnit) {
    return { convertible: true, convertedQty: roundQty(quantity) };
  }

  // Pack/Box -> pcs ONLY when packSize explicitly known
  if ((fromUnit === 'box' || fromUnit === 'pack') && toUnit === 'pcs') {
    if (typeof packSize === 'number' && Number.isFinite(packSize) && packSize > 0) {
      return {
        convertible: true,
        convertedQty: roundQty(quantity * packSize),
      };
    }
    return {
      convertible: false,
      needsPackSize: true,
      reason: `تحويل من "${fromUnit}" إلى قطعة يحتاج تحديد عدد القطع داخل العبوة/الكرتونة صراحةً (لا يوجد تخمين).`,
    };
  }

  // Try standard metric conversion
  try {
    const converted = convertUnit(quantity, fromUnit, toUnit);
    return { convertible: true, convertedQty: roundQty(converted) };
  } catch {
    return {
      convertible: false,
      needsPackSize: fromUnit === 'box' || fromUnit === 'pack' || toUnit === 'box' || toUnit === 'pack',
      reason: `عدم تطابق وحدة القياس (${fromUnit}) مع وحدة التخزين الأساسية (${toUnit}).`,
    };
  }
}

function sameCalendarDay(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  const da = new Date(a);
  const db = new Date(b);
  if (Number.isNaN(da.getTime()) || Number.isNaN(db.getTime())) return false;
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

interface RawAiRecordInput {
  sourceFileName?: string;
  sourceSheetName?: string;
  rowIndex?: number;
  detectedSection?: AiImportSection;
  confidence?: number;
  reasoning?: string;
  rawText?: string;
  name?: string;
  category?: InventoryItem['category'];
  quantity?: number | null;
  unit?: string;
  packSize?: number | null;
  warehouseId?: WarehouseId;
  fromWarehouse?: WarehouseId;
  toWarehouse?: WarehouseId;
  date?: string;
  unitPrice?: number | null;
  totalPrice?: number | null;
  minStock?: number | null;
  supplier?: string;
  invoiceNumber?: string;
  employee?: string;
  reason?: string;
  notes?: string;
  phone?: string;
  ingredients?: { itemName: string; quantity: number; unit: string }[];
  possibleDuplicateHint?: string;
}

const VALID_SECTIONS = new Set<AiImportSection>([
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
]);

/**
 * Enriches raw Gemini-extracted records with deterministic local checks:
 * duplicates, synonyms, unit conflicts, balance conflicts, missing fields, and safe default resolutions.
 */
export function enrichAnalysisWithLocalChecks(
  raw: {
    model: string;
    summary: string;
    crossFileRelations: string[];
    warnings: string[];
    ununderstoodNotes: string[];
    records: RawAiRecordInput[];
    totalRowsScanned: number;
  },
  state: AppState
): AiImportAnalysisResponse {
  const seenNamesInBatch = new Map<string, string>(); // normalized -> original name

  const records: AiImportRecord[] = (raw.records || []).map((r, idx) => {
    const detectedSection: AiImportSection =
      r.detectedSection && VALID_SECTIONS.has(r.detectedSection)
        ? r.detectedSection
        : 'unknown';
    const name = String(r.name || '').trim();
    const normName = normalizeArabicName(name);
    const normalizedUnit = normalizeUnitString(r.unit);
    const flags: AiImportDuplicateFlag[] = [];
    let matchedItemId: string | undefined;
    let matchedEntityId: string | undefined;
    let needsReview = false;

    const confidence =
      typeof r.confidence === 'number' && Number.isFinite(r.confidence)
        ? Math.max(0, Math.min(1, r.confidence))
        : 0.5;

    if (!name) {
      flags.push({
        kind: 'missing_data',
        severity: 'error',
        message: 'اسم الصنف أو البند غير محدد.',
      });
      needsReview = true;
    }

    if (detectedSection === 'unknown' || confidence < 0.65) {
      flags.push({
        kind: 'missing_data',
        severity: 'warning',
        message:
          detectedSection === 'unknown'
            ? 'لم يتمكن الذكاء الاصطناعي من تصنيف هذا السطر بأمان — اختر القسم يدويًا أو تخطَّه.'
            : `درجة ثقة التصنيف متوسطة (${Math.round(confidence * 100)}%) — يُفضل مراجعة القسم.`,
      });
      needsReview = true;
    }

    if (r.possibleDuplicateHint && r.possibleDuplicateHint.trim()) {
      flags.push({
        kind: 'possible_synonym',
        severity: 'warning',
        message: r.possibleDuplicateHint.trim(),
      });
      needsReview = true;
    }

    // Intra-batch synonym warning (e.g. file has both "بن تركي" and "بن تركي فاتح")
    if (normName && detectedSection === 'items') {
      for (const [prevNorm, prevOrig] of seenNamesInBatch.entries()) {
        if (prevNorm === normName && prevOrig !== name) {
          flags.push({
            kind: 'possible_synonym',
            severity: 'warning',
            message: `تكرار بنفس الدفعة مع "${prevOrig}".`,
          });
          needsReview = true;
        } else if (
          prevNorm !== normName &&
          prevNorm.length >= 4 &&
          normName.length >= 4 &&
          (prevNorm.includes(normName) || normName.includes(prevNorm))
        ) {
          flags.push({
            kind: 'possible_synonym',
            severity: 'warning',
            message: `تشابه داخل الملفات المرفوعة بين "${name}" و"${prevOrig}" — لن يُدمجا تلقائيًا.`,
          });
          needsReview = true;
        }
      }
      seenNamesInBatch.set(normName, name);
    }

    // Item matching against existing catalog
    if (
      name &&
      !['recipes', 'suppliers', 'sales', 'unknown'].includes(detectedSection)
    ) {
      const match = checkItemMatch(name, state.items);
      if (match.kind === 'exact' && match.item) {
        matchedItemId = match.item.id;
        flags.push({
          kind: 'exact_item',
          severity: 'info',
          message: `مطابق للصنف الموجود "${match.item.name}".`,
          matchedEntityId: match.item.id,
          matchedEntityName: match.item.name,
        });

        // Check unit conversion safety against existing item's unit
        if (normalizedUnit && normalizedUnit !== match.item.unit) {
          const evalUnit = evaluateUnitConversion(
            Number(r.quantity ?? 1),
            normalizedUnit,
            match.item.unit,
            r.packSize
          );
          if (!evalUnit.convertible) {
            flags.push({
              kind: evalUnit.needsPackSize ? 'unconfirmed_pack_size' : 'unit_mismatch',
              severity: 'warning',
              message: evalUnit.reason || 'اختلاف وحدة القياس يتطلب مراجعة.',
            });
            needsReview = true;
          }
        }

        // Balance conflict check on stock_balances
        if (detectedSection === 'stock_balances' && typeof r.quantity === 'number') {
          const wh: WarehouseId = r.warehouseId || 'cafe';
          const existingBal = match.item.balances[wh] || 0;
          const evalUnit = evaluateUnitConversion(r.quantity, normalizedUnit, match.item.unit, r.packSize);
          if (evalUnit.convertible && evalUnit.convertedQty !== undefined) {
            if (Math.abs(evalUnit.convertedQty - existingBal) > 0.001) {
              flags.push({
                kind: 'balance_conflict',
                severity: 'warning',
                message: `الرصيد الموجود بالمخزن (${existingBal} ${match.item.unit}) يختلف عن المستورد (${evalUnit.convertedQty} ${match.item.unit}).`,
                matchedEntityId: match.item.id,
                matchedEntityName: match.item.name,
              });
              needsReview = true;
            }
          }
        }
      } else if (match.kind === 'possible_synonym' && match.item) {
        matchedItemId = match.item.id;
        flags.push({
          kind: 'possible_synonym',
          severity: 'warning',
          message: match.reason || `تشابه محتمل مع "${match.item.name}".`,
          matchedEntityId: match.item.id,
          matchedEntityName: match.item.name,
        });
        needsReview = true;
      }
    }

    // Standalone unconfirmed pack/box unit check for new items/purchases
    if (
      !matchedItemId &&
      (normalizedUnit === 'box' || normalizedUnit === 'pack') &&
      !(typeof r.packSize === 'number' && r.packSize > 0) &&
      ['items', 'outlet_invoices', 'purchases', 'stock_balances', 'waste'].includes(detectedSection)
    ) {
      flags.push({
        kind: 'unconfirmed_pack_size',
        severity: 'warning',
        message: 'الوحدة عبوة/كرتونة بدون عدد قطع محدد — لن نخمّن التحويل إلى قطعة.',
      });
      needsReview = true;
    }

    // Duplicate outlet invoice detection
    if (detectedSection === 'outlet_invoices' && r.invoiceNumber) {
      const invNorm = normalizeArabicName(r.invoiceNumber);
      const dupInv = state.outletInvoices.find(
        (inv) => normalizeArabicName(inv.invoiceNumber) === invNorm
      );
      if (dupInv) {
        matchedEntityId = dupInv.id;
        flags.push({
          kind: 'duplicate_invoice',
          severity: 'warning',
          message: `فاتورة المنفذ رقم "${dupInv.invoiceNumber}" مسجلة مسبقًا بتاريخ ${dupInv.createdAt.slice(0, 10)}.`,
          matchedEntityId: dupInv.id,
          matchedEntityName: dupInv.invoiceNumber,
        });
        needsReview = true;
      }
    }

    // Duplicate movement detection (purchases / transfers / waste)
    if (
      matchedItemId &&
      ['purchases', 'transfers', 'waste'].includes(detectedSection) &&
      typeof r.quantity === 'number' &&
      r.quantity > 0
    ) {
      const targetType =
        detectedSection === 'purchases'
          ? 'purchase'
          : detectedSection === 'transfers'
            ? 'transfer'
            : 'waste';
      const dupMov = state.movements.find(
        (m) =>
          m.type === targetType &&
          m.itemId === matchedItemId &&
          Math.abs(m.inputQuantity - Number(r.quantity)) < 0.001 &&
          (!r.date || sameCalendarDay(m.createdAt, r.date))
      );
      if (dupMov) {
        matchedEntityId = dupMov.id;
        flags.push({
          kind: 'duplicate_movement',
          severity: 'warning',
          message: `حركة مطابقة مسجلة سابقًا (${dupMov.inputQuantity} ${dupMov.inputUnit}).`,
          matchedEntityId: dupMov.id,
          matchedEntityName: dupMov.itemName,
        });
        needsReview = true;
      }
    }

    // Existing supplier check
    if (detectedSection === 'suppliers' && normName) {
      const dupSup = (state.suppliers || []).find(
        (s) => normalizeArabicName(s.name) === normName
      );
      if (dupSup) {
        matchedEntityId = dupSup.id;
        flags.push({
          kind: 'exact_item',
          severity: 'info',
          message: `المورد "${dupSup.name}" موجود بالفعل.`,
          matchedEntityId: dupSup.id,
          matchedEntityName: dupSup.name,
        });
        needsReview = true;
      }
    }

    // Existing recipe check
    if (detectedSection === 'recipes' && normName) {
      const dupRec = state.recipes.find((rec) => normalizeArabicName(rec.name) === normName);
      if (dupRec) {
        matchedEntityId = dupRec.id;
        flags.push({
          kind: 'exact_item',
          severity: 'info',
          message: `الوصفة "${dupRec.name}" مسجلة بالفعل.`,
          matchedEntityId: dupRec.id,
          matchedEntityName: dupRec.name,
        });
        needsReview = true;
      }
    }

    // Safe default resolution (never auto-overwrite, never auto-merge synonyms, skip duplicates by default!)
    let resolution: AiRecordResolution = 'create_new';
    let approved = true;

    const hasExactItem = flags.some((f) => f.kind === 'exact_item');
    const hasSynonym = flags.some((f) => f.kind === 'possible_synonym');
    const hasDupInv = flags.some((f) => f.kind === 'duplicate_invoice');
    const hasDupMov = flags.some((f) => f.kind === 'duplicate_movement');
    const hasError = flags.some((f) => f.severity === 'error');
    const hasBalanceConflict = flags.some((f) => f.kind === 'balance_conflict');
    const hasUnconfirmedUnit = flags.some(
      (f) => f.kind === 'unconfirmed_pack_size' || f.kind === 'unit_mismatch'
    );

    if (detectedSection === 'unknown' || hasError || hasDupInv || hasDupMov) {
      resolution = 'skip';
      approved = false;
    } else if (hasSynonym || hasBalanceConflict || hasUnconfirmedUnit) {
      // Require explicit user decision before applying!
      resolution = 'skip';
      approved = false;
    } else if (hasExactItem && detectedSection === 'items') {
      resolution = 'skip';
      approved = false;
    } else if (hasExactItem && ['purchases', 'outlet_invoices', 'transfers', 'waste', 'morning_stocktake', 'evening_stocktake'].includes(detectedSection)) {
      resolution = 'merge_existing';
      approved = true;
    } else if (hasExactItem && (detectedSection === 'suppliers' || detectedSection === 'recipes')) {
      resolution = 'skip';
      approved = false;
    }

    return {
      id: createId('air'),
      sourceFileName: String(r.sourceFileName || 'ملف مرفوع'),
      sourceSheetName: r.sourceSheetName,
      rowIndex: r.rowIndex,
      detectedSection,
      targetSection: detectedSection,
      confidence,
      reasoning: String(r.reasoning || ''),
      rawText: r.rawText,
      name,
      category: r.category || 'other',
      quantity: typeof r.quantity === 'number' && Number.isFinite(r.quantity) ? r.quantity : null,
      unit: r.unit,
      normalizedUnit,
      packSize: typeof r.packSize === 'number' && r.packSize > 0 ? r.packSize : null,
      warehouseId: r.warehouseId,
      fromWarehouse: r.fromWarehouse,
      toWarehouse: r.toWarehouse,
      date: r.date,
      unitPrice: typeof r.unitPrice === 'number' && Number.isFinite(r.unitPrice) ? r.unitPrice : null,
      totalPrice: typeof r.totalPrice === 'number' && Number.isFinite(r.totalPrice) ? r.totalPrice : null,
      minStock: typeof r.minStock === 'number' && Number.isFinite(r.minStock) ? r.minStock : null,
      supplier: r.supplier,
      invoiceNumber: r.invoiceNumber,
      employee: r.employee,
      reason: r.reason,
      notes: r.notes,
      phone: r.phone,
      ingredients: Array.isArray(r.ingredients) ? r.ingredients : undefined,
      flags,
      resolution,
      matchedItemId,
      matchedEntityId,
      needsReview,
      approved,
    };
  });

  return {
    model: raw.model,
    summary: raw.summary,
    crossFileRelations: raw.crossFileRelations,
    warnings: raw.warnings,
    ununderstoodNotes: raw.ununderstoodNotes,
    records,
    totalRowsScanned: raw.totalRowsScanned,
  };
}

function makeRollbackSnapshot(state: AppState): AiImportRollbackSnapshot {
  // Deep clone via JSON (all state values are plain JSON-serializable objects)
  return JSON.parse(
    JSON.stringify({
      items: state.items,
      movements: state.movements,
      recipes: state.recipes,
      sales: state.sales,
      stocktakes: state.stocktakes,
      shifts: state.shifts,
      outletInvoices: state.outletInvoices,
      purchaseOrders: state.purchaseOrders,
      alerts: state.alerts,
      suppliers: state.suppliers || [],
    })
  ) as AiImportRollbackSnapshot;
}

/**
 * Applies ONLY user-approved AI import records atomically and records a full rollback snapshot.
 * Zero silent merges, zero unapproved stock mutations, zero auto-overwrites!
 */
export function applyApprovedAiImport(
  initialState: AppState,
  records: AiImportRecord[],
  meta: {
    files: AiImportFileSummary[];
    employee: string;
    model: string;
  },
  now = new Date().toISOString()
): { nextState: AppState; report: AiImportResultReport; historyEntry: AiImportHistoryEntry } {
  const employee = meta.employee.trim() || initialState.settings.defaultEmployee || 'المسؤول';
  const snapshot = makeRollbackSnapshot(initialState);

  let state: AppState = {
    ...initialState,
    suppliers: [...(initialState.suppliers || [])],
    aiImportHistory: [...(initialState.aiImportHistory || [])],
  };

  let importedCount = 0;
  let newItemsCount = 0;
  let updatedCount = 0;
  let skippedDuplicatesCount = 0;
  let needsReviewCount = 0;
  const errors: string[] = [];
  const bySection: Record<string, number> = {};

  const bumpSection = (sec: AiImportSection) => {
    bySection[sec] = (bySection[sec] || 0) + 1;
  };

  // Helper to resolve or create an inventory item explicitly when approved
  const ensureItem = (rec: AiImportRecord): InventoryItem | null => {
    if (rec.resolution === 'merge_existing' && rec.matchedItemId) {
      const found = state.items.find((i) => i.id === rec.matchedItemId);
      if (found) return found;
    }
    const existingExact = state.items.find(
      (i) => normalizeArabicName(i.name) === normalizeArabicName(rec.name)
    );
    if (existingExact && rec.resolution === 'merge_existing') return existingExact;

    const unit: UnitCode =
      rec.normalizedUnit === 'kg'
        ? 'g'
        : rec.normalizedUnit === 'l'
          ? 'ml'
          : rec.normalizedUnit || 'pcs';
    const baseCost =
      rec.unitPrice && rec.unitPrice > 0
        ? rec.normalizedUnit === 'kg' || rec.normalizedUnit === 'l'
          ? roundMoney(rec.unitPrice / 1000)
          : rec.unitPrice
        : 0;

    state = upsertInventoryItem(
      state,
      {
        name: rec.name,
        category: rec.category || 'other',
        unit,
        minStock: rec.minStock ?? 0,
        avgCost: baseCost,
        supplier: rec.supplier || '',
        isEssential: false,
        notes: rec.notes || `أضيف عبر الاستيراد الذكي من ${rec.sourceFileName}`,
      },
      employee,
      now
    );
    newItemsCount += 1;
    return state.items.find((i) => normalizeArabicName(i.name) === normalizeArabicName(rec.name)) || null;
  };

  // Collect outlet invoice lines grouped by invoiceNumber so multi-line invoices stay unified
  const invoiceGroups = new Map<string, AiImportRecord[]>();
  const stocktakeGroups: { morning: AiImportRecord[]; evening: AiImportRecord[] } = {
    morning: [],
    evening: [],
  };

  for (const rec of records) {
    if (!rec.approved || rec.resolution === 'skip' || rec.targetSection === 'unknown') {
      if (rec.needsReview) needsReviewCount += 1;
      if (rec.flags.some((f) => f.kind === 'duplicate_invoice' || f.kind === 'duplicate_movement' || f.kind === 'exact_item')) {
        skippedDuplicatesCount += 1;
      }
      continue;
    }

    if (rec.targetSection === 'outlet_invoices') {
      const key = `${rec.invoiceNumber || `AI-${rec.sourceFileName}`}`;
      const list = invoiceGroups.get(key) || [];
      list.push(rec);
      invoiceGroups.set(key, list);
      continue;
    }

    if (rec.targetSection === 'morning_stocktake') {
      stocktakeGroups.morning.push(rec);
      continue;
    }

    if (rec.targetSection === 'evening_stocktake') {
      stocktakeGroups.evening.push(rec);
      continue;
    }

    try {
      const recDate = rec.date && !Number.isNaN(new Date(rec.date).getTime())
        ? new Date(rec.date).toISOString()
        : now;

      if (rec.targetSection === 'suppliers') {
        const norm = normalizeArabicName(rec.name);
        const existingSup = state.suppliers.find((s) => normalizeArabicName(s.name) === norm);
        if (existingSup) {
          if (rec.resolution === 'update_existing') {
            state.suppliers = state.suppliers.map((s) =>
              s.id === existingSup.id
                ? {
                    ...s,
                    phone: rec.phone || s.phone,
                    notes: rec.notes || s.notes,
                    updatedAt: now,
                  }
                : s
            );
            updatedCount += 1;
            importedCount += 1;
            bumpSection('suppliers');
          } else {
            skippedDuplicatesCount += 1;
          }
        } else {
          const newSup: SupplierRecord = {
            id: createId('sup'),
            name: rec.name.trim(),
            phone: rec.phone?.trim(),
            notes: rec.notes?.trim(),
            updatedAt: now,
          };
          state.suppliers = [newSup, ...state.suppliers];
          importedCount += 1;
          bumpSection('suppliers');
        }
        continue;
      }

      if (rec.targetSection === 'items') {
        if (rec.resolution === 'update_existing' && rec.matchedItemId) {
          const existing = state.items.find((i) => i.id === rec.matchedItemId);
          if (existing) {
            state = upsertInventoryItem(
              state,
              {
                id: existing.id,
                name: existing.name,
                category: rec.category || existing.category,
                unit: existing.unit,
                minStock: rec.minStock ?? existing.minStock,
                avgCost: rec.unitPrice ?? existing.avgCost,
                supplier: rec.supplier || existing.supplier,
                isEssential: existing.isEssential,
                notes: rec.notes || existing.notes,
              },
              employee,
              now
            );
            updatedCount += 1;
            importedCount += 1;
            bumpSection('items');
            continue;
          }
        }

        const unit: UnitCode = rec.normalizedUnit || 'pcs';
        let finalUnit: UnitCode = unit;
        let finalCost = rec.unitPrice ?? 0;
        let finalMinStock = rec.minStock ?? 0;
        if (unit === 'kg') {
          finalUnit = 'g';
          finalCost = finalCost > 0 ? roundMoney(finalCost / 1000) : 0;
          finalMinStock = roundQty(finalMinStock * 1000);
        } else if (unit === 'l') {
          finalUnit = 'ml';
          finalCost = finalCost > 0 ? roundMoney(finalCost / 1000) : 0;
          finalMinStock = roundQty(finalMinStock * 1000);
        } else if ((unit === 'box' || unit === 'pack') && rec.packSize && rec.packSize > 0) {
          finalUnit = 'pcs';
          finalCost = finalCost > 0 ? roundMoney(finalCost / rec.packSize) : 0;
          finalMinStock = roundQty(finalMinStock * rec.packSize);
        }

        state = upsertInventoryItem(
          state,
          {
            name: rec.name,
            category: rec.category || 'other',
            unit: finalUnit,
            minStock: finalMinStock,
            avgCost: finalCost,
            supplier: rec.supplier || '',
            isEssential: false,
            notes: rec.notes || `مستورد بالذكاء الاصطناعي من ${rec.sourceFileName}`,
          },
          employee,
          now
        );
        newItemsCount += 1;
        importedCount += 1;
        bumpSection('items');
        continue;
      }

      if (rec.targetSection === 'stock_balances') {
        const item = ensureItem(rec);
        if (!item || typeof rec.quantity !== 'number' || rec.quantity < 0) {
          errors.push(`تعذر تحديث رصيد "${rec.name}": الكمية غير صالحة.`);
          continue;
        }
        const evalUnit = evaluateUnitConversion(rec.quantity, rec.normalizedUnit, item.unit, rec.packSize);
        if (!evalUnit.convertible || evalUnit.convertedQty === undefined) {
          errors.push(`تخطي رصيد "${rec.name}": ${evalUnit.reason || 'وحدة غير متوافقة'}`);
          continue;
        }
        const wh: WarehouseId = rec.warehouseId || 'cafe';
        state = {
          ...state,
          items: state.items.map((it) =>
            it.id === item.id
              ? {
                  ...it,
                  balances: { ...it.balances, [wh]: evalUnit.convertedQty! },
                  updatedAt: now,
                }
              : it
          ),
        };
        updatedCount += 1;
        importedCount += 1;
        bumpSection('stock_balances');
        continue;
      }

      if (rec.targetSection === 'purchases') {
        const item = ensureItem(rec);
        if (!item || typeof rec.quantity !== 'number' || rec.quantity <= 0) {
          errors.push(`تعذر تسجيل شراء "${rec.name}": كمية غير صالحة.`);
          continue;
        }
        const inputUnit: UnitCode = rec.normalizedUnit || item.unit;
        let qtyToSend = rec.quantity;
        let unitToSend: UnitCode = inputUnit;
        const evalUnit = evaluateUnitConversion(rec.quantity, inputUnit, item.unit, rec.packSize);
        if (!evalUnit.convertible || evalUnit.convertedQty === undefined) {
          errors.push(`تعذر تسجيل شراء "${rec.name}": ${evalUnit.reason || 'وحدة غير متوافقة'}`);
          continue;
        }
        if ((inputUnit === 'box' || inputUnit === 'pack') && item.unit === 'pcs' && rec.packSize) {
          qtyToSend = evalUnit.convertedQty;
          unitToSend = 'pcs';
        }
        const totalCost =
          rec.totalPrice ?? (rec.unitPrice ? roundMoney(rec.unitPrice * rec.quantity) : undefined);

        state = recordMovement(
          state,
          {
            type: 'purchase',
            itemId: item.id,
            inputQuantity: qtyToSend,
            inputUnit: unitToSend,
            toWarehouse: rec.toWarehouse || rec.warehouseId || 'main',
            totalPurchaseCost: totalCost,
            supplier: rec.supplier || item.supplier,
            employee: rec.employee || employee,
            reason: rec.notes || `استيراد ذكي من ${rec.sourceFileName}`,
            createdAt: recDate,
          },
          recDate
        );
        importedCount += 1;
        bumpSection('purchases');
        continue;
      }

      if (rec.targetSection === 'transfers') {
        const item = ensureItem(rec);
        if (!item || typeof rec.quantity !== 'number' || rec.quantity <= 0) {
          errors.push(`تعذر تسجيل تحويل "${rec.name}": كمية غير صالحة.`);
          continue;
        }
        const evalUnit = evaluateUnitConversion(
          rec.quantity,
          rec.normalizedUnit,
          item.unit,
          rec.packSize
        );
        if (!evalUnit.convertible || evalUnit.convertedQty === undefined) {
          errors.push(`تعذر تسجيل تحويل "${rec.name}": ${evalUnit.reason || 'وحدة غير متوافقة'}`);
          continue;
        }
        state = recordMovement(
          state,
          {
            type: 'transfer',
            itemId: item.id,
            inputQuantity: evalUnit.convertedQty,
            inputUnit: item.unit,
            fromWarehouse: rec.fromWarehouse || 'main',
            toWarehouse: rec.toWarehouse || 'cafe',
            employee: rec.employee || employee,
            reason: rec.notes || `تحويل مستورد من ${rec.sourceFileName}`,
            createdAt: recDate,
          },
          recDate
        );
        importedCount += 1;
        bumpSection('transfers');
        continue;
      }

      if (rec.targetSection === 'waste') {
        const item = ensureItem(rec);
        if (!item || typeof rec.quantity !== 'number' || rec.quantity <= 0) {
          errors.push(`تعذر تسجيل هالك "${rec.name}": كمية غير صالحة.`);
          continue;
        }
        const evalUnit = evaluateUnitConversion(
          rec.quantity,
          rec.normalizedUnit,
          item.unit,
          rec.packSize
        );
        if (!evalUnit.convertible || evalUnit.convertedQty === undefined) {
          errors.push(`تعذر تسجيل هالك "${rec.name}": ${evalUnit.reason || 'وحدة غير متوافقة'}`);
          continue;
        }
        state = recordDailyWaste(state, {
          itemId: item.id,
          quantity: evalUnit.convertedQty,
          unit: item.unit,
          warehouseId: rec.warehouseId || 'cafe',
          reason: rec.reason || rec.notes || `هالك مستورد من ${rec.sourceFileName}`,
          employee: rec.employee || employee,
          createdAt: recDate,
        });
        importedCount += 1;
        bumpSection('waste');
        continue;
      }

      if (rec.targetSection === 'recipes') {
        const resolvedIngredients = (rec.ingredients || [])
          .map((ing) => {
            const found = state.items.find(
              (it) => normalizeArabicName(it.name) === normalizeArabicName(ing.itemName)
            );
            if (!found) return null;
            const ingUnit = normalizeUnitString(ing.unit) || found.unit;
            return {
              itemId: found.id,
              quantity: ing.quantity,
              unit: ingUnit,
            };
          })
          .filter((x): x is { itemId: string; quantity: number; unit: UnitCode } => x !== null);

        state = upsertRecipe(
          state,
          {
            id: rec.resolution === 'update_existing' ? rec.matchedEntityId : undefined,
            name: rec.name,
            category: 'أخرى',
            salePrice: rec.unitPrice ?? rec.totalPrice ?? 0,
            defaultWarehouse: rec.warehouseId || 'cafe',
            ingredients: resolvedIngredients,
            notes: rec.notes || `وصفة مستوردة من ${rec.sourceFileName}`,
          },
          employee,
          now
        );
        if (rec.resolution === 'update_existing') updatedCount += 1;
        importedCount += 1;
        bumpSection('recipes');
        continue;
      }

      if (rec.targetSection === 'sales') {
        const qty = Number(rec.quantity ?? 1);
        if (!Number.isFinite(qty) || qty <= 0) {
          errors.push(`تعذر تسجيل مبيعات "${rec.name}": كمية غير صالحة.`);
          continue;
        }
        let recipe = state.recipes.find(
          (r) => normalizeArabicName(r.name) === normalizeArabicName(rec.name)
        );
        if (!recipe) {
          state = upsertRecipe(
            state,
            {
              name: rec.name,
              category: 'أخرى',
              salePrice: rec.unitPrice ?? (rec.totalPrice ? roundMoney(rec.totalPrice / qty) : 0),
              defaultWarehouse: rec.warehouseId || 'cafe',
              ingredients: [],
              notes: `تم إنشاؤه تلقائيًا عند استيراد المبيعات (بدون وصفة بعد) — ${rec.sourceFileName}`,
            },
            employee,
            now
          );
          recipe = state.recipes.find(
            (r) => normalizeArabicName(r.name) === normalizeArabicName(rec.name)
          );
        }
        if (recipe) {
          state = recordSale(
            state,
            {
              productId: recipe.id,
              quantitySold: qty,
              warehouseId: rec.warehouseId || recipe.defaultWarehouse || 'cafe',
              employee: rec.employee || employee,
              notes: rec.notes || `مبيعات مستوردة من ${rec.sourceFileName}`,
              createdAt: recDate,
              allowPartialWithoutRecipe: true,
            },
            recDate
          );
          importedCount += 1;
          bumpSection('sales');
        }
        continue;
      }
    } catch (err) {
      errors.push(`${rec.name || 'سجل'}: ${err instanceof Error ? err.message : 'خطأ أثناء الاستيراد.'}`);
    }
  }

  // Apply grouped Outlet Invoices
  for (const [invNum, group] of invoiceGroups.entries()) {
    try {
      const lines: { itemId: string; quantity: number; unit: UnitCode; unitCost: number }[] = [];
      for (const rec of group) {
        const item = ensureItem(rec);
        if (!item || typeof rec.quantity !== 'number' || rec.quantity <= 0) {
          errors.push(`فاتورة ${invNum} / ${rec.name}: كمية غير صالحة.`);
          continue;
        }
        const evalUnit = evaluateUnitConversion(rec.quantity, rec.normalizedUnit, item.unit, rec.packSize);
        if (!evalUnit.convertible || evalUnit.convertedQty === undefined) {
          errors.push(`فاتورة ${invNum} / ${rec.name}: ${evalUnit.reason || 'وحدة غير متوافقة'}`);
          continue;
        }
        const inputUnit =
          (rec.normalizedUnit === 'box' || rec.normalizedUnit === 'pack') && item.unit === 'pcs'
            ? 'pcs'
            : rec.normalizedUnit || item.unit;
        const qty =
          (rec.normalizedUnit === 'box' || rec.normalizedUnit === 'pack') && item.unit === 'pcs'
            ? evalUnit.convertedQty
            : rec.quantity;
        const unitCost =
          rec.unitPrice ?? (rec.totalPrice && qty > 0 ? roundMoney(rec.totalPrice / qty) : 0);

        lines.push({ itemId: item.id, quantity: qty, unit: inputUnit, unitCost });
      }

      if (lines.length > 0) {
        const first = group[0];
        const invDate =
          first.date && !Number.isNaN(new Date(first.date).getTime())
            ? new Date(first.date).toISOString()
            : now;
        state = recordOutletInvoice(
          state,
          {
            invoiceNumber: invNum,
            outletName: first.supplier || 'المنفذ الرئيسي',
            lines,
            employee: first.employee || employee,
            notes: `مستوردة بالذكاء الاصطناعي من ${first.sourceFileName}`,
            createdAt: invDate,
          },
          invDate
        );
        importedCount += lines.length;
        bySection.outlet_invoices = (bySection.outlet_invoices || 0) + lines.length;
      }
    } catch (err) {
      errors.push(`فاتورة ${invNum}: ${err instanceof Error ? err.message : 'تعذر الحفظ.'}`);
    }
  }

  // Apply Morning & Evening Stocktakes
  for (const [shiftKind, group] of Object.entries(stocktakeGroups) as [
    'morning' | 'evening',
    AiImportRecord[],
  ][]) {
    if (group.length === 0) continue;
    try {
      const targetWh: WarehouseId = group[0].warehouseId || 'cafe';
      const expectedLines = computeExpectedStocktakeLines(state, targetWh);
      const entries = [];
      for (const rec of group) {
        const item = ensureItem(rec);
        if (!item || typeof rec.quantity !== 'number' || rec.quantity < 0) {
          errors.push(`جرد ${shiftKind === 'morning' ? 'صباحي' : 'مسائي'} / ${rec.name}: رصيد غير صالح.`);
          continue;
        }
        const evalUnit = evaluateUnitConversion(rec.quantity, rec.normalizedUnit, item.unit, rec.packSize);
        if (!evalUnit.convertible || evalUnit.convertedQty === undefined) {
          errors.push(`جرد ${rec.name}: ${evalUnit.reason || 'وحدة غير متوافقة'}`);
          continue;
        }
        const line = expectedLines.find((l) => l.item.id === item.id && l.warehouseId === targetWh) || {
          item,
          warehouseId: targetWh,
          openingBalance: item.balances[targetWh] || 0,
          inbound: 0,
          outbound: 0,
          consumed: 0,
          waste: 0,
          expectedBalance: item.balances[targetWh] || 0,
        };
        entries.push(
          buildStocktakeEntry(
            line,
            evalUnit.convertedQty,
            rec.notes || `جرد ${shiftKind === 'morning' ? 'صباحي' : 'مسائي'} مستورد`,
            state.settings.varianceReviewThresholdPercent,
            item.unit
          )
        );
      }

      if (entries.length > 0) {
        state = saveStocktakeSession(
          state,
          {
            warehouseId: targetWh,
            employee,
            notes: `جرد ${shiftKind === 'morning' ? 'الشيفت الصباحي' : 'الشيفت المسائي'} — استيراد ذكي بالذكاء الاصطناعي`,
            lines: entries,
            applyAdjustments: false, // Safe by default: never silently alter balances!
          },
          now
        );
        const secKey = shiftKind === 'morning' ? 'morning_stocktake' : 'evening_stocktake';
        importedCount += entries.length;
        bySection[secKey] = (bySection[secKey] || 0) + entries.length;
      }
    } catch (err) {
      errors.push(`جلسة الجرد: ${err instanceof Error ? err.message : 'تعذر الحفظ.'}`);
    }
  }

  const report: AiImportResultReport = {
    importedCount,
    newItemsCount,
    updatedCount,
    skippedDuplicatesCount,
    needsReviewCount,
    errors,
    bySection,
  };

  const historyEntry: AiImportHistoryEntry = {
    id: createId('imp'),
    createdAt: now,
    employee,
    model: meta.model,
    files: meta.files,
    report,
    rolledBack: false,
    rollbackSnapshot: snapshot,
  };

  state = {
    ...state,
    aiImportHistory: [historyEntry, ...state.aiImportHistory].slice(0, 20),
    auditLog: appendAudit(
      state,
      'ai_import',
      'ai_import',
      `استيراد ذكي بالـ AI: ${importedCount} سجل من ${meta.files.map((f) => f.fileName).join('، ')}`,
      employee,
      historyEntry.id,
      `جديد: ${newItemsCount} · محدث: ${updatedCount} · متخطى/مكرر: ${skippedDuplicatesCount} · أخطاء: ${errors.length}`,
      now
    ),
  };

  state = syncSmartAlerts(state, now);
  return { nextState: state, report, historyEntry };
}

/**
 * Safely rolls back a previously committed AI Smart Import operation using its exact pre-import snapshot.
 */
export function rollbackAiImport(
  state: AppState,
  importId: string,
  employee?: string,
  now = new Date().toISOString()
): AppState {
  const target = (state.aiImportHistory || []).find((h) => h.id === importId);
  if (!target) {
    throw new Error('لم يتم العثور على عملية الاستيراد المطلوبة.');
  }
  if (target.rolledBack) {
    throw new Error('تم التراجع عن هذه العملية بالفعل.');
  }
  if (!target.rollbackSnapshot) {
    throw new Error('لا تتوفر نسخة تراجع لهذه العملية.');
  }

  const snap = target.rollbackSnapshot;
  const actor = employee?.trim() || state.settings.defaultEmployee || 'المسؤول';

  const restored: AppState = {
    ...state,
    items: snap.items,
    movements: snap.movements,
    recipes: snap.recipes,
    sales: snap.sales,
    stocktakes: snap.stocktakes,
    shifts: snap.shifts,
    outletInvoices: snap.outletInvoices,
    purchaseOrders: snap.purchaseOrders,
    alerts: snap.alerts,
    suppliers: snap.suppliers,
    aiImportHistory: state.aiImportHistory.map((h) =>
      h.id === importId
        ? { ...h, rolledBack: true, rolledBackAt: now, rollbackSnapshot: undefined }
        : h
    ),
    auditLog: appendAudit(
      state,
      'ai_import_rollback',
      'ai_import',
      `تراجع كامل عن عملية الاستيراد الذكي (${target.files.map((f) => f.fileName).join('، ')})`,
      actor,
      importId,
      `تم استعادة الحالة السابقة بالكامل وإلغاء ${target.report.importedCount} سجل.`,
      now
    ),
  };

  return syncSmartAlerts(restored, now);
}
