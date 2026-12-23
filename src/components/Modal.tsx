import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}

export function Modal({ open, onClose, title, subtitle, size = 'md', children }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const widthClass =
    size === 'xl' ? 'max-w-4xl' : size === 'lg' ? 'max-w-2xl' : 'max-w-lg';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${widthClass} max-h-[90vh] overflow-y-auto rounded-2xl border border-[#D6AD55]/35 bg-gradient-to-b from-[#1D130D] to-[#110C09] text-[#F5EFE5] shadow-[0_24px_60px_-15px_rgba(0,0,0,0.95),0_0_30px_-18px_rgba(214,173,85,0.45)] modal-enter`}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-[#D6AD55]/20 bg-[#1A110C]/95 backdrop-blur px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#F5C76A]">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-xs text-[#BBA994]">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق النافذة"
            className="rounded-lg border border-transparent p-1.5 text-[#A2917D] transition-all hover:border-[#D6AD55]/35 hover:bg-[#382317] hover:text-[#F5EFE5] active:scale-90"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
      </div>
    </div>
  );
}
