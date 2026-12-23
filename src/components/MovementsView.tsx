import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Plus, Search } from 'lucide-react';
import {
  MOVEMENT_TYPE_META,
  UNIT_SHORT_MAP,
  WAREHOUSE_MAP,
  WAREHOUSES,
} from '../core/constants';
import { recordMovement } from '../core/inventoryEngine';
import type { AppState, MovementType, UnitCode, WarehouseId } from '../core/types';
import {
  convertUnit,
  formatDateTime,
  formatMoney,
  formatQty,
  getCompatibleUnits,
} from '../core/units';
import { Icon3D } from './Icon3D';

export type EditableMovementType = Exclude<MovementType, 'consumption' | 'adjustment' | 'outlet_invoice'>;

interface MovementsViewProps {
  state: AppState;
  onUpdateState: (next: AppState, successMessage?: string) => void;
  onError: (msg: string) => void;
  initialType?: EditableMovementType;
}

const ACTION_TABS: { id: EditableMovementType; label: string }[] = [
  { id: 'purchase', label: 'شراء من بره' },
  { id: 'transfer', label: 'صرف من المخزن' },
  { id: 'issue', label: 'صرف خامة' },
  { id: 'waste', label: 'هالك وتالف' },
  { id: 'return_out', label: 'مرتجع لمورد' },
  { id: 'return_in', label: 'مرتجع داخل' },
];

export function MovementsView({
  state,
  onUpdateState,
  onError,
  initialType,
}: MovementsViewProps) {
  const [type, setType] = useState<EditableMovementType>(initialType || 'purchase');
  const [itemId, setItemId] = useState<string>(state.items[0]?.id || '');
  const [qty, setQty] = useState('1');
  const [inputUnit, setInputUnit] = useState<UnitCode>(state.items[0]?.unit || 'g');
  const [fromWarehouse, setFromWarehouse] = useState<WarehouseId>('main');
  const [toWarehouse, setToWarehouse] = useState<WarehouseId>(
    initialType === 'transfer' ? 'cafe' : 'main'
  );
  const [totalPurchaseCost, setTotalPurchaseCost] = useState('');
  const [supplier, setSupplier] = useState('');
  const [employee, setEmployee] = useState(state.settings.defaultEmployee);
  const [reason, setReason] = useState('');

  // Ledger filters
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerType, setLedgerType] = useState<MovementType | 'all'>('all');
  const [ledgerWarehouse, setLedgerWarehouse] = useState<WarehouseId | 'all'>('all');

  useEffect(() => {
    if (!initialType) return;
    setType(initialType);
    if (initialType === 'purchase') {
      setToWarehouse('main');
    } else if (initialType === 'transfer') {
      setFromWarehouse('main');
      setToWarehouse('cafe');
    }
  }, [initialType]);

  const currency = state.settings.currency;
  const selectedItem = state.items.find((it) => it.id === itemId) || state.items[0];

  const handleSelectItem = (newId: string) => {
    setItemId(newId);
    const it = state.items.find((x) => x.id === newId);
    if (it) {
      setInputUnit(it.unit);
      setSupplier(it.supplier || '');
    }
  };

  const compatibleUnits = selectedItem ? getCompatibleUnits(selectedItem.unit) : (['g'] as UnitCode[]);

  let convertedPreview: number | null = null;
  if (selectedItem && Number(qty) > 0) {
    try {
      convertedPreview = convertUnit(Number(qty), inputUnit, selectedItem.unit);
    } catch {
      convertedPreview = null;
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) {
      onError('ضيف خامة واحدة على الأقل من صفحة الخامات والأصناف الأول.');
      return;
    }
    try {
      const needsFrom = type === 'issue' || type === 'waste' || type === 'return_out' || type === 'transfer';
      const needsTo = type === 'purchase' || type === 'return_in' || type === 'transfer';

      const next = recordMovement(state, {
        type,
        itemId: selectedItem.id,
        inputQuantity: Number(qty),
        inputUnit,
        fromWarehouse: needsFrom ? fromWarehouse : undefined,
        toWarehouse: needsTo ? toWarehouse : undefined,
        totalPurchaseCost: type === 'purchase' && totalPurchaseCost !== '' ? Number(totalPurchaseCost) : undefined,
        supplier: type === 'purchase' ? supplier : undefined,
        employee,
        reason,
      });

      const tabLabel = ACTION_TABS.find((t) => t.id === type)?.label || MOVEMENT_TYPE_META[type].label;
      onUpdateState(next, `اتسجلت «${tabLabel}» لـ "${selectedItem.name}" بنجاح.`);
      setQty('1');
      setTotalPurchaseCost('');
      setReason('');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'معرفناش نسجل الحركة دي.');
    }
  };

  const filteredMovements = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return state.movements.filter((m) => {
      if (ledgerType !== 'all' && m.type !== ledgerType) return false;
      if (
        ledgerWarehouse !== 'all' &&
        m.fromWarehouse !== ledgerWarehouse &&
        m.toWarehouse !== ledgerWarehouse
      ) {
        return false;
      }
      if (q) {
        const hay = `${m.itemName} ${m.employee} ${m.reason || ''} ${m.supplier || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.movements, ledgerSearch, ledgerType, ledgerWarehouse]);

  const needsFrom = type === 'issue' || type === 'waste' || type === 'return_out' || type === 'transfer';
  const needsTo = type === 'purchase' || type === 'return_in' || type === 'transfer';
  const activeTabLabel = ACTION_TABS.find((t) => t.id === type)?.label || 'حركة';

  return (
    <div className="space-y-4 md:space-y-5 min-w-0 animate-soft-reveal">
      <div>
        <h1 className="font-display text-xl md:text-2xl font-extrabold text-[#F5EFE5] flex items-center gap-2.5">
          <Icon3D name="cart" size={28} />
          <span>المشتريات والصرف</span>
        </h1>
        <p className="mt-1 text-xs md:text-sm text-[#B4A28E]">
          سجّل أي شراء من بره، صرف من المخزن الرئيسي للكافية، مرتجع، أو هالك بسهولة.
        </p>
      </div>

      {/* Movement Form Card */}
      <section className="rounded-2xl border border-[#D6AD55]/22 bg-[#16100C]/90 p-4 md:p-5">
        <div className="mb-4 flex gap-1.5 overflow-x-auto rounded-xl border border-[#D6AD55]/16 bg-[#0E0A07] p-1">
          {ACTION_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setType(t.id);
                if (t.id === 'purchase') {
                  setToWarehouse('main');
                } else if (t.id === 'transfer') {
                  setFromWarehouse('main');
                  setToWarehouse('cafe');
                }
              }}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                type === t.id
                  ? 'bg-[#2A211A] text-[#F5C76A] border border-[#C9A255]/35'
                  : 'text-[#CBBBA6] hover:text-[#F5EFE5]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <p className="mb-4 text-xs text-[#A2917D]">
          {type === 'purchase'
            ? 'المشتريات من بره بتدخل على طول على المخزن الرئيسي.'
            : type === 'transfer'
              ? 'لما تصرف خامة من المخزن الرئيسي للكافية، بتتخصم من هنا وتزيد هناك في نفس اللحظة.'
              : 'الكمية بتتحدث تلقائي وبيتسجل الوقت واسم الموظف.'}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-3.5 md:grid-cols-2 lg:grid-cols-4">
            <label className="block space-y-1.5 lg:col-span-2">
              <span className="text-xs font-medium text-[#D9CBB8]">الصنف / الخامة *</span>
              <select
                value={selectedItem?.id || ''}
                onChange={(e) => handleSelectItem(e.target.value)}
                required
                className="w-full rounded-xl border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5] focus:border-[#C9A255] focus:outline-none"
              >
                {state.items.length === 0 ? (
                  <option value="">مفيش خامات مسجلة لحد دلوقتي</option>
                ) : (
                  state.items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name} ({UNIT_SHORT_MAP[it.unit]})
                    </option>
                  ))
                )}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">الكمية *</span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0.0001"
                required
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-full rounded-xl border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 font-mono text-sm text-[#F5EFE5] tabular-nums focus:border-[#C9A255] focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">الوحدة</span>
              <select
                value={inputUnit}
                onChange={(e) => setInputUnit(e.target.value as UnitCode)}
                className="w-full rounded-xl border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5] focus:border-[#C9A255] focus:outline-none"
              >
                {compatibleUnits.map((u) => (
                  <option key={u} value={u}>
                    {UNIT_SHORT_MAP[u]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {selectedItem && convertedPreview !== null ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-[#2C241C] bg-[#0E0A07] px-3.5 py-2.5 text-xs text-[#CBBBA6]">
              <span>
                هيتسجل:{' '}
                <strong className="font-mono text-[#F5C76A] tabular-nums">
                  {formatQty(convertedPreview, selectedItem.unit)}
                </strong>
              </span>
              {needsFrom ? (
                <span>
                  الموجود في {WAREHOUSE_MAP[fromWarehouse].shortName}:{' '}
                  <strong className="font-mono text-[#F5EFE5] tabular-nums">
                    {formatQty(selectedItem.balances[fromWarehouse] || 0, selectedItem.unit, true)}
                  </strong>
                </span>
              ) : null}
              {needsTo ? (
                <span>
                  الحالي في {WAREHOUSE_MAP[toWarehouse].shortName}:{' '}
                  <strong className="font-mono text-[#F5EFE5] tabular-nums">
                    {formatQty(selectedItem.balances[toWarehouse] || 0, selectedItem.unit, true)}
                  </strong>
                </span>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-3.5 md:grid-cols-2 lg:grid-cols-4">
            {needsFrom ? (
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#D9CBB8]">من مخزن *</span>
                <select
                  value={fromWarehouse}
                  onChange={(e) => setFromWarehouse(e.target.value as WarehouseId)}
                  className="w-full rounded-xl border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5] focus:border-[#C9A255] focus:outline-none"
                >
                  {WAREHOUSES.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {needsTo ? (
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#D9CBB8]">لـ مخزن *</span>
                <select
                  value={toWarehouse}
                  onChange={(e) => setToWarehouse(e.target.value as WarehouseId)}
                  className="w-full rounded-xl border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5] focus:border-[#C9A255] focus:outline-none"
                >
                  {WAREHOUSES.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {type === 'purchase' ? (
              <>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#D9CBB8]">
                    إجمالي السعر ({currency})
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={totalPurchaseCost}
                    onChange={(e) => setTotalPurchaseCost(e.target.value)}
                    placeholder="هيحدّث متوسط السعر تلقائي"
                    className="w-full rounded-xl border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 font-mono text-sm text-[#F5EFE5] tabular-nums focus:border-[#C9A255] focus:outline-none"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#D9CBB8]">المورد</span>
                  <input
                    type="text"
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    placeholder="اسم المورد"
                    className="w-full rounded-xl border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5] focus:border-[#C9A255] focus:outline-none"
                  />
                </label>
              </>
            ) : null}

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">الموظف *</span>
              <input
                type="text"
                required
                value={employee}
                onChange={(e) => setEmployee(e.target.value)}
                className="w-full rounded-xl border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5] focus:border-[#C9A255] focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">ملاحظة / سبب</span>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="مثال: فاتورة 104 أو صرف صباحي"
                className="w-full rounded-xl border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5] focus:border-[#C9A255] focus:outline-none"
              />
            </label>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={state.items.length === 0}
              className="btn-primary w-full sm:w-auto px-5 py-2.5 text-sm font-bold disabled:opacity-50"
            >
              {type === 'transfer' ? <ArrowLeftRight className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              تأكيد {activeTabLabel}
            </button>
          </div>
        </form>
      </section>

      {/* Movements Ledger */}
      <section className="rounded-2xl border border-[#D6AD55]/22 bg-[#16100C]/90 overflow-hidden">
        <div className="flex flex-col gap-2.5 border-b border-[#D6AD55]/16 p-3.5 md:flex-row md:items-center">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8F7E6C]" />
            <input
              type="search"
              value={ledgerSearch}
              onChange={(e) => setLedgerSearch(e.target.value)}
              placeholder="ابحث باسم الصنف أو الموظف..."
              aria-label="ابحث في كل التسجيلات"
              className="w-full rounded-xl border border-[#D6AD55]/26 bg-[#0E0A07] py-2 pr-10 pl-4 text-xs text-[#F5EFE5] placeholder:text-[#75695C] focus:border-[#C9A255] focus:outline-none"
            />
          </div>
          <div className="flex gap-2">
            <select
              value={ledgerType}
              onChange={(e) => setLedgerType(e.target.value as MovementType | 'all')}
              aria-label="تصفية حسب النوع"
              className="flex-1 md:flex-none rounded-xl border border-[#D6AD55]/26 bg-[#0E0A07] px-3 py-2 text-xs text-[#F5EFE5]"
            >
              <option value="all">كل الأنواع</option>
              {(Object.keys(MOVEMENT_TYPE_META) as MovementType[]).map((k) => (
                <option key={k} value={k}>
                  {MOVEMENT_TYPE_META[k].label}
                </option>
              ))}
            </select>
            <select
              value={ledgerWarehouse}
              onChange={(e) => setLedgerWarehouse(e.target.value as WarehouseId | 'all')}
              aria-label="تصفية حسب المخزن"
              className="flex-1 md:flex-none rounded-xl border border-[#D6AD55]/26 bg-[#0E0A07] px-3 py-2 text-xs text-[#F5EFE5]"
            >
              <option value="all">كل المخازن</option>
              {WAREHOUSES.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.shortName}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredMovements.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-[#CBBBA6]">
            مفيش تسجيلات مطابقة دلوقتي.
          </div>
        ) : (
          <>
            {/* Mobile Vertical Cards */}
            <div className="divide-y divide-[#D6AD55]/10 md:hidden">
              {filteredMovements.slice(0, 40).map((m) => {
                const meta = MOVEMENT_TYPE_META[m.type];
                const route =
                  m.type === 'transfer' && m.fromWarehouse && m.toWarehouse
                    ? `${WAREHOUSE_MAP[m.fromWarehouse].shortName} ← ${WAREHOUSE_MAP[m.toWarehouse].shortName}`
                    : m.toWarehouse
                      ? WAREHOUSE_MAP[m.toWarehouse].shortName
                      : m.fromWarehouse
                        ? WAREHOUSE_MAP[m.fromWarehouse].shortName
                        : '';
                return (
                  <div key={m.id} className="px-4 py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-bold text-[#F5EFE5]">{m.itemName}</p>
                      <span className="font-mono text-xs font-bold text-[#F5C76A] shrink-0">
                        {formatQty(m.inputQuantity, m.inputUnit, false)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-2">
                        <span className={`font-semibold ${meta.textClass}`}>{meta.label}</span>
                        {route ? <span className="text-[#A2917D]">· {route}</span> : null}
                      </div>
                      <span className="font-mono text-[#8F7E6C]">
                        {formatDateTime(m.createdAt)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="border-b border-[#D6AD55]/16 bg-[#0E0A07] text-xs text-[#A2917D]">
                  <tr>
                    <th className="px-4 py-3 font-medium">التاريخ</th>
                    <th className="px-4 py-3 font-medium">النوع</th>
                    <th className="px-4 py-3 font-medium">الصنف</th>
                    <th className="px-4 py-3 font-medium">الكمية</th>
                    <th className="px-4 py-3 font-medium">المخزن</th>
                    <th className="px-4 py-3 font-medium">القيمة</th>
                    <th className="px-4 py-3 font-medium">الموظف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D6AD55]/10">
                  {filteredMovements.map((m) => {
                    const meta = MOVEMENT_TYPE_META[m.type];
                    const route =
                      m.type === 'transfer' && m.fromWarehouse && m.toWarehouse
                        ? `${WAREHOUSE_MAP[m.fromWarehouse].shortName} ← ${WAREHOUSE_MAP[m.toWarehouse].shortName}`
                        : m.toWarehouse
                          ? WAREHOUSE_MAP[m.toWarehouse].name
                          : m.fromWarehouse
                            ? WAREHOUSE_MAP[m.fromWarehouse].name
                            : '—';
                    const sign =
                      m.type === 'adjustment' && m.signedDelta !== undefined
                        ? m.signedDelta >= 0
                          ? '+'
                          : '-'
                        : '';

                    return (
                      <tr key={m.id} className="hover:bg-[#24160F]/70">
                        <td className="px-4 py-3 font-mono text-xs text-[#A2917D] tabular-nums whitespace-nowrap">
                          {formatDateTime(m.createdAt)}
                        </td>
                        <td className={`px-4 py-3 text-xs font-medium whitespace-nowrap ${meta.textClass}`}>
                          {meta.label}
                        </td>
                        <td className="px-4 py-3 font-medium text-[#F5EFE5]">{m.itemName}</td>
                        <td className="px-4 py-3 font-mono text-xs text-[#F5C76A] tabular-nums whitespace-nowrap">
                          {sign}
                          {formatQty(m.inputQuantity, m.inputUnit)}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#CBBBA6] whitespace-nowrap">{route}</td>
                        <td className="px-4 py-3 font-mono text-xs text-[#E8DCCD] tabular-nums whitespace-nowrap">
                          {formatMoney(m.totalValue, currency)}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#CBBBA6] whitespace-nowrap">{m.employee}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
