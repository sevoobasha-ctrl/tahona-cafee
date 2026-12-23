import { APP_STATE_VERSION } from '../core/constants';
import { createInitialEmptyState, syncSmartAlerts } from '../core/inventoryEngine';
import type { AppState } from '../core/types';

export interface StorageAdapter {
  readonly kind: 'local' | 'firebase' | 'supabase';
  readonly displayName: string;
  load(): AppState;
  save(state: AppState): void;
  clear(): void;
}

// IMPORTANT: Keep original key so existing v1 user data is migrated seamlessly with ZERO loss!
const STORAGE_KEY = 'cafe_inventory_system_state_v1';

export class LocalStorageAdapter implements StorageAdapter {
  readonly kind = 'local' as const;
  readonly displayName = 'التخزين المحلي للمتصفح (Local Storage)';

  load(): AppState {
    if (typeof window === 'undefined') {
      return createInitialEmptyState();
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return createInitialEmptyState();
      const parsed = JSON.parse(raw) as Partial<AppState>;
      if (!parsed || typeof parsed !== 'object') {
        return createInitialEmptyState();
      }
      return validateAndHydrateState(parsed);
    } catch (err) {
      console.error('Failed to read LocalStorage state:', err);
      return createInitialEmptyState();
    }
  }

  save(state: AppState): void {
    if (typeof window === 'undefined') return;
    try {
      const payload: AppState = {
        ...state,
        version: APP_STATE_VERSION,
        lastSavedAt: new Date().toISOString(),
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (err) {
      console.error('Failed to save LocalStorage state:', err);
    }
  }

  clear(): void {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(STORAGE_KEY);
  }
}

export interface CloudSyncAdapterConfig {
  provider: 'firebase' | 'supabase';
  projectRef: string;
  workspaceId: string;
}

/**
 * Safely migrates v1 & v2 state objects without resetting balances or dropping records.
 */
export function validateAndHydrateState(parsed: Partial<AppState>): AppState {
  const base = createInitialEmptyState();
  const hydrated: AppState = {
    version: APP_STATE_VERSION,
    lastSavedAt: typeof parsed.lastSavedAt === 'string' ? parsed.lastSavedAt : base.lastSavedAt,
    settings: {
      cafeName: parsed.settings?.cafeName || base.settings.cafeName,
      currency: parsed.settings?.currency || base.settings.currency,
      defaultEmployee: parsed.settings?.defaultEmployee || base.settings.defaultEmployee,
      userRole: parsed.settings?.userRole === 'staff' ? 'staff' : 'manager',
      varianceReviewThresholdPercent:
        typeof parsed.settings?.varianceReviewThresholdPercent === 'number'
          ? parsed.settings.varianceReviewThresholdPercent
          : base.settings.varianceReviewThresholdPercent,
      isTrainingMode: Boolean(parsed.settings?.isTrainingMode),
    },
    items: Array.isArray(parsed.items) ? parsed.items : [],
    movements: Array.isArray(parsed.movements) ? parsed.movements : [],
    recipes: Array.isArray(parsed.recipes) ? parsed.recipes : [],
    sales: Array.isArray(parsed.sales) ? parsed.sales : [],
    stocktakes: Array.isArray(parsed.stocktakes)
      ? parsed.stocktakes.map((stk) => ({
          ...stk,
          lines: Array.isArray(stk.lines)
            ? stk.lines.map((l) => ({ ...l, waste: typeof l.waste === 'number' ? l.waste : 0 }))
            : [],
        }))
      : [],
    shifts: Array.isArray(parsed.shifts)
      ? parsed.shifts.map((sh) => ({
          ...sh,
          handoverDiscrepancies: Array.isArray(sh.handoverDiscrepancies)
            ? sh.handoverDiscrepancies
            : [],
        }))
      : [],
    outletInvoices: Array.isArray(parsed.outletInvoices) ? parsed.outletInvoices : [],
    purchaseOrders: Array.isArray(parsed.purchaseOrders) ? parsed.purchaseOrders : [],
    alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
    suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
    aiImportHistory: Array.isArray(parsed.aiImportHistory) ? parsed.aiImportHistory : [],
    auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : [],
  };

  // Re-evaluate smart stock alerts on load so nothing stale remains
  return syncSmartAlerts(hydrated);
}

export const defaultStorageAdapter: StorageAdapter = new LocalStorageAdapter();
