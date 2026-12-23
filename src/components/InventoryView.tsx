import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, Edit3, Plus, Search, Trash2 } from 'lucide-react';
import {
  CATEGORY_LABEL_MAP,
  ITEM_CATEGORIES,
  UNIT_LABEL_MAP,
  UNIT_SHORT_MAP,
  UNITS,
  WAREHOUSE_IDS,
  WAREHOUSES,
} from '../core/constants';
import {
  deleteInventoryItem,
  getTotalItemBalance,
  upsertInventoryItem,
} from '../core/inventoryEngine';
import type {
  AppState,
  InventoryItem,
  ItemCategory,
  UnitCode,
  WarehouseId,
} from '../core/types';
import { formatDateOnly, formatMoney, formatNumber, formatQty } from '../core/units';
import { Icon3D } from './Icon3D';
import { Modal } from './Modal';

interface InventoryViewProps {
  state: AppState;
  onUpdateState: (next: AppState, successMessage?: string) => void;
  onError: (msg: string) => void;
  initialWarehouse?: WarehouseId | 'all';
}

interface ItemFormState {
  id?: string;
  name: string;
  category: ItemCategory;
  unit: UnitCode;
  minStock: string;
  avgCost: string;
  supplier: string;
  isEssential: boolean;
  notes: string;
  initialMain: string;
  initialCafe: string;
  initialBar: string;
  initialKitchen: string;
}

const emptyForm: ItemFormState = {
  name: '',
  category: 'coffee',
  unit: 'g',
  minStock: '0',
  avgCost: '0',
  supplier: '',
  isEssential: false,
  notes: '',
  initialMain: '0',
  initialCafe: '0',
  initialBar: '0',
  initialKitchen: '0',
};

function getItemStatus(
  totalBalance: number,
  minStock: number,
  displayBalance: number,
  isSingleWarehouse: boolean
): {
  label: string;
  cls: string;
} {
  if (totalBalance <= 0) {
    return {
      label: 'خلص',
      cls: 'border-rose-500/45 bg-rose-500/15 text-rose-200',
    };
  }
  if (isSingleWarehouse && displayBalance <= 0) {
    return {
      label: 'مش هنا',
      cls: 'border-amber-400/35 bg-amber-500/12 text-amber-200',
    };
  }
  if (minStock > 0 && totalBalance <= minStock) {
    return {
      label: 'قرب يخلص',
      cls: 'border-amber-400/45 bg-amber-500/15 text-amber-200',
    };
  }
  return {
    label: 'تمام',
    cls: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200',
  };
}

export function InventoryView({
  state,
  onUpdateState,
  onError,
  initialWarehouse = 'all',
}: InventoryViewProps) {
  const [warehouseTab, setWarehouseTab] = useState<WarehouseId | 'all'>(initialWarehouse);
  const [categoryFilter, setCategoryFilter] = useState<ItemCategory | 'all'>('all');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<InventoryItem | null>(null);
  const [form, setForm] = useState<ItemFormState>(emptyForm);
  const [employee, setEmployee] = useState(state.settings.defaultEmployee);

  useEffect(() => {
    setWarehouseTab(initialWarehouse);
  }, [initialWarehouse]);

  const currency = state.settings.currency;

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      const total = getTotalItemBalance(item);
      if (onlyLowStock && !(item.minStock > 0 && total <= item.minStock)) return false;
      if (q) {
        const hay = `${item.name} ${item.supplier} ${CATEGORY_LABEL_MAP[item.category]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.items, categoryFilter, onlyLowStock, search]);

  const openCreateModal = () => {
    setForm(emptyForm);
    setEmployee(state.settings.defaultEmployee);
    setModalOpen(true);
  };

  const openEditModal = (item: InventoryItem) => {
    setSelectedItem(null);
    setForm({
      id: item.id,
      name: item.name,
      category: item.category,
      unit: item.unit,
      minStock: String(item.minStock),
      avgCost: String(item.avgCost),
      supplier: item.supplier,
      isEssential: item.isEssential,
      notes: item.notes || '',
      initialMain: String(item.balances.main || 0),
      initialCafe: String(item.balances.cafe || 0),
      initialBar: String(item.balances.bar || 0),
      initialKitchen: String(item.balances.kitchen || 0),
    });
    setEmployee(state.settings.defaultEmployee);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const next = upsertInventoryItem(
        state,
        {
          id: form.id,
          name: form.name,
          category: form.category,
          unit: form.unit,
          minStock: Number(form.minStock) || 0,
          avgCost: Number(form.avgCost) || 0,
          supplier: form.supplier,
          isEssential: form.isEssential,
          notes: form.notes,
          initialBalances: form.id
            ? undefined
            : {
                main: Number(form.initialMain) || 0,
                cafe: Number(form.initialCafe) || 0,
                bar: Number(form.initialBar) || 0,
                kitchen: Number(form.initialKitchen) || 0,
              },
        },
        employee
      );
      onUpdateState(
        next,
        form.id ? `تمام، "${form.name}" اتعدّل.` : `اتضاف "${form.name}" بنجاح.`
      );
      setModalOpen(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'معرفناش نحفظ الصنف ده.');
    }
  };

  const handleConfirmDelete = () => {
    if (!confirmDeleteItem) return;
    try {
      const next = deleteInventoryItem(state, confirmDeleteItem.id, state.settings.defaultEmployee);
      onUpdateState(next, `اتمسح "${confirmDeleteItem.name}".`);
      setConfirmDeleteItem(null);
      setSelectedItem(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'معرفناش نمسح الصنف ده.');
    }
  };

  const getDisplayBalance = (item: InventoryItem): number =>
    warehouseTab === 'all' ? getTotalItemBalance(item) : item.balances[warehouseTab] || 0;

  return (
    <div className="space-y-4 md:space-y-5 min-w-0 animate-soft-reveal">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-xl md:text-2xl font-extrabold text-[#F5EFE5] flex items-center gap-2.5">
            <Icon3D name="box" size={28} />
            <span>الخامات والأصناف</span>
          </h1>
          <p className="mt-1 text-xs md:text-sm text-[#B4A28E]">
            اضغط على أي صنف عشان تشوف تفاصيله في كل المخازن أو تعدّله.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="btn-primary px-4 py-2.5 text-sm whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          ضيف صنف
        </button>
      </div>

      {/* Warehouse Tabs */}
      <div className="flex gap-1.5 overflow-x-auto rounded-xl border border-[#D6AD55]/22 bg-[#0E0A07] p-1.5">
        <button
          type="button"
          onClick={() => setWarehouseTab('all')}
          className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            warehouseTab === 'all'
              ? 'bg-[#282019] text-[#F5C76A] border border-[#C9A255]/35'
              : 'text-[#CBBBA6] hover:text-[#F5EFE5]'
          }`}
        >
          كل المخازن ({state.items.length})
        </button>
        {WAREHOUSES.map((w) => (
          <button
            key={w.id}
            type="button"
            onClick={() => setWarehouseTab(w.id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              warehouseTab === w.id
                ? 'bg-[#282019] text-[#F5C76A] border border-[#C9A255]/35'
                : 'text-[#CBBBA6] hover:text-[#F5EFE5]'
            }`}
          >
            {w.shortName}
          </button>
        ))}
      </div>

      {/* Quick Search & Filter */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1 min-w-0">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8F7E6C]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث باسم الصنف..."
            aria-label="ابحث باسم الصنف"
            className="w-full rounded-xl border border-[#D6AD55]/26 bg-[#16100C]/90 py-2.5 pr-10 pl-4 text-sm text-[#F5EFE5] placeholder:text-[#75695C] focus:border-[#C9A255] focus:outline-none"
          />
        </div>
        <div className="flex gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as ItemCategory | 'all')}
            aria-label="تصفية حسب النوع"
            className="flex-1 sm:flex-none rounded-xl border border-[#D6AD55]/26 bg-[#16100C]/90 px-3 py-2.5 text-xs text-[#F5EFE5] focus:border-[#C9A255] focus:outline-none"
          >
            <option value="all">كل الأنواع</option>
            {ITEM_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setOnlyLowStock((prev) => !prev)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              onlyLowStock
                ? 'border-rose-500/45 bg-rose-500/15 text-rose-200'
                : 'border-[#D6AD55]/26 bg-[#16100C]/90 text-[#CBBBA6] hover:text-[#F5EFE5]'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            النواقص بس
          </button>
        </div>
      </div>

      {/* 4-Column Inventory List (Vertical Cards on Mobile, Clean Table on Desktop) */}
      <div className="overflow-hidden rounded-2xl border border-[#D6AD55]/22 bg-[#16100C]/90 min-w-0">
        {filteredItems.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-[#CBBBA6]">
              {state.items.length === 0
                ? 'مفيش خامات لحد دلوقتي. اضغط «ضيف صنف» وابدأ.'
                : 'مفيش نتائج مطابقة للبحث ده.'}
            </p>
            {state.items.length === 0 ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="btn-primary mt-4 px-4 py-2 text-xs"
              >
                <Plus className="h-4 w-4" />
                ضيف أول صنف
              </button>
            ) : null}
          </div>
        ) : (
          <>
            {/* Mobile Vertical Cards (< md) */}
            <div className="divide-y divide-[#D6AD55]/12 md:hidden">
              {filteredItems.map((item) => {
                const balance = getDisplayBalance(item);
                const status = getItemStatus(
                  getTotalItemBalance(item),
                  item.minStock,
                  balance,
                  warehouseTab !== 'all'
                );
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedItem(item)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-right transition-colors active:bg-[#24160F]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[#F5EFE5]">{item.name}</p>
                      <div className="mt-1 flex items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-[#F5C76A] tabular-nums">
                          {formatNumber(balance)}
                        </span>
                        <span className="text-[#B4A28E]">{UNIT_SHORT_MAP[item.unit]}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`rounded-lg border px-2 py-1 text-[11px] font-bold ${status.cls}`}
                      >
                        {status.label}
                      </span>
                      <ChevronLeft className="h-4 w-4 text-[#8F7E6C]" />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop 4-Column Table (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="border-b border-[#D6AD55]/16 bg-[#0E0A07] text-xs text-[#A2917D]">
                  <tr>
                    <th className="px-5 py-3 font-medium">الصنف</th>
                    <th className="px-4 py-3 font-medium whitespace-nowrap">الرصيد</th>
                    <th className="px-4 py-3 font-medium whitespace-nowrap">الوحدة</th>
                    <th className="px-5 py-3 font-medium whitespace-nowrap">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D6AD55]/10">
                  {filteredItems.map((item) => {
                    const balance = getDisplayBalance(item);
                    const status = getItemStatus(
                      getTotalItemBalance(item),
                      item.minStock,
                      balance,
                      warehouseTab !== 'all'
                    );
                    return (
                      <tr
                        key={item.id}
                        onClick={() => setSelectedItem(item)}
                        className="cursor-pointer transition-colors hover:bg-[#24160F]/75"
                      >
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-[#F5EFE5]">{item.name}</p>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-sm font-bold text-[#F5C76A] tabular-nums whitespace-nowrap">
                          {formatNumber(balance)}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#CBBBA6] whitespace-nowrap">
                          {UNIT_SHORT_MAP[item.unit]}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`inline-block rounded-lg border px-2.5 py-0.5 text-xs font-bold ${status.cls}`}
                            >
                              {status.label}
                            </span>
                            <ChevronLeft className="h-4 w-4 text-[#8F7E6C]" />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Item Details Modal (All 4 warehouses + metadata + Edit/Delete) */}
      <Modal
        open={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        title={selectedItem?.name || ''}
        subtitle={
          selectedItem
            ? `${CATEGORY_LABEL_MAP[selectedItem.category]} · ${UNIT_LABEL_MAP[selectedItem.unit]}`
            : undefined
        }
      >
        {selectedItem ? (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              {WAREHOUSE_IDS.map((wId) => {
                const wName = WAREHOUSES.find((w) => w.id === wId)?.name || wId;
                return (
                  <div
                    key={wId}
                    className="rounded-xl border border-[#D6AD55]/20 bg-[#0E0A07] p-3"
                  >
                    <p className="text-[#A2917D]">{wName}</p>
                    <p className="mt-1 font-mono text-sm font-bold text-[#F5EFE5] tabular-nums">
                      {formatQty(selectedItem.balances[wId] || 0, selectedItem.unit, true)}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl border border-[#D6AD55]/20 bg-[#140E0A] p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[#A2917D]">الإجمالي الكلي</span>
                <span className="font-mono font-bold text-[#F5C76A]">
                  {formatQty(getTotalItemBalance(selectedItem), selectedItem.unit, true)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#A2917D]">الحد الأدنى للتنبيه</span>
                <span className="font-mono text-[#F5EFE5]">
                  {formatQty(selectedItem.minStock, selectedItem.unit)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#A2917D]">متوسط السعر</span>
                <span className="font-mono text-[#F5EFE5]">
                  {formatMoney(selectedItem.avgCost, currency)} / {UNIT_SHORT_MAP[selectedItem.unit]}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#A2917D]">المورد</span>
                <span className="text-[#F5EFE5]">{selectedItem.supplier || 'مش متسجل'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#A2917D]">آخر تعديل</span>
                <span className="font-mono text-[#CBBBA6]">{formatDateOnly(selectedItem.updatedAt)}</span>
              </div>
              {selectedItem.notes ? (
                <div className="border-t border-[#D6AD55]/14 pt-2 text-[#CBBBA6]">
                  {selectedItem.notes}
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => openEditModal(selectedItem)}
                className="btn-primary py-2.5 text-xs"
              >
                <Edit3 className="h-4 w-4" />
                تعديل الصنف
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteItem(selectedItem)}
                className="btn-danger py-2.5 text-xs"
              >
                <Trash2 className="h-4 w-4" />
                مسح الصنف
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Delete Confirmation Modal (No window.confirm!) */}
      <Modal
        open={Boolean(confirmDeleteItem)}
        onClose={() => setConfirmDeleteItem(null)}
        title="تأكيد المسح"
      >
        <div className="space-y-4 text-sm">
          <p className="text-[#E8DCCD]">
            متأكد إنك عايز تمسح الصنف{' '}
            <strong className="text-[#F5C76A]">«{confirmDeleteItem?.name}»</strong>؟
          </p>
          <p className="text-xs text-[#A2917D]">
            الخطوة دي هتمسح الصنف من قائمة الخامات، ومش هتقدر ترجعه إلا من نسخة احتياطية.
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setConfirmDeleteItem(null)}
              className="btn-secondary py-2.5 text-xs"
            >
              رجوع
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              className="btn-danger py-2.5 text-xs"
            >
              أيوه، امسح
            </button>
          </div>
        </div>
      </Modal>

      {/* Add/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'تعديل الصنف' : 'ضيف صنف جديد'}
        subtitle={
          form.id
            ? 'عشان تعدّل الكمية نفسها استخدم صفحة المشتريات أو الجرد.'
            : 'اكتب بيانات الصنف والكميات اللي موجودة دلوقتي في كل مخزن.'
        }
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">اسم الصنف *</span>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="مثال: بن إسبريسو"
                className="w-full rounded-xl border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5] focus:border-[#C9A255] focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">النوع</span>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as ItemCategory })}
                className="w-full rounded-xl border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5] focus:border-[#C9A255] focus:outline-none"
              >
                {ITEM_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">الوحدة</span>
              <select
                value={form.unit}
                disabled={Boolean(form.id)}
                onChange={(e) => setForm({ ...form, unit: e.target.value as UnitCode })}
                className="w-full rounded-xl border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5] disabled:opacity-60 focus:border-[#C9A255] focus:outline-none"
              >
                {UNITS.map((u) => (
                  <option key={u.code} value={u.code}>
                    {u.label} ({u.shortLabel})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">المورد</span>
              <input
                type="text"
                value={form.supplier}
                onChange={(e) => setForm({ ...form, supplier: e.target.value })}
                placeholder="اسم المورد (اختياري)"
                className="w-full rounded-xl border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5] focus:border-[#C9A255] focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">
                الحد الأدنى للتنبيه ({UNIT_SHORT_MAP[form.unit]})
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={form.minStock}
                onChange={(e) => setForm({ ...form, minStock: e.target.value })}
                className="w-full rounded-xl border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 font-mono text-sm text-[#F5EFE5] tabular-nums focus:border-[#C9A255] focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">
                متوسط السعر لكل {UNIT_SHORT_MAP[form.unit]} ({currency})
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={form.avgCost}
                onChange={(e) => setForm({ ...form, avgCost: e.target.value })}
                className="w-full rounded-xl border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 font-mono text-sm text-[#F5EFE5] tabular-nums focus:border-[#C9A255] focus:outline-none"
              />
            </label>
          </div>

          {!form.id ? (
            <div className="rounded-xl border border-[#D6AD55]/22 bg-[#0E0A07] p-4 space-y-3">
              <p className="text-xs font-semibold text-[#F5C76A]">
                رصيد أول الشيفت في كل مخزن ({UNIT_SHORT_MAP[form.unit]})
              </p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <label className="block space-y-1">
                  <span className="text-xs text-[#B4A28E]">الرئيسي</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={form.initialMain}
                    onChange={(e) => setForm({ ...form, initialMain: e.target.value })}
                    className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#16100C]/90 px-2.5 py-2 font-mono text-sm text-[#F5EFE5] tabular-nums"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#B4A28E]">الكافية</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={form.initialCafe}
                    onChange={(e) => setForm({ ...form, initialCafe: e.target.value })}
                    className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#16100C]/90 px-2.5 py-2 font-mono text-sm text-[#F5EFE5] tabular-nums"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#B4A28E]">البار</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={form.initialBar}
                    onChange={(e) => setForm({ ...form, initialBar: e.target.value })}
                    className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#16100C]/90 px-2.5 py-2 font-mono text-sm text-[#F5EFE5] tabular-nums"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#B4A28E]">المطبخ</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={form.initialKitchen}
                    onChange={(e) => setForm({ ...form, initialKitchen: e.target.value })}
                    className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#16100C]/90 px-2.5 py-2 font-mono text-sm text-[#F5EFE5] tabular-nums"
                  />
                </label>
              </div>
            </div>
          ) : null}

          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={form.isEssential}
              onChange={(e) => setForm({ ...form, isEssential: e.target.checked })}
              className="h-4 w-4 accent-[#C9A255]"
            />
            <span className="text-xs sm:text-sm text-[#E8DCCD]">
              صنف أساسي (لازم يتجرد قبل قفل الشيفت)
            </span>
          </label>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">اسم الموظف</span>
              <input
                type="text"
                required
                value={employee}
                onChange={(e) => setEmployee(e.target.value)}
                className="w-full rounded-xl border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5] focus:border-[#C9A255] focus:outline-none"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">ملاحظة</span>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="اختياري"
                className="w-full rounded-xl border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2.5 text-sm text-[#F5EFE5] focus:border-[#C9A255] focus:outline-none"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-[#D6AD55]/16 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="btn-secondary px-4 py-2.5 text-xs"
            >
              إلغاء
            </button>
            <button type="submit" className="btn-primary px-5 py-2.5 text-xs">
              {form.id ? 'حفظ التعديلات' : 'تأكيد'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
