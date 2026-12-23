import React, { useMemo, useRef, useState } from 'react';
import { Icon3D } from './Icon3D';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Layers,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AI_IMPORT_SECTION_META,
  AI_IMPORT_SECTIONS,
  WAREHOUSES,
} from '../core/constants';
import {
  applyApprovedAiImport,
  enrichAnalysisWithLocalChecks,
  evaluateUnitConversion,
  rollbackAiImport,
} from '../core/aiImportEngine';
import type {
  AiImportAnalysisResponse,
  AiImportFileSummary,
  AiImportRecord,
  AiImportResultReport,
  AiImportSection,
  AiRecordResolution,
  AppState,
  WarehouseId,
} from '../core/types';
import { createId, formatDateTime } from '../core/units';
import {
  isSupportedAiImportFile,
  prepareFileForAiImport,
  type PreparedAiFilePayload,
} from '../services/aiFileParser';
import {
  archiveOriginalFile,
  downloadArchivedOriginalFile,
} from '../services/originalFileStore';

interface AiSmartImportViewProps {
  state: AppState;
  onUpdateState: (next: AppState, successMessage?: string) => void;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}

const WIZARD_STEPS = [
  { id: 1, label: 'رفع الملف' },
  { id: 2, label: 'تحليل البيانات' },
  { id: 3, label: 'فهم وتصنيف المحتوى' },
  { id: 4, label: 'معاينة التوزيع' },
  { id: 5, label: 'مراجعة الأخطاء والتكرار' },
  { id: 6, label: 'اعتماد الاستيراد' },
  { id: 7, label: 'تقرير النتيجة' },
] as const;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AiSmartImportView({
  state,
  onUpdateState,
  onError,
  onSuccess,
}: AiSmartImportViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<number>(1);
  const [dragging, setDragging] = useState(false);
  const [preparedFiles, setPreparedFiles] = useState<PreparedAiFilePayload[]>([]);
  const [parsingFiles, setParsingFiles] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AiImportAnalysisResponse | null>(null);
  const [records, setRecords] = useState<AiImportRecord[]>([]);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'flagged' | 'unknown' | 'approved'>('all');
  const [lastResult, setLastResult] = useState<{
    importId: string;
    report: AiImportResultReport;
    files: AiImportFileSummary[];
  } | null>(null);
  const [confirmRollbackId, setConfirmRollbackId] = useState<string | null>(null);

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const remaining = 10 - preparedFiles.length;
    if (remaining <= 0) {
      onError('الحد الأقصى هو 10 ملفات في العملية الواحدة.');
      return;
    }

    setParsingFiles(true);
    setAnalysisError(null);
    const added: PreparedAiFilePayload[] = [];
    for (const file of incoming.slice(0, remaining)) {
      if (!isSupportedAiImportFile(file)) {
        onError(
          `تم تخطي "${file.name}" — الصيغ المدعومة: XLSX, XLS, CSV, PDF, PNG, JPG, WEBP.`
        );
        continue;
      }
      try {
        const parsed = await prepareFileForAiImport(file);
        added.push(parsed);
      } catch (err) {
        onError(err instanceof Error ? err.message : `تعذر قراءة الملف "${file.name}".`);
      }
    }
    setPreparedFiles((prev) => [...prev, ...added]);
    setParsingFiles(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRemoveFile = (index: number) => {
    setPreparedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleAnalyzeWithAi = async () => {
    if (preparedFiles.length === 0) {
      onError('يرجى رفع ملف واحد على الأقل قبل بدء التحليل.');
      return;
    }

    setStep(2);
    setAnalyzing(true);
    setAnalysisError(null);

    try {
      const catalog = {
        items: state.items.map((i) => ({
          id: i.id,
          name: i.name,
          unit: i.unit,
          category: i.category,
          supplier: i.supplier,
        })),
        suppliers: (state.suppliers || []).map((s) => s.name),
        recipes: state.recipes.map((r) => r.name),
        recentInvoiceNumbers: state.outletInvoices.slice(0, 60).map((inv) => inv.invoiceNumber),
      };

      const payload = {
        currency: state.settings.currency,
        catalog,
        files: preparedFiles.map((f) => ({
          fileName: f.fileName,
          mimeType: f.mimeType,
          sizeBytes: f.sizeBytes,
          kind: f.kind,
          sheets: f.sheets,
          base64Data: f.base64Data,
        })),
      };

      const resp = await fetch('/api/ai-import/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.error || 'تعذر الاتصال بخدمة تحليل الذكاء الاصطناعي.');
      }

      const enriched = enrichAnalysisWithLocalChecks(data, state);
      setAnalysis(enriched);
      setRecords(enriched.records);
      setStep(3);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'حدث خطأ غير متوقع أثناء تحليل الملفات بالذكاء الاصطناعي.';
      setAnalysisError(msg);
      onError(msg);
    } finally {
      setAnalyzing(false);
    }
  };

  const updateRecord = (id: string, patch: Partial<AiImportRecord>) => {
    setRecords((prev) =>
      prev.map((rec) => {
        if (rec.id !== id) return rec;
        const next = { ...rec, ...patch };
        if (patch.resolution === 'skip') {
          next.approved = false;
        } else if (patch.resolution) {
          next.approved = true;
        }
        return next;
      })
    );
  };

  const sectionCounts = useMemo(() => {
    const map: Partial<Record<AiImportSection, number>> = {};
    for (const r of records) {
      map[r.targetSection] = (map[r.targetSection] || 0) + 1;
    }
    return map;
  }, [records]);

  const approvedSummary = useMemo(() => {
    const approved = records.filter(
      (r) => r.approved && r.resolution !== 'skip' && r.targetSection !== 'unknown'
    );
    const bySection: Partial<Record<AiImportSection, number>> = {};
    for (const r of approved) {
      bySection[r.targetSection] = (bySection[r.targetSection] || 0) + 1;
    }
    const flaggedCount = records.filter((r) => r.needsReview).length;
    const unknownCount = records.filter((r) => r.targetSection === 'unknown').length;
    const uniqueItems = new Set(
      records.map((r) => r.name.trim()).filter(Boolean)
    ).size;
    return {
      total: records.length,
      approvedCount: approved.length,
      skippedCount: records.length - approved.length,
      flaggedCount,
      unknownCount,
      uniqueItems,
      bySection,
    };
  }, [records]);

  const filteredRecords = useMemo(() => {
    if (reviewFilter === 'flagged') return records.filter((r) => r.needsReview);
    if (reviewFilter === 'unknown') return records.filter((r) => r.targetSection === 'unknown');
    if (reviewFilter === 'approved') {
      return records.filter(
        (r) => r.approved && r.resolution !== 'skip' && r.targetSection !== 'unknown'
      );
    }
    return records;
  }, [records, reviewFilter]);

  const handleCommitImport = async () => {
    if (approvedSummary.approvedCount === 0) {
      onError('لا توجد سجلات معتمدة للاستيراد. اختر سجلًا واحدًا على الأقل أو عدّل قراراته.');
      return;
    }

    // Archive original uploaded files in IndexedDB first so user can always retrieve them
    const fileSummaries: AiImportFileSummary[] = [];
    for (const f of preparedFiles) {
      const archiveId = createId('orig');
      const archived = await archiveOriginalFile(archiveId, f.originalFile);
      fileSummaries.push({
        fileName: f.fileName,
        mimeType: f.mimeType,
        sizeBytes: f.sizeBytes,
        sheetNames: f.sheetNames,
        rowCount: f.rowCount,
        archiveId: archived ? archiveId : undefined,
      });
    }

    const { nextState, report, historyEntry } = applyApprovedAiImport(
      state,
      records,
      {
        files: fileSummaries,
        employee: state.settings.defaultEmployee,
        model: analysis?.model || 'gemini-helium',
      }
    );

    onUpdateState(
      nextState,
      `تم اعتماد الاستيراد الذكي بنجاح: ${report.importedCount} سجل.`
    );
    setLastResult({
      importId: historyEntry.id,
      report,
      files: fileSummaries,
    });
    setStep(7);
  };

  const handleRollback = (importId: string) => {
    try {
      const next = rollbackAiImport(state, importId, state.settings.defaultEmployee);
      onUpdateState(next, 'تم التراجع الكامل عن عملية الاستيراد واستعادة جميع البيانات السابقة بأمان.');
      setConfirmRollbackId(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر التراجع عن عملية الاستيراد.');
    }
  };

  const handleResetWizard = () => {
    setStep(1);
    setPreparedFiles([]);
    setAnalysis(null);
    setRecords([]);
    setAnalysisError(null);
    setLastResult(null);
    setReviewFilter('all');
  };

  const handleDownloadArchived = async (archiveId: string | undefined, fileName: string) => {
    if (!archiveId) {
      onError(`النسخة الأصلية للملف "${fileName}" غير متوفرة في هذا المتصفح.`);
      return;
    }
    const ok = await downloadArchivedOriginalFile(archiveId);
    if (ok) {
      onSuccess(`تم تنزيل الملف الأصلي: ${fileName}`);
    } else {
      onError(`تعذر العثور على الملف الأصلي "${fileName}" في الأرشيف المحلي.`);
    }
  };

  const history = state.aiImportHistory || [];

  return (
    <div className="space-y-6 animate-soft-reveal">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#F5C76A] mb-1">
            <Sparkles className="h-3.5 w-3.5" />
            <span>AI Smart Import — تحليل ذكي عبر الخادم الآمن</span>
          </div>
          <h1 className="font-display text-xl md:text-2xl font-extrabold text-[#F5EFE5] flex items-center gap-2.5"><Icon3D name="ai_import" size={28} /><span>استيراد شيت بالـ AI</span></h1>
          <p className="mt-1 text-sm text-[#B4A28E]">
            ارفع ملفات Excel متعددة الشيتات أو CSV أو PDF أو صور الفواتير؛ يفهم الذكاء الاصطناعي معناها ويوزعها على أقسام النظام للمراجعة قبل أي تعديل على الأرصدة.
          </p>
        </div>
        {step > 1 ? (
          <button
            type="button"
            onClick={handleResetWizard}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6AD55]/30 bg-[#1D1814] px-3.5 py-2 text-xs font-medium text-[#E8DCCD] hover:bg-[#282019] whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            استيراد ملفات جديدة
          </button>
        ) : null}
      </div>

      {/* 7-Step Wizard Bar */}
      <section className="rounded-xl border border-[#D6AD55]/22 bg-[#0E0A07] p-3 overflow-x-auto">
        <div className="flex items-center gap-1.5 min-w-max">
          {WIZARD_STEPS.map((st) => {
            const active = step === st.id;
            const done = step > st.id;
            return (
              <div
                key={st.id}
                className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#282019] text-[#F5C76A] border border-[#C9A255]/45'
                    : done
                      ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/25'
                      : 'text-[#8F7E6C] border border-transparent'
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                    active
                      ? 'bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 text-[#0B0B0B]'
                      : done
                        ? 'bg-emerald-500/25 text-emerald-300'
                        : 'bg-[#231E19] text-[#8F7E6C]'
                  }`}
                >
                  {done ? '✓' : st.id}
                </span>
                <span>{st.label}</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* STEP 1: Multi-File Upload */}
      {step === 1 ? (
        <section className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 p-6 space-y-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (e.dataTransfer.files) {
                void handleFilesSelected(e.dataTransfer.files);
              }
            }}
            className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
              dragging
                ? 'border-[#C9A255] bg-[#241D16]'
                : 'border-[#D6AD55]/30 bg-[#0E0A07] hover:border-[#C9A255]/50'
            }`}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#C9A255]/35 bg-[#24160F] text-[#F5C76A]">
              <Upload className="h-6 w-6" />
            </div>
            <h2 className="mt-4 font-display text-lg font-bold text-[#F5EFE5]">
              اسحب وأفلت ملفات الكافيه هنا أو اخترها من جهازك
            </h2>
            <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-[#B4A28E]">
              يدعم رفع عدة ملفات معًا في نفس العملية: <strong>Excel (XLSX / XLS) متعدد الشيتات</strong>،{' '}
              <strong>CSV</strong>، <strong>PDF جداول وفواتير</strong>، و<strong>صور الشيتات والفواتير (PNG / JPG / WEBP)</strong>.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".xlsx,.xls,.csv,.pdf,.png,.jpg,.jpeg,.webp"
              onChange={(e) => {
                if (e.target.files) void handleFilesSelected(e.target.files);
              }}
              className="hidden"
              id="ai-smart-import-files"
            />
            <button
              type="button"
              disabled={parsingFiles}
              onClick={() => fileInputRef.current?.click()}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-5 py-2.5 text-sm font-semibold text-[#0B0B0B] hover:brightness-110 disabled:opacity-50"
            >
              {parsingFiles ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-4 w-4" />
              )}
              {parsingFiles ? 'جارٍ قراءة الملفات...' : 'اختيار ملف أو عدة ملفات'}
            </button>
          </div>

          {/* Safety Pledge */}
          <div className="flex items-start gap-2.5 rounded-lg border border-[#D6AD55]/22 bg-[#0E0A07] p-3.5 text-xs text-[#CBBBA6]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <p>
              <strong>حماية كاملة للبيانات:</strong> لا يقوم الذكاء الاصطناعي بتغيير أي رصيد مخزون أو دمج أصناف متشابهة أو حذف بيانات إلا بعد مراجعتك وموافقتك الصريحة في خطوة الاعتماد، مع حفظ نسخة من الملف الأصلي وإمكانية التراجع الكامل.
            </p>
          </div>

          {/* Selected Files List */}
          {preparedFiles.length > 0 ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-[#F5EFE5]">
                  الملفات المختارة للتحليل الجماعي ({preparedFiles.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setPreparedFiles([])}
                  className="text-xs text-rose-300 hover:underline"
                >
                  مسح القائمة
                </button>
              </div>
              <div className="grid gap-2.5 md:grid-cols-2">
                {preparedFiles.map((f, idx) => (
                  <div
                    key={`${f.fileName}-${idx}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#D6AD55]/26 bg-[#0E0A07] px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {f.kind === 'tabular' ? (
                        <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-400" />
                      ) : f.kind === 'document' ? (
                        <FileText className="h-4 w-4 shrink-0 text-amber-300" />
                      ) : (
                        <ImageIcon className="h-4 w-4 shrink-0 text-sky-400" />
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#F5EFE5]">{f.fileName}</p>
                        <p className="text-[11px] text-[#A2917D] font-mono tabular-nums">
                          {formatFileSize(f.sizeBytes)}
                          {f.kind === 'tabular'
                            ? ` · ${f.sheetNames?.length || 1} شيت · ${f.rowCount} صف`
                            : f.kind === 'document'
                              ? ' · PDF مستند'
                              : ' · صورة'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveFile(idx)}
                      aria-label={`حذف ${f.fileName}`}
                      className="rounded p-1 text-[#8F7E6C] hover:bg-[#24160F] hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => void handleAnalyzeWithAi()}
                  className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-6 py-2.5 text-sm font-semibold text-[#0B0B0B] hover:brightness-110"
                >
                  <Sparkles className="h-4 w-4" />
                  بدء التحليل بالذكاء الاصطناعي ({preparedFiles.length} ملف)
                  <ArrowLeft className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* STEP 2: AI Analysis Progress / Honest Error */}
      {step === 2 ? (
        <section className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 px-6 py-14 text-center space-y-4">
          {analyzing ? (
            <>
              <Loader2 className="mx-auto h-10 w-10 animate-spin text-[#F5C76A]" />
              <h2 className="font-display text-xl font-bold text-[#F5EFE5]">
                جارٍ قراءة وتحليل الملفات بالذكاء الاصطناعي...
              </h2>
              <p className="mx-auto max-w-lg text-sm text-[#B4A28E]">
                يقوم نموذج الذكاء الاصطناعي بفهم محتوى الجداول والفواتير والصور، تصنيف كل سجل في قسمه الصحيح، وربط العلاقات بين الملفات المرفوعة واكتشاف التكرار والمرادفات.
              </p>
            </>
          ) : analysisError ? (
            <>
              <AlertTriangle className="mx-auto h-10 w-10 text-rose-400" />
              <h2 className="font-display text-xl font-bold text-rose-200">
                تعذر إكمال التحليل بالذكاء الاصطناعي
              </h2>
              <p className="mx-auto max-w-xl text-sm text-rose-100/85">{analysisError}</p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => void handleAnalyzeWithAi()}
                  className="rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-5 py-2 text-sm font-semibold text-[#0B0B0B] hover:brightness-110"
                >
                  إعادة المحاولة
                </button>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="rounded-lg border border-[#D6AD55]/30 bg-[#1D1814] px-4 py-2 text-sm text-[#E8DCCD]"
                >
                  العودة لاختيار الملفات
                </button>
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      {/* STEP 3: Understanding & Classification Overview */}
      {step === 3 && analysis ? (
        <section className="space-y-5">
          <div className="rounded-xl border border-[#C9A255]/35 bg-[#1B1713] p-5 space-y-3">
            <div className="flex items-center gap-2 text-[#F5C76A]">
              <Layers className="h-5 w-5" />
              <h2 className="font-display text-lg font-bold text-[#F5EFE5]">
                نتائج فهم وتصنيف المحتوى
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-[#E8DCCD]">{analysis.summary}</p>

            <div className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-[#D6AD55]/22 bg-[#0E0A07] p-3.5">
                <p className="text-xs text-[#A2917D]">الملفات والصفوف المفحوصة</p>
                <p className="mt-1 font-mono text-lg font-semibold text-[#F5C76A] tabular-nums">
                  {preparedFiles.length} ملف · {analysis.totalRowsScanned || records.length} صف
                </p>
              </div>
              <div className="rounded-lg border border-[#D6AD55]/22 bg-[#0E0A07] p-3.5">
                <p className="text-xs text-[#A2917D]">إجمالي السجلات المستخرجة</p>
                <p className="mt-1 font-mono text-lg font-semibold text-[#F5EFE5] tabular-nums">
                  {records.length}
                </p>
              </div>
              <div className="rounded-lg border border-[#D6AD55]/22 bg-[#0E0A07] p-3.5">
                <p className="text-xs text-[#A2917D]">أصناف / بنود فريدة</p>
                <p className="mt-1 font-mono text-lg font-semibold text-emerald-400 tabular-nums">
                  {approvedSummary.uniqueItems}
                </p>
              </div>
              <div className="rounded-lg border border-[#D6AD55]/22 bg-[#0E0A07] p-3.5">
                <p className="text-xs text-[#A2917D]">تحتاج مراجعة أو غير مفهومة</p>
                <p className="mt-1 font-mono text-lg font-semibold text-amber-300 tabular-nums">
                  {approvedSummary.flaggedCount}
                </p>
              </div>
            </div>
          </div>

          {/* Distribution Cards */}
          <div className="rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 p-5 space-y-3">
            <h3 className="font-display text-base font-bold text-[#F5EFE5]">
              توزيع البيانات المكتشفة على أقسام النظام
            </h3>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {AI_IMPORT_SECTIONS.filter((s) => (sectionCounts[s] || 0) > 0).map((sec) => {
                const meta = AI_IMPORT_SECTION_META[sec];
                return (
                  <div
                    key={sec}
                    className={`flex items-center justify-between rounded-lg border px-4 py-3 ${meta.bgClass} ${meta.borderClass}`}
                  >
                    <div>
                      <p className={`text-sm font-semibold ${meta.textClass}`}>{meta.label}</p>
                      <p className="text-[11px] text-[#D9CBB8]">{meta.targetDesc}</p>
                    </div>
                    <span className="font-mono text-lg font-bold text-[#F5EFE5] tabular-nums">
                      {sectionCounts[sec]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Cross-File Relations & Warnings */}
          {(analysis.crossFileRelations.length > 0 ||
            analysis.warnings.length > 0 ||
            analysis.ununderstoodNotes.length > 0) ? (
            <div className="grid gap-4 md:grid-cols-2">
              {analysis.crossFileRelations.length > 0 ? (
                <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-4 space-y-2 text-xs">
                  <p className="font-semibold text-sky-200">العلاقات المكتشفة بين الملفات والشيتات</p>
                  <ul className="space-y-1 text-sky-100/85 list-disc pr-4">
                    {analysis.crossFileRelations.map((rel, i) => (
                      <li key={i}>{rel}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {(analysis.warnings.length > 0 || analysis.ununderstoodNotes.length > 0) ? (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-2 text-xs">
                  <p className="font-semibold text-amber-200">ملاحظات وتحذيرات الفحص</p>
                  <ul className="space-y-1 text-amber-100/85 list-disc pr-4">
                    {[...analysis.warnings, ...analysis.ununderstoodNotes].map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6AD55]/30 bg-[#1D1814] px-4 py-2 text-xs font-medium text-[#E8DCCD]"
            >
              <ArrowRight className="h-4 w-4" />
              العودة للملفات
            </button>
            <button
              type="button"
              onClick={() => setStep(4)}
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-5 py-2.5 text-sm font-semibold text-[#0B0B0B] hover:brightness-110"
            >
              معاينة وتعديل التوزيع
              <ArrowLeft className="h-4 w-4" />
            </button>
          </div>
        </section>
      ) : null}

      {/* STEP 4 & STEP 5: Preview Distribution / Review Duplicates & Conflicts */}
      {(step === 4 || step === 5) && analysis ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 p-4">
            <div className="space-y-0.5">
              <h2 className="font-display text-base font-bold text-[#F5EFE5]">
                {step === 4
                  ? 'معاينة التوزيع وتعديل الأقسام يدويًا'
                  : 'مراجعة التكرار، المرادفات، وتعارض الوحدات والأرصدة'}
              </h2>
              <p className="text-xs text-[#A2917D]">
                يمكنك تغيير القسم المستهدف لكل صف، تحديد عدد القطع داخل العبوة/الكرتونة عند الحاجة، أو اختيار الدمج/التحديث/التخطي.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `الكل (${records.length})` },
                  { id: 'flagged', label: `تحتاج مراجعة (${approvedSummary.flaggedCount})` },
                  { id: 'unknown', label: `غير مفهومة (${approvedSummary.unknownCount})` },
                  { id: 'approved', label: `معتمدة (${approvedSummary.approvedCount})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setReviewFilter(t.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                    reviewFilter === t.id
                      ? 'bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 text-[#0B0B0B]'
                      : 'border border-[#D6AD55]/26 bg-[#0E0A07] text-[#CBBBA6]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90">
            {filteredRecords.length === 0 ? (
              <p className="px-6 py-10 text-center text-sm text-[#B4A28E]">
                لا توجد سجلات مطابقة لهذا الفلتر.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-[#D6AD55]/16 bg-[#0E0A07] text-[#A2917D]">
                    <tr>
                      <th className="px-3 py-3 font-medium">اعتماد</th>
                      <th className="px-3 py-3 font-medium">المصدر</th>
                      <th className="px-3 py-3 font-medium">الاسم / البند</th>
                      <th className="px-3 py-3 font-medium">الكمية والوحدة</th>
                      <th className="px-3 py-3 font-medium">القسم المستهدف</th>
                      <th className="px-3 py-3 font-medium">المخزن</th>
                      <th className="px-3 py-3 font-medium">التنبيهات والتكرار</th>
                      <th className="px-3 py-3 font-medium">القرار</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D6AD55]/10">
                    {filteredRecords.map((rec) => {
                      const secMeta = AI_IMPORT_SECTION_META[rec.targetSection];
                      const needsPackSize = rec.flags.some((f) => f.kind === 'unconfirmed_pack_size');
                      const matchedItem = rec.matchedItemId
                        ? state.items.find((i) => i.id === rec.matchedItemId)
                        : undefined;
                      const unitEval =
                        matchedItem && typeof rec.quantity === 'number'
                          ? evaluateUnitConversion(
                              rec.quantity,
                              rec.normalizedUnit,
                              matchedItem.unit,
                              rec.packSize
                            )
                          : null;

                      return (
                        <tr
                          key={rec.id}
                          className={
                            rec.needsReview && !rec.approved
                              ? 'bg-amber-500/5 hover:bg-[#221D16]'
                              : 'hover:bg-[#24160F]/70'
                          }
                        >
                          <td className="px-3 py-3 align-top">
                            <input
                              type="checkbox"
                              checked={rec.approved && rec.resolution !== 'skip'}
                              disabled={rec.targetSection === 'unknown'}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                updateRecord(rec.id, {
                                  approved: checked,
                                  resolution: checked
                                    ? rec.matchedItemId
                                      ? 'merge_existing'
                                      : 'create_new'
                                    : 'skip',
                                });
                              }}
                              aria-label={`اعتماد ${rec.name}`}
                              className="h-4 w-4 accent-[#C9A255]"
                            />
                          </td>
                          <td className="px-3 py-3 align-top max-w-[130px]">
                            <p className="truncate font-medium text-[#E8DCCD]">{rec.sourceFileName}</p>
                            {rec.sourceSheetName ? (
                              <p className="truncate text-[10px] text-[#A2917D]">
                                {rec.sourceSheetName}
                              </p>
                            ) : null}
                            <p className="mt-0.5 font-mono text-[10px] text-[#8F7E6C] tabular-nums">
                              ثقة: {Math.round(rec.confidence * 100)}%
                            </p>
                          </td>
                          <td className="px-3 py-3 align-top min-w-[150px] max-w-[200px]">
                            <p className="font-semibold text-[#F5EFE5]">{rec.name || '—'}</p>
                            {rec.invoiceNumber ? (
                              <p className="font-mono text-[10px] text-teal-300">
                                فاتورة: {rec.invoiceNumber}
                              </p>
                            ) : null}
                            {rec.supplier ? (
                              <p className="text-[10px] text-[#B4A28E]">مورد: {rec.supplier}</p>
                            ) : null}
                            {rec.date ? (
                              <p className="font-mono text-[10px] text-[#8F7E6C]">{rec.date}</p>
                            ) : null}
                          </td>
                          <td className="px-3 py-3 align-top whitespace-nowrap">
                            <p className="font-mono text-[#F5C76A] tabular-nums">
                              {rec.quantity !== null && rec.quantity !== undefined ? rec.quantity : '—'}{' '}
                              {rec.unit || ''}
                            </p>
                            {rec.totalPrice ? (
                              <p className="font-mono text-[10px] text-emerald-400 tabular-nums">
                                {rec.totalPrice} {state.settings.currency}
                              </p>
                            ) : rec.unitPrice ? (
                              <p className="font-mono text-[10px] text-[#CBBBA6] tabular-nums">
                                سعر: {rec.unitPrice} {state.settings.currency}
                              </p>
                            ) : null}
                            {needsPackSize ? (
                              <input
                                type="number"
                                min="1"
                                step="1"
                                value={rec.packSize ?? ''}
                                onChange={(e) =>
                                  updateRecord(rec.id, {
                                    packSize: e.target.value ? Number(e.target.value) : null,
                                  })
                                }
                                placeholder="قطع/عبوة"
                                aria-label={`عدد القطع في العبوة لـ ${rec.name}`}
                                className="no-spinner mt-1.5 w-20 rounded border border-amber-500/45 bg-[#0E0A07] px-1.5 py-1 font-mono text-[11px] text-amber-200 tabular-nums"
                              />
                            ) : null}
                            {unitEval && !unitEval.convertible && needsPackSize ? (
                              <p className="text-[10px] text-amber-300 mt-0.5">غير مؤكد</p>
                            ) : null}
                          </td>
                          <td className="px-3 py-3 align-top">
                            <select
                              value={rec.targetSection}
                              onChange={(e) =>
                                updateRecord(rec.id, {
                                  targetSection: e.target.value as AiImportSection,
                                })
                              }
                              aria-label={`القسم المستهدف لـ ${rec.name}`}
                              className={`rounded-md border px-2 py-1 text-[11px] font-medium bg-[#0E0A07] ${secMeta.textClass} ${secMeta.borderClass}`}
                            >
                              {AI_IMPORT_SECTIONS.map((s) => (
                                <option key={s} value={s} className="bg-[#0E0A07] text-[#F5EFE5]">
                                  {AI_IMPORT_SECTION_META[s].label}
                                </option>
                              ))}
                            </select>
                            <p className="mt-1 text-[10px] text-[#8F7E6C] max-w-[150px] leading-snug">
                              {rec.reasoning}
                            </p>
                          </td>
                          <td className="px-3 py-3 align-top">
                            <select
                              value={
                                rec.warehouseId ||
                                (rec.targetSection === 'purchases' ? 'main' : 'cafe')
                              }
                              onChange={(e) =>
                                updateRecord(rec.id, {
                                  warehouseId: e.target.value as WarehouseId,
                                })
                              }
                              aria-label={`المخزن لـ ${rec.name}`}
                              className="rounded-md border border-[#D6AD55]/26 bg-[#0E0A07] px-2 py-1 text-[11px] text-[#E8DCCD]"
                            >
                              {WAREHOUSES.map((w) => (
                                <option key={w.id} value={w.id}>
                                  {w.shortName}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-3 align-top min-w-[180px] max-w-[260px] space-y-1">
                            {rec.flags.length === 0 ? (
                              <span className="text-[11px] text-emerald-400">سليم ومطابق</span>
                            ) : (
                              rec.flags.map((f, fIdx) => (
                                <p
                                  key={fIdx}
                                  className={`text-[11px] leading-snug ${
                                    f.severity === 'error'
                                      ? 'text-rose-400'
                                      : f.severity === 'warning'
                                        ? 'text-amber-300'
                                        : 'text-sky-300'
                                  }`}
                                >
                                  · {f.message}
                                </p>
                              ))
                            )}
                          </td>
                          <td className="px-3 py-3 align-top">
                            <select
                              value={rec.resolution}
                              onChange={(e) =>
                                updateRecord(rec.id, {
                                  resolution: e.target.value as AiRecordResolution,
                                })
                              }
                              aria-label={`قرار الاستيراد لـ ${rec.name}`}
                              className="rounded-md border border-[#D6AD55]/26 bg-[#0E0A07] px-2 py-1 text-[11px] text-[#F5EFE5]"
                            >
                              <option value="create_new">إضافة كجديد</option>
                              {rec.matchedItemId ? (
                                <option value="merge_existing">دمج مع الصنف المطابق</option>
                              ) : null}
                              {rec.matchedItemId || rec.matchedEntityId ? (
                                <option value="update_existing">تحديث الموجود</option>
                              ) : null}
                              <option value="skip">تخطي (عدم الاستيراد)</option>
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(step === 4 ? 3 : 4)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6AD55]/30 bg-[#1D1814] px-4 py-2 text-xs font-medium text-[#E8DCCD]"
            >
              <ArrowRight className="h-4 w-4" />
              السابق
            </button>
            <button
              type="button"
              onClick={() => {
                if (step === 4) {
                  setReviewFilter('flagged');
                  setStep(5);
                } else {
                  setStep(6);
                }
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-5 py-2.5 text-sm font-semibold text-[#0B0B0B] hover:brightness-110"
            >
              {step === 4 ? 'مراجعة الأخطاء والتكرار' : 'الانتقال لاعتماد الاستيراد'}
              <ArrowLeft className="h-4 w-4" />
            </button>
          </div>
        </section>
      ) : null}

      {/* STEP 6: Explicit Safety Confirmation Gate */}
      {step === 6 ? (
        <section className="rounded-xl border border-[#C9A255]/40 bg-[#1B1713] p-6 space-y-5 max-w-3xl mx-auto">
          <div className="flex items-start gap-3">
            <ShieldCheck className="h-7 w-7 shrink-0 text-[#F5C76A]" />
            <div>
              <h2 className="font-display text-xl font-bold text-[#F5EFE5]">
                تأكيد واعتماد الاستيراد الذكي
              </h2>
              <p className="mt-1 text-sm text-[#CBBBA6]">
                لم يتم تعديل أي رصيد أو بيانات بعد. سيتم حفظ نسخة احتياطية فورية قبل التنفيذ لتمكين التراجع الكامل بضغطة واحدة.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3 text-center">
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4">
              <p className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                {approvedSummary.approvedCount}
              </p>
              <p className="mt-1 text-xs text-emerald-100">سجل معتمد للاستيراد</p>
            </div>
            <div className="rounded-lg border border-[#D6AD55]/26 bg-[#0E0A07] p-4">
              <p className="font-mono text-2xl font-bold text-[#CBBBA6] tabular-nums">
                {approvedSummary.skippedCount}
              </p>
              <p className="mt-1 text-xs text-[#A2917D]">سجل متخطى / مكرر</p>
            </div>
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4">
              <p className="font-mono text-2xl font-bold text-amber-300 tabular-nums">
                {preparedFiles.length}
              </p>
              <p className="mt-1 text-xs text-amber-100">ملف أصلي سيُؤرشف</p>
            </div>
          </div>

          <div className="rounded-lg border border-[#D6AD55]/22 bg-[#0E0A07] p-4 space-y-2 text-xs">
            <p className="font-semibold text-[#F5C76A]">ملخص السجلات المعتمدة حسب القسم:</p>
            <div className="flex flex-wrap gap-2">
              {Object.entries(approvedSummary.bySection).map(([sec, count]) => {
                const meta = AI_IMPORT_SECTION_META[sec as AiImportSection];
                return (
                  <span
                    key={sec}
                    className={`rounded-md border px-2.5 py-1 ${meta.bgClass} ${meta.textClass} ${meta.borderClass}`}
                  >
                    {meta.label}: <strong className="font-mono">{count}</strong>
                  </span>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(5)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6AD55]/30 bg-[#1D1814] px-4 py-2 text-xs font-medium text-[#E8DCCD]"
            >
              <ArrowRight className="h-4 w-4" />
              العودة للمراجعة
            </button>
            <button
              type="button"
              disabled={approvedSummary.approvedCount === 0}
              onClick={() => void handleCommitImport()}
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-6 py-2.5 text-sm font-semibold text-[#0B0B0B] hover:brightness-110 disabled:opacity-45"
            >
              <CheckCircle2 className="h-4 w-4" />
              تأكيد وتنفيذ الاستيراد الآن
            </button>
          </div>
        </section>
      ) : null}

      {/* STEP 7: Result Report + Safe Rollback */}
      {step === 7 && lastResult ? (
        <section className="rounded-xl border border-emerald-500/35 bg-[#151D17] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-8 w-8 text-emerald-400" />
              <div>
                <h2 className="font-display text-xl font-bold text-[#F5EFE5]">
                  تقرير نتيجة الاستيراد الذكي
                </h2>
                <p className="text-xs text-emerald-200/80">
                  تمت أرشفة الملفات الأصلية وحفظ نقطة تراجع كاملة في سجل العمليات.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setConfirmRollbackId(lastResult.importId)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/45 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
            >
              <RotateCcw className="h-4 w-4" />
              التراجع عن عملية الاستيراد بالكامل
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 text-center">
            <div className="rounded-lg border border-emerald-500/30 bg-[#111813] p-3.5">
              <p className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                {lastResult.report.importedCount}
              </p>
              <p className="text-xs text-[#CBBBA6]">تم استيراده بنجاح</p>
            </div>
            <div className="rounded-lg border border-[#D6AD55]/22 bg-[#0E0A07] p-3.5">
              <p className="font-mono text-2xl font-bold text-[#F5C76A] tabular-nums">
                {lastResult.report.newItemsCount}
              </p>
              <p className="text-xs text-[#CBBBA6]">أصناف جديدة</p>
            </div>
            <div className="rounded-lg border border-[#D6AD55]/22 bg-[#0E0A07] p-3.5">
              <p className="font-mono text-2xl font-bold text-sky-400 tabular-nums">
                {lastResult.report.updatedCount}
              </p>
              <p className="text-xs text-[#CBBBA6]">مُحدّث بعد موافقتك</p>
            </div>
            <div className="rounded-lg border border-[#D6AD55]/22 bg-[#0E0A07] p-3.5">
              <p className="font-mono text-2xl font-bold text-[#CBBBA6] tabular-nums">
                {lastResult.report.skippedDuplicatesCount}
              </p>
              <p className="text-xs text-[#CBBBA6]">مكرر تم تخطيه</p>
            </div>
            <div className="rounded-lg border border-[#D6AD55]/22 bg-[#0E0A07] p-3.5">
              <p className="font-mono text-2xl font-bold text-amber-300 tabular-nums">
                {lastResult.report.needsReviewCount}
              </p>
              <p className="text-xs text-[#CBBBA6]">يحتاج مراجعة</p>
            </div>
          </div>

          {lastResult.report.errors.length > 0 ? (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-100 space-y-1">
              <p className="font-semibold">أخطاء أثناء استيراد بعض الصفوف:</p>
              <ul className="list-disc pr-4 space-y-0.5">
                {lastResult.report.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {lastResult.files.map((f, i) => (
              <button
                key={i}
                type="button"
                onClick={() => void handleDownloadArchived(f.archiveId, f.fileName)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6AD55]/30 bg-[#19110C] px-3 py-1.5 text-xs text-[#F5C76A] hover:border-[#C9A255]/50"
              >
                <Download className="h-3.5 w-3.5" />
                تحميل النسخة الأصلية: {f.fileName}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* Inline Rollback Confirmation */}
      {confirmRollbackId ? (
        <section className="rounded-xl border border-rose-500/50 bg-rose-500/15 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <p className="text-rose-100">
            <strong>تأكيد التراجع الكامل:</strong> سيتم استعادة جميع الأرصدة والفواتير والحركات والأصناف كما كانت تمامًا قبل عملية الاستيراد المحددة.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleRollback(confirmRollbackId)}
              className="rounded-lg bg-rose-500 px-4 py-1.5 font-semibold text-white hover:bg-rose-400"
            >
              نعم، تراجع بالكامل
            </button>
            <button
              type="button"
              onClick={() => setConfirmRollbackId(null)}
              className="rounded-lg border border-rose-300/40 px-3 py-1.5 text-rose-100"
            >
              إلغاء
            </button>
          </div>
        </section>
      ) : null}

      {/* Import History Archive */}
      {history.length > 0 ? (
        <section className="overflow-hidden rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90">
          <div className="border-b border-[#D6AD55]/16 px-5 py-4">
            <h2 className="font-display text-base font-bold text-[#F5EFE5]">
              سجل عمليات الاستيراد الذكي والملفات الأصلية ({history.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-[#D6AD55]/16 bg-[#0E0A07] text-[#A2917D]">
                <tr>
                  <th className="px-4 py-3 font-medium">التاريخ</th>
                  <th className="px-4 py-3 font-medium">الملفات الأصلية</th>
                  <th className="px-4 py-3 font-medium">النتيجة</th>
                  <th className="px-4 py-3 font-medium">الحالة</th>
                  <th className="px-4 py-3 font-medium">المسؤول</th>
                  <th className="px-4 py-3 font-medium">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6AD55]/10">
                {history.map((h) => (
                  <tr key={h.id} className="hover:bg-[#24160F]/70">
                    <td className="px-4 py-3 font-mono text-[#A2917D] tabular-nums whitespace-nowrap">
                      {formatDateTime(h.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {h.files.map((f, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => void handleDownloadArchived(f.archiveId, f.fileName)}
                            className="inline-flex items-center gap-1 text-[#F5C76A] hover:underline"
                          >
                            <Download className="h-3 w-3" />
                            {f.fileName}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[#E8DCCD] whitespace-nowrap">
                      مستورد: {h.report.importedCount} · جديد: {h.report.newItemsCount} · متخطى:{' '}
                      {h.report.skippedDuplicatesCount}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {h.rolledBack ? (
                        <span className="text-rose-400">تم التراجع</span>
                      ) : (
                        <span className="text-emerald-400">مُعتمد</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[#CBBBA6] whitespace-nowrap">{h.employee}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {!h.rolledBack && h.rollbackSnapshot ? (
                        <button
                          type="button"
                          onClick={() => setConfirmRollbackId(h.id)}
                          className="inline-flex items-center gap-1 rounded border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/20"
                        >
                          <RotateCcw className="h-3 w-3" />
                          تراجع
                        </button>
                      ) : (
                        <span className="text-[#75695C]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
