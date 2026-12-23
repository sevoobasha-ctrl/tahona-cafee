import React, { useState } from 'react';
import { Icon3D } from './Icon3D';
import { Edit3, FileText, History, Lock, Plus, Trash2 } from 'lucide-react';
import { UNIT_SHORT_MAP } from '../core/constants';
import { recordOutletInvoice, updateOutletInvoice } from '../core/inventoryEngine';
import type { AppState, OutletInvoice, UnitCode } from '../core/types';
import { formatDateTime, formatMoney, formatQty, getCompatibleUnits } from '../core/units';
import { Modal } from './Modal';

interface OutletInvoicesViewProps {
  state: AppState;
  onUpdateState: (next: AppState, successMessage?: string) => void;
  onError: (msg: string) => void;
}

interface DraftLine {
  itemId: string;
  quantity: string;
  unit: UnitCode;
  unitCost: string;
}

export function OutletInvoicesView({ state, onUpdateState, onError }: OutletInvoicesViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<OutletInvoice | null>(null);
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [outletName, setOutletName] = useState('المنفذ الرئيسي');
  const [employee, setEmployee] = useState(state.settings.defaultEmployee);
  const [notes, setNotes] = useState('');
  const [editReason, setEditReason] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [historyInvoice, setHistoryInvoice] = useState<OutletInvoice | null>(null);

  const currency = state.settings.currency;
  const isManager = state.settings.userRole === 'manager';
  const invoices = state.outletInvoices || [];

  const openCreate = () => {
    setEditingInvoice(null);
    setInvoiceNumber(`INV-${String(invoices.length + 101)}`);
    setOutletName('المنفذ الرئيسي');
    setEmployee(state.settings.defaultEmployee);
    setNotes('');
    setEditReason('');
    setLines(
      state.items[0]
        ? [
            {
              itemId: state.items[0].id,
              quantity: '1',
              unit: state.items[0].unit,
              unitCost: String(state.items[0].avgCost || 0),
            },
          ]
        : []
    );
    setModalOpen(true);
  };

  const openEdit = (inv: OutletInvoice) => {
    if (!isManager) {
      onError('تعديل فواتير المنفذ يتطلب صلاحية المدير المسؤول (يمكنك التبديل من الإعدادات).');
      return;
    }
    setEditingInvoice(inv);
    setInvoiceNumber(inv.invoiceNumber);
    setOutletName(inv.outletName);
    setEmployee(state.settings.defaultEmployee);
    setNotes(inv.notes || '');
    setEditReason('');
    setLines(
      inv.lines.map((l) => ({
        itemId: l.itemId,
        quantity: String(l.quantity),
        unit: l.unit,
        unitCost: String(l.unitCost),
      }))
    );
    setModalOpen(true);
  };

  const addLine = () => {
    if (!state.items[0]) return;
    setLines([
      ...lines,
      {
        itemId: state.items[0].id,
        quantity: '1',
        unit: state.items[0].unit,
        unitCost: String(state.items[0].avgCost || 0),
      },
    ]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payloadLines = lines.map((l) => ({
        itemId: l.itemId,
        quantity: Number(l.quantity),
        unit: l.unit,
        unitCost: Number(l.unitCost) || 0,
      }));
      if (editingInvoice) {
        const next = updateOutletInvoice(state, {
          invoiceId: editingInvoice.id,
          invoiceNumber,
          outletName,
          lines: payloadLines,
          employee,
          notes,
          editReason,
        });
        onUpdateState(next, `تم تعديل فاتورة المنفذ رقم ${invoiceNumber} مع حفظ سجل التعديلات.`);
      } else {
        const next = recordOutletInvoice(state, {
          invoiceNumber,
          outletName,
          lines: payloadLines,
          employee,
          notes,
        });
        onUpdateState(
          next,
          `تم تسجيل فاتورة المنفذ رقم ${invoiceNumber} وإضافة جميع الكميات تلقائيًا إلى مخزون الكافيه.`
        );
      }
      setModalOpen(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر حفظ فاتورة المنفذ.');
    }
  };

  const totalToday = invoices
    .filter((inv) => new Date(inv.createdAt).toDateString() === new Date().toDateString())
    .reduce((acc, inv) => acc + inv.totalValue, 0);

  return (
    <div className="space-y-6 animate-soft-reveal">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-xl md:text-2xl font-extrabold text-[#F5EFE5] flex items-center gap-2.5"><Icon3D name="invoice" size={28} /><span>فواتير المنفذ</span></h1>
          <p className="mt-1 text-sm text-[#B4A28E]">
            أي فاتورة تُستلم من المنفذ تُضاف تلقائيًا إلى مخزون الكافيه وتظهر ضمن وارد اليوم مع حفظ سجل التعديلات.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          disabled={state.items.length === 0}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-4 py-2.5 text-sm font-semibold text-[#0B0B0B] hover:brightness-110 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          تسجيل فاتورة منفذ جديدة
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 p-4">
          <p className="text-xs text-[#A2917D]">إجمالي فواتير المنفذ المسجلة</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-[#F5C76A] tabular-nums">
            {invoices.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 p-4">
          <p className="text-xs text-[#A2917D]">وارد فواتير المنفذ اليوم</p>
          <p className="mt-1.5 font-mono text-xl font-semibold text-teal-300 tabular-nums">
            {formatMoney(totalToday, currency)}
          </p>
        </div>
        <div className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 p-4">
          <p className="text-xs text-[#A2917D]">صلاحية التعديل الحالية</p>
          <p className="mt-1.5 text-sm font-semibold text-[#E8DCCD]">
            {isManager ? 'مدير (إدخال + تعديل)' : 'موظف (إدخال فقط — التعديل مغلق)'}
          </p>
        </div>
      </div>

      {/* Invoices List */}
      {invoices.length === 0 ? (
        <div className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 px-6 py-12 text-center">
          <FileText className="mx-auto h-8 w-8 text-[#75695C]" />
          <p className="mt-2 text-sm text-[#CBBBA6]">لا توجد فواتير منفذ مسجلة بعد.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {invoices.map((inv) => (
            <div
              key={inv.id}
              className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-display text-base font-bold text-[#F5EFE5]">
                    فاتورة #{inv.invoiceNumber} — {inv.outletName}
                  </p>
                  <p className="mt-0.5 text-xs text-[#A2917D]">
                    {formatDateTime(inv.createdAt)} · المسؤول: {inv.employee} · تُرحّل لمخزون الكافيه
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-base font-semibold text-teal-300 tabular-nums">
                    {formatMoney(inv.totalValue, currency)}
                  </span>
                  <button
                    type="button"
                    onClick={() => openEdit(inv)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-1.5 text-xs text-[#F5C76A] hover:border-[#C9A255]/45"
                  >
                    {isManager ? <Edit3 className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                    تعديل
                  </button>
                  {inv.editHistory?.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setHistoryInvoice(inv)}
                      className="inline-flex items-center gap-1 text-xs text-[#CBBBA6] hover:text-[#F5C76A]"
                    >
                      <History className="h-3.5 w-3.5" />
                      التعديلات ({inv.editHistory.length})
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-[#D6AD55]/16 bg-[#0E0A07] text-[#A2917D]">
                    <tr>
                      <th className="px-3 py-2 font-medium">الصنف</th>
                      <th className="px-3 py-2 font-medium">الكمية المستلمة</th>
                      <th className="px-3 py-2 font-medium">الكمية الأساسية (كافيه)</th>
                      <th className="px-3 py-2 font-medium">الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D6AD55]/10">
                    {inv.lines.map((l, i) => (
                      <tr key={`${l.itemId}-${i}`}>
                        <td className="px-3 py-2 font-medium text-[#F5EFE5]">{l.itemName}</td>
                        <td className="px-3 py-2 font-mono text-[#F5C76A] tabular-nums">
                          {formatQty(l.quantity, l.unit)}
                        </td>
                        <td className="px-3 py-2 font-mono text-[#CBBBA6] tabular-nums">
                          +{formatQty(l.baseQuantity, l.baseUnit)}
                        </td>
                        <td className="px-3 py-2 font-mono text-[#E8DCCD] tabular-nums">
                          {formatMoney(l.lineTotal, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingInvoice ? `تعديل فاتورة المنفذ #${editingInvoice.invoiceNumber}` : 'تسجيل فاتورة منفذ جديدة'}
        subtitle="عند الحفظ تُضاف الكميات تلقائيًا إلى مخزون الكافيه."
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block space-y-1">
              <span className="text-xs text-[#D9CBB8]">رقم الفاتورة *</span>
              <input
                type="text"
                required
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 text-sm text-[#F5EFE5]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#D9CBB8]">اسم المنفذ / المورد</span>
              <input
                type="text"
                value={outletName}
                onChange={(e) => setOutletName(e.target.value)}
                className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 text-sm text-[#F5EFE5]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#D9CBB8]">المسؤول *</span>
              <input
                type="text"
                required
                value={employee}
                onChange={(e) => setEmployee(e.target.value)}
                className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 text-sm text-[#F5EFE5]"
              />
            </label>
          </div>

          <div className="rounded-lg border border-[#D6AD55]/22 bg-[#0E0A07] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#F5C76A]">أصناف الفاتورة</span>
              <button type="button" onClick={addLine} className="text-xs text-[#F5C76A] hover:underline">
                + إضافة صنف آخر
              </button>
            </div>
            {lines.map((row, idx) => {
              const item = state.items.find((it) => it.id === row.itemId);
              const units = item ? getCompatibleUnits(item.unit) : ([row.unit] as UnitCode[]);
              return (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    value={row.itemId}
                    onChange={(e) => {
                      const it = state.items.find((x) => x.id === e.target.value);
                      setLines((prev) =>
                        prev.map((r, i) =>
                          i === idx
                            ? {
                                ...r,
                                itemId: e.target.value,
                                unit: it?.unit || r.unit,
                                unitCost: String(it?.avgCost || 0),
                              }
                            : r
                        )
                      );
                    }}
                    className="col-span-5 rounded-md border border-[#D6AD55]/30 bg-[#16100C]/90 px-2 py-2 text-xs text-[#F5EFE5]"
                  >
                    {state.items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="any"
                    min="0.0001"
                    value={row.quantity}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r))
                      )
                    }
                    placeholder="كمية"
                    className="col-span-2 rounded-md border border-[#D6AD55]/30 bg-[#16100C]/90 px-2 py-2 font-mono text-xs text-[#F5EFE5]"
                  />
                  <select
                    value={row.unit}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, unit: e.target.value as UnitCode } : r))
                      )
                    }
                    className="col-span-2 rounded-md border border-[#D6AD55]/30 bg-[#16100C]/90 px-1.5 py-2 text-xs text-[#F5EFE5]"
                  >
                    {units.map((u) => (
                      <option key={u} value={u}>
                        {UNIT_SHORT_MAP[u]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={row.unitCost}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, unitCost: e.target.value } : r))
                      )
                    }
                    placeholder="سعر الوحدة"
                    className="col-span-2 rounded-md border border-[#D6AD55]/30 bg-[#16100C]/90 px-2 py-2 font-mono text-xs text-[#F5EFE5]"
                  />
                  <button
                    type="button"
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label="حذف سطر"
                    className="col-span-1 flex justify-center text-[#A2917D] hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>

          {editingInvoice ? (
            <label className="block space-y-1">
              <span className="text-xs text-[#D9CBB8]">سبب التعديل (يُحفظ في سجل التعديلات) *</span>
              <input
                type="text"
                required
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="مثال: تصحيح وزن الكرتونة"
                className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 text-sm text-[#F5EFE5]"
              />
            </label>
          ) : null}

          <label className="block space-y-1">
            <span className="text-xs text-[#D9CBB8]">ملاحظات</span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 text-sm text-[#F5EFE5]"
            />
          </label>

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
              {editingInvoice ? 'حفظ التعديل' : 'حفظ الفاتورة وإضافتها لمخزون الكافيه'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit History Modal */}
      <Modal
        open={Boolean(historyInvoice)}
        onClose={() => setHistoryInvoice(null)}
        title={`سجل تعديلات فاتورة #${historyInvoice?.invoiceNumber || ''}`}
      >
        <div className="space-y-2.5 text-xs">
          {historyInvoice?.editHistory.map((h) => (
            <div key={h.id} className="rounded-lg border border-[#D6AD55]/22 bg-[#0E0A07] p-3">
              <p className="font-semibold text-[#F5EFE5]">{h.summary}</p>
              <p className="mt-1 text-[#A2917D]">
                {h.employee} · {formatDateTime(h.editedAt)}
              </p>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
