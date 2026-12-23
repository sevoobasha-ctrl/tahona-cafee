import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CloudOff,
  RefreshCw,
  Wifi,
} from 'lucide-react';
import { OP_TYPE_LABELS } from '../core/rbacEngine';
import type { QueuedSyncOperation, SyncStatusSummary } from '../core/rbacTypes';
import { Modal } from './Modal';

interface SyncStatusPillProps {
  summary: SyncStatusSummary;
  queue: QueuedSyncOperation[];
  isSignedIn: boolean;
  onSyncNow: () => void;
  onOpenAuth: () => void;
  onClearSynced: () => void;
}

const BADGE_CONFIG = {
  synced: {
    dot: 'bg-emerald-400',
    label: 'متصل – البيانات متزامنة',
    short: 'متزامن',
    cls: 'border-emerald-400/35 bg-[#0E2218]/90 text-emerald-200',
    Icon: CheckCircle2,
  },
  syncing: {
    dot: 'bg-amber-400 animate-pulse',
    label: 'متصل – جاري إرسال البيانات',
    short: 'جاري الإرسال',
    cls: 'border-amber-400/45 bg-[#2B1D0E]/90 text-amber-200',
    Icon: RefreshCw,
  },
  offline: {
    dot: 'bg-orange-400',
    label: 'Offline – التسجيلات محفوظة على الجهاز',
    short: 'بدون نت',
    cls: 'border-orange-400/45 bg-[#2C160C]/90 text-orange-200',
    Icon: CloudOff,
  },
  error: {
    dot: 'bg-rose-400',
    label: 'فشل المزامنة – محتاج مراجعة',
    short: 'محتاج مراجعة',
    cls: 'border-rose-500/50 bg-[#2C1014]/90 text-rose-200',
    Icon: AlertCircle,
  },
} as const;

export function SyncStatusPill({
  summary,
  queue,
  isSignedIn,
  onSyncNow,
  onOpenAuth,
  onClearSynced,
}: SyncStatusPillProps) {
  const [open, setOpen] = useState(false);
  const cfg = BADGE_CONFIG[summary.badge];
  const Icon = cfg.Icon;
  const displayLabel = !isSignedIn && summary.badge === 'synced' ? 'متصل – حفظ محلي على الجهاز' : cfg.label;
  const displayShort = !isSignedIn && summary.badge === 'synced' ? 'محلي' : cfg.short;

  const pendingOrFailed = queue.filter(
    (q) => q.syncStatus === 'pending' || q.syncStatus === 'failed' || q.syncStatus === 'syncing'
  );
  const conflicts = queue.filter((q) => q.syncStatus === 'conflict');
  const syncedCount = queue.filter((q) => q.syncStatus === 'synced').length;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={displayLabel}
        title={displayLabel}
        className={`flex h-10 sm:h-auto min-w-[40px] sm:min-w-0 items-center justify-center gap-1.5 rounded-xl sm:rounded-full border px-2 sm:px-2.5 sm:py-1 text-[11px] font-bold whitespace-nowrap active:scale-95 transition-all ${cfg.cls}`}
      >
        <span className={`h-2.5 w-2.5 sm:h-2 sm:w-2 rounded-full shrink-0 ${cfg.dot}`} />
        <span className="hidden sm:inline">{displayShort}</span>
        {summary.pendingCount > 0 ? (
          <span className="rounded-full bg-black/35 px-1.5 font-mono text-[10px] tabular-nums">
            {summary.pendingCount}
          </span>
        ) : null}
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="حالة الاتصال والمزامنة"
      >
        <div className="space-y-4 text-xs">
          {/* Status Banner */}
          <div className={`flex items-start gap-2.5 rounded-xl border p-3 ${cfg.cls}`}>
            <Icon className={`h-4 w-4 shrink-0 mt-0.5 ${summary.badge === 'syncing' ? 'animate-spin' : ''}`} />
            <div className="space-y-1">
              <p className="font-bold">{cfg.label}</p>
              {summary.lastSyncAt ? (
                <p className="text-[11px] opacity-85 font-mono">
                  آخر مزامنة: {new Date(summary.lastSyncAt).toLocaleString('ar-EG')}
                </p>
              ) : (
                <p className="text-[11px] opacity-85">
                  {isSignedIn
                    ? 'التسجيلات بتتحفظ على جهازك وتترفع للسحابة أول ما يكون في نت.'
                    : 'سجّل دخول بحسابك عشان المزامنة مع السحابة تشتغل تلقائي.'}
                </p>
              )}
              {summary.lastError ? (
                <p className="text-[11px] text-rose-200">{summary.lastError}</p>
              ) : null}
            </div>
          </div>

          {/* Counts */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-[#D6AD55]/20 bg-[#17100C] p-2.5">
              <p className="text-[10px] text-[#B8A692]">مستني الإرسال</p>
              <p className="mt-0.5 font-mono text-base font-extrabold text-[#F5C76A]">
                {pendingOrFailed.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#D6AD55]/20 bg-[#17100C] p-2.5">
              <p className="text-[10px] text-[#B8A692]">تعارض محتاج مراجعة</p>
              <p className="mt-0.5 font-mono text-base font-extrabold text-amber-300">
                {conflicts.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#D6AD55]/20 bg-[#17100C] p-2.5">
              <p className="text-[10px] text-[#B8A692]">اتزامنت</p>
              <p className="mt-0.5 font-mono text-base font-extrabold text-emerald-300">
                {syncedCount}
              </p>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap gap-2">
            {isSignedIn ? (
              <button
                type="button"
                onClick={() => {
                  onSyncNow();
                }}
                disabled={!summary.isOnline || summary.badge === 'syncing'}
                className="btn-primary flex-1 py-2 text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${summary.badge === 'syncing' ? 'animate-spin' : ''}`} />
                <span>مزامنة دلوقتي</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenAuth();
                }}
                className="btn-primary flex-1 py-2 text-xs flex items-center justify-center gap-1.5"
              >
                <Wifi className="h-3.5 w-3.5" />
                <span>تسجيل الدخول للمزامنة</span>
              </button>
            )}
            {syncedCount > 0 ? (
              <button
                type="button"
                onClick={onClearSynced}
                className="btn-secondary px-3 py-2 text-xs"
              >
                امسح المنتهي
              </button>
            ) : null}
          </div>

          {/* Pending list */}
          {pendingOrFailed.length > 0 || conflicts.length > 0 ? (
            <div className="space-y-1.5 max-h-52 overflow-y-auto">
              <p className="text-[11px] font-bold text-[#F5C76A]">العمليات المحفوظة في الطابور</p>
              {[...conflicts, ...pendingOrFailed].slice(0, 20).map((op) => (
                <div
                  key={op.opId}
                  className="rounded-xl border border-[#D6AD55]/18 bg-[#120C09] p-2.5 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-[#F5EFE5] truncate">{op.summary}</p>
                    <p className="text-[10px] text-[#B8A692]">
                      {OP_TYPE_LABELS[op.opType]} · {new Date(op.recordedAt).toLocaleTimeString('ar-EG')}
                    </p>
                    {op.conflictReason ? (
                      <p className="text-[10px] text-amber-300 mt-0.5">{op.conflictReason}</p>
                    ) : op.lastError ? (
                      <p className="text-[10px] text-rose-300 mt-0.5">{op.lastError}</p>
                    ) : null}
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                      op.syncStatus === 'conflict'
                        ? 'bg-amber-500/20 text-amber-200'
                        : op.syncStatus === 'failed'
                          ? 'bg-rose-500/20 text-rose-200'
                          : 'bg-sky-500/20 text-sky-200'
                    }`}
                  >
                    {op.syncStatus === 'conflict'
                      ? 'تعارض'
                      : op.syncStatus === 'failed'
                        ? 'فشل'
                        : op.syncStatus === 'syncing'
                          ? 'جاري...'
                          : 'مستني'}
                  </span>
                </div>
              ))}
            </div>
          ) : null}

          <p className="text-[10px] text-[#9E8E7C] border-t border-[#D6AD55]/15 pt-2 leading-relaxed">
            ملحوظة: المتصفح بيحفظ بياناتك تلقائيًا على الجهاز في IndexedDB حتى لو النت قطع. وأول ما ترجع أونلاين أو تفتح التطبيق تاني، التسجيلات بتترفع تلقائي للسحابة (بعض متصفحات الموبايل بتوقّف الإرسال في الخلفية لحد ما التطبيق يتفتح).
          </p>
        </div>
      </Modal>
    </>
  );
}
