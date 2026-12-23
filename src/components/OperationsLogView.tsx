import React, { useMemo, useState } from 'react';
import { Icon3D } from './Icon3D';
import { Eye, Search } from 'lucide-react';
import { SHIFT_TYPE_LABEL } from '../core/constants';
import type { AppState, AuditAction, AuditEntry } from '../core/types';
import { formatDateTime } from '../core/units';
import { Modal } from './Modal';

interface OperationsLogViewProps {
  state: AppState;
}

const ACTION_LABELS: Record<AuditAction, { label: string; color: string }> = {
  outlet_invoice: { label: 'فاتورة منفذ', color: 'text-teal-300' },
  movement: { label: 'حركة مخزن / تحويل', color: 'text-sky-400' },
  purchase_order: { label: 'أمر شراء', color: 'text-[#F5C76A]' },
  sale: { label: 'مبيعات واستهلاك', color: 'text-emerald-400' },
  sale_reversal: { label: 'إلغاء / عكس بيع', color: 'text-rose-300' },
  waste: { label: 'هالك يومي', color: 'text-rose-400' },
  stocktake: { label: 'جرد فعلي وتسوية', color: 'text-[#F5C76A]' },
  shift_open: { label: 'فتح شيفت', color: 'text-emerald-300' },
  shift_close: { label: 'إغلاق شيفت', color: 'text-amber-300' },
  handover_diff: { label: 'فرق تسليم واستلام', color: 'text-orange-300' },
  create: { label: 'إضافة جديد', color: 'text-emerald-300' },
  update: { label: 'تعديل بيانات', color: 'text-amber-200' },
  delete: { label: 'حذف', color: 'text-rose-400' },
  backup_export: { label: 'تصدير نسخة Excel', color: 'text-sky-300' },
  backup_import: { label: 'استيراد نسخة Excel', color: 'text-sky-300' },
  training_load: { label: 'بيانات تدريبية', color: 'text-amber-300' },
  ai_import: { label: 'استيراد ذكي (AI)', color: 'text-[#F5C76A]' },
  ai_import_rollback: { label: 'تراجع عن استيراد AI', color: 'text-orange-300' },
  reset: { label: 'مسح السجل', color: 'text-rose-400' },
};

export function OperationsLogView({ state }: OperationsLogViewProps) {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<AuditAction | 'all'>('all');
  const [shiftFilter, setShiftFilter] = useState<string>('all');
  const [employeeFilter, setEmployeeFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState('');
  const [selectedEntry, setSelectedEntry] = useState<AuditEntry | null>(null);

  const uniqueEmployees = useMemo(
    () => Array.from(new Set(state.auditLog.map((e) => e.employee))).filter(Boolean),
    [state.auditLog]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.auditLog.filter((e) => {
      if (actionFilter !== 'all' && e.action !== actionFilter) return false;
      if (shiftFilter !== 'all' && e.shiftId !== shiftFilter) return false;
      if (employeeFilter !== 'all' && e.employee !== employeeFilter) return false;
      if (dateFilter && !e.createdAt.startsWith(dateFilter)) return false;
      if (q) {
        const hay = `${e.summary} ${e.details || ''} ${e.employee} ${e.itemName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.auditLog, search, actionFilter, shiftFilter, employeeFilter, dateFilter]);

  return (
    <div className="space-y-6 animate-soft-reveal">
      <div>
        <h1 className="font-display text-xl md:text-2xl font-extrabold text-[#F5EFE5] flex items-center gap-2.5"><Icon3D name="clock" size={28} /><span>كل التسجيلات</span></h1>
        <p className="mt-1 text-sm text-[#B4A28E]">
          سجل تاريخي غير قابل للحذف يوثق فواتير المنفذ، المشتريات، التحويلات، الجرد، المبيعات، الهالك، التسويات، وجميع التعديلات.
        </p>
      </div>

      {/* Filters */}
      <section className="grid gap-3 rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 p-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative sm:col-span-2 lg:col-span-2 min-w-0">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8F7E6C]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالصنف، الوصف، أو الموظف..."
            aria-label="ابحث في سجل العمليات"
            className="w-full rounded-lg border border-[#D6AD55]/26 bg-[#0E0A07] py-2 pr-9 pl-3 text-sm text-[#F5EFE5]"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value as AuditAction | 'all')}
          aria-label="تصفية حسب نوع العملية"
          className="w-full min-w-0 rounded-lg border border-[#D6AD55]/26 bg-[#0E0A07] px-3 py-2 text-xs text-[#F5EFE5]"
        >
          <option value="all">جميع أنواع العمليات</option>
          {(Object.keys(ACTION_LABELS) as AuditAction[]).map((k) => (
            <option key={k} value={k}>
              {ACTION_LABELS[k].label}
            </option>
          ))}
        </select>

        <select
          value={employeeFilter}
          onChange={(e) => setEmployeeFilter(e.target.value)}
          aria-label="تصفية حسب الموظف"
          className="w-full min-w-0 rounded-lg border border-[#D6AD55]/26 bg-[#0E0A07] px-3 py-2 text-xs text-[#F5EFE5]"
        >
          <option value="all">جميع الموظفين</option>
          {uniqueEmployees.map((emp) => (
            <option key={emp} value={emp}>
              {emp}
            </option>
          ))}
        </select>

        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          aria-label="تصفية حسب التاريخ"
          className="w-full min-w-0 rounded-lg border border-[#D6AD55]/26 bg-[#0E0A07] px-2.5 py-2 text-xs text-[#F5EFE5]"
        />

        {state.shifts.length > 0 ? (
          <select
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value)}
            aria-label="تصفية حسب الشيفت"
            className="w-full min-w-0 rounded-lg border border-[#D6AD55]/26 bg-[#0E0A07] px-2.5 py-2 text-xs text-[#F5EFE5]"
          >
            <option value="all">كل الشيفتات</option>
            {state.shifts.map((sh) => (
              <option key={sh.id} value={sh.id}>
                {SHIFT_TYPE_LABEL[sh.type]}
              </option>
            ))}
          </select>
        ) : null}
      </section>

      {/* Table */}
      <section className="overflow-hidden rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#B4A28E]">
            لا توجد عمليات مطابقة للبحث أو الفلاتر.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-[#D6AD55]/16 bg-[#0E0A07] text-[#A2917D]">
                <tr>
                  <th className="px-4 py-3 font-medium">التاريخ والوقت</th>
                  <th className="px-3 py-3 font-medium">نوع العملية</th>
                  <th className="px-3 py-3 font-medium">البيان</th>
                  <th className="px-3 py-3 font-medium">المسؤول</th>
                  <th className="px-3 py-3 font-medium">التفاصيل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6AD55]/10">
                {filtered.map((entry) => {
                  const meta = ACTION_LABELS[entry.action] || {
                    label: entry.action,
                    color: 'text-[#E8DCCD]',
                  };
                  return (
                    <tr key={entry.id} className="hover:bg-[#24160F]/70">
                      <td className="px-4 py-3 font-mono text-[#A2917D] tabular-nums whitespace-nowrap">
                        {formatDateTime(entry.createdAt)}
                      </td>
                      <td className={`px-3 py-3 font-medium whitespace-nowrap ${meta.color}`}>
                        {meta.label}
                      </td>
                      <td className="px-3 py-3 font-medium text-[#F5EFE5]">{entry.summary}</td>
                      <td className="px-3 py-3 text-[#CBBBA6] whitespace-nowrap">{entry.employee}</td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedEntry(entry)}
                          className="inline-flex items-center gap-1 text-[#F5C76A] hover:underline"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          عرض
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

      {/* Details Modal */}
      <Modal
        open={Boolean(selectedEntry)}
        onClose={() => setSelectedEntry(null)}
        title="تفاصيل العملية التاريخية"
      >
        {selectedEntry ? (
          <div className="space-y-3 text-sm">
            <div className="rounded-lg border border-[#D6AD55]/22 bg-[#0E0A07] p-4 space-y-2">
              <p className="text-xs text-[#F5C76A]">
                {ACTION_LABELS[selectedEntry.action]?.label || selectedEntry.action}
              </p>
              <p className="font-semibold text-[#F5EFE5]">{selectedEntry.summary}</p>
              {selectedEntry.details ? (
                <p className="text-xs text-[#CBBBA6]">{selectedEntry.details}</p>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs text-[#CBBBA6]">
              <div>
                <span className="text-[#A2917D]">الموظف المسؤول: </span>
                <strong className="text-[#F5EFE5]">{selectedEntry.employee}</strong>
              </div>
              <div>
                <span className="text-[#A2917D]">التوقيت: </span>
                <strong className="font-mono text-[#F5EFE5] tabular-nums">
                  {formatDateTime(selectedEntry.createdAt)}
                </strong>
              </div>
              {selectedEntry.itemName ? (
                <div>
                  <span className="text-[#A2917D]">الصنف المرتبط: </span>
                  <strong className="text-[#F5EFE5]">{selectedEntry.itemName}</strong>
                </div>
              ) : null}
              <div>
                <span className="text-[#A2917D]">المعرف التاريخي: </span>
                <strong className="font-mono text-[#B4A28E]">{selectedEntry.id}</strong>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
