import React, { useMemo, useState } from 'react';
import { Icon3D } from './Icon3D';
import { AlertTriangle, RotateCcw, ShoppingBag } from 'lucide-react';
import { WAREHOUSE_MAP, WAREHOUSES } from '../core/constants';
import { previewSaleConsumption, recordSale, reverseSale } from '../core/inventoryEngine';
import type { AppSection, AppState, WarehouseId } from '../core/types';
import { formatDateTime, formatMoney, formatQty } from '../core/units';

interface SalesViewProps {
  state: AppState;
  onUpdateState: (next: AppState, successMessage?: string) => void;
  onError: (msg: string) => void;
  onNavigate: (section: AppSection) => void;
}

export function SalesView({ state, onUpdateState, onError, onNavigate }: SalesViewProps) {
  const [productId, setProductId] = useState(state.recipes[0]?.id || '');
  const [quantitySold, setQuantitySold] = useState('1');
  const [warehouseId, setWarehouseId] = useState<WarehouseId>(
    state.recipes[0]?.defaultWarehouse || 'cafe'
  );
  const [employee, setEmployee] = useState(state.settings.defaultEmployee);
  const [notes, setNotes] = useState('');

  const currency = state.settings.currency;
  const selectedProduct = state.recipes.find((r) => r.id === productId) || state.recipes[0];

  const handleProductChange = (newId: string) => {
    setProductId(newId);
    const prod = state.recipes.find((r) => r.id === newId);
    if (prod) setWarehouseId(prod.defaultWarehouse);
  };

  const preview = useMemo(() => {
    if (!selectedProduct || Number(quantitySold) <= 0) return null;
    try {
      return previewSaleConsumption(state, selectedProduct.id, Number(quantitySold), warehouseId);
    } catch {
      return null;
    }
  }, [state, selectedProduct, quantitySold, warehouseId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) {
      onError('يرجى إضافة أصناف بيع من صفحة الوصفات والمقادير أولاً.');
      return;
    }
    try {
      const next = recordSale(state, {
        productId: selectedProduct.id,
        quantitySold: Number(quantitySold),
        warehouseId,
        employee,
        notes,
      });
      onUpdateState(
        next,
        preview?.recipeMissingWarning
          ? `تم تسجيل بيع ${quantitySold} × ${selectedProduct.name} (تنبيه: بدون وصفة مسجلة، لم تُخصم خامات).`
          : `تم تسجيل بيع ${quantitySold} × ${selectedProduct.name} وخصم الاستهلاك المحسوب مرة واحدة.`
      );
      setQuantitySold('1');
      setNotes('');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر تسجيل عملية البيع.');
    }
  };

  const handleReverse = (saleId: string, label: string) => {
    try {
      const next = reverseSale(state, saleId, state.settings.defaultEmployee);
      onUpdateState(next, `تم إلغاء عملية البيع "${label}" وإعادة الخامات للمخزن مع تسجيل ذلك في السجل.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر إلغاء عملية البيع.');
    }
  };

  return (
    <div className="space-y-6 animate-soft-reveal">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-xl md:text-2xl font-extrabold text-[#F5EFE5] flex items-center gap-2.5"><Icon3D name="sales" size={28} /><span>المبيعات</span></h1>
          <p className="mt-1 text-sm text-[#B4A28E]">
            عند تسجيل المبيعات يُحسب استهلاك الخامات تلقائيًا حسب الوصفة المعتمدة مع منع تكرار الخصم مرتين.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('recipes')}
          className="text-xs font-semibold text-[#F5C76A] underline underline-offset-4 hover:text-[#F5C76A] whitespace-nowrap"
        >
          تعديل الوصفات والمقادير
        </button>
      </div>

      <section className="grid gap-6 lg:grid-cols-12 items-start">
        {/* Form */}
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 p-5 md:p-6 space-y-4 lg:col-span-5"
        >
          <h2 className="font-display text-base font-bold text-[#F5EFE5]">تسجيل عملية بيع</h2>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#D9CBB8]">الصنف المباع *</span>
            <select
              value={selectedProduct?.id || ''}
              onChange={(e) => handleProductChange(e.target.value)}
              required
              className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5]"
            >
              {state.recipes.length === 0 ? (
                <option value="">لا توجد أصناف بيع مسجلة</option>
              ) : (
                state.recipes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} {r.ingredients.length === 0 ? '(بدون وصفة)' : ''}
                  </option>
                ))
              )}
            </select>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">الكمية المباعة (عدد الأكواب) *</span>
              <input
                type="number"
                step="1"
                min="1"
                required
                value={quantitySold}
                onChange={(e) => setQuantitySold(e.target.value)}
                className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 font-mono text-sm text-[#F5EFE5] tabular-nums"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">مخزن الخصم *</span>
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
          </div>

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

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#D9CBB8]">ملاحظات</span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: مبيعات الفترة الصباحية"
              className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5]"
            />
          </label>

          <button
            type="submit"
            disabled={!selectedProduct || Boolean(preview?.hasShortfall)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-5 py-2.5 text-sm font-semibold text-[#0B0B0B] hover:brightness-110 disabled:opacity-50"
          >
            <ShoppingBag className="h-4 w-4" />
            تأكيد البيع وخصم الاستهلاك
          </button>
        </form>

        {/* Live Consumption Preview */}
        <div className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 p-5 md:p-6 lg:col-span-7">
          <h2 className="font-display text-base font-bold text-[#F5EFE5]">
            معاينة الاستهلاك المحسوب قبل الخصم
          </h2>
          <p className="mt-0.5 text-xs text-[#A2917D]">
            يتحقق النظام من كفاية الرصيد في {WAREHOUSE_MAP[warehouseId].name} قبل اعتماد العملية.
          </p>

          {!preview ? (
            <div className="mt-5 rounded-lg border border-dashed border-[#D6AD55]/26 px-4 py-10 text-center text-sm text-[#B4A28E]">
              اختر صنفًا وكمية لعرض تفاصيل الخامات التي سيتم خصمها تلقائيًا.
            </div>
          ) : preview.recipeMissingWarning ? (
            <div className="mt-5 flex items-start gap-3 rounded-lg border border-amber-500/35 bg-amber-500/10 p-4 text-sm text-amber-200">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
              <div className="space-y-1">
                <p className="font-semibold">تنبيه: لا توجد وصفة مسجلة لـ "{preview.recipe.name}"</p>
                <p className="text-xs text-amber-100/85">
                  إذا أكملت التسجيل الآن فسيُحفظ سجل المبيعات دون خصم أي خامات، مع وسم العملية بتحذير نقص الوصفة.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('recipes')}
                  className="pt-1 text-xs font-semibold text-amber-200 underline underline-offset-4"
                >
                  أضف وصفة هذا الصنف الآن
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {preview.hasShortfall ? (
                <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <p>يوجد عجز في رصيد خامة واحدة أو أكثر في المخزن المحدد. يرجى التحويل أو التوريد أولاً.</p>
                </div>
              ) : null}

              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-[#D6AD55]/16 bg-[#0E0A07] text-[#A2917D]">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">الخامة</th>
                      <th className="px-3 py-2.5 font-medium">لكل كوب</th>
                      <th className="px-3 py-2.5 font-medium">الإجمالي المطلوب</th>
                      <th className="px-3 py-2.5 font-medium">المتاح حاليًا</th>
                      <th className="px-3 py-2.5 font-medium">التكلفة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D6AD55]/10">
                    {preview.lines.map((line) => (
                      <tr key={line.itemId}>
                        <td className="px-3 py-2.5 font-medium text-[#F5EFE5]">{line.itemName}</td>
                        <td className="px-3 py-2.5 font-mono text-[#CBBBA6] tabular-nums">
                          {formatQty(line.perUnitBaseQty, line.baseUnit)}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-[#F5C76A] tabular-nums">
                          {formatQty(line.totalBaseQty, line.baseUnit, true)}
                        </td>
                        <td
                          className={`px-3 py-2.5 font-mono tabular-nums ${
                            line.shortfall > 0 ? 'text-rose-400 font-semibold' : 'text-emerald-400'
                          }`}
                        >
                          {formatQty(line.available, line.baseUnit, true)}
                          {line.shortfall > 0 ? ' (غير كافٍ)' : ''}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[#E8DCCD] tabular-nums">
                          {formatMoney(line.cost, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D6AD55]/16 pt-3 text-xs">
                <span className="text-[#CBBBA6]">
                  إجمالي تكلفة الخامات:{' '}
                  <strong className="font-mono text-[#F5C76A] tabular-nums">
                    {formatMoney(preview.totalCost, currency)}
                  </strong>
                </span>
                <span className="text-[#CBBBA6]">
                  إجمالي قيمة البيع:{' '}
                  <strong className="font-mono text-emerald-400 tabular-nums">
                    {formatMoney(preview.recipe.salePrice * (Number(quantitySold) || 0), currency)}
                  </strong>
                </span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Sales History */}
      <section className="overflow-hidden rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90">
        <div className="border-b border-[#D6AD55]/16 px-5 py-4">
          <h2 className="font-display text-base font-bold text-[#F5EFE5]">سجل المبيعات والاستهلاك</h2>
        </div>
        {state.sales.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[#B4A28E]">
            لم يتم تسجيل عمليات بيع بعد.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="border-b border-[#D6AD55]/16 bg-[#0E0A07] text-xs text-[#A2917D]">
                <tr>
                  <th className="px-4 py-3 font-medium">التوقيت</th>
                  <th className="px-4 py-3 font-medium">الصنف</th>
                  <th className="px-4 py-3 font-medium">العدد</th>
                  <th className="px-4 py-3 font-medium">المخزن</th>
                  <th className="px-4 py-3 font-medium">حالة الخصم</th>
                  <th className="px-4 py-3 font-medium">الإيراد</th>
                  <th className="px-4 py-3 font-medium">المسؤول</th>
                  <th className="px-4 py-3 font-medium">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6AD55]/10">
                {state.sales.map((s) => (
                  <tr key={s.id} className="hover:bg-[#24160F]/70">
                    <td className="px-4 py-3 font-mono text-xs text-[#A2917D] tabular-nums whitespace-nowrap">
                      {formatDateTime(s.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#F5EFE5]">{s.productName}</td>
                    <td className="px-4 py-3 font-mono text-xs text-[#F5C76A] tabular-nums">
                      {s.quantitySold}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#CBBBA6]">
                      {WAREHOUSE_MAP[s.warehouseId].shortName}
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      {s.recipeMissingWarning ? (
                        <span className="text-amber-300">تنبيه: بدون وصفة</span>
                      ) : (
                        <span className="text-emerald-400">مخصوم ({s.breakdown.length} خامة)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#E8DCCD] tabular-nums">
                      {formatMoney(s.totalRevenue, currency)}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#CBBBA6]">{s.employee}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleReverse(s.id, `${s.quantitySold} × ${s.productName}`)}
                        aria-label={`إلغاء بيع ${s.productName}`}
                        className="inline-flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        إلغاء وعكس
                      </button>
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
