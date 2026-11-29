import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  X,
} from 'lucide-react';
import { buildShareableAppsJson, getRepoEditAppsUrl } from '../lib/storage';
import type { AppItem } from '../types';

interface RepoSyncModalProps {
  open: boolean;
  apps: AppItem[];
  unsyncedCount: number;
  refreshing: boolean;
  onClose: () => void;
  onRefreshFromRepo: () => Promise<void>;
  onDiscardLocalChanges?: () => Promise<void>;
}

export const RepoSyncModal: React.FC<RepoSyncModalProps> = ({
  open,
  apps,
  unsyncedCount,
  refreshing,
  onClose,
  onRefreshFromRepo,
  onDiscardLocalChanges,
}) => {
  const [copied, setCopied] = useState(false);

  const { json, excludedLocalApkCount } = useMemo(
    () => buildShareableAppsJson(apps),
    [apps]
  );

  if (!open) return null;

  const editUrl = getRepoEditAppsUrl();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback: user can copy from preview block
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'apps.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="repo-sync-title"
    >
      <div
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-2xl shadow-xl border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sticky top-0 z-10 bg-gradient-to-r from-[#0d47a1] to-[#1976d2] px-5 py-3.5 flex items-center justify-between gap-3">
          <h2
            id="repo-sync-title"
            className="text-white font-bold text-sm tracking-wide uppercase"
          >
            Đồng bộ lên GitHub Repo
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="p-5 space-y-4">
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed space-y-1">
            {unsyncedCount > 0 ? (
              <>
                <p>
                  Đang có <strong>{unsyncedCount} thay đổi</strong> chỉ lưu tạm
                  trên trình duyệt này. Trang tĩnh <code>github.io</code> không
                  thể dùng biến <code>GITHUB_TOKEN</code> của AI Studio để tự
                  ghi lên GitHub.
                </p>
                <p>
                  Hãy bấm nút bên dưới để dán vào <code>public/apps.json</code>{' '}
                  trên GitHub, hoặc vào <strong>trang xem trước AI Studio</strong>{' '}
                  (có máy chủ gắn sẵn <code>GITHUB_TOKEN</code>) để tự động đẩy
                  mỗi khi thêm ứng dụng.
                </p>
              </>
            ) : (
              <span>
                Tất cả ứng dụng công khai đã khớp với repo GitHub. Bạn vẫn có
                thể sao chép hoặc tải xuống tệp <code>apps.json</code> bên dưới.
              </span>
            )}
          </div>

          {excludedLocalApkCount > 0 ? (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800 flex items-start gap-2 leading-relaxed">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>
                Có {excludedLocalApkCount} ứng dụng đang dùng tệp APK lưu cục bộ
                trong trình duyệt này nên không thể chia sẻ qua link công khai.
                Hãy dùng liên kết tải trực tiếp hoặc tải tệp APK vào thư mục{' '}
                <code>public/apk/</code> trên GitHub.
              </span>
            </div>
          ) : null}

          <div className="space-y-2.5">
            <a
              href={editUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                void handleCopy();
              }}
              className="w-full h-11 px-4 rounded-xl bg-[#0d47a1] hover:bg-[#1565c0] text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xs transition-colors"
            >
              <ExternalLink className="w-4 h-4 shrink-0" />
              <span>Sao chép JSON &amp; Mở GitHub sửa public/apps.json</span>
            </a>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copied ? 'Đã sao chép' : 'Sao chép JSON'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadJson}
                className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tải tệp apps.json</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Nội dung public/apps.json
              </span>
              <div className="flex items-center gap-3">
                {unsyncedCount > 0 && onDiscardLocalChanges ? (
                  <button
                    type="button"
                    onClick={() => {
                      void onDiscardLocalChanges();
                    }}
                    disabled={refreshing}
                    className="text-xs font-semibold text-rose-600 hover:underline disabled:opacity-60"
                  >
                    Bỏ bản tạm
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    void onRefreshFromRepo();
                  }}
                  disabled={refreshing}
                  className="text-xs font-semibold text-[#0d47a1] hover:underline inline-flex items-center gap-1 disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                  />
                  <span>Kiểm tra đồng bộ</span>
                </button>
              </div>
            </div>
            <pre className="max-h-40 overflow-auto rounded-xl bg-slate-900 text-slate-100 p-3 text-[11px] font-mono leading-relaxed select-all">
              {json}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
