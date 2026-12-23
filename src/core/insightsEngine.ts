import { getTotalItemBalance, QTY_EPSILON } from './inventoryEngine';
import type { AppState, DailyInsight, UnitCode } from './types';
import { formatMoney, formatQty, roundMoney, roundQty } from './units';

function isSameCalendarDay(iso: string, refDate: Date): boolean {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === refDate.getFullYear() &&
    d.getMonth() === refDate.getMonth() &&
    d.getDate() === refDate.getDate()
  );
}

export interface DailySalesComparison {
  todayRevenue: number;
  yesterdayRevenue: number;
  revenueDiff: number;
  revenueChangePercent: number | null;
  todayOrders: number;
  yesterdayOrders: number;
  todayCups: number;
  yesterdayCups: number;
  topProductsToday: { productName: string; quantity: number; revenue: number }[];
  consumptionComparison: {
    itemId: string;
    itemName: string;
    unit: UnitCode;
    todayQty: number;
    yesterdayQty: number;
    diffQty: number;
    changePercent: number | null;
  }[];
}

export interface DailyWasteComparison {
  todayWasteValue: number;
  yesterdayWasteValue: number;
  diffValue: number;
  changePercent: number | null;
  todayCount: number;
  yesterdayCount: number;
}

export function computeDailySalesComparison(
  state: AppState,
  nowDate = new Date()
): DailySalesComparison {
  const yesterday = new Date(nowDate.getTime() - 24 * 60 * 60 * 1000);

  let todayRevenue = 0;
  let yesterdayRevenue = 0;
  let todayOrders = 0;
  let yesterdayOrders = 0;
  let todayCups = 0;
  let yesterdayCups = 0;

  const productMap = new Map<string, { productName: string; quantity: number; revenue: number }>();

  for (const s of state.sales) {
    if (isSameCalendarDay(s.createdAt, nowDate)) {
      todayRevenue += s.totalRevenue;
      todayOrders += 1;
      todayCups += s.quantitySold;
      const existing = productMap.get(s.productId) || {
        productName: s.productName,
        quantity: 0,
        revenue: 0,
      };
      existing.quantity = roundQty(existing.quantity + s.quantitySold);
      existing.revenue = roundMoney(existing.revenue + s.totalRevenue);
      productMap.set(s.productId, existing);
    } else if (isSameCalendarDay(s.createdAt, yesterday)) {
      yesterdayRevenue += s.totalRevenue;
      yesterdayOrders += 1;
      yesterdayCups += s.quantitySold;
    }
  }

  todayRevenue = roundMoney(todayRevenue);
  yesterdayRevenue = roundMoney(yesterdayRevenue);
  const revenueDiff = roundMoney(todayRevenue - yesterdayRevenue);
  const revenueChangePercent =
    yesterdayRevenue > 0
      ? roundMoney((revenueDiff / yesterdayRevenue) * 100)
      : todayRevenue > 0
        ? 100
        : null;

  const consMap = new Map<
    string,
    { itemId: string; itemName: string; unit: UnitCode; todayQty: number; yesterdayQty: number }
  >();

  for (const m of state.movements) {
    if (m.type !== 'consumption') continue;
    const isToday = isSameCalendarDay(m.createdAt, nowDate);
    const isYesterday = isSameCalendarDay(m.createdAt, yesterday);
    if (!isToday && !isYesterday) continue;

    const item = state.items.find((it) => it.id === m.itemId);
    const rec = consMap.get(m.itemId) || {
      itemId: m.itemId,
      itemName: m.itemName,
      unit: item?.unit || m.inputUnit,
      todayQty: 0,
      yesterdayQty: 0,
    };
    if (isToday) rec.todayQty = roundQty(rec.todayQty + m.quantity);
    if (isYesterday) rec.yesterdayQty = roundQty(rec.yesterdayQty + m.quantity);
    consMap.set(m.itemId, rec);
  }

  const consumptionComparison = Array.from(consMap.values())
    .map((c) => {
      const diffQty = roundQty(c.todayQty - c.yesterdayQty);
      const changePercent =
        c.yesterdayQty > 0
          ? roundMoney((diffQty / c.yesterdayQty) * 100)
          : c.todayQty > 0
            ? 100
            : null;
      return { ...c, diffQty, changePercent };
    })
    .sort((a, b) => b.todayQty - a.todayQty);

  return {
    todayRevenue,
    yesterdayRevenue,
    revenueDiff,
    revenueChangePercent,
    todayOrders,
    yesterdayOrders,
    todayCups,
    yesterdayCups,
    topProductsToday: Array.from(productMap.values())
      .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue)
      .slice(0, 6),
    consumptionComparison,
  };
}

export function computeDailyWasteComparison(
  state: AppState,
  nowDate = new Date()
): DailyWasteComparison {
  const yesterday = new Date(nowDate.getTime() - 24 * 60 * 60 * 1000);
  let todayWasteValue = 0;
  let yesterdayWasteValue = 0;
  let todayCount = 0;
  let yesterdayCount = 0;

  for (const m of state.movements) {
    if (m.type !== 'waste') continue;
    if (isSameCalendarDay(m.createdAt, nowDate)) {
      todayWasteValue += m.totalValue;
      todayCount += 1;
    } else if (isSameCalendarDay(m.createdAt, yesterday)) {
      yesterdayWasteValue += m.totalValue;
      yesterdayCount += 1;
    }
  }

  todayWasteValue = roundMoney(todayWasteValue);
  yesterdayWasteValue = roundMoney(yesterdayWasteValue);
  const diffValue = roundMoney(todayWasteValue - yesterdayWasteValue);
  const changePercent =
    yesterdayWasteValue > 0
      ? roundMoney((diffValue / yesterdayWasteValue) * 100)
      : todayWasteValue > 0
        ? 100
        : null;

  return {
    todayWasteValue,
    yesterdayWasteValue,
    diffValue,
    changePercent,
    todayCount,
    yesterdayCount,
  };
}

/**
 * Generates strictly data-driven daily insights based solely on real recorded data.
 */
export function generateDailyInsights(
  state: AppState,
  nowDate = new Date()
): DailyInsight[] {
  const insights: DailyInsight[] = [];
  const currency = state.settings.currency;
  const salesComp = computeDailySalesComparison(state, nowDate);
  const wasteComp = computeDailyWasteComparison(state, nowDate);

  // 1. Critical / Low Stock alerts
  const lowItems = state.items.filter(
    (it) => it.minStock > 0 && getTotalItemBalance(it) <= it.minStock + QTY_EPSILON
  );
  if (lowItems.length > 0) {
    const critical = lowItems.find((it) => getTotalItemBalance(it) <= QTY_EPSILON) || lowItems[0];
    const bal = getTotalItemBalance(critical);
    insights.push({
      id: `ins_low_${critical.id}`,
      kind: 'alert',
      title: bal <= QTY_EPSILON ? `نفاد كامل: ${critical.name}` : `اقتراب نفاد: ${critical.name}`,
      message:
        lowItems.length > 1
          ? `وصل "${critical.name}" إلى ${formatQty(bal, critical.unit)} (وهناك ${lowItems.length - 1} أصناف أخرى تحت الحد الأدنى). أنشئ مسودة أمر شراء للمورد الآن.`
          : `الرصيد الحالي ${formatQty(bal, critical.unit)} مقابل حد أدنى ${formatQty(critical.minStock, critical.unit)}.`,
      actionSection: 'alerts_po',
      actionLabel: 'فتح التنبيهات وأوامر الشراء',
      itemId: critical.id,
    });
  }

  // 2. Sales trend vs yesterday
  if (salesComp.todayRevenue > 0 && salesComp.yesterdayRevenue > 0) {
    const pct = salesComp.revenueChangePercent ?? 0;
    if (pct >= 5) {
      insights.push({
        id: 'ins_sales_up',
        kind: 'positive',
        title: `تحسّن المبيعات بنسبة ${pct}% مقارنة بالأمس`,
        message: `بلغت مبيعات اليوم ${formatMoney(salesComp.todayRevenue, currency)} مقابل ${formatMoney(salesComp.yesterdayRevenue, currency)} أمس. تأكد من تغذية مخزون الكافيه من المخزن الرئيسي.`,
        actionSection: 'reports',
        actionLabel: 'مراجعة مقارنة المبيعات',
      });
    } else if (pct <= -5) {
      insights.push({
        id: 'ins_sales_down',
        kind: 'warning',
        title: `تراجع المبيعات بنسبة ${Math.abs(pct)}% مقارنة بالأمس`,
        message: `مبيعات اليوم ${formatMoney(salesComp.todayRevenue, currency)} مقارنةً بـ ${formatMoney(salesComp.yesterdayRevenue, currency)} أمس.`,
        actionSection: 'reports',
        actionLabel: 'عرض تقرير المبيعات',
      });
    }
  } else if (salesComp.todayRevenue > 0) {
    insights.push({
      id: 'ins_sales_today',
      kind: 'info',
      title: `مبيعات اليوم: ${formatMoney(salesComp.todayRevenue, currency)}`,
      message: `تم تسجيل ${salesComp.todayCups} وحدة مباعة اليوم. عند توفر بيانات الأمس ستظهر نسبة المقارنة تلقائيًا.`,
    });
  }

  // 3. Waste comparison vs yesterday
  if (wasteComp.todayWasteValue > 0 && wasteComp.yesterdayWasteValue > 0) {
    const diff = wasteComp.diffValue;
    if (diff < -0.5) {
      insights.push({
        id: 'ins_waste_down',
        kind: 'positive',
        title: 'انخفاض الهالك اليوم مقارنة بالأمس',
        message: `انخفض الهالك بمقدار ${formatMoney(Math.abs(diff), currency)} (اليوم: ${formatMoney(wasteComp.todayWasteValue, currency)} مقابل الأمس: ${formatMoney(wasteComp.yesterdayWasteValue, currency)}).`,
      });
    } else if (diff > 0.5) {
      insights.push({
        id: 'ins_waste_up',
        kind: 'warning',
        title: 'ارتفاع قيمة الهالك اليوم مقارنة بالأمس',
        message: `ارتفع الهالك بمقدار ${formatMoney(diff, currency)} (اليوم: ${formatMoney(wasteComp.todayWasteValue, currency)} مقابل الأمس: ${formatMoney(wasteComp.yesterdayWasteValue, currency)}). راجع أسباب التالف والتشغيل.`,
        actionSection: 'reports',
        actionLabel: 'تقرير الهالك',
      });
    }
  }

  // 4. Consumption spike vs yesterday (top variance item)
  const spikeItem = salesComp.consumptionComparison.find(
    (c) => c.yesterdayQty > 0 && c.changePercent !== null && c.changePercent >= 20
  );
  if (spikeItem) {
    insights.push({
      id: `ins_cons_${spikeItem.itemId}`,
      kind: 'warning',
      title: `زيادة استهلاك "${spikeItem.itemName}" بنسبة ${spikeItem.changePercent}%`,
      message: `استهلاك اليوم ${formatQty(spikeItem.todayQty, spikeItem.unit, true)} مقابل ${formatQty(spikeItem.yesterdayQty, spikeItem.unit, true)} بالأمس. تحقق من مطابقة المعايرة مع الوصفة.`,
    });
  }

  // 5. Repeated shortage across stocktakes
  const shortageCounts = new Map<string, { name: string; count: number; totalLoss: number }>();
  for (const stk of state.stocktakes) {
    for (const line of stk.lines) {
      if (line.status === 'shortage') {
        const prev = shortageCounts.get(line.itemId) || { name: line.itemName, count: 0, totalLoss: 0 };
        prev.count += 1;
        prev.totalLoss = roundMoney(prev.totalLoss + Math.abs(line.varianceValue));
        shortageCounts.set(line.itemId, prev);
      }
    }
  }
  const repeatedShortage = Array.from(shortageCounts.values())
    .filter((s) => s.count >= 2)
    .sort((a, b) => b.count - a.count || b.totalLoss - a.totalLoss)[0];
  if (repeatedShortage) {
    insights.push({
      id: 'ins_rep_short',
      kind: 'alert',
      title: `تكرار العجز في "${repeatedShortage.name}"`,
      message: `تكرر تسجيل عجز في "${repeatedShortage.name}" خلال ${repeatedShortage.count} جلسات جرد بإجمالي قيمة ${formatMoney(repeatedShortage.totalLoss, currency)}. يُنصح بمراجعة مقادير الوصفة وضبط الميزان.`,
      actionSection: 'stocktake',
      actionLabel: 'مراجعة الجرد',
    });
  }

  // 6. Missing recipe warning
  const missingRecipes = state.recipes.filter((r) => r.ingredients.length === 0);
  if (missingRecipes.length > 0) {
    insights.push({
      id: 'ins_missing_rec',
      kind: 'warning',
      title: `${missingRecipes.length} صنف بيع بدون وصفة مسجلة`,
      message: `لن تُحتسب تكلفة أو استهلاك "${missingRecipes[0].name}" بدقة قبل تحديد المقادير الفعلية.`,
      actionSection: 'recipes',
      actionLabel: 'تحديث الوصفات',
    });
  }

  // Honest fallback if no records yet
  if (insights.length === 0) {
    insights.push({
      id: 'ins_empty',
      kind: 'info',
      title: 'بانتظار المزيد من البيانات اليومية',
      message:
        state.items.length === 0
          ? 'ابدأ بتسجيل الخامات والوصفات والمبيعات لتظهر لك نصائح يومية مبنية على أداء الكافيه الفعلي.'
          : 'البيانات الحالية مستقرة ولا توجد تنبيهات حرجة أو فروقات متكررة حتى الآن.',
    });
  }

  return insights.slice(0, 6);
}
