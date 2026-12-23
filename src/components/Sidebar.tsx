import React, { useState } from 'react';
import { ChevronDown, Eye, EyeOff, ShieldCheck, User, X } from 'lucide-react';
import { SHIFT_TYPE_LABEL } from '../core/constants';
import { canAccessSection, isSuperAdminAccount } from '../core/rbacEngine';
import type { ManagerAccount } from '../core/rbacTypes';
import type { AppSection, ShiftRecord, UserRole } from '../core/types';
import { ChristmasOrnament, WarmLogoLights } from './ChristmasDecor';
import { Icon3D, type Icon3DName } from './Icon3D';
import { PWAInstallButton } from './PWAInstallButton';

export interface NavActionTarget {
  section: AppSection | 'ask_data' | 'admin_panel';
  preset?: string;
}

interface SubNavItem {
  key: string;
  label: string;
  icon: Icon3DName;
  target: NavActionTarget;
  onSpecialAction?: 'waste' | 'toggle_motion';
}

interface NavGroup {
  id: string;
  title: string;
  items: SubNavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'home',
    title: 'الرئيسية',
    items: [
      { key: 'dashboard', label: 'الرئيسية', icon: 'home', target: { section: 'dashboard' } },
    ],
  },
  {
    id: 'inventory_group',
    title: 'المخزون',
    items: [
      { key: 'inv_all', label: 'الخامات والأصناف', icon: 'box', target: { section: 'inventory', preset: 'all' } },
      { key: 'inv_cafe', label: 'مخزن الكافية', icon: 'warehouse', target: { section: 'inventory', preset: 'cafe' } },
      { key: 'inv_main', label: 'المخزن الرئيسي', icon: 'warehouse', target: { section: 'inventory', preset: 'main' } },
      { key: 'outlet_invoices', label: 'فواتير المنفذ', icon: 'invoice', target: { section: 'outlet_invoices' } },
      { key: 'movements', label: 'المشتريات والصرف', icon: 'cart', target: { section: 'movements', preset: 'purchase' } },
    ],
  },
  {
    id: 'stocktake_group',
    title: 'الجرد والشيفتات',
    items: [
      { key: 'morning_st', label: 'جرد الصباح', icon: 'clipboard', target: { section: 'stocktake', preset: 'morning' } },
      { key: 'evening_st', label: 'جرد المساء', icon: 'shifts', target: { section: 'shifts', preset: 'evening' } },
      { key: 'waste_quick', label: 'الهالك', icon: 'trash', target: { section: 'dashboard' }, onSpecialAction: 'waste' },
      { key: 'variance', label: 'الفرق في الجرد', icon: 'warning', target: { section: 'stocktake', preset: 'variance' } },
    ],
  },
  {
    id: 'sales_group',
    title: 'المبيعات والتقارير',
    items: [
      { key: 'sales', label: 'المبيعات', icon: 'sales', target: { section: 'sales' } },
      { key: 'reports', label: 'التقارير', icon: 'chart', target: { section: 'reports' } },
      { key: 'compare_days', label: 'مقارنة الأيام', icon: 'growth', target: { section: 'reports', preset: 'sales_daily' } },
      { key: 'recipes', label: 'الوصفات والمقادير', icon: 'recipes', target: { section: 'recipes' } },
    ],
  },
  {
    id: 'tools_group',
    title: 'الأدوات',
    items: [
      { key: 'ai_import', label: 'استيراد شيت بالـ AI', icon: 'ai_import', target: { section: 'ai_import' } },
      { key: 'ask_data', label: 'اسأل بياناتك', icon: 'ai_chip', target: { section: 'ask_data' } },
      { key: 'all_logs', label: 'كل التسجيلات', icon: 'clock', target: { section: 'operations_log' } },
      { key: 'alerts_po', label: 'التنبيهات والطلبات', icon: 'alerts', target: { section: 'alerts_po' } },
    ],
  },
  {
    id: 'settings_group',
    title: 'الإعدادات',
    items: [
      { key: 'settings', label: 'إعدادات التطبيق', icon: 'gear', target: { section: 'backup', preset: 'settings' } },
      { key: 'backup', label: 'النسخ الاحتياطي', icon: 'backup', target: { section: 'backup', preset: 'backup' } },
      { key: 'appearance', label: 'شكل التطبيق', icon: 'bulb', target: { section: 'dashboard' }, onSpecialAction: 'toggle_motion' },
    ],
  },
];

interface SidebarProps {
  cafeName: string;
  employeeName: string;
  userRole: UserRole;
  activeKey: string;
  onNavigateTarget: (target: NavActionTarget, itemKey: string) => void;
  onOpenWaste: () => void;
  activeShift: ShiftRecord | null;
  lowStockCount: number;
  missingRecipesCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  reducedMotion: boolean;
  onToggleReducedMotion: () => void;
  currentAccount?: ManagerAccount | null;
  firebaseEmail?: string | null;
  onOpenAuth: () => void;
}

export function Sidebar({
  cafeName,
  employeeName,
  userRole,
  activeKey,
  onNavigateTarget,
  onOpenWaste,
  activeShift,
  lowStockCount,
  missingRecipesCount,
  mobileOpen,
  onCloseMobile,
  reducedMotion,
  onToggleReducedMotion,
  currentAccount,
  firebaseEmail,
  onOpenAuth,
}: SidebarProps) {
  const isSuperAdmin = isSuperAdminAccount(currentAccount);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    home: true,
    inventory_group: true,
    stocktake_group: true,
    sales_group: false,
    tools_group: false,
    settings_group: false,
  });

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleItemClick = (item: SubNavItem) => {
    if (item.onSpecialAction === 'waste') {
      onOpenWaste();
      onCloseMobile();
      return;
    }
    if (item.onSpecialAction === 'toggle_motion') {
      onToggleReducedMotion();
      onCloseMobile();
      return;
    }
    onNavigateTarget(item.target, item.key);
    onCloseMobile();
  };

  const navContent = (
    <div className="relative flex h-full flex-col bg-gradient-to-b from-[#120D0A] via-[#0E0A08] to-[#0B0B0B] border-l border-[#D6AD55]/22">
      {/* Brand Header */}
      <div className="flex items-center justify-between border-b border-[#D6AD55]/18 px-4 py-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#F5C76A]/45 bg-gradient-to-br from-[#382317] to-[#140D09]">
            <WarmLogoLights />
            <svg width="24" height="24" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <path d="M9 13H22L20.5 23.5C20.3 24.8 19.2 25.8 17.9 25.8H13.1C11.8 25.8 10.7 24.8 10.5 23.5L9 13Z" fill="#E5B95C" />
              <path d="M21.5 15H23.2C24.9 15 26 16.1 26 17.6C26 19.2 24.8 20.4 23.1 20.4H21" stroke="#F5C76A" strokeWidth="1.9" strokeLinecap="round" />
              <path d="M12.5 9.8C12.5 8 14 7.7 14 5.8M17.2 9.8C17.2 7.5 19 7.2 19 5.2" stroke="#FCE2A0" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="truncate font-display text-base font-extrabold text-[#F5EFE5]">
                جرد الكافية
              </p>
              <ChristmasOrnament className="-mt-0.5" />
            </div>
            <p className="truncate text-[10px] font-semibold text-[#F5C76A]">
              Christmas Edition
            </p>
            <p className="truncate text-[10px] text-[#A2917D]">
              {cafeName === 'جرد الكافية' ? 'شوف مخزونك ببساطة' : cafeName}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="اقفل القائمة"
          className="rounded-lg p-1.5 text-[#A2917D] hover:bg-[#24160F] hover:text-[#F5EFE5] lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Accordion Grouped Navigation */}
      <nav aria-label="القائمة الرئيسية" className="flex-1 overflow-y-auto px-3 py-3 space-y-1.5">
        {/* Super Admin ONLY: إدارة النظام */}
        {isSuperAdmin ? (
          <button
            type="button"
            onClick={() => {
              onNavigateTarget({ section: 'admin_panel' }, 'admin_panel');
              onCloseMobile();
            }}
            aria-current={activeKey === 'admin_panel' ? 'page' : undefined}
            className={`mb-2 flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-[13px] font-extrabold border transition-all ${
              activeKey === 'admin_panel'
                ? 'border-[#F5C76A] bg-gradient-to-l from-[#D6AD55] to-[#B88935] text-[#0B0B0B] shadow-lg'
                : 'border-[#F5C76A]/45 bg-[#2A180F] text-[#F5C76A] hover:border-[#F5C76A]'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <ShieldCheck className="h-4.5 w-4.5 shrink-0" />
              <span>إدارة النظام</span>
            </span>
            <span className={`rounded-md px-1.5 py-0.5 text-[9px] font-mono ${activeKey === 'admin_panel' ? 'bg-black/20 text-black' : 'bg-[#D6AD55]/20 text-[#F5C76A]'}`}>
              ADMIN
            </span>
          </button>
        ) : null}

        {NAV_GROUPS.map((group) => {
          const visibleItems = currentAccount
            ? group.items.filter((item) =>
                item.onSpecialAction ? true : canAccessSection(currentAccount, item.target.section)
              )
            : group.items;
          if (visibleItems.length === 0) return null;

          const isOpen = group.id === 'home' ? true : Boolean(openGroups[group.id]);
          const showHeader = group.id !== 'home';

          return (
            <div key={group.id} className="space-y-1">
              {showHeader ? (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-[#B89B67] hover:text-[#F5C76A] transition-colors"
                >
                  <span>{group.title}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-[#F5C76A]' : ''
                    }`}
                  />
                </button>
              ) : null}

              {isOpen ? (
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const isActive = activeKey === item.key && !item.onSpecialAction;
                    const badge =
                      item.key === 'inv_all' && lowStockCount > 0
                        ? lowStockCount
                        : item.key === 'recipes' && missingRecipesCount > 0
                          ? missingRecipesCount
                          : 0;

                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => handleItemClick(item)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`group flex w-full items-center justify-between rounded-xl px-3 py-2 text-[13px] transition-all duration-150 whitespace-nowrap border ${
                          isActive
                            ? 'nav-item-active font-bold'
                            : 'border-transparent text-[#DECFC0] font-medium hover:bg-[#24160F]/80 hover:border-[#D6AD55]/22 hover:text-[#F5C76A]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon3D
                            name={item.icon}
                            size={19}
                            tone={isActive ? 'dark' : item.key === 'waste_quick' ? 'red' : 'gold'}
                          />
                          <span className="truncate">
                            {item.onSpecialAction === 'toggle_motion'
                              ? `شكل التطبيق: ${reducedMotion ? 'هادي' : 'كريسماس'}`
                              : item.label}
                          </span>
                        </span>
                        {badge > 0 ? (
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-mono font-bold tabular-nums ${
                              isActive
                                ? 'bg-[#0B0B0B]/20 text-[#0B0B0B]'
                                : 'bg-[#8F2028]/40 text-rose-200'
                            }`}
                          >
                            {badge}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          );
        })}
      </nav>

      {/* Bottom Compact User + Account + PWA + Shift + Effects Card */}
      <div className="border-t border-[#D6AD55]/18 p-3 space-y-2">
        <PWAInstallButton />

        <button
          type="button"
          onClick={() => {
            onOpenAuth();
            onCloseMobile();
          }}
          className="w-full rounded-xl border border-[#D6AD55]/28 bg-[#18110C] p-2.5 text-right hover:border-[#F5C76A]/55 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#F5C76A]/45 bg-[#382317] text-xs font-bold text-[#F5C76A]">
              {firebaseEmail ? (currentAccount?.displayName || firebaseEmail).slice(0, 1) : <User className="h-4 w-4" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-[#F5EFE5]">
                {currentAccount?.displayName || (firebaseEmail ? firebaseEmail : employeeName || 'تسجيل الدخول')}
              </p>
              <p className={`truncate text-[10px] ${isSuperAdmin ? 'text-[#F5C76A] font-bold' : firebaseEmail ? 'text-emerald-300' : 'text-[#CBBBA6]'}`}>
                {isSuperAdmin
                  ? 'SUPER ADMIN — إدارة النظام'
                  : currentAccount
                    ? `${currentAccount.jobTitle} · ${currentAccount.branch}`
                    : firebaseEmail
                      ? 'اضغط لعرض حالة الحساب'
                      : 'دخول للمزامنة / الأدمن'}
              </p>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-[#D6AD55]/14 pt-1.5 text-[10px]">
            <span className="text-[#A2917D]">الشيفت دلوقتي</span>
            <span className={activeShift ? 'font-bold text-[#F5C76A]' : 'text-[#A2917D]'}>
              {activeShift ? SHIFT_TYPE_LABEL[activeShift.type] : 'مفيش شيفت مفتوح'}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={onToggleReducedMotion}
          className="flex w-full items-center justify-between rounded-lg border border-[#D6AD55]/18 bg-[#120C09] px-3 py-1.5 text-[11px] text-[#CBBBA6] hover:text-[#F5C76A]"
        >
          <span className="flex items-center gap-1.5">
            {reducedMotion ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5 text-[#F5C76A]" />}
            {reducedMotion ? 'الوضع الهادي' : 'زينة الكريسماس'}
          </span>
          <span className={`text-[10px] font-bold ${reducedMotion ? 'text-[#8F7E6C]' : 'text-emerald-400'}`}>
            {reducedMotion ? 'مقفول' : 'شغال'}
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen z-20 no-print">
        {navContent}
      </aside>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex justify-start bg-black/75 backdrop-blur-[2px] lg:hidden no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseMobile();
          }}
        >
          <aside className="w-[82vw] max-w-[300px] h-full page-enter shadow-2xl">
            {navContent}
          </aside>
        </div>
      ) : null}
    </>
  );
}
