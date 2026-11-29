import React from 'react';
import { Home, MessageCircle, PlusCircle, Smartphone, Tv } from 'lucide-react';
import type { MainTab } from '../types';

interface BottomNavProps {
  activeTab: MainTab;
  onChangeTab: (tab: MainTab) => void;
  isAdmin: boolean;
  counts: {
    all: number;
    mobile: number;
    tv: number;
    custom: number;
  };
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onChangeTab,
  isAdmin,
  counts,
}) => {
  const allItems: Array<{
    id: MainTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'home', label: 'Trang chủ', icon: Home, count: counts.all },
    { id: 'mobile', label: 'Mobile', icon: Smartphone, count: counts.mobile },
    { id: 'tv', label: 'Android TV', icon: Tv, count: counts.tv },
    { id: 'contact', label: 'Liên hệ', icon: MessageCircle },
    { id: 'upload', label: 'Tải lên', icon: PlusCircle, count: counts.custom },
  ];

  const items = isAdmin ? allItems : allItems.filter((item) => item.id !== 'upload');

  return (
    <nav
      aria-label="Điều hướng chính"
      className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe shadow-[0_-2px_10px_rgba(15,23,42,0.04)]"
    >
      <div
        className={`max-w-4xl mx-auto grid h-14 pt-0.5 ${
          isAdmin ? 'grid-cols-5' : 'grid-cols-4'
        }`}
      >
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${
                isActive
                  ? 'text-[#0d47a1] font-semibold'
                  : 'text-slate-500 hover:text-slate-800 font-medium'
              }`}
            >
              {isActive ? (
                <span
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-[#0d47a1]"
                  aria-hidden="true"
                />
              ) : null}
              <Icon
                className={`w-5 h-5 ${
                  isActive ? 'stroke-[2.3]' : 'stroke-[1.8]'
                }`}
              />
              <span className="text-[11px] leading-tight tracking-tight">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>

      <div className="border-t border-slate-100/80 py-1.5 text-center select-none">
        <span className="inline-block text-[11px] font-medium text-slate-500 opacity-40 tracking-wide">
          Deside by Trường
        </span>
      </div>
    </nav>
  );
};
