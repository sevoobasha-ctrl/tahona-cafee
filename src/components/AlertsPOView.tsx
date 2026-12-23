import React, { useState } from 'react';
import { Icon3D } from './Icon3D';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  FileSpreadsheet,
  Plus,
  Send,
  ShoppingCart,
  XCircle,
} from 'lucide-react';
import { PO_STATUS_META, UNIT_SHORT_MAP } from '../core/constants';
import {
  acknowledgeAlert,
  createPurchaseOrderDraft,
  createPurchaseOrderFromItem,
  receivePurchaseOrderDraft,
  updatePurchaseOrderStatus,
} from '../core/inventoryEngine';
import type { AppState, PurchaseOrderDraft } from '../core/types';
import { formatDateTime, formatMoney, formatQty } from '../core/units';
import { exportReportToExcel } from '../services/excelService';
import { Modal } from './Modal';

interface AlertsPOViewProps {
  state: AppState;
  onUpdateState: (next: AppState, successMessage?: string) => void;
  onError: (msg: string) => void;
}

export function AlertsPOView({ state, onUpdateState, onError }: AlertsPOViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [supplier, setSupplier] = useState('');
  const [notes, setNotes] = useState('');
  const [draftLines, setDraftLines] = useState<{ itemId: string; quantity: string; estimatedUnitCost: string }[]>([]);

  const currency = state.settings.currency;
  const alerts = state.alerts || [];
  const purchaseOrders = state.purchaseOrders || [];

  const handleQuickCreatePO = (itemId: string, itemName: string) => {
    try {
      const next = createPurchaseOrderFromItem(state, itemId, state.settings.defaultEmployee);
      onUpdateState(next, `تم إنشاء مسودة أمر شراء للصنف "${itemName}" مباشرة.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر إنشاء مسودة أمر الشراء.');
    }
  };

  const handleAcknowledge = (alertId: string) => {
    onUpdateState(acknowledgeAlert(state, alertId), 'تم تأكيد قراءة التنبيه.');
  };

  const openCustomPO = () => {
    const lowDefaults = alerts.slice(0, 5).map((a) => {
      const item = state.items.find((i) => i.id === a.itemId);
      return {
        itemId: a.itemId,
        quantity: String(Math.max(a.minStock * 2 - a.currentBalance, a.minStock || 1)),
        estimatedUnitCost: String(item?.avgCost || 0),
      };
    });
    setDraftLines(
      lowDefaults.length > 0
        ? lowDefaults
        : state.items[0]
          ? [{ itemId: state.items[0].id, quantity: '1', estimatedUnitCost: String(state.items[0].avgCost) }]
          : []
    );
    setSupplier(alerts[0]?.supplier || '');
    setNotes('');
    setModalOpen(true);
  };

  const handleCreateCustomPO = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const next = createPurchaseOrderDraft(state, {
        supplier,
        notes,
        employee: state.settings.defaultEmployee,
        lines: draftLines.map((l) => ({
          itemId: l.itemId,
          quantity: Number(l.quantity),
          estimatedUnitCost: Number(l.estimatedUnitCost),
        })),
      });
      onUpdateState(next, 'تم إنشاء مسودة أمر الشراء بنجاح.');
      setModalOpen(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر إنشاء أمر الشراء.');
    }
  };

  const handlePOAction = (po: PurchaseOrderDraft, action: 'ordered' | 'received' | 'cancelled') => {
    try {
      let next = state;
      if (action === 'received') {
        next = receivePurchaseOrderDraft(state, po.id, state.settings.defaultEmployee);
        onUpdateState(
          next,
          `تم استلام أمر الشراء ${po.poNumber} وإضافة الكميات إلى المخزن الرئيسي وتحديث التنبيهات.`
        );
      } else {
        next = updatePurchaseOrderStatus(state, po.id, action, state.settings.defaultEmployee);
        onUpdateState(
          next,
          action === 'ordered'
            ? `تم تحديث حالة ${po.poNumber} إلى "تم الإرسال للمورد".`
            : `تم إلغاء أمر الشراء ${po.poNumber}.`
        );
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر تحديث أمر الشراء.');
    }
  };

  const handleExportPOExcel = (po: PurchaseOrderDraft) => {
    exportReportToExcel(
      po.poNumber,
      ['الصنف', 'الرصيد الحالي', 'الحد الأدنى', 'الكمية المطلوبة', 'الوحدة', `التكلفة التقديرية (${currency})`],
      po.lines.map((l) => [
        l.itemName,
        l.currentBalance,
        l.minStock,
        l.quantity,
        UNIT_SHORT_MAP[l.unit],
        l.estimatedTotal,
      ]),
      `purchase-order-${po.poNumber}`
    );
  };

  return (
    <div className="space-y-6 animate-soft-reveal">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-xl md:text-2xl font-extrabold text-[#F5EFE5] flex items-center gap-2.5"><Icon3D name="alerts" size={28} /><span>النواقص وطلبات الشراء</span></h1>
          <p className="mt-1 text-sm text-[#B4A28E]">
            مراقبة فورية للحد الأدنى لكل صنف مع إنشاء مسودة أمر شراء للمورد مباشرة وترحيلها للمخزن الرئيسي عند الاستلام.
          </p>
        </div>
        <button
          type="button"
          onClick={openCustomPO}
          disabled={state.items.length === 0}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-4 py-2.5 text-sm font-semibold text-[#0B0B0B] hover:brightness-110 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          إنشاء أمر شراء مجمع
        </button>
      </div>

      {/* Active Low-Stock Alerts */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <BellRing className="h-4 w-4 text-[#F5C76A]" />
          <h2 className="font-display text-base font-bold text-[#F5EFE5]">
            التنبيهات النشطة ({alerts.length})
          </h2>
        </div>

        {alerts.length === 0 ? (
          <div className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 px-6 py-10 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-400" />
            <p className="mt-2 text-sm text-[#E8DCCD]">جميع الأصناف فوق الحد الأدنى للمخزون حاليًا</p>
            <p className="mt-1 text-xs text-[#A2917D]">
              بمجرد انخفاض أي صنف بعد البيع أو الهالك أو التحويل سيظهر تنبيه فوري هنا.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {alerts.map((alert) => (
              <div
                key={alert.id}
                className={`rounded-xl border p-4 space-y-3 ${
                  alert.severity === 'critical'
                    ? 'border-rose-500/40 bg-rose-500/10'
                    : 'border-amber-500/35 bg-amber-500/10'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className={`mt-0.5 h-5 w-5 shrink-0 ${
                        alert.severity === 'critical' ? 'text-rose-400' : 'text-amber-300'
                      }`}
                    />
                    <div>
                      <p className="text-sm font-bold text-[#F5EFE5]">
                        {alert.itemName} · {alert.severity === 'critical' ? 'نفاد كامل' : 'مخزون منخفض'}
                      </p>
                      <p className="mt-0.5 text-xs text-[#E8DCCD]/85">{alert.message}</p>
                      <p className="mt-1 text-[11px] text-[#CBBBA6]">
                        المورد: {alert.supplier} · المتاح:{' '}
                        <span className="font-mono tabular-nums">
                          {formatQty(alert.currentBalance, alert.unit)}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleQuickCreatePO(alert.itemId, alert.itemName)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-3 py-1.5 text-xs font-semibold text-[#0B0B0B] hover:brightness-110"
                  >
                    <ShoppingCart className="h-3.5 w-3.5" />
                    إنشاء مسودة أمر شراء للمورد
                  </button>
                  {!alert.acknowledged ? (
                    <button
                      type="button"
                      onClick={() => handleAcknowledge(alert.id)}
                      className="rounded-lg border border-[#D6AD55]/34 bg-[#16100C]/90 px-3 py-1.5 text-xs text-[#CBBBA6] hover:text-[#F5EFE5]"
                    >
                      تم الاطلاع
                    </button>
                  ) : null}
                  {alert.poDraftId ? (
                    <span className="text-[11px] text-emerald-300">
                      مرتبط بمسودة أمر شراء
                    </span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Purchase Order Drafts List */}
      <section className="space-y-3">
        <h2 className="font-display text-base font-bold text-[#F5EFE5]">
          أوامر الشراء والمسودات ({purchaseOrders.length})
        </h2>

        {purchaseOrders.length === 0 ? (
          <div className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 px-6 py-10 text-center text-sm text-[#B4A28E]">
            لم يتم إنشاء أي مسودات أوامر شراء بعد.
          </div>
        ) : (
          <div className="space-y-3">
            {purchaseOrders.map((po) => {
              const meta = PO_STATUS_META[po.status];
              return (
                <div
                  key={po.id}
                  className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono text-sm font-bold text-[#F5C76A]">{po.poNumber}</span>
                        <span className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${meta.bgClass} ${meta.textClass}`}>
                          {meta.label}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#CBBBA6]">
                        المورد: <strong className="text-[#F5EFE5]">{po.supplier}</strong> · المسؤول: {po.employee} · {formatDateTime(po.createdAt)}
                      </p>
                    </div>
                    <p className="font-mono text-base font-semibold text-[#F5C76A] tabular-nums">
                      {formatMoney(po.totalEstimatedCost, currency)}
                    </p>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-right text-xs">
                      <thead className="border-b border-[#D6AD55]/16 bg-[#0E0A07] text-[#A2917D]">
                        <tr>
                          <th className="px-3 py-2 font-medium">الصنف</th>
                          <th className="px-3 py-2 font-medium">الرصيد عند الطلب</th>
                          <th className="px-3 py-2 font-medium">الكمية المطلوبة</th>
                          <th className="px-3 py-2 font-medium">التكلفة التقديرية</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D6AD55]/10">
                        {po.lines.map((line) => (
                          <tr key={line.itemId}>
                            <td className="px-3 py-2 font-medium text-[#F5EFE5]">{line.itemName}</td>
                            <td className="px-3 py-2 font-mono text-[#B4A28E] tabular-nums">
                              {formatQty(line.currentBalance, line.unit)}
                            </td>
                            <td className="px-3 py-2 font-mono text-[#F5C76A] tabular-nums">
                              {formatQty(line.quantity, line.unit)}
                            </td>
                            <td className="px-3 py-2 font-mono text-[#E8DCCD] tabular-nums">
                              {formatMoney(line.estimatedTotal, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {po.status === 'draft' ? (
                      <button
                        type="button"
                        onClick={() => handlePOAction(po, 'ordered')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/20"
                      >
                        <Send className="h-3.5 w-3.5" />
                        تأكيد الإرسال للمورد
                      </button>
                    ) : null}
                    {po.status === 'draft' || po.status === 'ordered' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handlePOAction(po, 'received')}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          استلام وإضافة للمخزن الرئيسي
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePOAction(po, 'cancelled')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-500/10"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          إلغاء
                        </button>
                      </>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => handleExportPOExcel(po)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-1.5 text-xs text-[#E8DCCD] hover:border-[#C9A255]/45"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      تصدير Excel
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Custom PO Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="إنشاء مسودة أمر شراء مجمعة"
        subtitle="عند استلام أمر الشراء تُضاف الكميات تلقائيًا إلى المخزن الرئيسي."
        size="lg"
      >
        <form onSubmit={handleCreateCustomPO} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">المورد *</span>
              <input
                type="text"
                required
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 text-sm text-[#F5EFE5]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">ملاحظات</span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 text-sm text-[#F5EFE5]"
              />
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#F5C76A]">الأصناف المطلوبة</span>
              <button
                type="button"
                onClick={() => {
                  if (state.items[0]) {
                    setDraftLines([
                      ...draftLines,
                      { itemId: state.items[0].id, quantity: '1', estimatedUnitCost: String(state.items[0].avgCost) },
                    ]);
                  }
                }}
                className="text-xs text-[#F5C76A] hover:underline"
              >
                + إضافة صنف
              </button>
            </div>
            {draftLines.map((row, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2">
                <select
                  value={row.itemId}
                  onChange={(e) => {
                    const it = state.items.find((x) => x.id === e.target.value);
                    setDraftLines((prev) =>
                      prev.map((r, i) =>
                        i === idx
                          ? { ...r, itemId: e.target.value, estimatedUnitCost: String(it?.avgCost || 0) }
                          : r
                      )
                    );
                  }}
                  className="col-span-6 rounded-md border border-[#D6AD55]/30 bg-[#0E0A07] px-2 py-2 text-xs text-[#F5EFE5]"
                >
                  {state.items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name} ({UNIT_SHORT_MAP[it.unit]})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="any"
                  min="0.001"
                  value={row.quantity}
                  onChange={(e) =>
                    setDraftLines((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r))
                    )
                  }
                  placeholder="الكمية"
                  className="col-span-3 rounded-md border border-[#D6AD55]/30 bg-[#0E0A07] px-2 py-2 font-mono text-xs text-[#F5EFE5]"
                />
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={row.estimatedUnitCost}
                  onChange={(e) =>
                    setDraftLines((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, estimatedUnitCost: e.target.value } : r))
                    )
                  }
                  placeholder="السعر"
                  className="col-span-3 rounded-md border border-[#D6AD55]/30 bg-[#0E0A07] px-2 py-2 font-mono text-xs text-[#F5EFE5]"
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-3 border-t border-[#D6AD55]/16 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-[#D6AD55]/30 px-4 py-2 text-sm text-[#CBBBA6]"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-5 py-2 text-sm font-semibold text-[#0B0B0B] hover:brightness-110"
            >
              حفظ مسودة أمر الشراء
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
