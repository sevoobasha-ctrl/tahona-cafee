import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MOVEMENT_TYPE_META, SHIFT_TYPE_LABEL } from '../core/constants';
import {
  computeDailySalesComparison,
  computeDailyWasteComparison,
  generateDailyInsights,
} from '../core/insightsEngine';
import {
  computeDashboardMetrics,
  computeExpectedStocktakeLines,
} from '../core/inventoryEngine';
import type { AppSection, AppState } from '../core/types';
import { formatMoney, formatNumber, formatQty } from '../core/units';
import { useCountUp } from '../hooks/useCountUp';
import { PineBranchCorner } from './ChristmasDecor';
import { Icon3D, type Icon3DName } from './Icon3D';
import { Modal } from './Modal';

interface DashboardViewProps {
  state: AppState;
  onNavigate: (section: AppSection, preset?: string) => void;
  onLoadTrainingData: () => void;
  onOpenWaste: () => void;
  reducedMotion?: boolean;
}

function KpiCount({
  value,
  decimals = 0,
  reducedMotion = false,
}: {
  value: number;
  decimals?: number;
  reducedMotion?: boolean;
}) {
  const animated = useCountUp(value, 420, reducedMotion);
  return <>{formatNumber(animated, decimals)}</>;
}

function getEgyptianMovementLabel(type: string): string {
  switch (type) {
    case 'purchase':
      return 'شراء من بره';
    case 'outlet_invoice':
      return 'فاتورة منفذ';
    case 'transfer':
      return 'صرف للمخزن';
    case 'issue':
      return 'صرف خامة';
    case 'consumption':
      return 'استهلاك مبيعات';
    case 'waste':
      return 'هالك';
    case 'adjustment':
      return 'تعديل جرد';
    case 'return_in':
      return 'مرتجع داخل';
    case 'return_out':
      return 'مرتجع لمورد';
    default:
      return type;
  }
}

export function DashboardView({
  state,
  onNavigate,
  onLoadTrainingData,
  onOpenWaste,
  reducedMotion = false,
}: DashboardViewProps) {
  const [kpiDetail, setKpiDetail] = useState<'cafe' | 'purchases' | 'sales' | 'waste' | null>(null);
  const [insightModalOpen, setInsightModalOpen] = useState(false);

  const metrics = useMemo(() => computeDashboardMetrics(state), [state]);
  const salesComp = useMemo(() => computeDailySalesComparison(state), [state]);
  const wasteComp = useMemo(() => computeDailyWasteComparison(state), [state]);
  const insights = useMemo(() => generateDailyInsights(state), [state]);

  const currency = state.settings.currency;
  const isEmpty =
    state.items.length === 0 && state.recipes.length === 0 && state.movements.length === 0;
  const recentMovements = state.movements.slice(0, 5);

  const todayStr = new Date().toISOString().slice(0, 10);
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterdayStr = yesterdayDate.toISOString().slice(0, 10);

  const cafeStockValue = useMemo(
    () => state.items.reduce((acc, it) => acc + (it.balances.cafe || 0) * (it.avgCost || 0), 0),
    [state.items]
  );

  const todayPurchasesValue = useMemo(
    () =>
      state.movements
        .filter((m) => m.type === 'purchase' && m.createdAt.startsWith(todayStr))
        .reduce((acc, m) => acc + m.totalValue, 0),
    [state.movements, todayStr]
  );

  const todayPurchasesCount = useMemo(
    () =>
      state.movements.filter((m) => m.type === 'purchase' && m.createdAt.startsWith(todayStr))
        .length,
    [state.movements, todayStr]
  );

  // Shift status strip calculations (in EGP values using avgCost)
  const shiftStats = useMemo(() => {
    const lines = computeExpectedStocktakeLines(state, 'cafe', metrics.activeShift?.id);
    let openingVal = 0;
    let inboundVal = 0;
    let outboundVal = 0;
    let currentVal = 0;
    let expectedVal = 0;

    for (const line of lines) {
      const cost = line.item.avgCost || 0;
      openingVal += line.openingBalance * cost;
      inboundVal += line.inbound * cost;
      outboundVal += (line.outbound + line.consumed + line.waste) * cost;
      currentVal += (line.item.balances.cafe || 0) * cost;
      expectedVal += line.expectedBalance * cost;
    }

    const diffExpected = currentVal - expectedVal;
    return {
      openingVal,
      inboundVal,
      outboundVal,
      salesVal: salesComp.todayRevenue,
      currentVal,
      diffExpected,
    };
  }, [state, metrics.activeShift?.id, salesComp.todayRevenue]);

  const comparisonData = useMemo(() => {
    const todayCons = state.movements
      .filter((m) => m.type === 'consumption' && m.createdAt.startsWith(todayStr))
      .reduce((acc, m) => acc + m.totalValue, 0);
    const yestCons = state.movements
      .filter((m) => m.type === 'consumption' && m.createdAt.startsWith(yesterdayStr))
      .reduce((acc, m) => acc + m.totalValue, 0);

    return [
      {
        name: 'المبيعات',
        النهارده: Math.round(salesComp.todayRevenue),
        أمس: Math.round(salesComp.yesterdayRevenue),
      },
      {
        name: 'الاستهلاك',
        النهارده: Math.round(todayCons),
        أمس: Math.round(yestCons),
      },
      {
        name: 'الهالك',
        النهارده: Math.round(wasteComp.todayWasteValue),
        أمس: Math.round(wasteComp.yesterdayWasteValue),
      },
      {
        name: 'الفرق',
        النهارده: Math.round(Math.abs(metrics.netVariance)),
        أمس: 0,
      },
    ];
  }, [state.movements, todayStr, yesterdayStr, salesComp, wasteComp, metrics.netVariance]);

  const topInsight = insights[0];

  const kpiCards = [
    {
      id: 'cafe' as const,
      label: 'مخزون الكافية',
      value: cafeStockValue,
      icon: 'warehouse' as Icon3DName,
      iconTone: 'gold' as const,
      cardClass: 'kpi-card-purple',
      subText: `${state.items.length} صنف`,
      positive: true,
      up: true,
    },
    {
      id: 'purchases' as const,
      label: 'مشتريات النهارده',
      value: todayPurchasesValue,
      icon: 'cart' as Icon3DName,
      iconTone: 'blue' as const,
      cardClass: 'kpi-card-blue',
      subText: `${todayPurchasesCount} فاتورة`,
      positive: true,
      up: true,
    },
    {
      id: 'sales' as const,
      label: 'مبيعات النهارده',
      value: salesComp.todayRevenue,
      icon: 'growth' as Icon3DName,
      iconTone: 'green' as const,
      cardClass: 'kpi-card-green',
      subText:
        salesComp.revenueChangePercent !== null
          ? `${salesComp.revenueDiff >= 0 ? '+' : ''}${formatNumber(salesComp.revenueChangePercent, 0)}%`
          : `${salesComp.todayCups} طلب`,
      positive: salesComp.revenueDiff >= 0,
      up: salesComp.revenueDiff >= 0,
    },
    {
      id: 'waste' as const,
      label: 'الهالك النهارده',
      value: wasteComp.todayWasteValue,
      icon: 'trash' as Icon3DName,
      iconTone: 'red' as const,
      cardClass: 'kpi-card-red',
      subText: `${wasteComp.todayCount} تسجيل`,
      positive: wasteComp.todayWasteValue === 0 || wasteComp.diffValue <= 0,
      up: wasteComp.diffValue > 0,
    },
  ];

  const quickActions: {
    label: string;
    icon: Icon3DName;
    onClick: () => void;
    toneClass?: string;
    iconTone?: 'gold' | 'green' | 'red';
  }[] = [
    {
      label: 'جرد جديد',
      icon: 'clipboard',
      onClick: () => onNavigate('stocktake'),
      toneClass: 'quick-tile-green',
      iconTone: 'green',
    },
    {
      label: 'تسجيل فاتورة منفذ',
      icon: 'invoice',
      onClick: () => onNavigate('outlet_invoices'),
    },
    {
      label: 'شراء من بره',
      icon: 'cart',
      onClick: () => onNavigate('movements', 'purchase'),
    },
    {
      label: 'صرف من المخزن',
      icon: 'transfer',
      onClick: () => onNavigate('movements', 'transfer'),
    },
    {
      label: 'تسجيل مبيعات',
      icon: 'sales',
      onClick: () => onNavigate('sales'),
    },
    {
      label: 'تسجيل هالك',
      icon: 'trash',
      onClick: onOpenWaste,
      toneClass: 'quick-tile-red',
      iconTone: 'red',
    },
  ];

  const shiftStripItems = [
    { label: 'جرد البداية', value: formatMoney(shiftStats.openingVal, currency), tone: 'text-[#F5EFE5]' },
    { label: 'الوارد', value: formatMoney(shiftStats.inboundVal, currency), tone: 'text-emerald-300' },
    { label: 'المنصرف', value: formatMoney(shiftStats.outboundVal, currency), tone: 'text-amber-300' },
    { label: 'المبيعات', value: formatMoney(shiftStats.salesVal, currency), tone: 'text-sky-300' },
    { label: 'الجرد الحالي', value: formatMoney(shiftStats.currentVal, currency), tone: 'text-[#F5C76A]' },
    {
      label: 'الفرق المتوقع',
      value: `${shiftStats.diffExpected > 0 ? '+' : ''}${formatMoney(shiftStats.diffExpected, currency)}`,
      tone:
        shiftStats.diffExpected < -0.5
          ? 'text-rose-300'
          : shiftStats.diffExpected > 0.5
            ? 'text-sky-300'
            : 'text-emerald-300',
    },
  ];

  return (
    <div className="space-y-4 md:space-y-5 min-w-0">
      {/* Compact Welcome Header */}
      <section className="relative overflow-hidden rounded-2xl border border-[#D6AD55]/24 bg-gradient-to-l from-[#1C120C] via-[#150E0A] to-[#0E0A07] px-4 py-3.5 md:px-6 md:py-4">
        <PineBranchCorner className="pointer-events-none absolute -top-2 right-0 opacity-45" />
        <div className="relative flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-display text-lg font-extrabold text-[#F5EFE5] md:text-2xl leading-tight">
              متابعة الكافية
            </h1>
            <p className="mt-0.5 text-xs text-[#CBBBA6]">
              شوف مخزونك وحركة النهارده ببساطة
            </p>
          </div>
          {metrics.lowStockItems.length > 0 ? (
            <button
              type="button"
              onClick={() => onNavigate('alerts_po')}
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/45 bg-rose-500/15 px-3 py-1.5 text-[11px] font-bold text-rose-200 active:scale-95"
            >
              <AlertTriangle className="h-3.5 w-3.5 text-rose-300" />
              {metrics.lowStockItems.length} أصناف قربت تخلص
            </button>
          ) : null}
        </div>
      </section>

      {/* Honest Empty State Onboarding */}
      {isEmpty ? (
        <section className="luxury-card rounded-2xl p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold text-[#F5C76A]">
                مفيش بيانات لحد دلوقتي
              </h2>
              <p className="text-xs leading-relaxed text-[#CBBBA6]">
                ابدأ ضيف أول خامة حقيقية عشان الأرقام تطلع مظبوطة، أو جرّب التطبيق ببيانات تجريبية الأول.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="btn-primary px-4 py-2 text-xs"
              >
                <Icon3D name="plus" size={16} tone="dark" />
                ضيف أول خامة
              </button>
              <button
                type="button"
                onClick={onLoadTrainingData}
                className="btn-secondary px-4 py-2 text-xs"
              >
                <Icon3D name="bulb" size={16} />
                جرّب بيانات تجريبية
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* 1. Top 4 KPIs ONLY (2×2 on mobile, 4 cols on desktop) */}
      <section className="grid grid-cols-2 gap-2.5 md:gap-3.5 lg:grid-cols-4 min-w-0">
        {kpiCards.map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={() => setKpiDetail(card.id)}
            className={`group min-w-0 kpi-glass ${card.cardClass} p-3.5 md:p-4 text-center flex flex-col items-center justify-between gap-1.5 active:scale-[0.98]`}
          >
            <Icon3D name={card.icon} size={30} tone={card.iconTone} />
            <p className="text-[11px] font-bold text-[#F5EFE5]/90 leading-tight">{card.label}</p>
            <p className="font-mono text-lg md:text-2xl font-bold text-white tabular-nums leading-tight truncate max-w-full">
              <KpiCount value={card.value} reducedMotion={reducedMotion} />{' '}
              <span className="font-sans text-[10px] font-medium text-[#E8DDD0]/80">{currency}</span>
            </p>
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-semibold tabular-nums ${
                card.positive ? 'text-emerald-300' : 'text-rose-200'
              }`}
            >
              {card.up ? (
                <TrendingUp className="h-3 w-3 shrink-0" />
              ) : (
                <TrendingDown className="h-3 w-3 shrink-0" />
              )}
              <span dir="ltr">{card.subText}</span>
            </span>
          </button>
        ))}
      </section>

      {/* 2. 6 Quick Action Squares */}
      <section className="luxury-card rounded-2xl p-3.5 md:p-4 min-w-0">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-sm font-bold text-[#F5C76A]">عايز تعمل إيه دلوقتي؟</h2>
          <span className="text-[10px] text-[#A2917D]">ضغطة واحدة</span>
        </div>
        <div className="grid grid-cols-3 gap-2 md:grid-cols-6 md:gap-2.5 min-w-0">
          {quickActions.map((qa) => (
            <button
              key={qa.label}
              type="button"
              onClick={qa.onClick}
              className={`group quick-tile min-h-[78px] md:min-h-[84px] min-w-0 px-2 py-2.5 flex flex-col items-center justify-center gap-1.5 active:scale-95 ${
                qa.toneClass || ''
              }`}
            >
              <Icon3D name={qa.icon} size={24} tone={qa.iconTone || 'gold'} />
              <span className="text-[11px] font-bold leading-tight text-[#F5EFE5] text-center">
                {qa.label}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* 3. Shift Status Strip */}
      <section className="luxury-card rounded-2xl p-4 min-w-0">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Icon3D name="shifts" size={22} />
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-[#F5EFE5]">حالة الشيفت</h2>
              <p className="truncate text-[10px] text-[#A2917D]">
                {metrics.activeShift
                  ? `${SHIFT_TYPE_LABEL[metrics.activeShift.type]} · مع ${metrics.activeShift.openingEmployee}`
                  : 'مفيش شيفت مفتوح دلوقتي'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('shifts')}
            className="btn-secondary px-3 py-1.5 text-[11px] shrink-0"
          >
            {metrics.activeShift ? 'قفل الشيفت' : 'افتح شيفت'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6 min-w-0">
          {shiftStripItems.map((st) => (
            <div
              key={st.label}
              className="min-w-0 rounded-xl border border-[#D6AD55]/16 bg-[#110C08] px-3 py-2.5 text-center"
            >
              <p className="text-[10px] font-semibold text-[#B8A692]">{st.label}</p>
              <p className={`mt-1 font-mono text-xs font-bold tabular-nums truncate ${st.tone}`}>
                {st.value}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Last 5 Operations (آخر التسجيلات) */}
      <section className="luxury-card rounded-2xl overflow-hidden min-w-0">
        <div className="flex items-center justify-between border-b border-[#D6AD55]/16 px-4 py-3">
          <div className="flex items-center gap-2">
            <Icon3D name="clock" size={20} />
            <h2 className="font-display text-sm font-bold text-[#F5EFE5]">آخر التسجيلات</h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('operations_log')}
            className="inline-flex items-center gap-1 rounded-lg border border-[#D6AD55]/25 bg-[#1B130E] px-2.5 py-1 text-[11px] font-semibold text-[#F5C76A] hover:border-[#F5C76A]/55"
          >
            عرض الكل
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
        </div>

        {recentMovements.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#A2917D]">مفيش تسجيلات لحد دلوقتي.</div>
        ) : (
          <>
            {/* Mobile Vertical Cards */}
            <div className="divide-y divide-[#D6AD55]/10 sm:hidden">
              {recentMovements.map((m) => {
                const meta = MOVEMENT_TYPE_META[m.type];
                return (
                  <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-[#F5EFE5]">{m.itemName}</p>
                      <div className="mt-1 flex items-center gap-2">
                        <span
                          className={`inline-block rounded-md border border-current/25 bg-current/10 px-1.5 py-0.5 text-[10px] font-semibold ${meta.textClass}`}
                        >
                          {getEgyptianMovementLabel(m.type)}
                        </span>
                        <span className="font-mono text-[10px] text-[#9E8D79]">
                          {new Date(m.createdAt).toLocaleTimeString('ar-EG', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>
                    <p className="shrink-0 font-mono text-xs font-bold text-[#F5C76A] tabular-nums">
                      {formatQty(m.inputQuantity, m.inputUnit, false)}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Desktop Clean Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-[#0E0A07] text-[11px] text-[#BBA994]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">العملية</th>
                    <th className="px-4 py-2.5 font-medium">الصنف</th>
                    <th className="px-4 py-2.5 font-medium">الكمية</th>
                    <th className="px-4 py-2.5 font-medium">الوقت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D6AD55]/10">
                  {recentMovements.map((m) => {
                    const meta = MOVEMENT_TYPE_META[m.type];
                    return (
                      <tr key={m.id} className="hover:bg-[#24160F]/60 transition-colors">
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-block rounded-md border border-current/25 bg-current/10 px-2 py-0.5 text-[10px] font-semibold ${meta.textClass}`}
                          >
                            {getEgyptianMovementLabel(m.type)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-[#F5EFE5] truncate max-w-[180px]">
                          {m.itemName}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs text-[#F5C76A] tabular-nums whitespace-nowrap">
                          {formatQty(m.inputQuantity, m.inputUnit, false)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-[#A2917D] tabular-nums whitespace-nowrap">
                          {new Date(m.createdAt).toLocaleTimeString('ar-EG', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* 5. Today vs Yesterday Comparison + 6. One Helpful Tip */}
      <section className="grid gap-4 lg:grid-cols-12 min-w-0">
        <div className="luxury-card rounded-2xl p-4 md:p-5 lg:col-span-8 min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Icon3D name="chart" size={22} />
              <h2 className="font-display text-sm font-bold text-[#F5EFE5]">مقارنة النهارده بأمس</h2>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#BBA994]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#F5C76A]" />
                النهارده
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#7D766F]" />
                أمس
              </span>
            </div>
          </div>

          <div className="h-48 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonData} margin={{ top: 8, right: 6, left: -14, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(214,173,85,0.12)" vertical={false} />
                <XAxis dataKey="name" stroke="#BBA994" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#8F7E6C" fontSize={10} tickLine={false} axisLine={false} />
                <Tooltip
                  cursor={{ fill: 'rgba(214,173,85,0.08)' }}
                  contentStyle={{
                    backgroundColor: '#120C08',
                    borderColor: 'rgba(214,173,85,0.45)',
                    borderRadius: '10px',
                    color: '#F5EFE5',
                    fontSize: '12px',
                    direction: 'rtl',
                  }}
                  formatter={(v: unknown) => formatMoney(Number(v) || 0, currency)}
                />
                <Bar dataKey="النهارده" fill="#F5C76A" radius={[5, 5, 0, 0]} maxBarSize={26} />
                <Bar dataKey="أمس" fill="#7D766F" radius={[5, 5, 0, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* One Helpful Tip Card */}
        <div className="insight-gold-card rounded-2xl p-5 lg:col-span-4 flex flex-col justify-between gap-3 min-w-0">
          <div className="flex items-center gap-2">
            <Icon3D name="bulb" size={26} />
            <h2 className="font-display text-base font-bold text-[#F5C76A]">نصيحة ليك</h2>
          </div>

          <div className="space-y-1.5">
            {topInsight ? (
              <p className="text-xs font-bold text-[#F5EFE5] leading-snug">{topInsight.title}</p>
            ) : null}
            <p className="text-xs leading-relaxed text-[#E6D7C2]">
              {topInsight
                ? topInsight.message
                : 'سجّل مبيعاتك والهالك أول بأول عشان أقولك إزاي توفر وتقلل العجز.'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {topInsight?.actionSection && topInsight.actionLabel ? (
              <button
                type="button"
                onClick={() => onNavigate(topInsight.actionSection!)}
                className="btn-primary flex-1 py-2 text-xs"
              >
                {topInsight.actionLabel}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setInsightModalOpen(true)}
                className="btn-primary flex-1 py-2 text-xs"
              >
                شوف التفاصيل
              </button>
            )}
            {insights.length > 1 ? (
              <button
                type="button"
                onClick={() => setInsightModalOpen(true)}
                className="btn-secondary px-3 py-2 text-xs shrink-0"
              >
                +{insights.length - 1}
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {/* KPI Click-to-Inspect Modal */}
      <Modal
        open={Boolean(kpiDetail)}
        onClose={() => setKpiDetail(null)}
        title={
          kpiDetail === 'cafe'
            ? 'تفاصيل مخزون الكافية'
            : kpiDetail === 'purchases'
              ? 'تفاصيل مشتريات النهارده'
              : kpiDetail === 'sales'
                ? 'تفاصيل مبيعات النهارده'
                : 'تفاصيل الهالك النهارده'
        }
      >
        {kpiDetail === 'cafe' ? (
          <div className="space-y-3 text-xs">
            <p className="text-[#CBBBA6]">
              قيمة مخزون الكافية:{' '}
              <strong className="font-mono text-[#F5C76A]">{formatMoney(cafeStockValue, currency)}</strong>
              {' · '}كل المخازن:{' '}
              <strong className="font-mono text-[#F5EFE5]">
                {formatMoney(metrics.totalInventoryValue, currency)}
              </strong>
            </p>
            <div className="grid grid-cols-2 gap-2">
              {metrics.valueByWarehouse.map((w) => (
                <div key={w.name} className="rounded-xl border border-[#D6AD55]/20 bg-[#140E0A] p-3">
                  <p className="text-[#A2917D]">{w.name}</p>
                  <p className="mt-1 font-mono text-sm font-bold text-[#F5EFE5] tabular-nums">
                    {formatMoney(w.value, currency)}
                  </p>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setKpiDetail(null);
                onNavigate('inventory', 'cafe');
              }}
              className="btn-primary w-full py-2.5 text-xs"
            >
              افتح مخزن الكافية
            </button>
          </div>
        ) : null}

        {kpiDetail === 'purchases' ? (
          <div className="space-y-3 text-xs">
            <p className="text-[#CBBBA6]">
              مشتريات النهارده:{' '}
              <strong className="font-mono text-sky-300">
                {formatMoney(todayPurchasesValue, currency)}
              </strong>{' '}
              ({todayPurchasesCount} فاتورة) · إجمالي السجل:{' '}
              <strong className="font-mono text-[#F5EFE5]">
                {formatMoney(metrics.totalPurchases, currency)}
              </strong>
            </p>
            <button
              type="button"
              onClick={() => {
                setKpiDetail(null);
                onNavigate('movements', 'purchase');
              }}
              className="btn-primary w-full py-2.5 text-xs"
            >
              سجّل شراء من بره
            </button>
          </div>
        ) : null}

        {kpiDetail === 'sales' ? (
          <div className="space-y-3 text-xs">
            <p className="text-[#CBBBA6]">
              مبيعات النهارده:{' '}
              <strong className="font-mono text-emerald-300">
                {formatMoney(salesComp.todayRevenue, currency)}
              </strong>{' '}
              ({salesComp.todayCups} طلب) · أمس:{' '}
              <strong className="font-mono text-[#F5EFE5]">
                {formatMoney(salesComp.yesterdayRevenue, currency)}
              </strong>
            </p>
            <button
              type="button"
              onClick={() => {
                setKpiDetail(null);
                onNavigate('sales');
              }}
              className="btn-primary w-full py-2.5 text-xs"
            >
              افتح المبيعات
            </button>
          </div>
        ) : null}

        {kpiDetail === 'waste' ? (
          <div className="space-y-3 text-xs">
            <p className="text-[#CBBBA6]">
              الهالك النهارده:{' '}
              <strong className="font-mono text-rose-300">
                {formatMoney(wasteComp.todayWasteValue, currency)}
              </strong>{' '}
              · أمس:{' '}
              <strong className="font-mono text-[#F5EFE5]">
                {formatMoney(wasteComp.yesterdayWasteValue, currency)}
              </strong>
            </p>
            <button
              type="button"
              onClick={() => {
                setKpiDetail(null);
                onOpenWaste();
              }}
              className="btn-danger w-full py-2.5 text-xs"
            >
              سجّل هالك جديد
            </button>
          </div>
        ) : null}
      </Modal>

      {/* Insights List Modal */}
      <Modal
        open={insightModalOpen}
        onClose={() => setInsightModalOpen(false)}
        title="نصايح وملاحظات النهارده"
        subtitle="مبنية على شغلك الفعلي في الكافية"
      >
        {insights.length === 0 ? (
          <div className="flex items-center gap-3 text-xs text-[#CBBBA6]">
            <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
            كل حاجة ماشية تمام دلوقتي. أول ما تسجل مبيعات وجرد هتظهر لك نصايح هنا.
          </div>
        ) : (
          <div className="space-y-2.5">
            {insights.map((ins) => (
              <div
                key={ins.id}
                className="rounded-xl border border-[#D6AD55]/25 bg-[#160F0B] p-3.5 space-y-1.5"
              >
                <p className="text-xs font-bold text-[#F5C76A]">{ins.title}</p>
                <p className="text-xs leading-relaxed text-[#E6DCCD]">{ins.message}</p>
                {ins.actionSection && ins.actionLabel ? (
                  <button
                    type="button"
                    onClick={() => {
                      setInsightModalOpen(false);
                      onNavigate(ins.actionSection!);
                    }}
                    className="btn-secondary px-3 py-1.5 text-[11px]"
                  >
                    {ins.actionLabel}
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
