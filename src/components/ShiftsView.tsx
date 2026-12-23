import React, { useMemo, useState } from 'react';
import { Icon3D } from './Icon3D';
import { AlertTriangle, CheckCircle2, Clock, Lock, Unlock } from 'lucide-react';
import {
  SHIFT_TYPE_LABEL,
  UNIT_SHORT_MAP,
  WAREHOUSE_MAP,
  WAREHOUSES,
} from '../core/constants';
import {
  closeShift,
  computeExpectedStocktakeLines,
  getActiveShift,
  getLastClosedShift,
  getUnreviewedEssentialItems,
  openShift,
  updateShiftCount,
} from '../core/inventoryEngine';
import type { AppState, ShiftType, WarehouseId } from '../core/types';
import { formatDateTime, formatMoney, formatQty } from '../core/units';

interface ShiftsViewProps {
  state: AppState;
  onUpdateState: (next: AppState, successMessage?: string) => void;
  onError: (msg: string) => void;
}

export function ShiftsView({ state, onUpdateState, onError }: ShiftsViewProps) {
  const activeShift = getActiveShift(state);
  const lastClosedShift = getLastClosedShift(state);
  const currency = state.settings.currency;

  // Open shift form
  const [newShiftType, setNewShiftType] = useState<ShiftType>(
    lastClosedShift?.type === 'morning' ? 'evening' : 'morning'
  );
  const [openingEmployee, setOpeningEmployee] = useState(state.settings.defaultEmployee);
  const [openingNotes, setOpeningNotes] = useState('');
  const [showHandoverReview, setShowHandoverReview] = useState(false);
  const [handoverDrafts, setHandoverDrafts] = useState<
    Record<string, { actual: string; reason: string }>
  >({});

  // Close shift form
  const [closingEmployee, setClosingEmployee] = useState(state.settings.defaultEmployee);
  const [closingNotes, setClosingNotes] = useState('');
  const [varianceReasons, setVarianceReasons] = useState('');
  const [applyCountAdjustments, setApplyCountAdjustments] = useState(true);
  const [reviewWarehouse, setReviewWarehouse] = useState<WarehouseId>('cafe');

  // Inline count inputs
  const [draftCounts, setDraftCounts] = useState<Record<string, string>>({});

  const shiftStats = useMemo(() => {
    if (!activeShift) return null;
    const movs = state.movements.filter((m) => m.shiftId === activeShift.id);
    const sales = state.sales.filter((s) => s.shiftId === activeShift.id);
    const purchases = movs
      .filter((m) => m.type === 'purchase')
      .reduce((acc, m) => acc + m.totalValue, 0);
    const transfers = movs.filter((m) => m.type === 'transfer').length;
    const consumptionValue = movs
      .filter((m) => m.type === 'consumption')
      .reduce((acc, m) => acc + m.totalValue, 0);
    const salesRevenue = sales.reduce((acc, s) => acc + s.totalRevenue, 0);
    return {
      purchases,
      transfers,
      consumptionValue,
      salesCount: sales.length,
      salesRevenue,
    };
  }, [activeShift, state.movements, state.sales]);

  const unreviewedEssentials = activeShift
    ? getUnreviewedEssentialItems(state, activeShift)
    : [];

  const computedForReview = useMemo(() => {
    if (!activeShift) return [];
    return computeExpectedStocktakeLines(state, reviewWarehouse, activeShift.id);
  }, [activeShift, state, reviewWarehouse]);

  const handleOpenShift = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const handoverOverrides: {
        itemId: string;
        warehouseId: WarehouseId;
        actualBalance: number;
        reason?: string;
      }[] = [];

      if (showHandoverReview) {
        for (const [key, entry] of Object.entries(handoverDrafts)) {
          if (!entry.actual.trim()) continue;
          const num = Number(entry.actual);
          if (!Number.isFinite(num) || num < 0) continue;
          const [itemId, warehouseId] = key.split('::') as [string, WarehouseId];
          handoverOverrides.push({
            itemId,
            warehouseId,
            actualBalance: num,
            reason: entry.reason.trim() || undefined,
          });
        }
      }

      const next = openShift(state, {
        type: newShiftType,
        employee: openingEmployee,
        notes: openingNotes,
        handoverOverrides,
      });
      onUpdateState(
        next,
        handoverOverrides.length > 0
          ? `تم فتح ${SHIFT_TYPE_LABEL[newShiftType]} وتسجيل مراجعة التسليم والاستلام.`
          : `تم فتح ${SHIFT_TYPE_LABEL[newShiftType]} وترحيل الأرصدة الافتتاحية بنجاح.`
      );
      setOpeningNotes('');
      setHandoverDrafts({});
      setShowHandoverReview(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر فتح الشيفت.');
    }
  };

  const handleMarkItemReviewed = (itemId: string, expectedFallback: number) => {
    if (!activeShift) return;
    const key = `${itemId}::${reviewWarehouse}`;
    const raw = draftCounts[key];
    const val = raw !== undefined && raw.trim() !== '' ? Number(raw) : expectedFallback;
    if (!Number.isFinite(val) || val < 0) {
      onError('يرجى إدخال رصيد فعلي صحيح غير سالب.');
      return;
    }
    try {
      const next = updateShiftCount(state, activeShift.id, itemId, reviewWarehouse, val);
      onUpdateState(next, 'تم تسجيل مراجعة الصنف للشيفت الحالي.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر تسجيل المراجعة.');
    }
  };

  const handleCloseShift = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift) return;
    try {
      const next = closeShift(state, {
        shiftId: activeShift.id,
        closingEmployee,
        closingNotes,
        varianceReasons,
        applyCountAdjustments,
      });
      onUpdateState(
        next,
        `تم إغلاق ${SHIFT_TYPE_LABEL[activeShift.type]} وحفظ أرصدة الترحيل للشيفت القادم.`
      );
      setClosingNotes('');
      setVarianceReasons('');
      setDraftCounts({});
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر إغلاق الشيفت.');
    }
  };

  return (
    <div className="space-y-6 animate-soft-reveal">
      <div>
        <h1 className="font-display text-xl md:text-2xl font-extrabold text-[#F5EFE5] flex items-center gap-2.5"><Icon3D name="shifts" size={28} /><span>الشيفتات (صباحي / مسائي)</span></h1>
        <p className="mt-1 text-sm text-[#B4A28E]">
          متابعة رصيد بداية الشيفت، المشتريات، التحويلات، المبيعات، الجرد الفعلي، ومنع إغلاق الشيفت دون مراجعة الأصناف الأساسية.
        </p>
      </div>

      {!activeShift ? (
        <section className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 p-6 max-w-2xl">
          <div className="flex items-center gap-3 mb-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#C9A255]/35 bg-[#24160F] text-[#F5C76A]">
              <Unlock className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#F5EFE5]">فتح شيفت جديد</h2>
              <p className="text-xs text-[#A2917D]">
                سيتم ترحيل آخر أرصدة مسجلة لجميع المخازن كرصيد افتتاحي تلقائيًا.
              </p>
            </div>
          </div>

          <form onSubmit={handleOpenShift} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {(['morning', 'evening'] as ShiftType[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setNewShiftType(st)}
                  className={`rounded-lg border px-4 py-3 text-sm font-semibold transition-colors ${
                    newShiftType === st
                      ? 'border-[#C9A255] bg-[#282019] text-[#F5C76A]'
                      : 'border-[#D6AD55]/26 bg-[#0E0A07] text-[#CBBBA6] hover:text-[#F5EFE5]'
                  }`}
                >
                  {SHIFT_TYPE_LABEL[st]}
                </button>
              ))}
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">
                اسم المسؤول عن استلام وفتح الشيفت *
              </span>
              <input
                type="text"
                required
                value={openingEmployee}
                onChange={(e) => setOpeningEmployee(e.target.value)}
                className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">ملاحظات بداية الشيفت</span>
              <input
                type="text"
                value={openingNotes}
                onChange={(e) => setOpeningNotes(e.target.value)}
                placeholder="ملاحظات التسليم من الشيفت السابق"
                className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5]"
              />
            </label>

            {lastClosedShift && state.items.length > 0 ? (
              <div className="rounded-lg border border-[#D6AD55]/22 bg-[#0E0A07] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-[#CBBBA6]">
                    سيتم استلام رصيد إقفال{' '}
                    <strong className="text-[#F5C76A]">
                      {SHIFT_TYPE_LABEL[lastClosedShift.type]}
                    </strong>{' '}
                    تلقائيًا كرصيد افتتاحي لهذا الشيفت.
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowHandoverReview((v) => !v)}
                    className="text-xs font-semibold text-[#F5C76A] hover:underline whitespace-nowrap"
                  >
                    {showHandoverReview
                      ? 'إخفاء مراجعة فروقات الاستلام'
                      : 'تسجيل فروقات عند الاستلام (اختياري)'}
                  </button>
                </div>

                {showHandoverReview ? (
                  <div className="max-h-56 overflow-y-auto border-t border-[#D6AD55]/16 pt-2.5 space-y-2">
                    <p className="text-[11px] text-[#A2917D]">
                      عدّل فقط الأصناف التي يختلف رصيدها المستلم فعليًا في مخزن الكافيه عن رصيد إقفال الشيفت السابق:
                    </p>
                    {state.items.map((item) => {
                      const expected =
                        lastClosedShift.closingBalances?.[item.id]?.cafe ??
                        item.balances.cafe ??
                        0;
                      const key = `${item.id}::cafe`;
                      const draft = handoverDrafts[key] || { actual: '', reason: '' };
                      return (
                        <div
                          key={key}
                          className="grid gap-2 sm:grid-cols-[1fr_95px_1fr] items-center text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-[#F5EFE5]">{item.name}</p>
                            <p className="font-mono text-[10px] text-[#A2917D] tabular-nums">
                              مُرحّل: {formatQty(expected, item.unit)}
                            </p>
                          </div>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={draft.actual}
                            onChange={(e) =>
                              setHandoverDrafts((p) => ({
                                ...p,
                                [key]: { ...draft, actual: e.target.value },
                              }))
                            }
                            placeholder="المستلم"
                            className="no-spinner rounded border border-[#D6AD55]/30 bg-[#16100C]/90 px-2 py-1 font-mono text-xs text-[#F5EFE5] tabular-nums"
                          />
                          <input
                            type="text"
                            value={draft.reason}
                            onChange={(e) =>
                              setHandoverDrafts((p) => ({
                                ...p,
                                [key]: { ...draft, reason: e.target.value },
                              }))
                            }
                            placeholder="سبب الفرق (إن وجد)"
                            className="rounded border border-[#D6AD55]/30 bg-[#16100C]/90 px-2 py-1 text-xs text-[#F5EFE5]"
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            ) : null}

            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-5 py-2.5 text-sm font-semibold text-[#0B0B0B] hover:brightness-110"
            >
              <Clock className="h-4 w-4" />
              فتح {SHIFT_TYPE_LABEL[newShiftType]} الآن
            </button>
          </form>
        </section>
      ) : (
        <div className="space-y-6">
          {/* Active Shift Summary */}
          <section className="rounded-xl border border-[#C9A255]/35 bg-[#1B1713] p-5 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D6AD55]/22 pb-4">
              <div>
                <p className="text-xs text-[#F5C76A]">شيفت نشط حاليًا</p>
                <h2 className="mt-0.5 font-display text-xl font-bold text-[#F5EFE5]">
                  {SHIFT_TYPE_LABEL[activeShift.type]} — استلم بواسطة: {activeShift.openingEmployee}
                </h2>
                <p className="mt-0.5 font-mono text-xs text-[#A2917D] tabular-nums">
                  بدأ في: {formatDateTime(activeShift.openedAt)}
                </p>
              </div>
              <div className="text-xs text-[#CBBBA6]">
                {unreviewedEssentials.length > 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-amber-300 font-medium">
                    <AlertTriangle className="h-4 w-4" />
                    متبقي {unreviewedEssentials.length} أصناف أساسية لم تُراجع
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                    <CheckCircle2 className="h-4 w-4" />
                    جميع الأصناف الأساسية تمت مراجعتها
                  </span>
                )}
              </div>
            </div>

            {shiftStats ? (
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <p className="text-xs text-[#A2917D]">مشتريات الشيفت</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-emerald-400 tabular-nums">
                    {formatMoney(shiftStats.purchases, currency)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#A2917D]">عمليات التحويل</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-sky-400 tabular-nums">
                    {shiftStats.transfers}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#A2917D]">إيرادات المبيعات</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-[#F5C76A] tabular-nums">
                    {formatMoney(shiftStats.salesRevenue, currency)}
                  </p>
                  <p className="text-[11px] text-[#A2917D]">{shiftStats.salesCount} عملية بيع</p>
                </div>
                <div>
                  <p className="text-xs text-[#A2917D]">تكلفة الاستهلاك المتوقع</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-[#E8DCCD] tabular-nums">
                    {formatMoney(shiftStats.consumptionValue, currency)}
                  </p>
                </div>
              </div>
            ) : null}
            {activeShift.handoverDiscrepancies && activeShift.handoverDiscrepancies.length > 0 ? (
              <div className="mt-4 rounded-lg border border-orange-500/35 bg-orange-500/10 p-3 text-xs text-orange-200 space-y-1">
                <p className="font-semibold">
                  تم تسجيل {activeShift.handoverDiscrepancies.length} فروقات تسليم واستلام عند بداية الشيفت:
                </p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-orange-100/85">
                  {activeShift.handoverDiscrepancies.map((d, i) => (
                    <span key={i}>
                      {d.itemName} ({WAREHOUSE_MAP[d.warehouseId].shortName}): فرق{' '}
                      <span dir="ltr" className="inline-block font-mono tabular-nums">
                        {d.difference > 0 ? '+' : ''}
                        {d.difference}
                      </span>{' '}
                      {UNIT_SHORT_MAP[d.unit]}
                      {d.reason ? ` — ${d.reason}` : ''}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </section>

          {/* Essential Items Review Checklist */}
          <section className="overflow-hidden rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D6AD55]/16 px-5 py-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#F5EFE5]">
                  مراجعة وجرد أصناف الشيفت قبل الإغلاق
                </h3>
                <p className="text-xs text-[#A2917D]">
                  يجب مراجعة كل صنف محدد كـ «أساسي» قبل السماح بإغلاق الشيفت.
                </p>
              </div>
              <select
                value={reviewWarehouse}
                onChange={(e) => setReviewWarehouse(e.target.value as WarehouseId)}
                aria-label="اختر مخزن المراجعة"
                className="rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-1.5 text-xs text-[#F5EFE5]"
              >
                {WAREHOUSES.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            {computedForReview.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-[#B4A28E]">
                لا توجد أصناف مسجلة للمراجعة.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-[#D6AD55]/16 bg-[#0E0A07] text-[#A2917D]">
                    <tr>
                      <th className="px-4 py-3 font-medium">الصنف</th>
                      <th className="px-3 py-3 font-medium">الأهمية</th>
                      <th className="px-3 py-3 font-medium">المتوقع</th>
                      <th className="px-3 py-3 font-medium">الرصيد الفعلي</th>
                      <th className="px-3 py-3 font-medium">الحالة</th>
                      <th className="px-3 py-3 font-medium">تسجيل المراجعة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D6AD55]/10">
                    {computedForReview.map((line) => {
                      const reviewed = activeShift.counts.find(
                        (c) => c.itemId === line.item.id && c.warehouseId === reviewWarehouse
                      );
                      const reviewedAnywhere = activeShift.counts.some(
                        (c) => c.itemId === line.item.id
                      );
                      const key = `${line.item.id}::${reviewWarehouse}`;
                      const draftVal =
                        draftCounts[key] !== undefined
                          ? draftCounts[key]
                          : reviewed
                            ? String(reviewed.actualBalance)
                            : String(line.expectedBalance);

                      return (
                        <tr key={key} className="hover:bg-[#24160F]/70">
                          <td className="px-4 py-3 font-medium text-[#F5EFE5]">
                            {line.item.name}
                          </td>
                          <td className="px-3 py-3">
                            {line.item.isEssential ? (
                              <span className="text-[#F5C76A] font-medium">أساسي</span>
                            ) : (
                              <span className="text-[#A2917D]">اختياري</span>
                            )}
                          </td>
                          <td className="px-3 py-3 font-mono text-[#E8DCCD] tabular-nums">
                            {formatQty(line.expectedBalance, line.item.unit)}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                step="any"
                                min="0"
                                value={draftVal}
                                onChange={(e) =>
                                  setDraftCounts((p) => ({ ...p, [key]: e.target.value }))
                                }
                                aria-label={`الرصيد الفعلي لـ ${line.item.name}`}
                                className="w-24 rounded-md border border-[#D6AD55]/30 bg-[#0E0A07] px-2 py-1 font-mono text-xs text-[#F5EFE5] tabular-nums"
                              />
                              <span className="text-[#A2917D]">{UNIT_SHORT_MAP[line.item.unit]}</span>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            {reviewed || reviewedAnywhere ? (
                              <span className="text-emerald-400">
                                تم الجرد ({reviewed ? formatQty(reviewed.actualBalance, line.item.unit) : 'مخزن آخر'})
                              </span>
                            ) : (
                              <span className="text-amber-300">بانتظار المراجعة</span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <button
                              type="button"
                              onClick={() =>
                                handleMarkItemReviewed(line.item.id, line.expectedBalance)
                              }
                              className="rounded-md border border-[#C9A255]/45 bg-[#241D17] px-3 py-1 text-xs font-medium text-[#F5C76A] hover:bg-[#31261D] whitespace-nowrap"
                            >
                              تأكيد المراجعة
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Close Shift Form */}
          <section className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 p-5 md:p-6">
            <h3 className="font-display text-base font-bold text-[#F5EFE5]">
              تسليم وإغلاق الشيفت الحالي
            </h3>
            {unreviewedEssentials.length > 0 ? (
              <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <p>
                  إغلاق الشيفت مقفول حاليًا لحين مراجعة الأصناف الأساسية:{' '}
                  <strong>{unreviewedEssentials.map((i) => i.name).join('، ')}</strong>
                </p>
              </div>
            ) : null}

            <form onSubmit={handleCloseShift} className="mt-4 space-y-4">
              <div className="grid gap-4 md:grid-cols-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#D9CBB8]">
                    اسم المسؤول عن التسليم والإغلاق *
                  </span>
                  <input
                    type="text"
                    required
                    value={closingEmployee}
                    onChange={(e) => setClosingEmployee(e.target.value)}
                    className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 text-sm text-[#F5EFE5]"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#D9CBB8]">أسباب الفروقات (إن وجدت)</span>
                  <input
                    type="text"
                    value={varianceReasons}
                    onChange={(e) => setVarianceReasons(e.target.value)}
                    placeholder="تبرير أي عجز أو زيادة"
                    className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 text-sm text-[#F5EFE5]"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[#D9CBB8]">ملاحظات التسليم</span>
                  <input
                    type="text"
                    value={closingNotes}
                    onChange={(e) => setClosingNotes(e.target.value)}
                    placeholder="توصيات للشيفت التالي"
                    className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 text-sm text-[#F5EFE5]"
                  />
                </label>
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-xs text-[#E8DCCD]">
                <input
                  type="checkbox"
                  checked={applyCountAdjustments}
                  onChange={(e) => setApplyCountAdjustments(e.target.checked)}
                  className="h-4 w-4 accent-[#C9A255]"
                />
                اعتماد الأرصدة الفعلية المُراجعة وترحيلها كرصيد افتتاحي للشيفت القادم
              </label>

              <button
                type="submit"
                disabled={unreviewedEssentials.length > 0}
                className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-5 py-2.5 text-sm font-semibold text-[#0B0B0B] hover:brightness-110 disabled:opacity-45"
              >
                <Lock className="h-4 w-4" />
                إغلاق {SHIFT_TYPE_LABEL[activeShift.type]} وترحيل الأرصدة
              </button>
            </form>
          </section>
        </div>
      )}

      {/* Archive */}
      <section className="overflow-hidden rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90">
        <div className="border-b border-[#D6AD55]/16 px-5 py-4">
          <h2 className="font-display text-base font-bold text-[#F5EFE5]">سجل الشيفتات</h2>
        </div>
        {state.shifts.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-[#B4A28E]">
            لم يتم تسجيل أي شيفت بعد.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-[#D6AD55]/16 bg-[#0E0A07] text-[#A2917D]">
                <tr>
                  <th className="px-4 py-3 font-medium">الشيفت</th>
                  <th className="px-4 py-3 font-medium">الحالة</th>
                  <th className="px-4 py-3 font-medium">الفتح</th>
                  <th className="px-4 py-3 font-medium">الإغلاق</th>
                  <th className="px-4 py-3 font-medium">مسؤول الاستلام</th>
                  <th className="px-4 py-3 font-medium">مسؤول التسليم</th>
                  <th className="px-4 py-3 font-medium">صافي الفروقات</th>
                  <th className="px-4 py-3 font-medium">فروقات استلام</th>
                  <th className="px-4 py-3 font-medium">ملاحظات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6AD55]/10">
                {state.shifts.map((sh) => (
                  <tr key={sh.id}>
                    <td className="px-4 py-3 font-semibold text-[#F5EFE5]">
                      {SHIFT_TYPE_LABEL[sh.type]}
                    </td>
                    <td className="px-4 py-3">
                      <span className={sh.status === 'open' ? 'text-[#F5C76A]' : 'text-emerald-400'}>
                        {sh.status === 'open' ? 'مفتوح' : 'مغلق'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[#A2917D] tabular-nums whitespace-nowrap">
                      {formatDateTime(sh.openedAt)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#A2917D] tabular-nums whitespace-nowrap">
                      {sh.closedAt ? formatDateTime(sh.closedAt) : '—'}
                    </td>
                    <td className="px-4 py-3 text-[#CBBBA6]">{sh.openingEmployee}</td>
                    <td className="px-4 py-3 text-[#CBBBA6]">{sh.closingEmployee || '—'}</td>
                    <td
                      className={`px-4 py-3 font-mono tabular-nums ${
                        (sh.netVarianceValue || 0) < 0 ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {sh.status === 'closed'
                        ? formatMoney(sh.netVarianceValue || 0, currency)
                        : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap">
                      {sh.handoverDiscrepancies && sh.handoverDiscrepancies.length > 0 ? (
                        <span className="text-orange-300">{sh.handoverDiscrepancies.length} فرق</span>
                      ) : (
                        <span className="text-[#75695C]">0</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[#A2917D] max-w-[200px] truncate">
                      {sh.varianceReasons || sh.closingNotes || sh.openingNotes || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
