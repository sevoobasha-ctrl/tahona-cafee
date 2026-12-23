import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyIncomingOperationToState,
  buildAllAllowedPermissions,
  buildDefaultTemplates,
  canAccessSection,
  canPerformOpType,
  dedupeByIdempotencyKey,
  detectOperationConflict,
  hasPermission,
} from './rbacEngine';
import { createInitialEmptyState, upsertInventoryItem } from './inventoryEngine';
import type { ManagerAccount } from './rbacTypes';

function makeManager(overrides: Partial<ManagerAccount> = {}): ManagerAccount {
  const templates = buildDefaultTemplates('2026-12-23T00:00:00Z');
  return {
    accountId: 'acc_steven',
    displayName: 'SevenFadi',
    username: 'ahmed',
    email: 'ahmed@example.com',
    branch: 'الفرع الرئيسي',
    jobTitle: 'مشرف',
    role: 'manager',
    status: 'verified',
    templateId: 'tpl_supervisor',
    permissions: { ...templates[1].permissions },
    maxDevices: 2,
    createdByUid: 'admin_1',
    createdAt: '2026-12-23T00:00:00Z',
    updatedAt: '2026-12-23T00:00:00Z',
    ...overrides,
  };
}

test('Super Admin has full access to all permissions and admin panel', () => {
  const admin = makeManager({
    accountId: 'acc_admin',
    role: 'super_admin',
    status: 'verified',
    permissions: buildAllAllowedPermissions(),
  });
  assert.equal(canAccessSection(admin, 'admin_panel'), true);
  assert.equal(hasPermission(admin, 'items_delete', 'allowed'), true);
  assert.equal(canPerformOpType(admin, 'item_delete'), true);
});

test('Pending, suspended, and cancelled accounts are completely blocked from mutations and admin panel', () => {
  for (const status of ['new', 'pending', 'suspended', 'cancelled'] as const) {
    const acc = makeManager({ status });
    assert.equal(hasPermission(acc, 'sales_create', 'create'), false);
    assert.equal(canPerformOpType(acc, 'outlet_invoice'), false);
    assert.equal(canAccessSection(acc, 'admin_panel'), false);
  }
});

test('Supervisor template allows stocktake/sales/waste/outlet_invoice but forbids purchases, item delete, and admin panel', () => {
  const ahmed = makeManager();
  assert.equal(canPerformOpType(ahmed, 'stocktake_morning'), true);
  assert.equal(canPerformOpType(ahmed, 'sale'), true);
  assert.equal(canPerformOpType(ahmed, 'outlet_invoice'), true);
  assert.equal(canPerformOpType(ahmed, 'waste'), true);
  assert.equal(canPerformOpType(ahmed, 'purchase'), false);
  assert.equal(canPerformOpType(ahmed, 'item_delete'), false);
  assert.equal(canAccessSection(ahmed, 'admin_panel'), false);
});

test('dedupeByIdempotencyKey prevents duplicate operations from being processed twice', () => {
  const ops = [
    { idempotencyKey: 'key-1', summary: 'first' },
    { idempotencyKey: 'key-1', summary: 'duplicate' },
    { idempotencyKey: 'key-2', summary: 'second' },
  ];
  const unique = dedupeByIdempotencyKey(ops);
  assert.equal(unique.length, 2);
  assert.equal(unique[0].summary, 'first');
  assert.equal(unique[1].summary, 'second');
});

test('detectOperationConflict flags concurrent edits by two different managers on the same item', () => {
  const now = '2026-12-23T12:00:00Z';
  const result = detectOperationConflict(
    {
      opId: 'op_2',
      opType: 'stocktake_morning',
      itemName: 'لبن طازج',
      actorUid: 'uid_mahmoud',
      deviceId: 'dev_2',
      occurredAt: '2026-12-23T12:10:00Z',
      payload: { itemId: 'itm_milk' },
    },
    [
      {
        opId: 'op_1',
        opType: 'stocktake_morning',
        itemName: 'لبن طازج',
        actorUid: 'uid_ahmed',
        actorName: 'أحمد',
        deviceId: 'dev_1',
        occurredAt: now,
        payload: { itemId: 'itm_milk' },
      },
    ]
  );
  assert.equal(result.isConflict, true);
  assert.ok(result.reason && result.reason.includes('أحمد'));
});

test('applyIncomingOperationToState merges outlet invoice into cafe stock exactly ONCE', () => {
  let state = createInitialEmptyState();
  state = upsertInventoryItem(
    state,
    {
      name: 'لبن طازج',
      category: 'dairy',
      unit: 'ml',
      minStock: 1000,
      avgCost: 0.04,
      supplier: 'مزرعة النيل',
      isEssential: true,
      initialBalances: { main: 0, cafe: 2000, bar: 0, kitchen: 0 },
    },
    'الأدمن'
  );
  const milk = state.items[0];
  const op = {
    opId: 'op_inv_1',
    idempotencyKey: 'idem_inv_1',
    opType: 'outlet_invoice' as const,
    actorName: 'أحمد',
    occurredAt: '2026-12-23T12:00:00Z',
    payload: {
      invoiceNumber: 'INV-99',
      outletName: 'منفذ المعادي',
      lines: [{ itemId: milk.id, quantity: 3, unit: 'l', unitCost: 40 }],
    },
  };

  const first = applyIncomingOperationToState(state, op);
  assert.equal(first.applied, true);
  assert.equal(first.nextState.items[0].balances.cafe, 5000);
  assert.equal(first.nextState.outletInvoices.length, 1);

  // Re-applying same idempotencyKey must be a no-op!
  const second = applyIncomingOperationToState(first.nextState, op);
  assert.equal(second.applied, false);
  assert.equal(second.nextState.items[0].balances.cafe, 5000);
  assert.equal(second.nextState.outletInvoices.length, 1);
});
