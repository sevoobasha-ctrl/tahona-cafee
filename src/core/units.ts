import { UNIT_SHORT_MAP } from './constants';
import type { UnitCode, UnitDimension } from './types';

export function roundQty(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function getUnitDimension(unit: UnitCode): UnitDimension {
  if (unit === 'g' || unit === 'kg') return 'weight';
  if (unit === 'ml' || unit === 'l') return 'volume';
  return 'count';
}

export function getCompatibleUnits(baseUnit: UnitCode): UnitCode[] {
  if (baseUnit === 'g' || baseUnit === 'kg') return ['g', 'kg'];
  if (baseUnit === 'ml' || baseUnit === 'l') return ['ml', 'l'];
  return [baseUnit];
}

export function canConvertUnits(fromUnit: UnitCode, toUnit: UnitCode): boolean {
  if (fromUnit === toUnit) return true;
  if (
    (fromUnit === 'g' && toUnit === 'kg') ||
    (fromUnit === 'kg' && toUnit === 'g') ||
    (fromUnit === 'ml' && toUnit === 'l') ||
    (fromUnit === 'l' && toUnit === 'ml')
  ) {
    return true;
  }
  return false;
}

/**
 * Converts a quantity from `fromUnit` to `toUnit`.
 * Throws if units are incompatible (e.g. grams to liters or box to piece).
 */
export function convertUnit(qty: number, fromUnit: UnitCode, toUnit: UnitCode): number {
  if (!Number.isFinite(qty)) {
    throw new Error('الكمية المدخلة غير صالحة.');
  }
  if (fromUnit === toUnit) return roundQty(qty);

  if (fromUnit === 'kg' && toUnit === 'g') return roundQty(qty * 1000);
  if (fromUnit === 'g' && toUnit === 'kg') return roundQty(qty / 1000);
  if (fromUnit === 'l' && toUnit === 'ml') return roundQty(qty * 1000);
  if (fromUnit === 'ml' && toUnit === 'l') return roundQty(qty / 1000);

  throw new Error(
    `لا يمكن التحويل تلقائيًا بين وحدة "${UNIT_SHORT_MAP[fromUnit]}" ووحدة "${UNIT_SHORT_MAP[toUnit]}".`
  );
}

/**
 * Format numeric quantity cleanly using Western Arabic numerals for ledger clarity & alignment.
 */
export function formatNumber(value: number, maxDecimals = 3): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(roundQty(value));
}

export function formatMoney(value: number, currency = 'ج.م'): string {
  if (!Number.isFinite(value)) return `0.00 ${currency}`;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(roundMoney(value));
  return `${formatted} ${currency}`;
}

/**
 * Displays quantity with unit, and for large gram/ml values adds a helpful secondary equivalent
 * (e.g. "1,200 جم (1.2 كجم)").
 */
export function formatQty(value: number, unit: UnitCode, showSecondary = false): string {
  const main = `${formatNumber(value, 3)} ${UNIT_SHORT_MAP[unit]}`;
  if (!showSecondary) return main;

  const abs = Math.abs(value);
  if (unit === 'g' && abs >= 1000) {
    return `${main} (${formatNumber(value / 1000, 3)} كجم)`;
  }
  if (unit === 'ml' && abs >= 1000) {
    return `${main} (${formatNumber(value / 1000, 3)} لتر)`;
  }
  return main;
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ar-EG', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateOnly(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

export function createId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
