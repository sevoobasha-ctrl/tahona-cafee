import React, { useMemo, useRef, useState } from 'react';
import { Icon3D } from './Icon3D';
import { FileDown, FileSpreadsheet, Printer } from 'lucide-react';
import {
  CATEGORY_LABEL_MAP,
  MOVEMENT_TYPE_META,
  REPORT_DEFINITIONS,
  SHIFT_TYPE_LABEL,
  UNIT_SHORT_MAP,
  VARIANCE_STATUS_META,
  WAREHOUSE_MAP,
  WAREHOUSES,
} from '../core/constants';
import { computeDailySalesComparison, computeDailyWasteComparison } from '../core/insightsEngine';
import { getTotalItemBalance, isWithinPeriod } from '../core/inventoryEngine';
import type { AppState, ReportKey, ReportPeriod, WarehouseId } from '../core/types';
import { formatDateTime, formatMoney, formatNumber, formatQty } from '../core/units';
import { exportReportToExcel } from '../services/excelService';
import { exportElementToPdf } from '../services/pdfService';

interface ReportsViewProps {
  state: AppState;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

const PERIOD_OPTIONS: { key: ReportPeriod; label: string }[] = [
  { key: 'daily', label: 'يومي' },
  { key: 'weekly', label: 'أسبوعي' },
  { key: 'monthly', label: 'شهري' },
  { key: 'all', label: 'الكل' },
];

export function ReportsView({ state, onSuccess, onError }: ReportsViewProps) {
  const [reportKey, setReportKey] = useState<ReportKey>('stocktake');
  const [period, setPeriod] = useState<ReportPeriod>('all');
  const [warehouseFilter, setWarehouseFilter] = useState<WarehouseId | 'all'>('all');
  const [exportingPdf, setExportingPdf] = useState(false);

  const printableRef = useRef<HTMLDivElement>(null);
  const currency = state.settings.currency;
  const activeDef = REPORT_DEFINITIONS.find((r) => r.key === reportKey)!;

  const reportData = useMemo((): { headers: string[]; rows: (string | number)[][]; summary: string } => {
    const matchWh = (from?: WarehouseId, to?: WarehouseId) =>
      warehouseFilter === 'all' || from === warehouseFilter || to === warehouseFilter;

    if (reportKey === 'stocktake') {
      const headers = ['الصنف', 'التصنيف', 'الوحدة', 'الرئيسي', 'الكافيه', 'البار', 'المطبخ', 'الإجمالي', `القيمة (${currency})`];
      const rows = state.items.map((it) => {
        const total = getTotalItemBalance(it);
        return [
          it.name,
          CATEGORY_LABEL_MAP[it.category],
          UNIT_SHORT_MAP[it.unit],
          it.balances.main || 0,
          it.balances.cafe || 0,
          it.balances.bar || 0,
          it.balances.kitchen || 0,
          total,
          Number((total * it.avgCost).toFixed(2)),
        ];
      });
      const totalVal = state.items.reduce((acc, it) => acc + getTotalItemBalance(it) * it.avgCost, 0);
      return {
        headers,
        rows,
        summary: `عدد الأصناف: ${rows.length} · إجمالي قيمة المخزون: ${formatMoney(totalVal, currency)}`,
      };
    }

    if (reportKey === 'movements') {
      const filtered = state.movements.filter(
        (m) => isWithinPeriod(m.createdAt, period) && matchWh(m.fromWarehouse, m.toWarehouse)
      );
      const headers = ['التاريخ', 'نوع الحركة', 'الصنف', 'الكمية', 'المخزن/المسار', `القيمة (${currency})`, 'المسؤول', 'السبب'];
      const rows = filtered.map((m) => [
        formatDateTime(m.createdAt),
        MOVEMENT_TYPE_META[m.type].label,
        m.itemName,
        formatQty(m.inputQuantity, m.inputUnit),
        m.type === 'transfer' && m.fromWarehouse && m.toWarehouse
          ? `${WAREHOUSE_MAP[m.fromWarehouse].shortName} إلى ${WAREHOUSE_MAP[m.toWarehouse].shortName}`
          : m.toWarehouse
            ? WAREHOUSE_MAP[m.toWarehouse].name
            : m.fromWarehouse
              ? WAREHOUSE_MAP[m.fromWarehouse].name
              : '—',
        Number(m.totalValue.toFixed(2)),
        m.employee,
        m.reason || m.supplier || '—',
      ]);
      return { headers, rows, summary: `إجمالي الحركات المعروضة: ${rows.length}` };
    }

    if (reportKey === 'in_out') {
      const headers = ['الصنف', 'الوحدة', 'مشتريات خارجية', 'وارد منفذ', 'تحويل وارد', 'تحويل/صرف صادر', 'استهلاك وصفات', 'هالك'];
      const rows = state.items.map((it) => {
        let purchases = 0;
        let outletIn = 0;
        let transferIn = 0;
        let outbound = 0;
        let consumed = 0;
        let waste = 0;
        for (const m of state.movements) {
          if (m.itemId !== it.id) continue;
          if (!isWithinPeriod(m.createdAt, period)) continue;
          if (warehouseFilter !== 'all' && m.fromWarehouse !== warehouseFilter && m.toWarehouse !== warehouseFilter) continue;

          if (m.type === 'purchase' && (warehouseFilter === 'all' || m.toWarehouse === warehouseFilter)) {
            purchases += m.quantity;
          } else if (m.type === 'outlet_invoice' && (warehouseFilter === 'all' || m.toWarehouse === warehouseFilter)) {
            outletIn += m.quantity;
          } else if (m.type === 'transfer') {
            if (warehouseFilter !== 'all' && m.toWarehouse === warehouseFilter) transferIn += m.quantity;
            if (warehouseFilter !== 'all' && m.fromWarehouse === warehouseFilter) outbound += m.quantity;
          } else if (m.type === 'issue' || m.type === 'return_out') {
            if (warehouseFilter === 'all' || m.fromWarehouse === warehouseFilter) outbound += m.quantity;
          } else if (m.type === 'consumption') {
            if (warehouseFilter === 'all' || m.fromWarehouse === warehouseFilter) consumed += m.quantity;
          } else if (m.type === 'waste') {
            if (warehouseFilter === 'all' || m.fromWarehouse === warehouseFilter) waste += m.quantity;
          }
        }
        return [
          it.name,
          UNIT_SHORT_MAP[it.unit],
          Number(purchases.toFixed(3)),
          Number(outletIn.toFixed(3)),
          Number(transferIn.toFixed(3)),
          Number(outbound.toFixed(3)),
          Number(consumed.toFixed(3)),
          Number(waste.toFixed(3)),
        ];
      });
      return {
        headers,
        rows,
        summary: `ملخص الوارد والمنصرف لـ ${rows.length} صنف`,
      };
    }

    if (reportKey === 'sales_daily') {
      const comp = computeDailySalesComparison(state);
      const headers = ['النوع', 'الصنف / البند', 'اليوم', 'الأمس', 'الفرق', 'نسبة التغير %'];
      const rows: (string | number)[][] = [
        [
          'مبيعات',
          `إجمالي الإيراد (${currency})`,
          comp.todayRevenue,
          comp.yesterdayRevenue,
          comp.revenueDiff,
          comp.revenueChangePercent !== null ? `${comp.revenueChangePercent}%` : '—',
        ],
        [
          'طلبات',
          'عدد الوحدات المباعة',
          comp.todayCups,
          comp.yesterdayCups,
          comp.todayCups - comp.yesterdayCups,
          comp.yesterdayCups > 0
            ? `${Number((((comp.todayCups - comp.yesterdayCups) / comp.yesterdayCups) * 100).toFixed(1))}%`
            : '—',
        ],
      ];
      for (const p of comp.topProductsToday) {
        rows.push([
          'أعلى مبيعًا اليوم',
          p.productName,
          `${p.quantity} (${formatMoney(p.revenue, currency)})`,
          '—',
          '—',
          '—',
        ]);
      }
      for (const c of comp.consumptionComparison) {
        rows.push([
          'مقارنة استهلاك',
          `${c.itemName} (${UNIT_SHORT_MAP[c.unit]})`,
          c.todayQty,
          c.yesterdayQty,
          c.diffQty,
          c.changePercent !== null ? `${c.changePercent}%` : '—',
        ]);
      }
      return {
        headers,
        rows,
        summary: `مبيعات اليوم: ${formatMoney(comp.todayRevenue, currency)} · الأمس: ${formatMoney(comp.yesterdayRevenue, currency)} · الفرق: ${formatMoney(comp.revenueDiff, currency)}`,
      };
    }

    if (reportKey === 'consumption') {
      const filtered = state.movements.filter(
        (m) =>
          m.type === 'consumption' &&
          isWithinPeriod(m.createdAt, period) &&
          matchWh(m.fromWarehouse, m.toWarehouse)
      );
      const agg = new Map<string, { name: string; unit: string; qty: number; cost: number }>();
      for (const m of filtered) {
        const prev = agg.get(m.itemId) || {
          name: m.itemName,
          unit: UNIT_SHORT_MAP[m.inputUnit],
          qty: 0,
          cost: 0,
        };
        prev.qty += m.quantity;
        prev.cost += m.totalValue;
        agg.set(m.itemId, prev);
      }
      const headers = ['الخامة', 'الوحدة', 'إجمالي الكمية المستهلكة', `التكلفة الإجمالية (${currency})`];
      const rows = Array.from(agg.values()).map((a) => [
        a.name,
        a.unit,
        formatNumber(a.qty, 3),
        Number(a.cost.toFixed(2)),
      ]);
      const sumCost = Array.from(agg.values()).reduce((s, a) => s + a.cost, 0);
      return {
        headers,
        rows,
        summary: `عدد الخامات المستهلكة: ${rows.length} · إجمالي التكلفة: ${formatMoney(sumCost, currency)}`,
      };
    }

    if (reportKey === 'variance') {
      const sessions = state.stocktakes.filter(
        (stk) =>
          isWithinPeriod(stk.createdAt, period) &&
          (warehouseFilter === 'all' || stk.warehouseId === warehouseFilter || stk.warehouseId === 'all')
      );
      const headers = ['تاريخ الجرد', 'الصنف', 'المخزن', 'الهالك', 'المتوقع', 'الفعلي', 'الفرق', 'النسبة %', `القيمة المالية (${currency})`, 'الحالة', 'الملاحظة'];
      const rows: (string | number)[][] = [];
      let totalShort = 0;
      let totalSurp = 0;
      for (const stk of sessions) {
        for (const l of stk.lines) {
          if (warehouseFilter !== 'all' && l.warehouseId !== warehouseFilter) continue;
          if (l.varianceValue < 0) totalShort += Math.abs(l.varianceValue);
          if (l.varianceValue > 0) totalSurp += l.varianceValue;
          rows.push([
            formatDateTime(stk.createdAt),
            l.itemName,
            WAREHOUSE_MAP[l.warehouseId].shortName,
            l.waste || 0,
            l.expectedBalance,
            l.actualBalance ?? 0,
            l.variance,
            l.variancePercent,
            l.varianceValue,
            VARIANCE_STATUS_META[l.status].label,
            l.note || '—',
          ]);
        }
      }
      return {
        headers,
        rows,
        summary: `العجز: ${formatMoney(totalShort, currency)} · الزيادة: ${formatMoney(totalSurp, currency)}`,
      };
    }

    if (reportKey === 'purchases') {
      const filtered = state.movements.filter(
        (m) =>
          m.type === 'purchase' &&
          isWithinPeriod(m.createdAt, period) &&
          matchWh(m.fromWarehouse, m.toWarehouse)
      );
      const headers = ['التاريخ', 'الصنف', 'الكمية', 'المخزن المستلم', 'المورد', `إجمالي التكلفة (${currency})`, 'المسؤول'];
      const rows = filtered.map((m) => [
        formatDateTime(m.createdAt),
        m.itemName,
        formatQty(m.inputQuantity, m.inputUnit),
        m.toWarehouse ? WAREHOUSE_MAP[m.toWarehouse].name : '—',
        m.supplier || '—',
        Number(m.totalValue.toFixed(2)),
        m.employee,
      ]);
      const sum = filtered.reduce((s, m) => s + m.totalValue, 0);
      return {
        headers,
        rows,
        summary: `عدد عمليات الشراء: ${rows.length} · الإجمالي: ${formatMoney(sum, currency)}`,
      };
    }

    if (reportKey === 'waste') {
      const filtered = state.movements.filter(
        (m) =>
          m.type === 'waste' &&
          isWithinPeriod(m.createdAt, period) &&
          matchWh(m.fromWarehouse, m.toWarehouse)
      );
      const wasteComp = computeDailyWasteComparison(state);
      const headers = ['التاريخ', 'الصنف', 'الكمية', 'المخزن', `قيمة الهالك (${currency})`, 'السبب', 'المسؤول'];
      const rows = filtered.map((m) => [
        formatDateTime(m.createdAt),
        m.itemName,
        formatQty(m.inputQuantity, m.inputUnit),
        m.fromWarehouse ? WAREHOUSE_MAP[m.fromWarehouse].name : '—',
        Number(m.totalValue.toFixed(2)),
        m.reason || '—',
        m.employee,
      ]);
      const sum = filtered.reduce((s, m) => s + m.totalValue, 0);
      return {
        headers,
        rows,
        summary: `الإجمالي: ${formatMoney(sum, currency)} · اليوم: ${formatMoney(wasteComp.todayWasteValue, currency)} (مقابل ${formatMoney(wasteComp.yesterdayWasteValue, currency)} بالأمس)`,
      };
    }

    // shifts report
    const filteredShifts = state.shifts.filter((sh) => isWithinPeriod(sh.openedAt, period));
    const headers = ['نوع الشيفت', 'الحالة', 'تاريخ الفتح', 'تاريخ الإغلاق', 'مسؤول الاستلام', 'مسؤول التسليم', `صافي الفروقات (${currency})`, 'فروقات الاستلام', 'ملاحظات'];
    const rows = filteredShifts.map((sh) => [
      SHIFT_TYPE_LABEL[sh.type],
      sh.status === 'open' ? 'مفتوح' : 'مغلق',
      formatDateTime(sh.openedAt),
      sh.closedAt ? formatDateTime(sh.closedAt) : '—',
      sh.openingEmployee,
      sh.closingEmployee || '—',
      sh.status === 'closed' ? Number((sh.netVarianceValue || 0).toFixed(2)) : '—',
      sh.handoverDiscrepancies?.length || 0,
      sh.varianceReasons || sh.closingNotes || sh.openingNotes || '—',
    ]);
    return { headers, rows, summary: `إجمالي الشيفتات: ${rows.length}` };
  }, [state, reportKey, period, warehouseFilter, currency]);

  const handleExportExcel = () => {
    try {
      exportReportToExcel(
        activeDef.label,
        reportData.headers,
        reportData.rows,
        `cafe-report-${reportKey}-${period}`
      );
      onSuccess(`تم تصدير "${activeDef.label}" بصيغة Excel بنجاح.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر تصدير ملف Excel.');
    }
  };

  const handleExportPdf = async () => {
    if (!printableRef.current) return;
    setExportingPdf(true);
    try {
      await exportElementToPdf(printableRef.current, `cafe-report-${reportKey}-${period}`);
      onSuccess(`تم تصدير "${activeDef.label}" بصيغة PDF بنجاح.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذر تصدير PDF، يمكنك استخدام زر الطباعة كبديل.');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6 animate-soft-reveal">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between no-print">
        <div>
          <h1 className="font-display text-xl md:text-2xl font-extrabold text-[#F5EFE5] flex items-center gap-2.5"><Icon3D name="chart" size={28} /><span>التقارير</span></h1>
          <p className="mt-1 text-sm text-[#B4A28E]">
            تقارير يومية وأسبوعية وشهرية قابلة للتصدير بصيغة Excel وPDF باللغة العربية.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4" />
            تصدير Excel
          </button>
          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 px-4 py-2 text-xs font-semibold text-[#0B0B0B] hover:brightness-110 disabled:opacity-50 whitespace-nowrap"
          >
            <FileDown className="h-4 w-4" />
            {exportingPdf ? 'جارٍ التجهيز...' : 'تصدير PDF'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6AD55]/30 bg-[#1D1814] px-3 py-2 text-xs font-medium text-[#E8DCCD] hover:bg-[#282019] whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            طباعة
          </button>
        </div>
      </div>

      {/* Report Selector Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#D6AD55]/22 bg-[#0E0A07] p-1.5 no-print">
        {REPORT_DEFINITIONS.map((r) => (
          <button
            key={r.key}
            type="button"
            onClick={() => setReportKey(r.key)}
            className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              reportKey === r.key
                ? 'bg-[#282019] text-[#F5C76A] border border-[#C9A255]/35'
                : 'text-[#CBBBA6] hover:text-[#F5EFE5]'
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {/* Period & Warehouse Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-1 rounded-lg border border-[#D6AD55]/22 bg-[#16100C]/90 p-1">
          {PERIOD_OPTIONS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setPeriod(p.key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                period === p.key ? 'bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] shadow-[0_6px_16px_-8px_rgba(214,173,85,0.65)] transition-all hover:-translate-y-0.5 active:scale-95 text-[#0B0B0B]' : 'text-[#CBBBA6] hover:text-[#F5EFE5]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <select
          value={warehouseFilter}
          onChange={(e) => setWarehouseFilter(e.target.value as WarehouseId | 'all')}
          aria-label="تصفية التقرير حسب المخزن"
          className="rounded-lg border border-[#D6AD55]/26 bg-[#16100C]/90 px-3 py-2 text-xs text-[#F5EFE5]"
        >
          <option value="all">جميع المخازن</option>
          {WAREHOUSES.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </div>

      {/* On-screen preview */}
      <section className="overflow-hidden rounded-xl border border-[#D6AD55]/22 bg-[#16100C]/90 print-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6AD55]/16 px-5 py-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#F5EFE5]">{activeDef.label}</h2>
            <p className="text-xs text-[#A2917D]">{activeDef.description}</p>
          </div>
          <p className="font-sans text-xs text-[#F5C76A] tabular-nums">{reportData.summary}</p>
        </div>

        {reportData.rows.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#B4A28E]">
            لا توجد بيانات ضمن الفترة والمخزن المحددين.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-[#D6AD55]/16 bg-[#0E0A07] text-[#A2917D]">
                <tr>
                  {reportData.headers.map((h) => (
                    <th key={h} className="px-3.5 py-3 font-medium whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6AD55]/10">
                {reportData.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-[#24160F]/70">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`px-3.5 py-2.5 whitespace-nowrap ${
                          typeof cell === 'number'
                            ? 'font-mono text-[#F5C76A] tabular-nums'
                            : 'text-[#E8DCCD]'
                        }`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Dedicated clean light-theme hex-styled container strictly for Arabic PDF capture */}
      <div className="fixed -left-[99999px] top-0 pointer-events-none" aria-hidden="true">
        <div
          ref={printableRef}
          dir="rtl"
          style={{
            width: '1120px',
            padding: '28px',
            backgroundColor: '#FFFFFF',
            color: '#11100E',
            fontFamily: '"Cairo", "IBM Plex Sans Arabic", sans-serif',
          }}
        >
          <div
            style={{
              borderBottom: '2px solid #C9A255',
              paddingBottom: '12px',
              marginBottom: '16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <h1 style={{ fontSize: '20px', fontWeight: 700, margin: 0, color: '#11100E' }}>
                {state.settings.cafeName} — {activeDef.label}
              </h1>
              <p style={{ fontSize: '12px', color: '#5A4D41', margin: '4px 0 0' }}>
                {reportData.summary}
              </p>
            </div>
            <div style={{ textAlign: 'left', fontSize: '11px', color: '#5A4D41' }}>
              <div>الفترة: {PERIOD_OPTIONS.find((p) => p.key === period)?.label}</div>
              <div>تاريخ الإصدار: {formatDateTime(new Date().toISOString())}</div>
            </div>
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}>
            <thead>
              <tr style={{ backgroundColor: '#231B16', color: '#F5F1EA' }}>
                {reportData.headers.map((h) => (
                  <th
                    key={h}
                    style={{
                      padding: '8px 10px',
                      textAlign: 'right',
                      border: '1px solid #3D2F25',
                      fontWeight: 600,
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {reportData.rows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  style={{ backgroundColor: rIdx % 2 === 0 ? '#FFFFFF' : '#FAF7F2' }}
                >
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      style={{
                        padding: '7px 10px',
                        border: '1px solid #E4DDD2',
                        color: '#11100E',
                      }}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
