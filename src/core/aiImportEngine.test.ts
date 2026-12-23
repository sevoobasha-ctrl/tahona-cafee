import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyApprovedAiImport,
  checkItemMatch,
  enrichAnalysisWithLocalChecks,
  evaluateUnitConversion,
  rollbackAiImport,
} from './aiImportEngine';
import { createInitialEmptyState, upsertInventoryItem } from './inventoryEngine';

test('Synonym detection flags لبن/حليب/Milk and بن تركي/بن تركي فاتح without auto-merging', () => {
  let state = createInitialEmptyState();
  state = upsertInventoryItem(state, {
    name: 'لبن طازج',
    category: 'dairy',
    unit: 'ml',
    minStock: 1000,
    avgCost: 0.04,
    supplier: 'مزارع الوادي',
    isEssential: true,
  }, 'admin');
  state = upsertInventoryItem(state, {
    name: 'بن تركي',
    category: 'coffee',
    unit: 'g',
    minStock: 500,
    avgCost: 0.6,
    supplier: 'المحمصة',
    isEssential: true,
  }, 'admin');

  const milkMatch = checkItemMatch('حليب كامل', state.items);
  assert.equal(milkMatch.kind, 'possible_synonym');
  assert.equal(milkMatch.item?.name, 'لبن طازج');

  const engMilkMatch = checkItemMatch('Milk', state.items);
  assert.equal(engMilkMatch.kind, 'possible_synonym');

  const turkishMatch = checkItemMatch('بن تركي فاتح', state.items);
  assert.equal(turkishMatch.kind, 'possible_synonym');
  assert.equal(turkishMatch.item?.name, 'بن تركي');

  const exactMatch = checkItemMatch('بن تركي', state.items);
  assert.equal(exactMatch.kind, 'exact');
});

test('Unit conversion converts kg->g and l->ml, and refuses to guess pack->pcs without explicit packSize', () => {
  const w = evaluateUnitConversion(2.5, 'kg', 'g');
  assert.equal(w.convertible, true);
  assert.equal(w.convertedQty, 2500);

  const v = evaluateUnitConversion(3, 'l', 'ml');
  assert.equal(v.convertible, true);
  assert.equal(v.convertedQty, 3000);

  const unconfirmedPack = evaluateUnitConversion(4, 'box', 'pcs');
  assert.equal(unconfirmedPack.convertible, false);
  assert.equal(unconfirmedPack.needsPackSize, true);

  const confirmedPack = evaluateUnitConversion(4, 'box', 'pcs', 12);
  assert.equal(confirmedPack.convertible, true);
  assert.equal(confirmedPack.convertedQty, 48);
});

test('enrichAnalysisWithLocalChecks skips unapproved synonyms/duplicates by default and approves clean new rows', () => {
  let state = createInitialEmptyState();
  state = upsertInventoryItem(state, {
    name: 'بن تركي',
    category: 'coffee',
    unit: 'g',
    minStock: 500,
    avgCost: 0.6,
    supplier: 'المحمصة',
    isEssential: true,
  }, 'admin');

  const enriched = enrichAnalysisWithLocalChecks(
    {
      model: 'gemini-helium',
      summary: 'ملف مشتريات وأصناف تجريبي',
      crossFileRelations: [],
      warnings: [],
      ununderstoodNotes: [],
      totalRowsScanned: 3,
      records: [
        {
          sourceFileName: 'items.xlsx',
          detectedSection: 'items',
          confidence: 0.95,
          reasoning: 'تعريف صنف جديد',
          name: 'بن تركي فاتح',
          unit: 'kg',
        },
        {
          sourceFileName: 'items.xlsx',
          detectedSection: 'items',
          confidence: 0.96,
          reasoning: 'صنف جديد تمامًا',
          name: 'سيرب كراميل',
          unit: 'l',
          unitPrice: 180,
        },
        {
          sourceFileName: 'suppliers.csv',
          detectedSection: 'suppliers',
          confidence: 0.92,
          reasoning: 'مورد جديد',
          name: 'شركة النخبة للتوريد',
          phone: '01000000000',
        },
      ],
    },
    state
  );

  // "بن تركي فاتح" MUST be flagged for review and NOT auto-approved
  const lightCoffee = enriched.records.find((r) => r.name === 'بن تركي فاتح')!;
  assert.equal(lightCoffee.needsReview, true);
  assert.equal(lightCoffee.approved, false);
  assert.equal(lightCoffee.resolution, 'skip');

  // "سيرب كراميل" clean new item
  const caramel = enriched.records.find((r) => r.name === 'سيرب كراميل')!;
  assert.equal(caramel.approved, true);
  assert.equal(caramel.resolution, 'create_new');

  // Apply approved records and then test FULL ROLLBACK
  const { nextState, report, historyEntry } = applyApprovedAiImport(state, enriched.records, {
    files: [{ fileName: 'items.xlsx', mimeType: 'text/csv', sizeBytes: 120, rowCount: 3 }],
    employee: 'أحمد',
    model: 'gemini-helium',
  });

  assert.equal(report.importedCount, 2);
  assert.equal(report.newItemsCount, 1);
  assert.equal(nextState.items.length, 2);
  assert.equal(nextState.suppliers.length, 1);
  assert.equal(nextState.items.find((i) => i.name === 'سيرب كراميل')?.unit, 'ml');

  // Roll back completely!
  const rolled = rollbackAiImport(nextState, historyEntry.id, 'أحمد');
  assert.equal(rolled.items.length, 1);
  assert.equal(rolled.suppliers.length, 0);
  assert.equal(rolled.aiImportHistory[0].rolledBack, true);
  assert.ok(rolled.auditLog.some((a) => a.action === 'ai_import_rollback'));
});
