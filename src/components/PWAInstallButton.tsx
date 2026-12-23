import React, { useState } from 'react';
import { Download, Share, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Modal } from './Modal';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstalled, isIOS, canInstall, promptInstall } = usePWAInstall();
  const [iosModalOpen, setIosModalOpen] = useState(false);

  if (isInstalled || !canInstall) return null;

  const handleClick = async () => {
    const result = await promptInstall();
    if (result === 'ios' || (result === 'unavailable' && isIOS)) {
      setIosModalOpen(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`flex items-center justify-center gap-2 rounded-xl border border-[#F5C76A]/45 bg-gradient-to-l from-[#382317] to-[#24160F] text-[#F5C76A] hover:border-[#F5C76A] active:scale-[0.98] transition-all ${
          compact ? 'px-2.5 py-1.5 text-[11px] font-bold' : 'w-full px-3 py-2 text-xs font-bold'
        }`}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>نزّل التطبيق على جهازك</span>
      </button>

      <Modal
        open={iosModalOpen}
        onClose={() => setIosModalOpen(false)}
        title="تثبيت جرد الكافية على الآيفون"
      >
        <div className="space-y-3 text-xs text-[#E8DBCA] leading-relaxed">
          <div className="flex items-start gap-2.5 rounded-xl border border-[#D6AD55]/25 bg-[#1C120C] p-3">
            <Smartphone className="h-4 w-4 text-[#F5C76A] shrink-0 mt-0.5" />
            <p>
              عشان التطبيق يشتغل على جهازك كأنه تطبيق حقيقي وبدون نت، ثبّته من Safari بالخطوات دي:
            </p>
          </div>
          <ol className="list-decimal pr-5 space-y-2 text-[#D8C7B3]">
            <li className="flex items-center gap-1.5">
              <span>اضغط على زرار المشاركة</span>
              <Share className="h-3.5 w-3.5 text-[#F5C76A] inline" />
              <span>تحت في المتصفح.</span>
            </li>
            <li>اختار «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).</li>
            <li>اضغط «إضافة» وهتلاقي أيقونة جرد الكافية على موبايلك.</li>
          </ol>
          <button
            type="button"
            onClick={() => setIosModalOpen(false)}
            className="btn-primary w-full py-2 text-xs"
          >
            تمام، فهمت
          </button>
        </div>
      </Modal>
    </>
  );
}
