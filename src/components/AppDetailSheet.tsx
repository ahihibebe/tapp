import React, { useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  Github,
  Link2,
  Pencil,
  Smartphone,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import type { AppItem } from '../types';

interface AppDetailSheetProps {
  app: AppItem | null;
  isAdmin?: boolean;
  onClose: () => void;
  onDownload: (app: AppItem) => void;
  onCopyLink: (app: AppItem) => void;
  onEdit?: (app: AppItem) => void;
  onDelete?: (app: AppItem) => void;
}

export const AppDetailSheet: React.FC<AppDetailSheetProps> = ({
  app,
  isAdmin = false,
  onClose,
  onDownload,
  onCopyLink,
  onEdit,
  onDelete,
}) => {
  const [copied, setCopied] = useState(false);

  if (!app) return null;

  const handleCopy = () => {
    onCopyLink(app);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const platformText =
    app.platform === 'tv'
      ? 'Android TV / TV Box'
      : app.platform === 'mobile'
        ? 'Điện thoại Android'
        : 'Mobile & Android TV';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-detail-title"
    >
      <div
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl shadow-xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-3 pb-1">
          <div className="w-10 h-1.5 rounded-full bg-slate-300" />
        </div>

        <div className="px-5 pt-4 pb-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className="w-14 h-14 rounded-2xl flex items-center justify-center text-white font-bold text-lg shrink-0 shadow-xs"
                style={{ backgroundColor: app.iconColor }}
              >
                {app.iconText}
              </div>
              <div className="min-w-0">
                <h2
                  id="app-detail-title"
                  className="text-lg font-bold text-slate-900 leading-snug break-words"
                >
                  {app.name}
                </h2>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  {app.version} · {app.tag}
                  {app.fileSize ? ` · ${app.fileSize}` : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng chi tiết"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
              <span className="text-slate-500 block">Thiết bị hỗ trợ</span>
              <span className="font-semibold text-slate-900 mt-1 flex items-center gap-1.5">
                {app.platform === 'tv' ? (
                  <Tv className="w-3.5 h-3.5 text-blue-600" />
                ) : (
                  <Smartphone className="w-3.5 h-3.5 text-blue-600" />
                )}
                {platformText}
              </span>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
              <span className="text-slate-500 block">Lượt tải xuống</span>
              <span className="font-semibold text-slate-900 mt-1 block tabular-nums">
                {app.downloads.toLocaleString('vi-VN')} lượt
              </span>
            </div>
          </div>

          <div className="mt-4">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Mô tả & Nguồn
            </h3>
            <p className="mt-1.5 text-sm text-slate-700 leading-relaxed">
              {app.description ||
                'Ứng dụng sẵn sàng tải xuống trực tiếp và cài đặt trên thiết bị Android.'}
            </p>
            {app.githubRepo ? (
              <a
                href={`https://github.com/${app.githubRepo}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 mt-2.5 text-xs font-medium text-blue-700 hover:underline"
              >
                <Github className="w-3.5 h-3.5" />
                <span>github.com/{app.githubRepo}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ) : null}
          </div>

          <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2.5 flex items-center justify-between gap-2">
            <span className="font-mono text-xs text-slate-600 truncate">
              {app.downloadUrl.startsWith('idb://')
                ? 'Tệp APK lưu cục bộ trên trình duyệt này'
                : app.downloadUrl.startsWith('/') ||
                    app.downloadUrl.startsWith('./')
                  ? new URL(app.downloadUrl, window.location.href).href
                  : app.downloadUrl}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 flex items-center gap-1 shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Đã chép</span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Sao chép</span>
                </>
              )}
            </button>
          </div>

          <div className="mt-5 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onDownload(app)}
              className="flex-1 h-12 rounded-xl bg-[#16a34a] hover:bg-[#15803d] active:scale-[0.98] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-all"
            >
              <Download className="w-4 h-4 stroke-[2.5]" />
              <span>Tải về trực tiếp</span>
            </button>

            {isAdmin && onEdit ? (
              <button
                type="button"
                onClick={() => onEdit(app)}
                title="Chỉnh sửa ứng dụng"
                aria-label="Sửa ứng dụng"
                className="h-12 px-4 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 font-medium text-sm flex items-center justify-center gap-1.5 transition-colors"
              >
                <Pencil className="w-4 h-4" />
                <span>Sửa</span>
              </button>
            ) : null}

            {isAdmin && onDelete ? (
              <button
                type="button"
                onClick={() => onDelete(app)}
                title="Xóa ứng dụng"
                aria-label="Xóa ứng dụng"
                className="h-12 px-4 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-medium text-sm flex items-center justify-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                <span>Xóa</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};
