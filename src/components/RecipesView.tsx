import React, { useState } from 'react';
import { Icon3D } from './Icon3D';
import { AlertTriangle, BookOpen, Edit3, Plus, Trash2 } from 'lucide-react';
import {
  RECIPE_PRODUCT_CATEGORIES,
  UNIT_SHORT_MAP,
  WAREHOUSE_MAP,
  WAREHOUSES,
} from '../core/constants';
import { deleteRecipe, upsertRecipe } from '../core/inventoryEngine';
import type {
  AppState,
  RecipeIngredient,
  RecipeProduct,
  UnitCode,
  WarehouseId,
} from '../core/types';
import { convertUnit, formatMoney, formatQty, getCompatibleUnits } from '../core/units';
import { Modal } from './Modal';

interface RecipesViewProps {
  state: AppState;
  onUpdateState: (next: AppState, successMessage?: string) => void;
  onError: (msg: string) => void;
}

export function RecipesView({ state, onUpdateState, onError }: RecipesViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [category, setCategory] = useState(RECIPE_PRODUCT_CATEGORIES[0]);
  const [salePrice, setSalePrice] = useState('0');
  const [defaultWarehouse, setDefaultWarehouse] = useState<WarehouseId>('cafe');
  const [notes, setNotes] = useState('');
  const [ingredients, setIngredients] = useState<RecipeIngredient[]>([]);
  const [employee, setEmployee] = useState(state.settings.defaultEmployee);

  const currency = state.settings.currency;

  const openCreate = () => {
    setEditId(undefined);
    setName('');
    setCategory(RECIPE_PRODUCT_CATEGORIES[0]);
    setSalePrice('0');
    setDefaultWarehouse('cafe');
    setNotes('');
    setIngredients([]);
    setEmployee(state.settings.defaultEmployee);
    setModalOpen(true);
  };

  const openEdit = (recipe: RecipeProduct) => {
    setEditId(recipe.id);
    setName(recipe.name);
    setCategory(recipe.category);
    setSalePrice(String(recipe.salePrice));
    setDefaultWarehouse(recipe.defaultWarehouse);
    setNotes(recipe.notes || '');
    setIngredients(recipe.ingredients.map((i) => ({ ...i })));
    setEmployee(state.settings.defaultEmployee);
    setModalOpen(true);
  };

  const addIngredientRow = () => {
    const firstAvailable = state.items.find(
      (it) => !ingredients.some((ing) => ing.itemId === it.id)
    );
    if (!firstAvailable) {
      onError('يرجى إضافة خامات أولًا من صفحة المخازن والأصناف، أو تم اختيار جميع الخامات.');
      return;
    }
    setIngredients([
      ...ingredients,
      { itemId: firstAvailable.id, quantity: 1, unit: firstAvailable.unit },
    ]);
  };

  const updateIngredientRow = (index: number, patch: Partial<RecipeIngredient>) => {
    setIngredients((prev) =>
      prev.map((row, i) => {
        if (i !== index) return row;
        if (patch.itemId) {
          const item = state.items.find((x) => x.id === patch.itemId);
          return {
            ...row,
            itemId: patch.itemId,
            unit: item?.unit || row.unit,
          };
        }
        return { ...row, ...patch };
      })
    );
  };

  const removeIngredientRow = (index: number) => {
    setIngredients((prev) => prev.filter((_, i) => i !== index));
  };

  const computeRecipeCost = (recipeIngredients: RecipeIngredient[]): number => {
    let total = 0;
    for (const ing of recipeIngredients) {
      const item = state.items.find((x) => x.id === ing.itemId);
      if (!item) continue;
      try {
        const baseQty = convertUnit(ing.quantity, ing.unit, item.unit);
        total += baseQty * item.avgCost;
      } catch {
        // ignore mismatch during live preview
      }
    }
    return total;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const next = upsertRecipe(
        state,
        {
          id: editId,
          name,
          category,
          salePrice: Number(salePrice) || 0,
          defaultWarehouse,
          ingredients,
          notes,
        },
        employee
      );
      onUpdateState(next, editId ? `تم تحديث وصفة "${name}".` : `تمت إضافة الصنف "${name}".`);
      setModalOpen(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر حفظ الوصفة.');
    }
  };

  const handleDelete = (recipe: RecipeProduct) => {
    try {
      const next = deleteRecipe(state, recipe.id, state.settings.defaultEmployee);
      onUpdateState(next, `تم حذف وصفة "${recipe.name}".`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر حذف الوصفة.');
    }
  };

  const missingCount = state.recipes.filter((r) => r.ingredients.length === 0).length;

  return (
    <div className="space-y-6 animate-soft-reveal">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-xl md:text-2xl font-extrabold text-[#F5EFE5] flex items-center gap-2.5"><Icon3D name="recipes" size={28} /><span>الوصفات والمقادير</span></h1>
          <p className="mt-1 text-sm text-[#B4A28E]">
            جميع الوصفات يحددها ويعدّلها المسؤول بالكامل دون افتراض أي مقادير تلقائيًا. يدعم النظام تحويل الكيلو/الجرام واللتر/المل تلقائيًا.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-4 py-2.5 text-sm font-semibold text-[#0B0B0B] hover:brightness-110 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          إضافة صنف / وصفة
        </button>
      </div>

      {missingCount > 0 ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-5 py-4 text-sm text-amber-200">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
          <div>
            <p className="font-semibold">
              يوجد {missingCount} صنف بيع بدون مقادير محددة
            </p>
            <p className="mt-0.5 text-xs text-amber-100/80">
              لن يتم احتساب استهلاك الخامات لتلك الأصناف عند تسجيل المبيعات حتى يدخل المسؤول الوصفة الصحيحة، منعًا لظهور حسابات غير دقيقة.
            </p>
          </div>
        </div>
      ) : null}

      {state.recipes.length === 0 ? (
        <div className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 px-6 py-14 text-center">
          <BookOpen className="mx-auto h-9 w-9 text-[#75695C]" />
          <h2 className="mt-3 font-display text-lg font-bold text-[#F5EFE5]">
            لا توجد وصفات مسجلة بعد
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-[#B4A28E]">
            أضف أصناف قائمة الكافيه (مثل لاتيه، كابتشينو، إسبريسو) وحدد المقادير الفعلية لكل كوب ليحسب النظام الاستهلاك بدقة.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-5 py-2.5 text-sm font-semibold text-[#0B0B0B] hover:brightness-110"
          >
            <Plus className="h-4 w-4" />
            إنشاء أول وصفة
          </button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {state.recipes.map((recipe) => {
            const isMissing = recipe.ingredients.length === 0;
            const unitCost = computeRecipeCost(recipe.ingredients);
            const margin = recipe.salePrice > 0 ? recipe.salePrice - unitCost : 0;

            return (
              <div
                key={recipe.id}
                className={`flex flex-col rounded-xl border bg-[#16100C]/90 p-5 ${
                  isMissing ? 'border-amber-500/40' : 'border-[#D6AD55]/22'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-[#A2917D]">
                      {recipe.category} · {WAREHOUSE_MAP[recipe.defaultWarehouse].shortName}
                    </p>
                    <h2 className="mt-1 truncate font-display text-lg font-bold text-[#F5EFE5]">
                      {recipe.name}
                    </h2>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(recipe)}
                      aria-label={`تعديل وصفة ${recipe.name}`}
                      className="rounded-md p-1.5 text-[#CBBBA6] hover:bg-[#2A221A] hover:text-[#F5C76A]"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(recipe)}
                      aria-label={`حذف وصفة ${recipe.name}`}
                      className="rounded-md p-1.5 text-[#A2917D] hover:bg-rose-500/15 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {isMissing ? (
                  <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                    <p>
                      لم يتم إدخال وصفة لهذا الصنف بعد — اضغط تعديل لتحديد الخامات والمقادير.
                    </p>
                  </div>
                ) : (
                  <ul className="mt-4 flex-1 divide-y divide-[#251F19] border-t border-b border-[#251F19] text-xs">
                    {recipe.ingredients.map((ing) => {
                      const item = state.items.find((it) => it.id === ing.itemId);
                      return (
                        <li
                          key={ing.itemId}
                          className="flex items-center justify-between gap-2 py-2"
                        >
                          <span className="text-[#E8DCCD]">{item?.name || 'خامة محذوفة'}</span>
                          <span className="font-mono text-[#F5C76A] tabular-nums">
                            {formatQty(ing.quantity, ing.unit)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <div className="mt-4 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="text-[#A2917D]">سعر البيع: </span>
                    <span className="font-mono font-semibold text-[#F5EFE5] tabular-nums">
                      {formatMoney(recipe.salePrice, currency)}
                    </span>
                  </div>
                  <div className="text-left">
                    <span className="text-[#A2917D]">التكلفة: </span>
                    <span className="font-mono font-semibold text-[#F5C76A] tabular-nums">
                      {formatMoney(unitCost, currency)}
                    </span>
                    {!isMissing && recipe.salePrice > 0 ? (
                      <span className="block font-mono text-[11px] text-emerald-400 tabular-nums">
                        ربح: {formatMoney(margin, currency)}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recipe Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editId ? 'تعديل الصنف والوصفة' : 'إضافة صنف بيع / وصفة جديدة'}
        subtitle="يمكنك حفظ الصنف مؤقتًا بدون مكونات وسيظهر عليه تنبيه واضح حتى يتم إدخال المقادير."
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">اسم المشروب / الصنف *</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: لاتيه ساخن"
                className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 text-sm text-[#F5EFE5]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">التصنيف</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 text-sm text-[#F5EFE5]"
              >
                {RECIPE_PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">سعر البيع ({currency})</span>
              <input
                type="number"
                step="any"
                min="0"
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value)}
                className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 font-mono text-sm text-[#F5EFE5] tabular-nums"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">مخزن الخصم الافتراضي</span>
              <select
                value={defaultWarehouse}
                onChange={(e) => setDefaultWarehouse(e.target.value as WarehouseId)}
                className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 text-sm text-[#F5EFE5]"
              >
                {WAREHOUSES.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="rounded-lg border border-[#D6AD55]/22 bg-[#0E0A07] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#F5C76A]">مكونات ومقادير الكوب / الوحدة الواحدة</p>
              <button
                type="button"
                onClick={addIngredientRow}
                className="inline-flex items-center gap-1 rounded-md border border-[#C9A255]/40 px-2.5 py-1 text-xs font-medium text-[#F5C76A] hover:bg-[#282019]"
              >
                <Plus className="h-3.5 w-3.5" />
                إضافة خامة
              </button>
            </div>

            {ingredients.length === 0 ? (
              <p className="text-xs text-amber-200/90">
                لم تُضف مكونات بعد — عند البيع سيظهر تنبيه بعدم وجود وصفة لهذا الصنف.
              </p>
            ) : (
              <div className="space-y-2.5">
                {ingredients.map((row, idx) => {
                  const item = state.items.find((it) => it.id === row.itemId);
                  const units = item ? getCompatibleUnits(item.unit) : ([row.unit] as UnitCode[]);
                  return (
                    <div key={`${row.itemId}-${idx}`} className="grid grid-cols-12 gap-2 items-center">
                      <select
                        value={row.itemId}
                        onChange={(e) => updateIngredientRow(idx, { itemId: e.target.value })}
                        className="col-span-6 rounded-md border border-[#D6AD55]/30 bg-[#16100C]/90 px-2.5 py-2 text-xs text-[#F5EFE5]"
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
                          updateIngredientRow(idx, { quantity: Number(e.target.value) })
                        }
                        className="col-span-3 rounded-md border border-[#D6AD55]/30 bg-[#16100C]/90 px-2.5 py-2 font-mono text-xs text-[#F5EFE5] tabular-nums"
                      />
                      <select
                        value={row.unit}
                        onChange={(e) =>
                          updateIngredientRow(idx, { unit: e.target.value as UnitCode })
                        }
                        className="col-span-2 rounded-md border border-[#D6AD55]/30 bg-[#16100C]/90 px-2 py-2 text-xs text-[#F5EFE5]"
                      >
                        {units.map((u) => (
                          <option key={u} value={u}>
                            {UNIT_SHORT_MAP[u]}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => removeIngredientRow(idx)}
                        aria-label="إزالة المكوّن"
                        className="col-span-1 flex justify-center rounded-md p-1.5 text-[#A2917D] hover:bg-rose-500/15 hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
                <p className="pt-2 text-xs text-[#CBBBA6] font-mono tabular-nums">
                  إجمالي التكلفة التقديرية للوحدة:{' '}
                  <strong className="text-[#F5C76A]">
                    {formatMoney(computeRecipeCost(ingredients), currency)}
                  </strong>
                </p>
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#D9CBB8]">الموظف المسؤول</span>
              <input
                type="text"
                required
                value={employee}
                onChange={(e) => setEmployee(e.target.value)}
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

          <div className="flex items-center justify-end gap-3 border-t border-[#D6AD55]/16 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-[#D6AD55]/30 px-4 py-2 text-sm text-[#CBBBA6] hover:bg-[#24160F]"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-5 py-2 text-sm font-semibold text-[#0B0B0B] hover:brightness-110"
            >
              حفظ الوصفة
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
