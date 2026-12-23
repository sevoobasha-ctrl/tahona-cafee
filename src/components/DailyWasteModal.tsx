import React, { useEffect, useMemo, useState } from 'react';
import { Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import {
  SHIFT_TYPE_LABEL,
  UNIT_SHORT_MAP,
  WAREHOUSE_MAP,
  WAREHOUSES,
  WASTE_REASON_OPTIONS,
} from '../core/constants';
import { computeDailyWasteComparison } from '../core/insightsEngine';
import { getActiveShift, recordDailyWaste } from '../core/inventoryEngine';
import type { AppState, UnitCode, WarehouseId } from '../core/types';
import { createId, formatMoney, formatNumber, formatQty, getCompatibleUnits } from '../core/units';
import { Modal } from './Modal';

interface DailyWasteModalProps {
  open: boolean;
  onClose: () => void;
  state: AppState;
  onUpdateState: (next: AppState, successMessage?: string) => void;
  onError: (msg: string) => void;
}

export function DailyWasteModal({
  open,
  onClose,
  state,
  onUpdateState,
  onError,
}: DailyWasteModalProps) {
  const activeShift = getActiveShift(state);
  const [itemId, setItemId] = useState(state.items[0]?.id || '');
  const [qty, setQty] = useState('1');
  const [unit, setUnit] = useState<UnitCode>(state.items[0]?.unit || 'g');
  const [warehouseId, setWarehouseId] = useState<WarehouseId>('cafe');
  const [reason, setReason] = useState(WASTE_REASON_OPTIONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [employee, setEmployee] = useState(state.settings.defaultEmployee);
  const [wasteNonce, setWasteNonce] = useState(() => createId('wst'));

  const currency = state.settings.currency;
  const selectedItem = state.items.find((it) => it.id === itemId) || state.items[0];
  const compatibleUnits = selectedItem ? getCompatibleUnits(selectedItem.unit) : (['g'] as UnitCode[]);
  const wasteComp = useMemo(() => computeDailyWasteComparison(state), [state]);

  useEffect(() => {
    if (open) {
      setEmployee(state.settings.defaultEmployee);
      if (state.items.length > 0 && !state.items.some((i) => i.id === itemId)) {
        setItemId(state.items[0].id);
        setUnit(state.items[0].unit);
      }
    }
  }, [open, state.settings.defaultEmployee, state.items, itemId]);

  const handleSelectItem = (newId: string) => {
    setItemId(newId);
    const it = state.items.find((x) => x.id === newId);
    if (it) setUnit(it.unit);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) {
      onError('أضف خامة واحدة على الأقل أولاً.');
      return;
    }
    const finalReason = reason === 'أخرى' ? customReason.trim() : reason;
    if (!finalReason) {
      onError('يرجى كتابة سبب الهالك.');
      return;
    }
    try {
      const next = recordDailyWaste(state, {
        wasteId: wasteNonce,
        itemId: selectedItem.id,
        quantity: Number(qty),
        unit,
        warehouseId,
        reason: finalReason,
        employee,
      });
      onUpdateState(
        next,
        `اتسجل هالك "${selectedItem.name}" (${qty} ${UNIT_SHORT_MAP[unit]}) واتخصم من ${WAREHOUSE_MAP[warehouseId].name}.`
      );
      setWasteNonce(createId('wst'));
      setQty('1');
      setCustomReason('');
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'معرفناش نسجل الهالك ده.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="تسجيل هالك"
      subtitle={
        activeShift
          ? `مرتبط بـ ${SHIFT_TYPE_LABEL[activeShift.type]}`
          : 'هيتسجل في تاريخ النهارده'
      }
      size="lg"
    >
      {/* Today vs Yesterday Waste Comparison Strip */}
      <div className="mb-5 grid gap-3 rounded-lg border border-[#D6AD55]/22 bg-[#0E0A07] p-3.5 sm:grid-cols-3 text-xs">
        <div>
          <p className="text-[#A2917D]">الهالك النهارده ({wasteComp.todayCount})</p>
          <p className="mt-1 font-mono text-base font-semibold text-rose-400 tabular-nums">
            {formatMoney(wasteComp.todayWasteValue, currency)}
          </p>
        </div>
        <div>
          <p className="text-[#A2917D]">هالك أمس ({wasteComp.yesterdayCount})</p>
          <p className="mt-1 font-mono text-base font-semibold text-[#CBBBA6] tabular-nums">
            {formatMoney(wasteComp.yesterdayWasteValue, currency)}
          </p>
        </div>
        <div>
          <p className="text-[#A2917D]">الفرق عن أمس</p>
          <div className="mt-1 flex items-center gap-1.5 font-mono text-sm font-semibold tabular-nums">
            {wasteComp.diffValue > 0 ? (
              <>
                <TrendingUp className="h-4 w-4 text-rose-400" />
                <span className="text-rose-400">
                  <span dir="ltr" className="inline-block">+{formatNumber(wasteComp.diffValue, 2)}</span>{' '}
                  <span className="font-sans text-xs">{currency}</span>
                </span>
              </>
            ) : wasteComp.diffValue < 0 ? (
              <>
                <TrendingDown className="h-4 w-4 text-emerald-400" />
                <span className="text-emerald-400">
                  <span dir="ltr" className="inline-block">{formatNumber(wasteComp.diffValue, 2)}</span>{' '}
                  <span className="font-sans text-xs">{currency}</span>
                </span>
              </>
            ) : (
              <span className="text-[#CBBBA6]">متساوٍ</span>
            )}
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#D9CBB8]">الصنف / الخامة *</span>
            <select
              value={selectedItem?.id || ''}
              onChange={(e) => handleSelectItem(e.target.value)}
              required
              className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5]"
            >
              {state.items.length === 0 ? (
                <option value="">لا توجد أصناف مسجلة</option>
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
            <span className="text-xs font-medium text-[#D9CBB8]">المخزن المخصوم منه</span>
            <select
              value={warehouseId}
              onChange={(e) => setWarehouseId(e.target.value as WarehouseId)}
              className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5]"
            >
              {WAREHOUSES.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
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
              className="no-spinner w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 font-mono text-sm text-[#F5EFE5] tabular-nums"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#D9CBB8]">الوحدة (تحويل تلقائي)</span>
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value as UnitCode)}
              className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5]"
            >
              {compatibleUnits.map((u) => (
                <option key={u} value={u}>
                  {UNIT_SHORT_MAP[u]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {selectedItem ? (
          <p className="text-xs text-[#B4A28E]">
            المتاح حاليًا في {WAREHOUSE_MAP[warehouseId].name}:{' '}
            <strong className="font-mono text-[#F5C76A] tabular-nums">
              {formatQty(selectedItem.balances[warehouseId] || 0, selectedItem.unit, true)}
            </strong>
          </p>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#D9CBB8]">سبب الهالك *</span>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5]"
            >
              {WASTE_REASON_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#D9CBB8]">الموظف المسؤول *</span>
            <input
              type="text"
              required
              value={employee}
              onChange={(e) => setEmployee(e.target.value)}
              className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5]"
            />
          </label>
        </div>

        {reason === 'أخرى' ? (
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#D9CBB8]">توضيح سبب الهالك *</span>
            <input
              type="text"
              required
              value={customReason}
              onChange={(e) => setCustomReason(e.target.value)}
              placeholder="اكتب السبب بوضوح"
              className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5]"
            />
          </label>
        ) : null}

        <div className="flex items-center justify-end gap-3 border-t border-[#D6AD55]/16 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#D6AD55]/30 px-4 py-2 text-sm text-[#CBBBA6] hover:bg-[#24160F]"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={state.items.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" />
            تأكيد خصم الهالك
          </button>
        </div>
      </form>
    </Modal>
  );
}
