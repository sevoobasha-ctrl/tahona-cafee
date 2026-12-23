import React, { useMemo, useState } from 'react';
import { Send } from 'lucide-react';
import {
  computeDailySalesComparison,
  computeDailyWasteComparison,
} from '../core/insightsEngine';
import { computeDashboardMetrics, getTotalItemBalance } from '../core/inventoryEngine';
import type { AppState } from '../core/types';
import { Icon3D } from './Icon3D';

interface AskDataCardProps {
  state: AppState;
  onError?: (msg: string) => void;
}

const SUGGESTIONS = [
  'إيه الخامات اللي قربت تخلص؟',
  'الهالك النهارده كام؟',
  'إيه أكتر صنف بنستهلكه؟',
];

export function AskDataCard({ state, onError }: AskDataCardProps) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [shake, setShake] = useState(false);

  const snapshot = useMemo(() => {
    const metrics = computeDashboardMetrics(state);
    const salesComp = computeDailySalesComparison(state);
    const wasteComp = computeDailyWasteComparison(state);
    return {
      cafeName: state.settings.cafeName,
      currency: state.settings.currency,
      totalInventoryValue: metrics.totalInventoryValue,
      totalPurchases: metrics.totalPurchases,
      totalWaste: metrics.totalWaste,
      netVariance: metrics.netVariance,
      totalShortage: metrics.totalShortage,
      totalSurplus: metrics.totalSurplus,
      todaySalesRevenue: salesComp.todayRevenue,
      yesterdaySalesRevenue: salesComp.yesterdayRevenue,
      todayCupsSold: salesComp.todayCups,
      todayWasteValue: wasteComp.todayWasteValue,
      yesterdayWasteValue: wasteComp.yesterdayWasteValue,
      activeShift: metrics.activeShift
        ? { type: metrics.activeShift.type, employee: metrics.activeShift.openingEmployee }
        : null,
      lowStockItems: metrics.lowStockItems.slice(0, 10).map((it) => ({
        name: it.name,
        balance: getTotalItemBalance(it),
        minStock: it.minStock,
        unit: it.unit,
      })),
      topConsumed: metrics.topConsumedItems.slice(0, 8).map((c) => ({
        name: c.name,
        quantity: c.quantity,
        unit: c.unit,
        cost: c.cost,
      })),
      itemsSummary: state.items.slice(0, 25).map((it) => ({
        name: it.name,
        unit: it.unit,
        totalBalance: getTotalItemBalance(it),
        cafeBalance: it.balances.cafe || 0,
        mainBalance: it.balances.main || 0,
        minStock: it.minStock,
        avgCost: it.avgCost,
      })),
      recentWaste: state.movements
        .filter((m) => m.type === 'waste')
        .slice(0, 6)
        .map((m) => ({
          itemName: m.itemName,
          qty: m.inputQuantity,
          unit: m.inputUnit,
          value: m.totalValue,
          date: m.createdAt.slice(0, 10),
        })),
    };
  }, [state]);

  const ask = async (customQ?: string) => {
    const q = (customQ ?? question).trim();
    if (!q) {
      setShake(true);
      setTimeout(() => setShake(false), 360);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setAnswer(null);
    try {
      const resp = await fetch('/api/ai-ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, snapshot }),
      });
      const data = (await resp.json()) as { answer?: string; error?: string };
      if (!resp.ok || !data.answer) {
        const msg = data.error || 'تعذر الحصول على إجابة من الخادم.';
        setErrorMsg(msg);
        onError?.(msg);
        setShake(true);
        setTimeout(() => setShake(false), 360);
        return;
      }
      setAnswer(data.answer);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'تعذر الاتصال بخدمة التحليل الذكي.';
      setErrorMsg(msg);
      onError?.(msg);
      setShake(true);
      setTimeout(() => setShake(false), 360);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ai-chip-card rounded-2xl p-5 flex flex-col justify-between gap-4 min-w-0 w-full">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h3 className="font-display text-base font-bold text-[#F5C76A]">اسأل بياناتك</h3>
          <p className="text-[11px] text-[#B7A693] leading-relaxed">
            اسأل أي سؤال عن مخزونك أو مبيعاتك أو الهالك وهرد عليك فورًا.
          </p>
        </div>
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-sky-400/35 bg-[#0A1324] shadow-[0_0_24px_-6px_rgba(43,123,255,0.65)]">
          <Icon3D name="ai_chip" size={34} />
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
        className={`flex items-center gap-2 ${shake ? 'animate-error-shake' : ''}`}
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="مثال: الهالك النهارده كام؟"
          aria-label="اسأل بياناتك"
          className="min-w-0 flex-1 rounded-xl border border-[#D6AD55]/30 bg-[#0B0B0B]/85 px-3 py-2.5 text-xs text-[#F5EFE5] placeholder:text-[#7E6F5E] focus:border-[#F5C76A]/65 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="btn-primary px-3.5 py-2.5 text-xs shrink-0"
        >
          {loading ? (
            <span className="gold-spinner h-4 w-4 border-[#0B0B0B]/30 border-t-[#0B0B0B]" />
          ) : (
            <Send className="h-3.5 w-3.5 rotate-180" />
          )}
          اسأل
        </button>
      </form>

      {!answer && !errorMsg ? (
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setQuestion(s);
                void ask(s);
              }}
              className="rounded-lg border border-[#D6AD55]/25 bg-[#1B130E]/80 px-2.5 py-1 text-[10px] text-[#D8C7B2] transition-colors hover:border-[#F5C76A]/55 hover:text-[#F5C76A]"
            >
              {s}
            </button>
          ))}
        </div>
      ) : null}

      {answer ? (
        <div className="rounded-xl border border-emerald-500/35 bg-[#0C2117]/80 p-3 text-xs leading-relaxed text-[#E9F9F0] animate-soft-reveal">
          {answer}
        </div>
      ) : null}

      {errorMsg ? (
        <div className="rounded-xl border border-rose-500/40 bg-[#2C1014]/85 p-3 text-xs text-rose-200 animate-soft-reveal">
          {errorMsg}
        </div>
      ) : null}
    </div>
  );
}
