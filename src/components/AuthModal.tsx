import React, { useState } from 'react';
import {
  CheckCircle2,
  LogIn,
  LogOut,
  ShieldCheck,
  ShieldAlert,
  UserCheck,
  Clock,
  Ban,
} from 'lucide-react';
import { ACCOUNT_STATUS_META, isSuperAdminAccount } from '../core/rbacEngine';
import type { ManagerAccount } from '../core/rbacTypes';
import { Modal } from './Modal';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  firebaseEmail: string | null;
  account: ManagerAccount | null;
  authLoading: boolean;
  authError: string | null;
  isOnline: boolean;
  deviceBlocked: boolean;
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onOpenAdminPanel: () => void;
}

export function AuthModal({
  open,
  onClose,
  firebaseEmail,
  account,
  authLoading,
  authError,
  isOnline,
  deviceBlocked,
  onSignInGoogle,
  onSignOut,
  onOpenAdminPanel,
}: AuthModalProps) {
  const [signingIn, setSigningIn] = useState(false);

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      await onSignInGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  const isAdmin = isSuperAdminAccount(account);

  return (
    <Modal open={open} onClose={onClose} title="حسابك والمزامنة السحابية">
      <div className="space-y-4 text-xs">
        {!firebaseEmail ? (
          <>
            <div className="rounded-xl border border-[#D6AD55]/25 bg-[#1B120C] p-3.5 space-y-2 leading-relaxed">
              <div className="flex items-center gap-2 text-[#F5C76A] font-bold">
                <ShieldCheck className="h-4 w-4" />
                <span>الدخول الآمن لـ «جرد الكافية»</span>
              </div>
              <p className="text-[#D7C6B3]">
                تقدر تكمل شغلك المحلي على الجهاز في أي وقت حتى بدون نت. وسجّل دخول بحساب Google عشان:
              </p>
              <ul className="list-disc pr-5 space-y-1 text-[#BBA994]">
                <li>لو إنت الأدمن الرئيسي (SUPER ADMIN): تفتح لوحة «إدارة النظام» وتدير الحسابات والصلاحيات والأجهزة.</li>
                <li>لو إنت مدير فرع/مشرف: تزامن شغلك تلقائي مع الإدارة بصلاحيات حسابك فقط.</li>
              </ul>
            </div>

            {authError ? (
              <div className="rounded-xl border border-rose-500/45 bg-[#2C1014] p-3 text-rose-200">
                {authError}
              </div>
            ) : null}

            <button
              type="button"
              onClick={handleSignIn}
              disabled={signingIn || authLoading || !isOnline}
              className="btn-primary w-full py-3 text-xs font-extrabold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <LogIn className="h-4 w-4" />
              <span>
                {!isOnline
                  ? 'مفيش نت دلوقتي — وصّل نت وسجّل دخول'
                  : signingIn
                    ? 'جاري فتح حساب Google...'
                    : 'تسجيل الدخول بحساب Google'}
              </span>
            </button>

            <p className="text-[10px] text-[#9E8E7C] text-center leading-relaxed">
              مفيش أي كلمات سر مخزّنة في الكود. الدخول الرسمي بيتم عبر Google/Firebase Auth ومربوط بقواعد حماية السحابة.
            </p>
          </>
        ) : (
          <div className="space-y-3">
            {/* Active user summary */}
            <div className="rounded-xl border border-[#D6AD55]/28 bg-[#1B120C] p-3.5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-sm text-[#F5EFE5] truncate">
                    {account?.displayName || firebaseEmail}
                  </p>
                  <p className="text-[11px] font-mono text-[#B8A692] truncate">{firebaseEmail}</p>
                </div>
                {isAdmin ? (
                  <span className="shrink-0 rounded-md border border-[#F5C76A]/55 bg-[#D6AD55]/20 px-2 py-0.5 text-[10px] font-extrabold text-[#F5C76A]">
                    SUPER ADMIN
                  </span>
                ) : account ? (
                  <span
                    className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                      ACCOUNT_STATUS_META[account.status].badgeClass
                    }`}
                  >
                    {ACCOUNT_STATUS_META[account.status].label}
                  </span>
                ) : (
                  <span className="shrink-0 rounded-md border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                    لسه مش مضاف
                  </span>
                )}
              </div>

              {account ? (
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#D6AD55]/15 text-[11px]">
                  <div>
                    <span className="text-[#9E8E7C]">الفرع: </span>
                    <span className="font-bold text-[#F5EFE5]">{account.branch}</span>
                  </div>
                  <div>
                    <span className="text-[#9E8E7C]">المسمى: </span>
                    <span className="font-bold text-[#F5EFE5]">{account.jobTitle}</span>
                  </div>
                </div>
              ) : null}
            </div>

            {deviceBlocked ? (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/50 bg-[#2C1014] p-3 text-rose-200">
                <Ban className="h-4 w-4 shrink-0 mt-0.5" />
                <p>الجهاز ده موقوف أو ملغي من الإدارة. كلم الأدمن لو محتاج ترجع تشتغل عليه.</p>
              </div>
            ) : !account ? (
              <div className="flex items-start gap-2 rounded-xl border border-amber-400/40 bg-[#2B1D0E] p-3 text-amber-100 leading-relaxed">
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
                <p>
                  حسابك لسه مش مضاف في قائمة المديرين عند الأدمن. ابعت للأدمن الإيميل ده (<span className="font-mono">{firebaseEmail}</span>) عشان يفعّل حسابك ويحدد صلاحياتك.
                </p>
              </div>
            ) : account.status === 'pending' || account.status === 'new' ? (
              <div className="flex items-start gap-2 rounded-xl border border-amber-400/40 bg-[#2B1D0E] p-3 text-amber-100">
                <Clock className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
                <p>حسابك مستني اعتماد الأدمن. أول ما يتوثّق، المزامنة والصلاحيات هتشتغل تلقائي.</p>
              </div>
            ) : account.status === 'suspended' || account.status === 'cancelled' ? (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/50 bg-[#2C1014] p-3 text-rose-200">
                <Ban className="h-4 w-4 shrink-0 mt-0.5" />
                <p>
                  {account.status === 'suspended'
                    ? 'حسابك موقوف مؤقتًا من الإدارة.'
                    : 'الحساب ده ملغي من الإدارة. كل تسجيلاتك السابقة محفوظة زي ما هي في السجل.'}
                </p>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-[#0E2218] p-3 text-emerald-200">
                {isAdmin ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <UserCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                )}
                <p>
                  {isAdmin
                    ? 'إنت مسجّل كـ SUPER ADMIN — ليك تحكم كامل في الحسابات والصلاحيات والمزامنة.'
                    : 'حسابك موثق وشغّال — التسجيلات بتتحفظ محلي وتترفع للسحابة تلقائي.'}
                </p>
              </div>
            )}

            <div className="flex gap-2">
              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAdminPanel();
                  }}
                  className="btn-primary flex-1 py-2.5 text-xs font-extrabold"
                >
                  افتح «إدارة النظام»
                </button>
              ) : null}
              <button
                type="button"
                onClick={async () => {
                  await onSignOut();
                  onClose();
                }}
                className="btn-secondary flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>تسجيل خروج</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
