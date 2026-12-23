import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  Menu,
  X,
} from 'lucide-react';
import { AdminDashboardView } from './components/AdminDashboardView';
import { AiSmartImportView } from './components/AiSmartImportView';
import { AlertsPOView } from './components/AlertsPOView';
import { AskDataView } from './components/AskDataView';
import { AuthModal } from './components/AuthModal';
import { BackupSettingsView } from './components/BackupSettingsView';
import { ChristmasBackdrop } from './components/ChristmasDecor';
import { DailyWasteModal } from './components/DailyWasteModal';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InventoryView } from './components/InventoryView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { Modal } from './components/Modal';
import { MovementsView } from './components/MovementsView';
import { OperationsLogView } from './components/OperationsLogView';
import { OutletInvoicesView } from './components/OutletInvoicesView';
import { RecipesView } from './components/RecipesView';
import { ReportsView } from './components/ReportsView';
import { SalesView } from './components/SalesView';
import { ShiftsView } from './components/ShiftsView';
import { Sidebar, type NavActionTarget } from './components/Sidebar';
import { StocktakeView } from './components/StocktakeView';
import { SyncStatusPill } from './components/SyncStatusPill';
import { SHIFT_TYPE_LABEL } from './core/constants';
import { computeDashboardMetrics, getTotalItemBalance } from './core/inventoryEngine';
import { canPerformOpType, isSuperAdminAccount } from './core/rbacEngine';
import type {
  ManagerAccount,
  QueuedSyncOperation,
  SyncStatusSummary,
} from './core/rbacTypes';
import { buildTrainingSampleState } from './core/trainingData';
import type { AppSection, AppState } from './core/types';
import { formatQty } from './core/units';
import { auth, googleProvider } from './lib/firebase';
import {
  extractQueuedOpsFromStateDiff,
  flushSyncQueueToCloud,
  registerOrUpdateCloudDevice,
  resolveSignedInAccount,
} from './services/cloudSyncService';
import { downloadFullBackupExcel } from './services/excelService';
import {
  clearSyncedQueueOperations,
  getCachedAccount,
  getOrCreateLocalDeviceMeta,
  listQueuedOperations,
  loadAppStateFromOfflineDb,
  putQueuedOperation,
  saveAppStateToOfflineDb,
  saveCachedAccount,
  type LocalDeviceMeta,
} from './services/offlineDb';
import { defaultStorageAdapter } from './services/storageAdapter';

interface ToastState {
  kind: 'success' | 'error';
  message: string;
}

const REDUCED_MOTION_KEY = 'cafe_reduced_motion_pref';

function formatArabicToday(): string {
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export default function App() {
  const [state, setState] = useState<AppState>(() => defaultStorageAdapter.load());
  const [section, setSection] = useState<AppSection | 'ask_data' | 'admin_panel'>('dashboard');
  const [activeNavKey, setActiveNavKey] = useState<string>('dashboard');
  const [preset, setPreset] = useState<string | undefined>(undefined);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [wasteModalOpen, setWasteModalOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    try {
      return localStorage.getItem(REDUCED_MOTION_KEY) === '1';
    } catch {
      return false;
    }
  });

  // Offline-first & Auth / Sync state
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [deviceMeta, setDeviceMeta] = useState<LocalDeviceMeta | null>(null);
  const [syncQueue, setSyncQueue] = useState<QueuedSyncOperation[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | undefined>(undefined);
  const [lastSyncError, setLastSyncError] = useState<string | undefined>(undefined);

  const [fbUser, setFbUser] = useState<User | null>(null);
  const [currentAccount, setCurrentAccount] = useState<ManagerAccount | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [deviceBlocked, setDeviceBlocked] = useState(false);

  const idbReadyRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  // Boot: hydrate from IndexedDB (migrating legacy localStorage seamlessly) + load queue & device meta
  useEffect(() => {
    let active = true;
    void (async () => {
      const [hydrated, meta, queue, cachedAcc] = await Promise.all([
        loadAppStateFromOfflineDb(),
        getOrCreateLocalDeviceMeta(),
        listQueuedOperations(),
        getCachedAccount(),
      ]);
      if (!active) return;
      if (hydrated) {
        setState(hydrated.state);
        if (hydrated.migrated) {
          setToast({
            kind: 'success',
            message: 'تم نقل بياناتك السابقة تلقائيًا إلى قاعدة بيانات الجهاز (IndexedDB) بأمان.',
          });
        }
      }
      setDeviceMeta(meta);
      setLastSyncAt(meta.lastSyncAt);
      setSyncQueue(queue);
      if (cachedAcc && !currentAccount) {
        setCurrentAccount(cachedAcc);
      }
      idbReadyRef.current = true;
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist to IndexedDB + fallback localStorage on every state update
  useEffect(() => {
    defaultStorageAdapter.save(state);
    if (idbReadyRef.current) {
      void saveAppStateToOfflineDb(state);
    }
  }, [state]);

  // Listen to browser online / offline events
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      setAuthError(null);
      if (!user) {
        setCurrentAccount(null);
        setDeviceBlocked(false);
        await saveCachedAccount(null);
        setAuthLoading(false);
        return;
      }

      if (!navigator.onLine) {
        const cached = await getCachedAccount();
        setCurrentAccount(cached);
        setAuthLoading(false);
        return;
      }

      try {
        const resolved = await resolveSignedInAccount({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          emailVerified: user.emailVerified,
        });
        setCurrentAccount(resolved);
        await saveCachedAccount(resolved);
        if (resolved && resolved.status === 'verified') {
          const meta = await getOrCreateLocalDeviceMeta();
          const q = await listQueuedOperations();
          const pendingCnt = q.filter((o) => o.syncStatus === 'pending' || o.syncStatus === 'failed').length;
          const reg = await registerOrUpdateCloudDevice(user.uid, resolved, meta, pendingCnt);
          setDeviceBlocked(reg.blocked);
          setDeviceMeta(meta);
        }
      } catch (err) {
        console.warn('Account resolve warning:', err);
        const cached = await getCachedAccount();
        if (cached) setCurrentAccount(cached);
      } finally {
        setAuthLoading(false);
      }
    });
    return () => unsub();
  }, []);

  // Sync trigger helper
  const syncNow = useCallback(async () => {
    if (!fbUser || !currentAccount || currentAccount.status !== 'verified' || deviceBlocked) return;
    if (!navigator.onLine) {
      setLastSyncError(undefined);
      return;
    }
    const meta = deviceMeta || (await getOrCreateLocalDeviceMeta());
    setIsSyncing(true);
    setLastSyncError(undefined);
    try {
      const result = await flushSyncQueueToCloud({
        userUid: fbUser.uid,
        account: currentAccount,
        deviceMeta: meta,
      });
      const updatedQueue = await listQueuedOperations();
      setSyncQueue(updatedQueue);
      if (result.lastSyncAt) setLastSyncAt(result.lastSyncAt);
      if (result.lastError) setLastSyncError(result.lastError);
      if (result.syncedCount > 0) {
        setToast({
          kind: 'success',
          message: `اترفعت ${result.syncedCount} عملية للسحابة بنجاح.`,
        });
      }
    } catch {
      setLastSyncError('معرفناش نرفع البيانات دلوقتي — محفوظة وهتتجرب تاني.');
    } finally {
      setIsSyncing(false);
    }
  }, [currentAccount, deviceBlocked, deviceMeta, fbUser]);

  // Auto-sync on reconnect, visibilitychange, and sign-in readiness
  useEffect(() => {
    if (!isOnline || !fbUser || !currentAccount || currentAccount.status !== 'verified') return;
    const hasPending = syncQueue.some((q) => q.syncStatus === 'pending' || q.syncStatus === 'failed');
    if (hasPending && !isSyncing) {
      void syncNow();
    }
  }, [currentAccount, fbUser, isOnline, isSyncing, syncNow, syncQueue]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void syncNow();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [syncNow]);

  useEffect(() => {
    try {
      localStorage.setItem(REDUCED_MOTION_KEY, reducedMotion ? '1' : '0');
    } catch {
      // ignore storage quota errors
    }
  }, [reducedMotion]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const showSuccess = useCallback((message: string) => {
    setToast({ kind: 'success', message });
  }, []);

  const showError = useCallback((message: string) => {
    setToast({ kind: 'error', message });
  }, []);

  const handleUpdateState = useCallback(
    (next: AppState, successMessage?: string) => {
      const prev = stateRef.current;
      // Queue outgoing sync operations whenever state changes
      const ops = extractQueuedOpsFromStateDiff(prev, next, {
        accountId: currentAccount?.accountId || 'local_device',
        actorUid: fbUser?.uid || 'local_user',
        actorName: currentAccount?.displayName || next.settings.defaultEmployee || 'موظف الكافية',
        branch: currentAccount?.branch || 'الفرع الرئيسي',
        deviceId: deviceMeta?.deviceId || 'local_dev',
      });

      // Enforce granular permissions when signed in as a managed account (never block Super Admin or local offline demo)
      if (currentAccount && currentAccount.role === 'manager' && ops.length > 0) {
        const deniedOp = ops.find((op) => !canPerformOpType(currentAccount, op.opType));
        if (deniedOp) {
          setToast({
            kind: 'error',
            message: 'صلاحيات حسابك مش بتسمح بتنفيذ العملية دي. تواصل مع الأدمن.',
          });
          return;
        }
      }

      setState(next);
      if (successMessage) {
        setToast({ kind: 'success', message: successMessage });
      }

      if (ops.length > 0) {
        void (async () => {
          for (const op of ops) {
            await putQueuedOperation(op);
          }
          const updated = await listQueuedOperations();
          setSyncQueue(updated);
        })();
      }
    },
    [currentAccount, deviceMeta?.deviceId, fbUser?.uid]
  );

  const handleSignInGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      setToast({ kind: 'success', message: 'تم تسجيل الدخول بنجاح.' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) return;
      setAuthError('محصلش تسجيل الدخول — تأكد من الإنترنت والسماح بالنوافذ المنبثقة.');
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOut(auth);
    if (section === 'admin_panel') {
      setSection('dashboard');
      setActiveNavKey('dashboard');
    }
    setToast({ kind: 'success', message: 'تم تسجيل الخروج. بياناتك المحلية لسه محفوظة على الجهاز.' });
  }, [section]);

  const handleClearSynced = useCallback(async () => {
    await clearSyncedQueueOperations();
    setSyncQueue(await listQueuedOperations());
  }, []);

  const handleNavigate = useCallback((nextSection: AppSection | 'admin_panel', nextPreset?: string) => {
    if (nextSection === 'admin_panel' && !isSuperAdminAccount(currentAccount)) {
      setToast({ kind: 'error', message: 'القسم ده متاح للأدمن الرئيسي (SUPER ADMIN) فقط.' });
      return;
    }
    setSection(nextSection);
    setPreset(nextPreset);
    setActiveNavKey(nextSection === 'dashboard' ? 'dashboard' : nextSection);
  }, [currentAccount]);

  const handleNavigateTarget = useCallback((target: NavActionTarget, itemKey: string) => {
    if (target.section === 'admin_panel' && !isSuperAdminAccount(currentAccount)) {
      setToast({ kind: 'error', message: 'القسم ده متاح للأدمن الرئيسي (SUPER ADMIN) فقط.' });
      return;
    }
    setSection(target.section);
    setPreset(target.preset);
    setActiveNavKey(itemKey);
  }, [currentAccount]);

  const syncSummary: SyncStatusSummary = useMemo(() => {
    const pendingCount = syncQueue.filter(
      (q) => q.syncStatus === 'pending' || q.syncStatus === 'failed' || q.syncStatus === 'syncing'
    ).length;
    const conflictCount = syncQueue.filter((q) => q.syncStatus === 'conflict').length;
    const failedCount = syncQueue.filter((q) => q.syncStatus === 'failed').length;
    const badge = !isOnline
      ? 'offline'
      : isSyncing
        ? 'syncing'
        : failedCount > 0 || conflictCount > 0 || lastSyncError
          ? 'error'
          : 'synced';
    return {
      badge,
      isOnline,
      pendingCount,
      conflictCount,
      failedCount,
      lastSyncAt,
      lastError: lastSyncError,
    };
  }, [isOnline, isSyncing, lastSyncAt, lastSyncError, syncQueue]);

  const handleLoadTrainingData = useCallback(() => {
    try {
      const sample = buildTrainingSampleState(state.settings.currency);
      setState(sample);
      setToast({
        kind: 'success',
        message: 'تم تحميل بيانات تجريبية عشان تجرّب كل حاجة بسهولة.',
      });
    } catch (err) {
      setToast({
        kind: 'error',
        message: err instanceof Error ? err.message : 'محصلش تحميل البيانات التجريبية.',
      });
    }
  }, [state.settings.currency]);

  const handleQuickExport = useCallback(() => {
    try {
      const file = downloadFullBackupExcel(state);
      setToast({ kind: 'success', message: `النسخة الاحتياطية نزلت: ${file}` });
    } catch (err) {
      setToast({
        kind: 'error',
        message: err instanceof Error ? err.message : 'معرفناش نصدر ملف Excel دلوقتي.',
      });
    }
  }, [state]);

  const metrics = computeDashboardMetrics(state);
  const arabicToday = formatArabicToday();
  const notifCount =
    metrics.lowStockItems.length + metrics.recipesWithoutIngredients.length;

  return (
    <ErrorBoundary>
      <div
        dir="rtl"
        className={`relative min-h-screen bg-[#0B0B0B] text-[#F5EFE5] flex ${
          reducedMotion ? 'reduced-motion' : ''
        }`}
      >
        <ChristmasBackdrop enabled={!reducedMotion} />

        <Sidebar
          cafeName={state.settings.cafeName}
          employeeName={state.settings.defaultEmployee}
          userRole={state.settings.userRole || 'manager'}
          activeKey={activeNavKey}
          onNavigateTarget={handleNavigateTarget}
          onOpenWaste={() => setWasteModalOpen(true)}
          activeShift={metrics.activeShift}
          lowStockCount={metrics.lowStockItems.length}
          missingRecipesCount={metrics.recipesWithoutIngredients.length}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          reducedMotion={reducedMotion}
          onToggleReducedMotion={() => setReducedMotion((p) => !p)}
          currentAccount={currentAccount}
          firebaseEmail={fbUser?.email || null}
          onOpenAuth={() => setAuthModalOpen(true)}
        />

      <div className="relative z-10 flex-1 min-w-0 flex flex-col overflow-x-hidden">
        {/* Clean Mobile-First Top Bar: Menu + Logo + Date + Shift + Notifications */}
        <header className="sticky top-0 z-30 border-b border-[#D6AD55]/20 bg-[#0D0907]/95 backdrop-blur-md px-3.5 py-2.5 md:px-6 no-print">
          <div className="flex items-center justify-between gap-2">
            {/* Right: Hamburger + Brand Logo */}
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="افتح القائمة"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#D6AD55]/30 bg-[#24160F] text-[#F5C76A] active:scale-95 lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={() => handleNavigate('dashboard')}
                className="min-w-0 text-right"
              >
                <p className="truncate font-display text-base font-extrabold text-[#F5C76A] leading-tight">
                  جرد الكافية
                </p>
                <p className="flex items-center gap-1 text-[10px] text-[#B8A692] leading-tight">
                  <Calendar className="h-2.5 w-2.5 text-[#D6AD55]" />
                  {arabicToday}
                </p>
              </button>
            </div>

            {/* Center: Current Shift Pill */}
            <button
              type="button"
              onClick={() => handleNavigate('shifts')}
              className="rounded-full border border-[#F5C76A]/65 bg-gradient-to-l from-[#D6AD55] via-[#F5C76A] to-[#C6963A] px-3 py-1.5 text-[11px] font-extrabold text-[#0B0B0B] shadow-[0_0_16px_-6px_rgba(245,199,106,0.7)] active:scale-95 whitespace-nowrap"
            >
              {metrics.activeShift
                ? SHIFT_TYPE_LABEL[metrics.activeShift.type]
                : 'افتح شيفت'}
            </button>

            {/* Left: Sync Status Pill + Notifications Bell */}
            <div className="flex items-center gap-1.5 shrink-0">
              <SyncStatusPill
                summary={syncSummary}
                queue={syncQueue}
                isSignedIn={Boolean(fbUser)}
                onSyncNow={() => void syncNow()}
                onOpenAuth={() => setAuthModalOpen(true)}
                onClearSynced={() => void handleClearSynced()}
              />
              <button
                type="button"
                onClick={() => setNotifOpen(true)}
                aria-label="الإشعارات"
                className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#D6AD55]/28 bg-[#1E140E] text-[#F5EFE5] hover:border-[#F5C76A]/55 active:scale-95"
              >
                <Bell className="h-4.5 w-4.5 text-[#F5C76A]" />
                {notifCount > 0 ? (
                  <span className="absolute -top-1 -left-1 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[#B52B36] px-1 font-mono text-[10px] font-bold text-white shadow">
                    {notifCount}
                  </span>
                ) : null}
              </button>
            </div>
          </div>
        </header>

        {/* Training Mode Compact Strip */}
        {state.settings.isTrainingMode ? (
          <div className="border-b border-[#D6AD55]/18 bg-[#24160F]/80 px-4 py-1.5 text-center text-[11px] text-[#F5C76A] no-print">
            إنت دلوقتي في وضع التجربة — دي بيانات تجريبية مش حقيقية
          </div>
        ) : null}

        {/* Toast Feedback */}
        {toast ? (
          <div
            role="status"
            aria-live="polite"
            className={`fixed bottom-20 lg:bottom-5 left-4 right-4 sm:right-auto z-50 flex sm:max-w-sm items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-semibold shadow-2xl no-print toast-enter ${
              toast.kind === 'success'
                ? 'border-emerald-400/45 bg-[#0E2218]/96 text-emerald-100'
                : 'border-rose-400/50 bg-[#2C1014]/96 text-rose-100'
            }`}
          >
            {toast.kind === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 animate-check-pop" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            )}
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="اقفل"
              className="text-[#C2B29F] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        {/* Main Content Viewport */}
        <main
          key={`${section}-${preset || ''}`}
          className="page-enter flex-1 px-3.5 py-4 pb-24 lg:pb-8 md:px-6 max-w-[1320px] w-full mx-auto"
        >
          {section === 'dashboard' ? (
            <DashboardView
              state={state}
              onNavigate={handleNavigate}
              onLoadTrainingData={handleLoadTrainingData}
              onOpenWaste={() => setWasteModalOpen(true)}
              reducedMotion={reducedMotion}
            />
          ) : null}
          {section === 'inventory' ? (
            <InventoryView
              state={state}
              onUpdateState={handleUpdateState}
              onError={showError}
              initialWarehouse={
                preset === 'cafe' || preset === 'main' || preset === 'bar' || preset === 'kitchen'
                  ? preset
                  : 'all'
              }
            />
          ) : null}
          {section === 'outlet_invoices' ? (
            <OutletInvoicesView
              state={state}
              onUpdateState={handleUpdateState}
              onError={showError}
            />
          ) : null}
          {section === 'movements' ? (
            <MovementsView
              state={state}
              onUpdateState={handleUpdateState}
              onError={showError}
              initialType={
                preset === 'transfer' || preset === 'purchase' || preset === 'issue' || preset === 'waste'
                  ? preset
                  : undefined
              }
            />
          ) : null}
          {section === 'recipes' ? (
            <RecipesView
              state={state}
              onUpdateState={handleUpdateState}
              onError={showError}
            />
          ) : null}
          {section === 'sales' ? (
            <SalesView
              state={state}
              onUpdateState={handleUpdateState}
              onError={showError}
              onNavigate={handleNavigate}
            />
          ) : null}
          {section === 'stocktake' ? (
            <StocktakeView
              state={state}
              onUpdateState={handleUpdateState}
              onError={showError}
            />
          ) : null}
          {section === 'shifts' ? (
            <ShiftsView
              state={state}
              onUpdateState={handleUpdateState}
              onError={showError}
            />
          ) : null}
          {section === 'alerts_po' ? (
            <AlertsPOView
              state={state}
              onUpdateState={handleUpdateState}
              onError={showError}
            />
          ) : null}
          {section === 'operations_log' ? (
            <OperationsLogView state={state} />
          ) : null}
          {section === 'reports' ? (
            <ReportsView
              state={state}
              onSuccess={showSuccess}
              onError={showError}
            />
          ) : null}
          {section === 'ai_import' ? (
            <AiSmartImportView
              state={state}
              onUpdateState={handleUpdateState}
              onSuccess={showSuccess}
              onError={showError}
            />
          ) : null}
          {section === 'ask_data' ? (
            <AskDataView state={state} onError={showError} />
          ) : null}
          {section === 'backup' ? (
            <BackupSettingsView
              state={state}
              onUpdateState={handleUpdateState}
              onLoadTrainingData={handleLoadTrainingData}
              onSuccess={showSuccess}
              onError={showError}
            />
          ) : null}
          {section === 'admin_panel' && isSuperAdminAccount(currentAccount) && fbUser ? (
            <AdminDashboardView
              adminUid={fbUser.uid}
              adminName={currentAccount?.displayName || 'SUPER ADMIN'}
              state={state}
              localQueue={syncQueue}
              isOnline={isOnline}
              onUpdateState={handleUpdateState}
              onSyncNow={() => void syncNow()}
              onSuccess={showSuccess}
              onError={showError}
            />
          ) : null}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <MobileBottomNav
        activeSection={section === 'admin_panel' ? 'dashboard' : section}
        onSelect={(s) => handleNavigate(s)}
        onOpenWaste={() => setWasteModalOpen(true)}
      />

      {/* Notifications Sheet */}
      <Modal
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        title="التنبيهات والإشعارات"
      >
        <div className="space-y-3 text-xs">
          {notifCount === 0 ? (
            <div className="rounded-xl border border-emerald-500/25 bg-[#0E2218] p-4 text-center text-emerald-200">
              كل حاجة تمام دلوقتي — مفيش أي نقص أو تنبيهات.
            </div>
          ) : (
            <>
              {metrics.lowStockItems.map((it) => (
                <div
                  key={it.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/35 bg-[#2A0E12] p-3"
                >
                  <div>
                    <p className="font-bold text-rose-100">خد بالك، {it.name} قرب يخلص</p>
                    <p className="text-rose-200/80 font-mono">
                      الباقي: {formatQty(getTotalItemBalance(it), it.unit, false)} · الحد الأدنى: {formatQty(it.minStock, it.unit, false)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen(false);
                      handleNavigate('alerts_po');
                    }}
                    className="btn-danger px-2.5 py-1.5 text-[11px]"
                  >
                    اطلب
                  </button>
                </div>
              ))}
              {metrics.recipesWithoutIngredients.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/35 bg-[#2B1D0E] p-3"
                >
                  <div>
                    <p className="font-bold text-[#F5C76A]">صنف «{r.name}» من غير وصفة</p>
                    <p className="text-[#E6D1B0]/80">ضيف المقادير عشان الخصم يتحسب صح</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen(false);
                      handleNavigate('recipes');
                    }}
                    className="btn-secondary px-2.5 py-1.5 text-[11px]"
                  >
                    ضيف وصفة
                  </button>
                </div>
              ))}
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#D6AD55]/18 pt-3 text-[11px] text-[#BBA994]">
            <span>البيانات متسجلة على المتصفح ده بس</span>
            <button
              type="button"
              onClick={() => {
                handleQuickExport();
                setNotifOpen(false);
              }}
              className="btn-secondary px-3 py-1.5 text-[11px]"
            >
              احفظ نسخة Excel
            </button>
          </div>
        </div>
      </Modal>

      {/* Daily Waste Modal */}
      <DailyWasteModal
        open={wasteModalOpen}
        onClose={() => setWasteModalOpen(false)}
        state={state}
        onUpdateState={handleUpdateState}
        onError={showError}
      />

      {/* Auth & Account Modal */}
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        firebaseEmail={fbUser?.email || null}
        account={currentAccount}
        authLoading={authLoading}
        authError={authError}
        isOnline={isOnline}
        deviceBlocked={deviceBlocked}
        onSignInGoogle={handleSignInGoogle}
        onSignOut={handleSignOut}
        onOpenAdminPanel={() => handleNavigate('admin_panel')}
      />
      </div>
    </ErrorBoundary>
  );
}
