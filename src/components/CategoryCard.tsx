import React, { useState } from 'react';
import {
  Check,
  Download,
  Film,
  FolderCog,
  LayoutGrid,
  Link2,
  Package,
  Pencil,
  Trash2,
  Tv,
  Youtube,
} from 'lucide-react';
import type { AppItem } from '../types';

interface CategoryCardProps {
  title: string;
  apps: AppItem[];
  isAdmin?: boolean;
  localOnlyIds?: Set<string>;
  onDownload: (app: AppItem) => void;
  onSelectApp: (app: AppItem) => void;
  onCopyLink: (app: AppItem) => void;
  onEditApp: (app: AppItem) => void;
  onDeleteApp: (app: AppItem) => void;
  showPlatformText?: boolean;
  standalone?: boolean;
}

function getCategoryIcon(category: string) {
  const upper = category.toUpperCase();
  if (upper.includes('YOUTUBE')) return Youtube;
  if (upper.includes('GIAO DIỆN')) return LayoutGrid;
  if (upper.includes('IPTV') || upper.includes('TRUYỀN HÌNH')) return Tv;
  if (upper.includes('PHIM') || upper.includes('GIẢI TRÍ')) return Film;
  if (upper.includes('TIỆN ÍCH') || upper.includes('FILE')) return FolderCog;
  return Package;
}

function getPlatformLabel(platform: AppItem['platform']): string {
  if (platform === 'tv') return 'Android TV';
  if (platform === 'mobile') return 'Mobile';
  return 'Mobile & TV';
}

export const AppRow: React.FC<{
  app: AppItem;
  isAdmin?: boolean;
  isLocalOnly?: boolean;
  onDownload: (app: AppItem) => void;
  onSelectApp: (app: AppItem) => void;
  onCopyLink: (app: AppItem) => void;
  onEditApp: (app: AppItem) => void;
  onDeleteApp: (app: AppItem) => void;
  showPlatformText?: boolean;
}> = ({
  app,
  isAdmin = false,
  isLocalOnly = false,
  onDownload,
  onSelectApp,
  onCopyLink,
  onEditApp,
  onDeleteApp,
  showPlatformText = true,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    onCopyLink(app);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDirectDownload = (e: React.MouseEvent) => {
    e.stopPropagation();
    onDownload(app);
  };

  const handleEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    onEditApp(app);
  };

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    onDeleteApp(app);
  };

  return (
    <div
      onClick={() => onSelectApp(app)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectApp(app);
        }
      }}
      className="flex items-center justify-between gap-2.5 px-3.5 sm:px-4 py-3.5 hover:bg-slate-50/90 active:bg-slate-100/80 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600"
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div
          className="w-11 h-11 rounded-xl flex items-center justify-center text-white font-bold text-sm tracking-tight shrink-0 shadow-xs select-none"
          style={{ backgroundColor: app.iconColor }}
          aria-hidden="true"
        >
          {app.iconText}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="font-semibold text-[15px] leading-snug text-slate-900 truncate">
              {app.name}
            </h3>
          </div>
          <p className="text-xs text-slate-500 truncate mt-0.5 tabular-nums">
            <span>{app.version}</span>
            <span aria-hidden="true"> · </span>
            <span className={app.tag === 'MOD' ? 'text-amber-700 font-medium' : ''}>
              {app.tag}
            </span>
            {app.fileSize ? (
              <>
                <span aria-hidden="true"> · </span>
                <span>{app.fileSize}</span>
              </>
            ) : null}
            {showPlatformText ? (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-slate-600">{getPlatformLabel(app.platform)}</span>
              </>
            ) : null}
            {isLocalOnly ? (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-amber-700 font-semibold">
                  Chỉ máy này (chưa lên repo)
                </span>
              </>
            ) : null}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {isAdmin ? (
          <>
            <button
              type="button"
              onClick={handleEdit}
              title="Chỉnh sửa ứng dụng"
              aria-label={`Sửa ${app.name}`}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 text-slate-600 hover:text-blue-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleDelete}
              title="Xóa ứng dụng"
              aria-label={`Xóa ${app.name}`}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </>
        ) : null}

        <button
          type="button"
          onClick={handleCopy}
          title="Sao chép liên kết tải trực tiếp"
          aria-label={`Sao chép liên kết ${app.name}`}
          className={`${isAdmin ? 'hidden sm:flex' : 'flex'} min-w-[36px] min-h-[36px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600`}
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-emerald-600" />
          ) : (
            <Link2 className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={handleDirectDownload}
          aria-label={`Tải trực tiếp ${app.name}`}
          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#16a34a] hover:bg-[#15803d] active:scale-[0.97] text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-emerald-600"
        >
          <Download className="w-3.5 h-3.5 stroke-[2.5]" />
          <span>Tải</span>
        </button>
      </div>
    </div>
  );
};

export const CategoryCard: React.FC<CategoryCardProps> = ({
  title,
  apps,
  isAdmin = false,
  localOnlyIds,
  onDownload,
  onSelectApp,
  onCopyLink,
  onEditApp,
  onDeleteApp,
  showPlatformText = true,
  standalone = false,
}) => {
  const Icon = getCategoryIcon(title);

  if (standalone) {
    return (
      <section className="rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="divide-y divide-slate-100">
          {apps.map((app) => (
            <AppRow
              key={app.id}
              app={app}
              isAdmin={isAdmin}
              isLocalOnly={Boolean(localOnlyIds?.has(app.id))}
              onDownload={onDownload}
              onSelectApp={onSelectApp}
              onCopyLink={onCopyLink}
              onEditApp={onEditApp}
              onDeleteApp={onDeleteApp}
              showPlatformText={showPlatformText}
            />
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden flex flex-col">
      <header className="bg-gradient-to-r from-[#0d47a1] to-[#1976d2] px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center text-white shrink-0">
            <Icon className="w-4 h-4" />
          </div>
          <h2 className="text-white font-bold text-sm tracking-wide uppercase truncate">
            {title}
          </h2>
        </div>
        <span className="bg-white text-[#0d47a1] font-bold text-xs px-2.5 py-1 rounded-full tabular-nums whitespace-nowrap shrink-0">
          {apps.length} app
        </span>
      </header>

      <div className="divide-y divide-slate-100 flex-1">
        {apps.map((app) => (
          <AppRow
            key={app.id}
            app={app}
            isAdmin={isAdmin}
            isLocalOnly={Boolean(localOnlyIds?.has(app.id))}
            onDownload={onDownload}
            onSelectApp={onSelectApp}
            onCopyLink={onCopyLink}
            onEditApp={onEditApp}
            onDeleteApp={onDeleteApp}
            showPlatformText={showPlatformText}
          />
        ))}
      </div>
    </section>
  );
};
