import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, ClipboardCheck, Save } from 'lucide-react';
import {
  SHIFT_TYPE_LABEL,
  UNIT_SHORT_MAP,
  VARIANCE_STATUS_META,
  WAREHOUSE_MAP,
  WAREHOUSES,
} from '../core/constants';
import {
  buildStocktakeEntry,
  computeExpectedStocktakeLines,
  getActiveShift,
  saveStocktakeSession,
} from '../core/inventoryEngine';
import type { AppState, StocktakeEntry, UnitCode, WarehouseId } from '../core/types';
import {
  convertUnit,
  formatDateTime,
  formatMoney,
  formatNumber,
  formatQty,
  getCompatibleUnits,
} from '../core/units';
import { Icon3D } from './Icon3D';

interface StocktakeViewProps {
  state: AppState;
  onUpdateState: (next: AppState, successMessage?: string) => void;
  onError: (msg: string) => void;
}

interface RowInputState {
  value: string;
  unit: UnitCode;
  note: string;
}

function getEgyptianStatusLabel(isCounted: boolean, status: string): string {
  if (!isCounted) return 'لسه متجردش';
  if (status === 'matched') return 'مطابق';
  if (status === 'shortage') return 'فيه عجز';
  if (status === 'surplus') return 'فيه زيادة';
  return VARIANCE_STATUS_META[status as keyof typeof VARIANCE_STATUS_META]?.label || 'مراجعة';
}

export function StocktakeView({ state, onUpdateState, onError }: StocktakeViewProps) {
  const activeShift = getActiveShift(state);
  const [warehouseFilter, setWarehouseFilter] = useState<WarehouseId | 'all'>('cafe');
  const [scopeShiftId, setScopeShiftId] = useState<string>(activeShift?.id || '');
  const [employee, setEmployee] = useState(state.settings.defaultEmployee);
  const [sessionNotes, setSessionNotes] = useState('');
  const [applyAdjustments, setApplyAdjustments] = useState(true);
  const [inputs, setInputs] = useState<Record<string, RowInputState>>({});
  const [historyOpen, setHistoryOpen] = useState(false);

  const currency = state.settings.currency;
  const todayLabel = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('ar-EG', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }).format(new Date());
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  }, []);

  const computedLines = useMemo(
    () =>
      computeExpectedStocktakeLines(
        state,
        warehouseFilter,
        scopeShiftId || undefined
      ),
    [state, warehouseFilter, scopeShiftId]
  );

  const entries: StocktakeEntry[] = useMemo(() => {
    return computedLines.map((line) => {
      const key = `${line.item.id}::${line.warehouseId}`;
      const row = inputs[key];
      let actualBase: number | null = null;
      if (row && row.value.trim() !== '') {
        const num = Number(row.value);
        if (Number.isFinite(num) && num >= 0) {
          try {
            actualBase = convertUnit(num, row.unit, line.item.unit);
          } catch {
            actualBase = null;
          }
        }
      }
      return buildStocktakeEntry(
        line,
        actualBase,
        row?.note || '',
        state.settings.varianceReviewThresholdPercent,
        row?.unit
      );
    });
  }, [computedLines, inputs, state.settings.varianceReviewThresholdPercent]);

  const setRowField = (
    key: string,
    defaultUnit: UnitCode,
    patch: Partial<RowInputState>
  ) => {
    setInputs((prev) => {
      const curr = prev[key] || { value: '', unit: defaultUnit, note: '' };
      return { ...prev, [key]: { ...curr, ...patch } };
    });
  };

  const summary = useMemo(() => {
    let counted = 0;
    let matched = 0;
    let shortageVal = 0;
    let surplusVal = 0;
    for (const e of entries) {
      if (e.actualBalance !== null) {
        counted += 1;
        if (e.status === 'matched') matched += 1;
        if (e.varianceValue < 0) shortageVal += Math.abs(e.varianceValue);
        if (e.varianceValue > 0) surplusVal += e.varianceValue;
      }
    }
    return {
      counted,
      matched,
      shortageVal,
      surplusVal,
      netVal: surplusVal - shortageVal,
      remaining: Math.max(0, entries.length - counted),
    };
  }, [entries]);

  const statusText =
    entries.length === 0
      ? 'مفيش أصناف'
      : summary.counted === 0
        ? 'لسه مبدأتش'
        : summary.remaining > 0
          ? `فيه ${summary.remaining} صنف لسه متجردوش`
          : 'الجرد مكتمل ✓';

  const handleSave = () => {
    try {
      const next = saveStocktakeSession(state, {
        warehouseId: warehouseFilter,
        shiftId: scopeShiftId || undefined,
        employee,
        notes: sessionNotes,
        lines: entries,
        applyAdjustments,
      });
      onUpdateState(
        next,
        applyAdjustments
          ? `اتحفظ الجرد واتعدّلت أرصدة ${summary.counted} صنف بنجاح.`
          : `اتحفظ تقرير جرد ${summary.counted} صنف للمراجعة.`
      );
      setInputs({});
      setSessionNotes('');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'معرفناش نحفظ الجرد دلوقتي.');
    }
  };

  return (
    <div className="space-y-4 pb-24 lg:pb-20 min-w-0 animate-soft-reveal">
      {/* Compact Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-xl md:text-2xl font-extrabold text-[#F5EFE5] flex items-center gap-2.5">
            <Icon3D name="clipboard" size={28} />
            <span>جرد النهارده</span>
          </h1>
          <p className="mt-1 text-xs text-[#B4A28E]">
            اكتب الكمية اللي شوفتها فعلًا، وإحنا هنحسبلك الفرق تلقائي.
          </p>
        </div>
      </div>

      {/* Top Strip: Date, Status, Shift */}
      <section className="grid grid-cols-2 gap-2 rounded-2xl border border-[#D6AD55]/22 bg-[#16100C]/90 p-2.5 sm:grid-cols-3 sm:p-3">
        <div className="rounded-xl border border-[#D6AD55]/16 bg-[#0E0A07] px-3 py-2">
          <p className="text-[10px] text-[#A2917D]">تاريخ اليوم</p>
          <p className="mt-0.5 text-xs font-bold text-[#F5EFE5] truncate">{todayLabel}</p>
        </div>

        <div className="rounded-xl border border-[#D6AD55]/16 bg-[#0E0A07] px-3 py-2">
          <p className="text-[10px] text-[#A2917D]">حالة الجرد</p>
          <p
            className={`mt-0.5 text-xs font-bold truncate ${
              entries.length > 0 && summary.remaining === 0
                ? 'text-emerald-300'
                : 'text-[#F5C76A]'
            }`}
          >
            {statusText}
          </p>
        </div>

        <label className="col-span-2 sm:col-span-1 block rounded-xl border border-[#D6AD55]/16 bg-[#0E0A07] px-3 py-1.5">
          <span className="text-[10px] text-[#A2917D]">اختيار الشيفت</span>
          <select
            value={scopeShiftId}
            onChange={(e) => setScopeShiftId(e.target.value)}
            className="mt-0.5 w-full bg-transparent text-xs font-bold text-[#F5C76A] focus:outline-none"
          >
            <option value="" className="bg-[#140E0A]">
              كل السجل الحالي
            </option>
            {state.shifts.map((sh) => (
              <option key={sh.id} value={sh.id} className="bg-[#140E0A]">
                {SHIFT_TYPE_LABEL[sh.type]} — {sh.status === 'open' ? 'مفتوح' : 'مقفول'}
              </option>
            ))}
          </select>
        </label>
      </section>

      {/* Warehouse + Employee Controls */}
      <section className="grid grid-cols-2 gap-2 rounded-2xl border border-[#D6AD55]/18 bg-[#120D09] p-2.5 sm:grid-cols-3 sm:p-3">
        <label className="block space-y-1">
          <span className="text-[10px] text-[#A2917D]">المخزن</span>
          <select
            value={warehouseFilter}
            onChange={(e) => setWarehouseFilter(e.target.value as WarehouseId | 'all')}
            className="w-full rounded-xl border border-[#D6AD55]/28 bg-[#0E0A07] px-2.5 py-2 text-xs text-[#F5EFE5]"
          >
            <option value="all">كل المخازن</option>
            {WAREHOUSES.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1">
          <span className="text-[10px] text-[#A2917D]">الموظف اللي بيجرد</span>
          <input
            type="text"
            value={employee}
            onChange={(e) => setEmployee(e.target.value)}
            className="w-full rounded-xl border border-[#D6AD55]/28 bg-[#0E0A07] px-2.5 py-2 text-xs text-[#F5EFE5]"
          />
        </label>

        <label className="col-span-2 sm:col-span-1 flex items-center gap-2 self-end rounded-xl border border-[#D6AD55]/18 bg-[#0E0A07] px-3 py-2 cursor-pointer text-[11px] text-[#E8DCCD]">
          <input
            type="checkbox"
            checked={applyAdjustments}
            onChange={(e) => setApplyAdjustments(e.target.checked)}
            className="h-4 w-4 accent-[#C9A255]"
          />
          <span>عدّل الرصيد تلقائي بعد الحفظ</span>
        </label>
      </section>

      {/* Mobile-First Item Cards */}
      {entries.length === 0 ? (
        <section className="rounded-2xl border border-[#D6AD55]/22 bg-[#16100C]/90 px-6 py-12 text-center">
          <ClipboardCheck className="mx-auto h-9 w-9 text-[#75695C]" />
          <p className="mt-2 text-sm text-[#CBBBA6]">مفيش أصناف عشان تجردها لحد دلوقتي.</p>
        </section>
      ) : (
        <section className="grid gap-3 lg:grid-cols-2 min-w-0">
          {entries.map((entry) => {
            const key = `${entry.itemId}::${entry.warehouseId}`;
            const row = inputs[key] || { value: '', unit: entry.unit, note: '' };
            const statusMeta = VARIANCE_STATUS_META[entry.status];
            const units = getCompatibleUnits(entry.unit);
            const isCounted = entry.actualBalance !== null;

            return (
              <div
                key={key}
                className={`min-w-0 rounded-2xl border p-4 space-y-3 transition-colors ${
                  isCounted
                    ? 'border-[#D6AD55]/35 bg-[#19120D]'
                    : 'border-[#D6AD55]/18 bg-[#140E0A]'
                }`}
              >
                {/* Card Header: Item Name + Status Badge */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#F5EFE5]">{entry.itemName}</p>
                    <p className="mt-0.5 text-[11px] text-[#A2917D]">
                      {WAREHOUSE_MAP[entry.warehouseId].shortName} · المتوقع:{' '}
                      <strong className="font-mono text-[#F5C76A]">
                        {formatQty(entry.expectedBalance, entry.unit)}
                      </strong>
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                      isCounted
                        ? `${statusMeta.bgClass} ${statusMeta.textClass} ${statusMeta.borderClass}`
                        : 'border-[#D6AD55]/25 bg-[#0E0A07] text-[#B4A28E]'
                    }`}
                  >
                    {getEgyptianStatusLabel(isCounted, entry.status)}
                  </span>
                </div>

                {/* Actual Input Row */}
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={row.value}
                    onChange={(e) =>
                      setRowField(key, entry.unit, { value: e.target.value })
                    }
                    placeholder="اكتب الرصيد الفعلي"
                    aria-label={`الرصيد الفعلي لـ ${entry.itemName}`}
                    className="no-spinner h-11 flex-1 min-w-0 rounded-xl border border-[#D6AD55]/35 bg-[#0B0806] px-3.5 font-mono text-base font-bold text-[#F5EFE5] placeholder:font-sans placeholder:text-xs placeholder:font-normal placeholder:text-[#7E6F5E] focus:border-[#F5C76A] focus:outline-none"
                  />
                  {units.length > 1 ? (
                    <select
                      value={row.unit}
                      onChange={(e) =>
                        setRowField(key, entry.unit, {
                          unit: e.target.value as UnitCode,
                        })
                      }
                      aria-label={`وحدة ${entry.itemName}`}
                      className="h-11 rounded-xl border border-[#D6AD55]/30 bg-[#0B0806] px-2.5 text-xs font-semibold text-[#F5C76A]"
                    >
                      {units.map((u) => (
                        <option key={u} value={u}>
                          {UNIT_SHORT_MAP[u]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="flex h-11 items-center rounded-xl border border-[#D6AD55]/18 bg-[#0B0806] px-3 text-xs text-[#CBBBA6]">
                      {UNIT_SHORT_MAP[entry.unit]}
                    </span>
                  )}
                </div>

                {/* Variance + Quick Note */}
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[#A2917D]">الفرق:</span>
                    {!isCounted ? (
                      <span className="text-[#75695C]">—</span>
                    ) : (
                      <span className={`font-mono font-bold tabular-nums ${statusMeta.textClass}`}>
                        <span dir="ltr" className="inline-block">
                          {entry.variance > 0 ? '+' : ''}
                          {formatNumber(entry.variance, 2)}
                        </span>{' '}
                        <span className="font-sans text-[11px]">{UNIT_SHORT_MAP[entry.unit]}</span>
                        <span className="mx-1 text-[#75695C]">·</span>
                        <span dir="ltr" className="inline-block">
                          {entry.varianceValue > 0 ? '+' : ''}
                          {formatNumber(entry.varianceValue, 0)}
                        </span>{' '}
                        <span className="font-sans text-[10px]">{currency}</span>
                      </span>
                    )}
                  </div>

                  <input
                    type="text"
                    value={row.note}
                    onChange={(e) =>
                      setRowField(key, entry.unit, { note: e.target.value })
                    }
                    placeholder="سبب (اختياري)"
                    className="w-28 sm:w-36 rounded-lg border border-[#D6AD55]/20 bg-[#0B0806] px-2.5 py-1.5 text-[11px] text-[#F5EFE5] placeholder:text-[#75695C] focus:border-[#C9A255] focus:outline-none"
                  />
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Optional General Note */}
      <div className="rounded-2xl border border-[#D6AD55]/18 bg-[#120D09] p-3.5">
        <input
          type="text"
          value={sessionNotes}
          onChange={(e) => setSessionNotes(e.target.value)}
          placeholder="ملاحظة عامة عن الجرد (اختياري)"
          className="w-full rounded-xl border border-[#D6AD55]/22 bg-[#0E0A07] px-3.5 py-2.5 text-xs text-[#F5EFE5] placeholder:text-[#75695C] focus:border-[#C9A255] focus:outline-none"
        />
      </div>

      {/* Collapsible Past Stocktakes History */}
      {state.stocktakes.length > 0 ? (
        <section className="overflow-hidden rounded-2xl border border-[#D6AD55]/22 bg-[#16100C]/90">
          <button
            type="button"
            onClick={() => setHistoryOpen((p) => !p)}
            className="flex w-full items-center justify-between px-4 py-3.5 text-right"
          >
            <h2 className="font-display text-sm font-bold text-[#F5EFE5]">
              الجرد اللي فات ({state.stocktakes.length})
            </h2>
            {historyOpen ? (
              <ChevronUp className="h-4 w-4 text-[#F5C76A]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#F5C76A]" />
            )}
          </button>

          {historyOpen ? (
            <div className="divide-y divide-[#D6AD55]/12 border-t border-[#D6AD55]/14">
              {state.stocktakes.map((stk) => (
                <div
                  key={stk.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#F5EFE5]">
                      {stk.warehouseId === 'all'
                        ? 'كل المخازن'
                        : WAREHOUSE_MAP[stk.warehouseId].name}
                      {' · '}
                      <span className="text-[#A2917D]">{stk.lines.length} صنف</span>
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-[#9E8D79]">
                      {formatDateTime(stk.createdAt)} · {stk.employee}
                    </p>
                  </div>
                  <div className="text-left">
                    <p
                      className={`font-mono font-bold tabular-nums ${
                        stk.netVarianceValue < 0 ? 'text-rose-300' : 'text-emerald-300'
                      }`}
                    >
                      {stk.netVarianceValue > 0 ? '+' : ''}
                      {formatMoney(stk.netVarianceValue, currency)}
                    </p>
                    <p className="text-[10px] text-[#A2917D]">
                      {stk.appliedAdjustments ? 'اتعدّل الرصيد' : 'للمراجعة'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Sticky Bottom Save Bar (cleanly above MobileBottomNav!) */}
      <div className="fixed bottom-[64px] lg:bottom-0 left-0 right-0 z-20 border-t border-[#D6AD55]/30 bg-[#0D0907]/96 backdrop-blur-md px-4 py-3 shadow-[0_-10px_28px_rgba(0,0,0,0.65)] no-print">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-3">
          <div className="min-w-0 text-xs">
            <p className="font-bold text-[#F5EFE5] tabular-nums">
              جردت <span className="font-mono text-[#F5C76A]">{summary.counted}</span> من{' '}
              <span className="font-mono">{entries.length}</span> صنف
            </p>
            <p className="truncate text-[10px] text-[#B4A28E] tabular-nums">
              {summary.shortageVal > 0 ? (
                <span className="text-rose-300">عجز: {formatMoney(summary.shortageVal, currency)}</span>
              ) : (
                <span className="text-emerald-300">مفيش عجز</span>
              )}
              {summary.surplusVal > 0 ? (
                <span className="mr-2 text-sky-300">زيادة: {formatMoney(summary.surplusVal, currency)}</span>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={summary.counted === 0}
            className="btn-primary px-5 py-2.5 text-sm font-extrabold disabled:opacity-45 shrink-0"
          >
            <Save className="h-4 w-4" />
            حفظ الجرد
          </button>
        </div>
      </div>
    </div>
  );
}
