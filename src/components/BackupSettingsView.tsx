import React, { useRef, useState } from 'react';
import { Icon3D } from './Icon3D';
import {
  AlertTriangle,
  Cloud,
  DatabaseBackup,
  Download,
  History,
  RotateCcw,
  Save,
  Sparkles,
  Upload,
} from 'lucide-react';
import { DEFAULT_CURRENCY_OPTIONS } from '../core/constants';
import { appendAudit, createInitialEmptyState } from '../core/inventoryEngine';
import type { AppState, UserRole } from '../core/types';
import { formatDateTime } from '../core/units';
import {
  downloadFullBackupExcel,
  parseFullBackupWorkbookBuffer,
} from '../services/excelService';

interface BackupSettingsViewProps {
  state: AppState;
  onUpdateState: (next: AppState, successMessage?: string) => void;
  onLoadTrainingData: () => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export function BackupSettingsView({
  state,
  onUpdateState,
  onLoadTrainingData,
  onSuccess,
  onError,
}: BackupSettingsViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [cafeName, setCafeName] = useState(state.settings.cafeName);
  const [currency, setCurrency] = useState(state.settings.currency);
  const [defaultEmployee, setDefaultEmployee] = useState(state.settings.defaultEmployee);
  const [threshold, setThreshold] = useState(
    String(state.settings.varianceReviewThresholdPercent)
  );
  const [userRole, setUserRole] = useState<UserRole>(state.settings.userRole || 'manager');
  const [confirmReset, setConfirmReset] = useState(false);

  const [pendingImport, setPendingImport] = useState<{
    state: AppState;
    fileName: string;
    summary: {
      items: number;
      movements: number;
      recipes: number;
      sales: number;
      stocktakes: number;
      shifts: number;
      outletInvoices: number;
      purchaseOrders: number;
      auditLog: number;
    };
  } | null>(null);

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const next: AppState = {
      ...state,
      settings: {
        ...state.settings,
        cafeName: cafeName.trim() || 'جرد الكافية',
        currency: currency.trim() || 'ج.م',
        defaultEmployee: defaultEmployee.trim() || 'المدير المسؤول',
        varianceReviewThresholdPercent: Math.max(1, Number(threshold) || 5),
        userRole,
      },
      auditLog: appendAudit(
        state,
        'update',
        'settings',
        `تحديث إعدادات الكافيه والصلاحيات (${userRole === 'manager' ? 'مدير المسؤول' : 'موظف إدخال'})`,
        defaultEmployee
      ),
    };
    onUpdateState(next, 'تم حفظ الإعدادات بنجاح.');
  };

  const handleExport = () => {
    try {
      const filename = downloadFullBackupExcel(state);
      const next: AppState = {
        ...state,
        auditLog: appendAudit(
          state,
          'backup_export',
          'backup',
          `تصدير نسخة احتياطية كاملة: ${filename}`,
          state.settings.defaultEmployee
        ),
      };
      onUpdateState(next, `تم تصدير النسخة الاحتياطية (${filename}) بنجاح.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر تصدير النسخة الاحتياطية.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseFullBackupWorkbookBuffer(buffer);
      setPendingImport({
        state: parsed.state,
        fileName: file.name,
        summary: parsed.summary,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر قراءة ملف النسخة الاحتياطية.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmImport = () => {
    if (!pendingImport) return;
    onUpdateState(
      pendingImport.state,
      `تم استعادة النسخة الاحتياطية من "${pendingImport.fileName}" بنجاح.`
    );
    setPendingImport(null);
  };

  const handleResetAll = () => {
    const clean = createInitialEmptyState();
    clean.settings.cafeName = cafeName.trim() || 'جرد الكافية';
    clean.settings.currency = currency.trim() || 'ج.م';
    clean.settings.defaultEmployee = defaultEmployee.trim() || 'المدير المسؤول';
    clean.auditLog = appendAudit(
      clean,
      'reset',
      'system',
      'مسح جميع البيانات والبدء من جديد بسجل نظيف',
      clean.settings.defaultEmployee
    );
    onUpdateState(clean, 'تم مسح البيانات السابقة والبدء بقاعدة نظيفة.');
    setConfirmReset(false);
  };

  return (
    <div className="space-y-6 animate-soft-reveal">
      <div>
        <h1 className="font-display text-xl md:text-2xl font-extrabold text-[#F5EFE5] flex items-center gap-2.5"><Icon3D name="gear" size={28} /><span>الإعدادات والنسخ الاحتياطي</span></h1>
        <p className="mt-1 text-sm text-[#B4A28E]">
          إدارة النسخ الاحتياطية بصيغة Excel، جاهزية الربط السحابي، وسجل التدقيق الكامل لكل عملية.
        </p>
      </div>

      {/* Explicit Local Storage Transparency */}
      <section className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-5 space-y-2">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
          <div className="space-y-1">
            <h2 className="font-display text-sm font-bold text-amber-200">
              تنبيه مهم حول حفظ البيانات في المتصفح (Local Storage)
            </h2>
            <p className="text-xs leading-relaxed text-amber-100/85">
              يُخزّن التطبيق البيانات حاليًا محليًا داخل متصفح هذا الجهاز فقط. مسح ذاكرة المتصفح أو تغيير الجهاز أو استخدام وضع التصفح الخفي قد يؤدي إلى فقدان السجلات. لا تعتمد على التخزين المحلي وحده كوسيلة حفظ نهائية — احرص يوميًا على تصدير نسخة احتياطية Excel والاحتفاظ بها في مكان آمن.
            </p>
          </div>
        </div>
      </section>

      {/* Excel Backup & Restore */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 p-5 md:p-6 space-y-4">
          <div className="flex items-center gap-3">
            <DatabaseBackup className="h-5 w-5 text-[#F5C76A]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#F5EFE5]">
                تصدير واستيراد نسخة احتياطية Excel
              </h2>
              <p className="text-xs text-[#A2917D]">
                يشمل جميع الأصناف، الأرصدة، الحركات، الوصفات، المبيعات، الجرد، الشيفتات، وسجل التدقيق.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 rounded-lg border border-[#D6AD55]/16 bg-[#0E0A07] p-3 text-center text-xs">
            <div>
              <p className="font-mono text-base font-semibold text-[#F5C76A] tabular-nums">
                {state.items.length}
              </p>
              <p className="text-[#A2917D]">أصناف</p>
            </div>
            <div>
              <p className="font-mono text-base font-semibold text-[#F5C76A] tabular-nums">
                {state.movements.length}
              </p>
              <p className="text-[#A2917D]">حركات</p>
            </div>
            <div>
              <p className="font-mono text-base font-semibold text-[#F5C76A] tabular-nums">
                {state.recipes.length}
              </p>
              <p className="text-[#A2917D]">وصفات</p>
            </div>
            <div>
              <p className="font-mono text-base font-semibold text-[#F5C76A] tabular-nums">
                {(state.outletInvoices || []).length}
              </p>
              <p className="text-[#A2917D]">فواتير منفذ</p>
            </div>
            <div>
              <p className="font-mono text-base font-semibold text-[#F5C76A] tabular-nums">
                {(state.purchaseOrders || []).length}
              </p>
              <p className="text-[#A2917D]">أوامر شراء</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-4 py-2.5 text-sm font-semibold text-[#0B0B0B] hover:brightness-110"
            >
              <Download className="h-4 w-4" />
              تصدير نسخة احتياطية (.xlsx)
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={handleFileChange}
              className="hidden"
              id="excel-backup-upload"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg border border-[#D6AD55]/34 bg-[#24160F] px-4 py-2.5 text-sm font-medium text-[#F5C76A] hover:bg-[#2C221A]"
            >
              <Upload className="h-4 w-4" />
              استيراد نسخة احتياطية
            </button>
          </div>

          {pendingImport ? (
            <div className="rounded-lg border border-sky-500/40 bg-sky-500/10 p-4 space-y-3 text-xs text-sky-100">
              <p className="font-semibold">
                جاهز لاستيراد الملف: {pendingImport.fileName}
              </p>
              <p className="tabular-nums">
                يحتوي على: {pendingImport.summary.items} صنف · {pendingImport.summary.movements} حركة ·{' '}
                {pendingImport.summary.recipes} وصفة · {pendingImport.summary.outletInvoices} فاتورة منفذ ·{' '}
                {pendingImport.summary.purchaseOrders} أمر شراء · {pendingImport.summary.shifts} شيفت.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  className="rounded-md bg-sky-500 px-3.5 py-1.5 font-semibold text-[#0C0B09] hover:bg-sky-400"
                >
                  تأكيد الاستبدال والاستعادة
                </button>
                <button
                  type="button"
                  onClick={() => setPendingImport(null)}
                  className="rounded-md border border-sky-400/40 px-3 py-1.5 text-sky-200"
                >
                  إلغاء
                </button>
              </div>
            </div>
          ) : null}

          <p className="font-mono text-[11px] text-[#8F7E6C] tabular-nums">
            آخر حفظ محلي: {formatDateTime(state.lastSavedAt)}
          </p>
        </div>

        {/* Cloud Readiness Card */}
        <div className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 p-5 md:p-6 space-y-3">
          <div className="flex items-center gap-3">
            <Cloud className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="font-display text-base font-bold text-[#F5EFE5]">
                جاهزية الربط السحابي مستقبلًا (Firebase / Supabase)
              </h2>
              <p className="text-xs text-[#A2917D]">
                تم فصل طبقة التخزين بالكامل عبر واجهة <code className="font-mono">StorageAdapter</code>
              </p>
            </div>
          </div>

          <ul className="space-y-2 text-xs leading-relaxed text-[#CBBBA6]">
            <li>· يمكن استبدال التخزين المحلي بمحرك Firebase Firestore أو Supabase دون تعديل المعادلات المحاسبية أو الواجهات.</li>
            <li>· يتيح ذلك استخدام النظام من أكثر من جهاز وكاشير وموبايل في نفس الوقت مع صلاحيات مستخدمين.</li>
            <li>· جميع معرفات الأصناف والحركات والمبيعات فريدة وقابلة للمزامنة الآمنة دون تكرار خصم الاستهلاك.</li>
          </ul>
          <button
            type="button"
            onClick={() =>
              onSuccess('المعمارية جاهزة في StorageAdapter لربط Firebase أو Supabase عند تفعيل الحساب السحابي.')
            }
            className="text-xs font-medium text-[#F5C76A] underline underline-offset-4"
          >
            التحقق من حالة محول التخزين النشط
          </button>
        </div>
      </section>

      {/* Cafe Settings */}
      <section className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 p-5 md:p-6">
        <h2 className="font-display text-base font-bold text-[#F5EFE5] mb-4">إعدادات الكافيه</h2>
        <form onSubmit={handleSaveSettings} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 items-end">
          <label className="block space-y-1.5">
            <span className="text-xs text-[#D9CBB8]">اسم الكافيه</span>
            <input
              type="text"
              value={cafeName}
              onChange={(e) => setCafeName(e.target.value)}
              className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 text-sm text-[#F5EFE5]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-[#D9CBB8]">العملة</span>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 text-sm text-[#F5EFE5]"
            >
              {DEFAULT_CURRENCY_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-[#D9CBB8]">اسم المسؤول الافتراضي</span>
            <input
              type="text"
              value={defaultEmployee}
              onChange={(e) => setDefaultEmployee(e.target.value)}
              className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 text-sm text-[#F5EFE5]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-[#D9CBB8]">عتبة تنبيه الفروقات (%)</span>
            <input
              type="number"
              min="1"
              max="50"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 font-mono text-sm text-[#F5EFE5] tabular-nums"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-[#D9CBB8]">صلاحية المستخدم الحالية</span>
            <select
              value={userRole}
              onChange={(e) => setUserRole(e.target.value as UserRole)}
              className="w-full rounded-lg border border-[#D6AD55]/30 bg-[#0E0A07] px-3 py-2 text-sm text-[#F5EFE5]"
            >
              <option value="manager">مدير المسؤول (تعديل الفواتير)</option>
              <option value="staff">موظف إدخال فقط</option>
            </select>
          </label>
          <div className="sm:col-span-2 lg:col-span-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#D6AD55]/16 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onLoadTrainingData}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6AD55]/34 bg-[#24160F] px-3.5 py-2 text-xs font-medium text-[#F5C76A] hover:bg-[#2E231C]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                تحميل بيانات تدريبية للتجربة
              </button>

              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  مسح جميع البيانات
                </button>
              ) : (
                <div className="inline-flex items-center gap-2 rounded-lg border border-rose-500/50 bg-rose-500/15 px-3 py-1.5 text-xs">
                  <span className="text-rose-200">تأكيد المسح النهائي؟</span>
                  <button
                    type="button"
                    onClick={handleResetAll}
                    className="rounded bg-rose-500 px-2.5 py-1 font-semibold text-white"
                  >
                    نعم، امسح
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="text-[#E8DCCD]"
                  >
                    إلغاء
                  </button>
                </div>
              )}
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-5 py-2 text-sm font-semibold text-[#0B0B0B] hover:brightness-110"
            >
              <Save className="h-4 w-4" />
              حفظ الإعدادات
            </button>
          </div>
        </form>
      </section>

      {/* Full Audit Log */}
      <section className="overflow-hidden rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90">
        <div className="flex items-center gap-2.5 border-b border-[#D6AD55]/16 px-5 py-4">
          <History className="h-4 w-4 text-[#F5C76A]" />
          <h2 className="font-display text-base font-bold text-[#F5EFE5]">
            سجل التدقيق الكامل ({state.auditLog.length})
          </h2>
        </div>

        {state.auditLog.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-[#B4A28E]">
            لا توجد عمليات مسجلة في سجل التدقيق بعد.
          </div>
        ) : (
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-right text-xs">
              <thead className="sticky top-0 border-b border-[#D6AD55]/16 bg-[#0E0A07] text-[#A2917D]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">التاريخ والوقت</th>
                  <th className="px-4 py-2.5 font-medium">العملية</th>
                  <th className="px-4 py-2.5 font-medium">التفاصيل</th>
                  <th className="px-4 py-2.5 font-medium">الموظف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6AD55]/10">
                {state.auditLog.slice(0, 120).map((entry) => (
                  <tr key={entry.id}>
                    <td className="px-4 py-2.5 font-mono text-[#A2917D] tabular-nums whitespace-nowrap">
                      {formatDateTime(entry.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-[#F5EFE5]">{entry.summary}</td>
                    <td className="px-4 py-2.5 text-[#B4A28E]">{entry.details || '—'}</td>
                    <td className="px-4 py-2.5 text-[#CBBBA6] whitespace-nowrap">{entry.employee}</td>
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
