import React from 'react';
import type { AppSection } from '../core/types';
import { Icon3D, type Icon3DName } from './Icon3D';

interface MobileBottomNavProps {
  activeSection: AppSection | 'ask_data';
  onSelect: (section: AppSection) => void;
  onOpenWaste: () => void;
}

const ITEMS: { id: AppSection | 'waste'; label: string; icon: Icon3DName }[] = [
  { id: 'dashboard', label: 'الرئيسية', icon: 'home' },
  { id: 'inventory', label: 'الخامات', icon: 'box' },
  { id: 'stocktake', label: 'الجرد', icon: 'clipboard' },
  { id: 'waste', label: 'الهالك', icon: 'trash' },
  { id: 'sales', label: 'المبيعات', icon: 'sales' },
];

export function MobileBottomNav({
  activeSection,
  onSelect,
  onOpenWaste,
}: MobileBottomNavProps) {
  return (
    <nav
      aria-label="أزرار التنقل السفلية"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[#D6AD55]/24 bg-[#0B0B0B]/96 backdrop-blur-md lg:hidden no-print safe-bottom"
    >
      <div className="grid grid-cols-5 px-1 py-1.5">
        {ITEMS.map((item) => {
          const isActive = item.id !== 'waste' && activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => (item.id === 'waste' ? onOpenWaste() : onSelect(item.id))}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-bold transition-all active:scale-95 ${
                isActive
                  ? 'bg-[#D6AD55]/18 text-[#F5C76A]'
                  : 'text-[#C2B29F] hover:text-[#F5EFE5]'
              }`}
            >
              <Icon3D
                name={item.icon}
                size={21}
                tone={item.id === 'waste' ? 'red' : 'gold'}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
