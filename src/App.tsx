import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  Loader2,
  LogOut,
  PackageSearch,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AdminAuthModal } from './components/AdminAuthModal';
import { AppDetailSheet } from './components/AppDetailSheet';
import { BottomNav } from './components/BottomNav';
import { CategoryCard } from './components/CategoryCard';
import { ContactView } from './components/ContactView';
import { EditAppModal } from './components/EditAppModal';
import { RepoSyncModal } from './components/RepoSyncModal';
import { UploadView } from './components/UploadView';
import { getLocalApkFile } from './lib/idbFiles';
import {
  getSessionVisitorId,
  startGlobalMqttPresence,
} from './lib/presence';
import {
  clearLocalPendingApps,
  deleteAppLocal,
  fetchStoreApkRelease,
  incrementDownloadLocal,
  isBackendAvailable,
  loadAppsHybrid,
  type StoreApkRelease,
} from './lib/storage';
import type { AppItem, MainTab } from './types';

interface CategoryGroup {
  title: string;
  apps: AppItem[];
}

export default function App() {
  const [apps, setApps] = useState<AppItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [isStaticMode, setIsStaticMode] = useState(false);
  const [localOnlyIds, setLocalOnlyIds] = useState<Set<string>>(new Set());
  const [unsyncedCount, setUnsyncedCount] = useState(0);
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [refreshingApps, setRefreshingApps] = useState(false);
  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedApp, setSelectedApp] = useState<AppItem | null>(null);
  const [editingApp, setEditingApp] = useState<AppItem | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [onlineCount, setOnlineCount] = useState<number>(1);
  const [toastMsg, setToastMsg] = useState<string>('');
  const [storeRelease, setStoreRelease] = useState<StoreApkRelease | null>(null);

  const isAdmin = Boolean(adminToken);

  const showToast = (msg: string) => {
    setToastMsg(msg);
  };

  useEffect(() => {
    if (!toastMsg) return;
    const timer = window.setTimeout(() => setToastMsg(''), 2600);
    return () => window.clearTimeout(timer);
  }, [toastMsg]);

  const refreshFromRepo = useCallback(async (silent = false) => {
    setRefreshingApps(true);
    try {
      const result = await loadAppsHybrid();
      setApps(result.apps);
      setIsStaticMode(result.isStaticMode);
      setLocalOnlyIds(new Set(result.localOnlyIds));
      setUnsyncedCount(result.unsyncedCount);
      if (!silent) {
        showToast(
          result.unsyncedCount === 0
            ? 'Đã đồng bộ danh sách mới nhất từ Repo'
            : `Vẫn còn ${result.unsyncedCount} thay đổi chưa cập nhật lên Repo`
        );
      }
    } finally {
      setRefreshingApps(false);
    }
  }, []);

  // Fetch apps from backend or static ./apps.json + live GitHub raw
  useEffect(() => {
    let active = true;
    loadAppsHybrid()
      .then((result) => {
        if (active) {
          setApps(result.apps);
          setIsStaticMode(result.isStaticMode);
          setLocalOnlyIds(new Set(result.localOnlyIds));
          setUnsyncedCount(result.unsyncedCount);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    fetchStoreApkRelease().then((rel) => {
      if (active) setStoreRelease(rel);
    });
    return () => {
      active = false;
    };
  }, []);

  // Real-time online presence: SSE + heartbeat when backend exists, global MQTT-over-WSS when static on GitHub Pages / APK
  useEffect(() => {
    let cancelled = false;
    let eventSource: EventSource | null = null;
    let heartbeatTimer: number | null = null;
    let stopGlobalPresence: (() => void) | null = null;
    let leaveHandler: (() => void) | null = null;
    const visitorId = getSessionVisitorId();

    isBackendAvailable().then((hasBackend) => {
      if (cancelled) return;
      if (hasBackend) {
        const sendHeartbeat = () => {
          fetch('/api/presence/heartbeat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ visitorId }),
            cache: 'no-store',
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((data: { online?: number } | null) => {
              if (!cancelled && typeof data?.online === 'number' && data.online > 0) {
                setOnlineCount(data.online);
              }
            })
            .catch(() => {});
        };

        eventSource = new EventSource(
          `/api/presence/stream?visitorId=${encodeURIComponent(visitorId)}`
        );
        eventSource.onmessage = (event) => {
          try {
            const parsed = JSON.parse(event.data);
            if (typeof parsed.online === 'number' && parsed.online > 0) {
              setOnlineCount(parsed.online);
            }
          } catch {
            // ignore malformed event
          }
        };

        sendHeartbeat();
        heartbeatTimer = window.setInterval(sendHeartbeat, 20000);

        leaveHandler = () => {
          try {
            if (navigator.sendBeacon) {
              navigator.sendBeacon(
                '/api/presence/leave',
                new Blob([JSON.stringify({ visitorId })], {
                  type: 'application/json',
                })
              );
            }
          } catch {
            // ignore beacon errors
          }
        };
        window.addEventListener('pagehide', leaveHandler);
        window.addEventListener('beforeunload', leaveHandler);
      } else {
        stopGlobalPresence = startGlobalMqttPresence(visitorId, (count) => {
          if (!cancelled) {
            setOnlineCount(count);
          }
        });
      }
    });

    return () => {
      cancelled = true;
      eventSource?.close();
      if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
      if (leaveHandler) {
        window.removeEventListener('pagehide', leaveHandler);
        window.removeEventListener('beforeunload', leaveHandler);
        leaveHandler();
      }
      stopGlobalPresence?.();
    };
  }, []);

  const counts = useMemo(() => {
    return {
      all: apps.length,
      mobile: apps.filter((a) => a.platform === 'mobile' || a.platform === 'both').length,
      tv: apps.filter((a) => a.platform === 'tv' || a.platform === 'both').length,
      custom: apps.filter((a) => a.isCustom).length,
    };
  }, [apps]);

  const existingCategories = useMemo(() => {
    return Array.from(new Set(apps.map((a) => a.category)));
  }, [apps]);

  const customApps = useMemo(() => {
    return apps.filter((a) => a.isCustom);
  }, [apps]);

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return apps.filter((app) => {
      if (activeTab === 'mobile' && app.platform === 'tv') return false;
      if (activeTab === 'tv' && app.platform === 'mobile') return false;
      if (!q) return true;
      return (
        app.name.toLowerCase().includes(q) ||
        app.category.toLowerCase().includes(q) ||
        (app.description || '').toLowerCase().includes(q) ||
        (app.githubRepo || '').toLowerCase().includes(q)
      );
    });
  }, [apps, activeTab, searchQuery]);

  const featuredApp = useMemo(() => {
    if (activeTab !== 'home' || searchQuery.trim()) return null;
    return apps.find((a) => a.featured) || null;
  }, [apps, activeTab, searchQuery]);

  const groupedCategories = useMemo<CategoryGroup[]>(() => {
    const map = new Map<string, AppItem[]>();
    for (const app of filteredApps) {
      // Keep featured app in standalone top card on home when not searching
      if (featuredApp && app.id === featuredApp.id) continue;
      const list = map.get(app.category) || [];
      list.push(app);
      map.set(app.category, list);
    }
    return Array.from(map.entries()).map(([title, list]) => ({
      title,
      apps: list,
    }));
  }, [filteredApps, featuredApp]);

  const handleDirectDownload = async (app: AppItem) => {
    const url = app.downloadUrl;

    if (url.startsWith('idb://')) {
      try {
        const stored = await getLocalApkFile(url);
        if (!stored) {
          showToast(
            'Không tìm thấy tệp APK trong bộ nhớ trình duyệt. Hãy tải lên lại.'
          );
          return;
        }
        const blobUrl = URL.createObjectURL(stored.blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.setAttribute('download', stored.fileName || `${app.name}.apk`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
      } catch {
        showToast('Không thể đọc tệp APK từ bộ nhớ trình duyệt');
        return;
      }
    } else if (
      url.startsWith('./apk/') ||
      url.startsWith('/apk/') ||
      url.startsWith('/api/files/')
    ) {
      try {
        const check = await fetch(url, { method: 'HEAD' });
        if (!check.ok) {
          showToast(
            'Tệp APK không còn trong thư mục apk hoặc trên máy chủ. Vui lòng Sửa và tải tệp lên lại.'
          );
          return;
        }
      } catch {
        // Proceed with direct download attempt
      }
      const cleanName = app.name.replace(/[^\w.\-]+/g, '_');
      const downloadName = cleanName.toLowerCase().endsWith('.apk')
        ? cleanName
        : `${cleanName}.apk`;
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', downloadName);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else if (url.startsWith('blob:')) {
      try {
        const check = await fetch(url);
        if (!check.ok) throw new Error('Expired');
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `${app.name}.apk`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } catch {
        showToast(
          'Liên kết tệp tạm đã hết hạn. Vui lòng Sửa và tải lại tệp APK.'
        );
        return;
      }
    } else {
      const lowerUrl = url.toLowerCase();
      const isDirectApk =
        lowerUrl.includes('.apk') || lowerUrl.includes('/releases/download/');
      const link = document.createElement('a');
      link.href = url;
      if (isDirectApk) {
        const cleanName = app.name.replace(/[^\w.\-]+/g, '_');
        link.setAttribute(
          'download',
          cleanName.toLowerCase().endsWith('.apk')
            ? cleanName
            : `${cleanName}.apk`
        );
      } else {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    const nextDownloads = (app.downloads || 0) + 1;
    setApps((prev) =>
      prev.map((item) =>
        item.id === app.id ? { ...item, downloads: nextDownloads } : item
      )
    );
    if (selectedApp?.id === app.id) {
      setSelectedApp((prev) =>
        prev ? { ...prev, downloads: nextDownloads } : null
      );
    }

    if (isStaticMode) {
      incrementDownloadLocal(app.id, nextDownloads);
    } else {
      fetch(`/api/apps/${encodeURIComponent(app.id)}/download`, {
        method: 'POST',
      }).catch(() => {});
    }

    showToast(`Đang tải xuống ${app.name}`);
  };

  const handleCopyLink = async (app: AppItem) => {
    if (app.downloadUrl.startsWith('idb://')) {
      showToast('Tệp APK lưu cục bộ trên trình duyệt này (không có link công khai)');
      return;
    }
    const fullUrl =
      app.downloadUrl.startsWith('/') || app.downloadUrl.startsWith('./')
        ? new URL(app.downloadUrl, window.location.href).href
        : app.downloadUrl;
    try {
      await navigator.clipboard.writeText(fullUrl);
      showToast(`Đã sao chép liên kết ${app.name}`);
    } catch {
      showToast('Không thể sao chép tự động');
    }
  };

  const handleDeleteApp = async (app: AppItem) => {
    if (!isAdmin) {
      setShowAdminModal(true);
      showToast('Chỉ Admin mới có quyền xóa ứng dụng');
      return;
    }

    if (isStaticMode) {
      deleteAppLocal(app.id);
      setApps((prev) => prev.filter((item) => item.id !== app.id));
      if (selectedApp?.id === app.id) setSelectedApp(null);
      await refreshFromRepo(true);
      setShowSyncModal(true);
      showToast(`Đã xóa ${app.name} — hãy đồng bộ public/apps.json lên GitHub`);
      return;
    }

    try {
      const res = await fetch(`/api/apps/${encodeURIComponent(app.id)}`, {
        method: 'DELETE',
        headers: adminToken
          ? { Authorization: `Bearer ${adminToken}` }
          : undefined,
      });
      if (res.status === 401) {
        setAdminToken(null);
        setShowAdminModal(true);
        showToast('Phiên Admin đã hết hạn, vui lòng đăng nhập lại');
        return;
      }
      if (!res.ok) throw new Error('Delete failed');
      const data = (await res.json()) as {
        githubSync?: { enabled?: boolean; synced?: boolean; error?: string };
      };
      setApps((prev) => prev.filter((item) => item.id !== app.id));
      if (selectedApp?.id === app.id) setSelectedApp(null);
      showToast(
        data.githubSync?.synced
          ? `Đã xóa ${app.name} và tự động đồng bộ public/apps.json lên GitHub`
          : data.githubSync?.error
            ? `Đã xóa ${app.name} (lỗi đẩy GitHub: ${data.githubSync.error})`
            : `Đã xóa ${app.name}`
      );
    } catch {
      showToast('Không thể xóa ứng dụng');
    }
  };

  const handleAppCreated = (
    newApp: AppItem,
    meta?: { githubSynced?: boolean; githubSyncError?: string }
  ) => {
    setApps((prev) => [newApp, ...prev]);
    if (isStaticMode) {
      setLocalOnlyIds((prev) => new Set(prev).add(newApp.id));
      setUnsyncedCount((c) => c + 1);
      setShowSyncModal(true);
      showToast(`Đã lưu ${newApp.name} trên máy — hãy đồng bộ lên Repo`);
    } else {
      showToast(
        meta?.githubSynced
          ? `Đã thêm ${newApp.name} và tự động đồng bộ lên public/apps.json trên GitHub`
          : meta?.githubSyncError
            ? `Đã lưu ${newApp.name} cục bộ (${meta.githubSyncError})`
            : `Đã thêm ${newApp.name}`
      );
    }
  };

  const handleAppUpdated = (
    updatedApp: AppItem,
    meta?: { githubSynced?: boolean; githubSyncError?: string }
  ) => {
    setApps((prev) =>
      prev.map((item) => (item.id === updatedApp.id ? updatedApp : item))
    );
    if (selectedApp?.id === updatedApp.id) {
      setSelectedApp(updatedApp);
    }
    if (isStaticMode) {
      setLocalOnlyIds((prev) => new Set(prev).add(updatedApp.id));
      setUnsyncedCount((c) => Math.max(1, c));
      setShowSyncModal(true);
      showToast(`Đã cập nhật ${updatedApp.name} — hãy đồng bộ lên Repo`);
    } else {
      showToast(
        meta?.githubSynced
          ? `Đã cập nhật ${updatedApp.name} và tự động đồng bộ public/apps.json`
          : meta?.githubSyncError
            ? `Đã cập nhật ${updatedApp.name} cục bộ (${meta.githubSyncError})`
            : `Đã cập nhật ${updatedApp.name}`
      );
    }
  };

  const getTabHeading = () => {
    if (activeTab === 'mobile') return 'Ứng dụng Mobile';
    if (activeTab === 'tv') return 'Ứng dụng Android TV';
    if (activeTab === 'contact') return 'Liên hệ & Góp ý';
    if (activeTab === 'upload') return 'Tải lên & GitHub';
    return 'TApp';
  };

  return (
    <div className="min-h-screen bg-[#f1f5f9] text-slate-900 pb-32">
      {/* Compact Sticky Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200/90">
        <div className="max-w-6xl mx-auto h-full px-4 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              setActiveTab('home');
              setSearchQuery('');
            }}
            className="inline-flex items-center gap-2 text-base sm:text-lg font-extrabold tracking-tight text-[#0d47a1] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-lg"
          >
            <img
              src="./icon.svg"
              alt="TApp icon"
              className="w-7 h-7 rounded-lg shadow-xs shrink-0"
            />
            <span>TApp</span>
          </button>

          {activeTab !== 'upload' && activeTab !== 'contact' ? (
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm ứng dụng, phiên bản..."
                aria-label="Tìm kiếm ứng dụng"
                className="w-full h-9 pl-9 pr-8 rounded-xl bg-slate-100 hover:bg-slate-200/70 focus:bg-white border border-transparent focus:border-blue-600 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none transition-colors"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Xóa tìm kiếm"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-full text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : null}
            </div>
          ) : (
            <div className="flex-1" />
          )}

          <div className="flex items-center gap-2 shrink-0">
            {isAdmin ? (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setActiveTab(activeTab === 'upload' ? 'home' : 'upload')
                  }
                  className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#0d47a1] hover:bg-[#1565c0] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {activeTab === 'upload' ? 'Về trang chủ' : 'Tải lên APK'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdminToken(null);
                    setEditingApp(null);
                    if (activeTab === 'upload') setActiveTab('home');
                    showToast('Đã đăng xuất Admin');
                  }}
                  title="Đăng xuất Admin"
                  aria-label="Đăng xuất Admin"
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span className="hidden sm:inline">Admin</span>
                  <LogOut className="w-3.5 h-3.5 text-emerald-700" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowAdminModal(true)}
                title="Đăng nhập Admin để tải lên, sửa, xóa"
                aria-label="Đăng nhập Admin"
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <Shield className="w-4 h-4 text-[#0d47a1]" />
                <span>Admin</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Toast feedback */}
      {toastMsg ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2 whitespace-nowrap"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      ) : null}

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-3 sm:px-5 pt-4 sm:pt-6 space-y-5">
        {isAdmin && isStaticMode && unsyncedCount > 0 ? (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-amber-950 leading-relaxed">
              <strong>{unsyncedCount} thay đổi chưa đồng bộ lên Repo:</strong>{' '}
              Liên kết mới hiện chỉ hiển thị trên máy này. Cập nhật{' '}
              <code>public/apps.json</code> trên GitHub để chia sẻ cho mọi người.
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  void refreshFromRepo(false);
                }}
                disabled={refreshingApps}
                className="h-9 px-3 rounded-xl border border-amber-300 bg-white hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${refreshingApps ? 'animate-spin' : ''}`}
                />
                <span>Làm mới</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSyncModal(true)}
                className="h-9 px-3.5 rounded-xl bg-[#0d47a1] hover:bg-[#1565c0] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span>Đồng bộ GitHub</span>
              </button>
            </div>
          </div>
        ) : null}

        {/* Contextual Section Title for Mobile / TV tabs */}
        {activeTab === 'mobile' || activeTab === 'tv' ? (
          <div className="flex items-center justify-between gap-3 px-1">
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900">
                {getTabHeading()}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {filteredApps.length} ứng dụng sẵn sàng tải về trực tiếp
              </p>
            </div>
          </div>
        ) : null}

        {/* Attached TApp Android APK Release Card on Homepage */}
        {activeTab === 'home' && !searchQuery.trim() ? (
          <section className="rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="./icon.svg"
                  alt="TApp Android APK"
                  className="w-11 h-11 rounded-xl shrink-0 shadow-xs"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-bold text-sm sm:text-[15px] text-slate-900 truncate">
                      TApp cho Android (.APK)
                    </h2>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-[#0d47a1] border border-blue-200/70 tabular-nums">
                      {storeRelease?.tagName || 'v1.0.0'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 truncate mt-0.5 tabular-nums">
                    {storeRelease?.apkUrl
                      ? `Bản Release chính thức${storeRelease.apkSize ? ` · ${storeRelease.apkSize}` : ''} · Tải về cài đặt ngay`
                      : 'Bản đóng gói Android từ GitHub Releases (tự động build qua Actions)'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={
                    storeRelease?.releaseUrl ||
                    'https://github.com/ahihibebe/tapp/releases'
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Xem trang GitHub Releases"
                  className="hidden sm:inline-flex items-center gap-1 h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Release</span>
                </a>
                {storeRelease?.apkUrl ? (
                  <a
                    href={storeRelease.apkUrl}
                    download={storeRelease.apkName || 'TApp.apk'}
                    onClick={() => showToast('Đang tải xuống TApp.apk')}
                    className="h-9 px-3.5 rounded-xl bg-[#16a34a] hover:bg-[#15803d] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>Tải APK</span>
                  </a>
                ) : (
                  <a
                    href={
                      storeRelease?.releaseUrl ||
                      'https://github.com/ahihibebe/tapp/releases'
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-3.5 rounded-xl bg-[#0d47a1] hover:bg-[#1565c0] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Xem Release</span>
                  </a>
                )}
              </div>
            </div>
          </section>
        ) : null}

        {activeTab === 'contact' ? (
          <ContactView onNotify={showToast} />
        ) : activeTab === 'upload' && isAdmin ? (
          <UploadView
            existingCategories={existingCategories}
            customApps={customApps}
            allApps={apps}
            isStaticMode={isStaticMode}
            adminToken={adminToken}
            localOnlyIds={localOnlyIds}
            onOpenSyncModal={
              isStaticMode ? () => setShowSyncModal(true) : undefined
            }
            onAppCreated={handleAppCreated}
            onEditApp={setEditingApp}
            onDeleteApp={handleDeleteApp}
            onDownloadApp={handleDirectDownload}
          />
        ) : loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-500">
            <Loader2 className="w-7 h-7 animate-spin text-[#0d47a1]" />
            <span className="text-sm font-medium">Đang tải kho ứng dụng...</span>
          </div>
        ) : filteredApps.length === 0 ? (
          <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center">
            <PackageSearch className="w-10 h-10 text-slate-300 mx-auto mb-2.5" />
            <p className="text-sm font-semibold text-slate-800">
              {searchQuery
                ? 'Không tìm thấy ứng dụng phù hợp'
                : 'Chưa có ứng dụng nào được tải lên'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {searchQuery
                ? 'Thử từ khóa khác để tìm kiếm trong kho ứng dụng.'
                : isAdmin
                  ? 'Hãy thêm tệp .APK, kho GitHub hoặc liên kết tải trực tiếp ở mục Tải lên.'
                  : 'Quản trị viên sẽ sớm cập nhật ứng dụng mới vào kho.'}
            </p>
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mt-4 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold"
              >
                Xóa bộ lọc
              </button>
            ) : isAdmin ? (
              <button
                type="button"
                onClick={() => setActiveTab('upload')}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0d47a1] hover:bg-[#1565c0] text-white text-xs font-semibold transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Tải lên ứng dụng</span>
              </button>
            ) : null}
          </div>
        ) : (
          <div className="space-y-5">
            {/* Standalone Featured Top Card */}
            {featuredApp ? (
              <CategoryCard
                title="ĐỀ XUẤT"
                apps={[featuredApp]}
                isAdmin={isAdmin}
                localOnlyIds={localOnlyIds}
                onDownload={handleDirectDownload}
                onSelectApp={setSelectedApp}
                onCopyLink={handleCopyLink}
                onEditApp={setEditingApp}
                onDeleteApp={handleDeleteApp}
                showPlatformText={true}
                standalone={true}
              />
            ) : null}

            {/* Categorized App Cards Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
              {groupedCategories.map((group) => (
                <CategoryCard
                  key={group.title}
                  title={group.title}
                  apps={group.apps}
                  isAdmin={isAdmin}
                  localOnlyIds={localOnlyIds}
                  onDownload={handleDirectDownload}
                  onSelectApp={setSelectedApp}
                  onCopyLink={handleCopyLink}
                  onEditApp={setEditingApp}
                  onDeleteApp={handleDeleteApp}
                  showPlatformText={activeTab === 'home'}
                />
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Live Online Counter Pill */}
      <div
        className="fixed bottom-[96px] right-4 z-30 bg-[#16a34a] text-white px-3.5 py-1.5 rounded-full shadow-md flex items-center gap-2 text-xs font-bold tabular-nums select-none"
        aria-label={`${onlineCount} người đang trực tuyến`}
      >
        <span
          className="w-2 h-2 rounded-full bg-emerald-200 animate-pulse"
          aria-hidden="true"
        />
        <span>{onlineCount} online</span>
      </div>

      {/* Bottom Tab Bar */}
      <BottomNav
        activeTab={activeTab}
        onChangeTab={(tab) => {
          if (tab === 'upload' && !isAdmin) {
            setShowAdminModal(true);
            return;
          }
          setActiveTab(tab);
        }}
        isAdmin={isAdmin}
        counts={counts}
      />

      {/* App Detail Modal / Bottom Sheet */}
      <AppDetailSheet
        app={selectedApp}
        isAdmin={isAdmin}
        onClose={() => setSelectedApp(null)}
        onDownload={handleDirectDownload}
        onCopyLink={handleCopyLink}
        onEdit={(app) => {
          setSelectedApp(null);
          setEditingApp(app);
        }}
        onDelete={handleDeleteApp}
      />

      {/* Edit App Modal (Admin only) */}
      <EditAppModal
        app={isAdmin ? editingApp : null}
        existingCategories={existingCategories}
        isStaticMode={isStaticMode}
        adminToken={adminToken}
        onClose={() => setEditingApp(null)}
        onSaved={handleAppUpdated}
      />

      {/* Admin Login / Setup Modal */}
      <AdminAuthModal
        open={showAdminModal}
        isStaticMode={isStaticMode}
        onClose={() => setShowAdminModal(false)}
        onAuthenticated={(token) => {
          setAdminToken(token);
          showToast('Đã mở khóa quyền Admin');
        }}
      />

      {/* GitHub Repo Sync Modal (Static Mode) */}
      <RepoSyncModal
        open={showSyncModal}
        apps={apps}
        unsyncedCount={unsyncedCount}
        refreshing={refreshingApps}
        onClose={() => setShowSyncModal(false)}
        onRefreshFromRepo={() => refreshFromRepo(false)}
        onDiscardLocalChanges={async () => {
          clearLocalPendingApps();
          await refreshFromRepo(false);
          setShowSyncModal(false);
        }}
      />
    </div>
  );
}
