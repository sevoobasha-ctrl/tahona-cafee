import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'حصل خطأ غير متوقع في عرض الصفحة.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('ErrorBoundary caught:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div
        dir="rtl"
        className="min-h-screen bg-[#0B0B0B] text-[#F5EFE5] flex items-center justify-center p-4"
      >
        <div className="max-w-md w-full rounded-2xl border border-rose-500/40 bg-[#1B100D] p-6 text-center space-y-4 shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/15 border border-rose-500/40">
            <AlertTriangle className="h-6 w-6 text-rose-400" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-lg font-extrabold text-[#F5EFE5]">
              معلش، حصلت مشكلة بسيطة
            </h1>
            <p className="text-xs text-[#CBBBA6] leading-relaxed">
              بياناتك المحلية محفوظة على الجهاز ومش هتضيع. جرّب تعمل إعادة تحميل للتطبيق.
            </p>
            <p className="text-[11px] font-mono text-rose-300/90 bg-[#0F0908] rounded-lg p-2 break-words">
              {this.state.message}
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-primary w-full py-2.5 text-xs flex items-center justify-center gap-2"
          >
            <RefreshCw className="h-4 w-4" />
            <span>إعادة تحميل التطبيق</span>
          </button>
        </div>
      </div>
    );
  }
}
