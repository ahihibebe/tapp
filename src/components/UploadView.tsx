import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileCode2,
  FolderPlus,
  Github,
  Link,
  Loader2,
  Pencil,
  RefreshCw,
  Smartphone,
  Trash2,
  Tv,
  UploadCloud,
} from 'lucide-react';
import { DEFAULT_CATEGORIES, ICON_COLOR_PALETTE } from '../data/defaultApps';
import {
  fetchGithubReleaseHybrid,
  saveAppLocal,
  uploadApkHybrid,
} from '../lib/storage';
import type { AppItem, GitHubReleaseInfo, PlatformType } from '../types';

interface UploadViewProps {
  existingCategories: string[];
  customApps: AppItem[];
  allApps: AppItem[];
  isStaticMode?: boolean;
  adminToken?: string | null;
  localOnlyIds?: Set<string>;
  onOpenSyncModal?: () => void;
  onAppCreated: (
    app: AppItem,
    meta?: { githubSynced?: boolean; githubSyncError?: string }
  ) => void;
  onEditApp: (app: AppItem) => void;
  onDeleteApp: (app: AppItem) => void;
  onDownloadApp: (app: AppItem) => void;
}

type SourceMode = 'file' | 'github' | 'url';

export const UploadView: React.FC<UploadViewProps> = ({
  existingCategories,
  allApps,
  isStaticMode = false,
  adminToken,
  localOnlyIds,
  onOpenSyncModal,
  onAppCreated,
  onEditApp,
  onDeleteApp,
  onDownloadApp,
}) => {
  const [sourceMode, setSourceMode] = useState<SourceMode>(
    isStaticMode ? 'github' : 'file'
  );

  const [name, setName] = useState('');
  const [version, setVersion] = useState('v1.0.0');
  const [category, setCategory] = useState(
    existingCategories[0] || DEFAULT_CATEGORIES[0]
  );
  const [customCategory, setCustomCategory] = useState('');
  const [useCustomCategory, setUseCustomCategory] = useState(false);

  const [platform, setPlatform] = useState<PlatformType>('both');
  const [tag, setTag] = useState<'Miễn phí' | 'MOD' | 'Open Source'>('Miễn phí');
  const [iconColor, setIconColor] = useState(ICON_COLOR_PALETTE[0]);
  const [iconText, setIconText] = useState('');
  const [description, setDescription] = useState('');
  const [downloadUrl, setDownloadUrl] = useState('');
  const [fileSize, setFileSize] = useState('');

  // File upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState('');

  // GitHub fetch state
  const [githubInput, setGithubInput] = useState('');
  const [fetchingGh, setFetchingGh] = useState(false);
  const [ghRelease, setGhRelease] = useState<GitHubReleaseInfo | null>(null);

  // Submit state
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [githubSyncInfo, setGithubSyncInfo] = useState<{
    checked: boolean;
    configured: boolean;
    repo: string;
  }>({ checked: false, configured: false, repo: 'ahihibebe/tapp' });
  const [syncingNow, setSyncingNow] = useState(false);

  useEffect(() => {
    if (isStaticMode) return;
    let active = true;
    fetch('/api/admin/status', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) {
          setGithubSyncInfo({
            checked: true,
            configured: Boolean(data.githubSyncConfigured),
            repo: data.githubRepo || 'ahihibebe/tapp',
          });
        }
      })
      .catch(() => {
        // ignore status error
      });
    return () => {
      active = false;
    };
  }, [isStaticMode]);

  const handleManualGithubSync = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setSyncingNow(true);
    try {
      const res = await fetch('/api/github-sync', {
        method: 'POST',
        headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : undefined,
      });
      const data = (await res.json()) as {
        synced?: boolean;
        repo?: string;
        count?: number;
        error?: string;
      };
      if (!res.ok || !data.synced) {
        throw new Error(data.error || 'Không thể đồng bộ lên GitHub.');
      }
      setSuccessMsg(
        `Đã đồng bộ ${data.count ?? 0} ứng dụng lên public/apps.json tại ${data.repo}.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Không thể đồng bộ lên GitHub.'
      );
    } finally {
      setSyncingNow(false);
    }
  };

  const allCategoryOptions = Array.from(
    new Set([...DEFAULT_CATEGORIES, ...existingCategories])
  );

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg('');
    setSuccessMsg('');
    setUploadingFile(true);

    try {
      const uploaded = await uploadApkHybrid(file, {
        isStaticMode,
        adminToken,
      });
      setUploadedFileName(uploaded.fileName);
      setDownloadUrl(uploaded.downloadUrl);
      setFileSize(uploaded.fileSize);

      if (!name.trim()) {
        const cleanTitle = file.name
          .replace(/\.(apk|xapk|zip|apks)$/i, '')
          .replace(/[_-]+/g, ' ')
          .trim();
        setName(cleanTitle || file.name);
        if (!iconText.trim()) {
          setIconText(cleanTitle.slice(0, 2).toUpperCase());
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Không thể tải tệp lên.'
      );
    } finally {
      setUploadingFile(false);
    }
  };

  const handleFetchGithub = async () => {
    const trimmed = githubInput.trim();
    if (!trimmed) {
      setErrorMsg('Vui lòng nhập tên repo GitHub (VD: yuliskov/SmartTube).');
      return;
    }

    setErrorMsg('');
    setSuccessMsg('');
    setFetchingGh(true);
    setGhRelease(null);

    try {
      const info = await fetchGithubReleaseHybrid(trimmed, adminToken);
      setGhRelease(info);
      setVersion(info.tagName.startsWith('v') ? info.tagName : `v${info.tagName}`);
      setTag('Open Source');

      if (!name.trim()) {
        const repoShort = info.repo.split('/')[1] || info.name;
        setName(repoShort);
        setIconText(repoShort.slice(0, 2).toUpperCase());
      }

      const apkAsset = info.assets.find((a) =>
        a.name.toLowerCase().endsWith('.apk')
      );
      const chosen = apkAsset || info.assets[0];
      if (chosen) {
        setDownloadUrl(chosen.downloadUrl);
        const mb = chosen.size / (1024 * 1024);
        setFileSize(mb >= 1 ? `${mb.toFixed(1)} MB` : `${(chosen.size / 1024).toFixed(0)} KB`);
      } else {
        setDownloadUrl(`https://github.com/${info.repo}/releases/latest`);
      }

      if (!description.trim() && info.body) {
        setDescription(info.body.replace(/[#*`]/g, '').slice(0, 180));
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Lỗi kết nối tới GitHub.'
      );
    } finally {
      setFetchingGh(false);
    }
  };

  const handleSelectGhAsset = (asset: GitHubReleaseInfo['assets'][number]) => {
    setDownloadUrl(asset.downloadUrl);
    const mb = asset.size / (1024 * 1024);
    setFileSize(
      mb >= 1 ? `${mb.toFixed(1)} MB` : `${(asset.size / 1024).toFixed(0)} KB`
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const finalCategory = useCustomCategory
      ? customCategory.trim().toUpperCase()
      : category;

    if (!name.trim()) {
      setErrorMsg('Vui lòng nhập tên ứng dụng.');
      return;
    }
    if (!downloadUrl.trim()) {
      setErrorMsg('Vui lòng tải tệp lên hoặc nhập liên kết tải trực tiếp.');
      return;
    }
    if (!finalCategory) {
      setErrorMsg('Vui lòng chọn hoặc nhập tên mục ứng dụng.');
      return;
    }

    setSubmitting(true);
    try {
      let createdApp: AppItem | null = null;

      let githubSynced = false;
      let githubSyncError: string | undefined;

      if (!isStaticMode) {
        const res = await fetch('/api/apps', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
          },
          body: JSON.stringify({
            name: name.trim(),
            version: version.trim() || 'v1.0.0',
            category: finalCategory,
            platform,
            tag,
            iconColor,
            iconText: (iconText.trim() || name.trim().slice(0, 2)).toUpperCase(),
            downloadUrl: downloadUrl.trim(),
            githubRepo: sourceMode === 'github' ? ghRelease?.repo : undefined,
            fileSize: fileSize.trim() || undefined,
            description: description.trim() || undefined,
          }),
        });
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || 'Không thể lưu ứng dụng.');
          }
          createdApp = data.app as AppItem;
          githubSynced = Boolean(data.githubSync?.synced);
          githubSyncError = data.githubSync?.error;
        }
      }

      if (!createdApp) {
        const rawVer = version.trim() || 'v1.0.0';
        createdApp = {
          id: `custom-${Date.now().toString(36)}`,
          name: name.trim(),
          version: rawVer.startsWith('v') ? rawVer : `v${rawVer}`,
          tag,
          category: finalCategory,
          platform,
          iconText: (iconText.trim() || name.trim().slice(0, 2)).toUpperCase(),
          iconColor,
          downloadUrl: downloadUrl.trim(),
          githubRepo: sourceMode === 'github' ? ghRelease?.repo : undefined,
          fileSize: fileSize.trim() || 'APK',
          description:
            description.trim() ||
            'Ứng dụng được thêm trực tiếp trên trình duyệt.',
          downloads: 0,
          isCustom: true,
          createdAt: new Date().toISOString(),
        };
        saveAppLocal(createdApp);
      }

      onAppCreated(createdApp, { githubSynced, githubSyncError });
      setSuccessMsg(
        isStaticMode
          ? `Đã lưu "${createdApp.name}" trên máy này. Cập nhật public/apps.json trên GitHub để mọi người đều thấy.`
          : githubSynced
            ? `Đã thêm "${createdApp.name}" và tự động đồng bộ lên public/apps.json trên GitHub!`
            : githubSyncError
              ? `Đã lưu "${createdApp.name}" vào public/apps.json cục bộ (chưa đẩy được lên GitHub: ${githubSyncError}).`
              : `Đã thêm "${createdApp.name}" vào public/apps.json trên máy chủ!`
      );
      setName('');
      setIconText('');
      setDescription('');
      setDownloadUrl('');
      setFileSize('');
      setUploadedFileName('');
      setGhRelease(null);
      setGithubInput('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Đã xảy ra lỗi khi lưu ứng dụng.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(allApps, null, 2)], {
      type: 'application/json',
    });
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
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Upload Form Card */}
        <section className="lg:col-span-7 rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden">
          <header className="bg-gradient-to-r from-[#0d47a1] to-[#1976d2] px-5 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center text-white">
                <UploadCloud className="w-4 h-4" />
              </div>
              <h2 className="text-white font-bold text-sm tracking-wide uppercase">
                Tải ứng dụng lên kho
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenSyncModal || handleExportJson}
              className="bg-white/15 hover:bg-white/25 text-white text-xs font-medium px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>{onOpenSyncModal ? 'Đồng bộ Repo' : 'Xuất apps.json'}</span>
            </button>
          </header>

          <form onSubmit={handleSubmit} className="p-5 space-y-5">
            {isStaticMode ? (
              <div className="rounded-xl px-3.5 py-2.5 text-xs bg-amber-50 border border-amber-200 text-amber-900 leading-relaxed">
                Bạn đang thao tác trên <strong>trang tĩnh GitHub Pages</strong>{' '}
                (không dùng được <code>GITHUB_TOKEN</code> của máy chủ AI
                Studio). Để <strong>tự động đẩy lên GitHub</strong>, hãy mở
                trang ứng dụng trên AI Studio để tải lên; hoặc thêm tại đây rồi
                dán vào <code>public/apps.json</code>.
              </div>
            ) : null}
            {!isStaticMode && githubSyncInfo.checked ? (
              <div
                className={`rounded-xl px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 border ${
                  githubSyncInfo.configured
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <span className="leading-relaxed">
                  {githubSyncInfo.configured ? (
                    <>
                      Tự động đồng bộ <code>public/apps.json</code> lên{' '}
                      <strong>{githubSyncInfo.repo}</strong>: <strong>Đang bật</strong>
                    </>
                  ) : (
                    <>
                      Đang lưu vào <code>public/apps.json</code> trên máy chủ. Thêm{' '}
                      <code>GITHUB_TOKEN</code> vào Secrets để tự đẩy lên{' '}
                      <strong>{githubSyncInfo.repo}</strong>.
                    </>
                  )}
                </span>
                {githubSyncInfo.configured ? (
                  <button
                    type="button"
                    onClick={handleManualGithubSync}
                    disabled={syncingNow}
                    className="shrink-0 h-8 px-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold inline-flex items-center gap-1 disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${syncingNow ? 'animate-spin' : ''}`}
                    />
                    <span>Đồng bộ ngay</span>
                  </button>
                ) : null}
              </div>
            ) : null}
            {/* Source Mode Switcher */}
            <div>
              <span className="block text-xs font-semibold text-slate-600 mb-2">
                Nguồn ứng dụng
              </span>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setSourceMode('file')}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                    sourceMode === 'file'
                      ? 'bg-white text-[#0d47a1] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>Tải tệp APK</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode('github')}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                    sourceMode === 'github'
                      ? 'bg-white text-[#0d47a1] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Github className="w-3.5 h-3.5" />
                  <span>GitHub Repo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode('url')}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                    sourceMode === 'url'
                      ? 'bg-white text-[#0d47a1] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Link className="w-3.5 h-3.5" />
                  <span>Link trực tiếp</span>
                </button>
              </div>
            </div>

            {/* Source Input Area */}
            {sourceMode === 'file' ? (
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".apk,.xapk,.apks,.zip,application/vnd.android.package-archive"
                  className="hidden"
                  onChange={(e) => handleFileChange(e.target.files?.[0])}
                />
                <div
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleFileChange(e.dataTransfer.files?.[0]);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-2xl p-5 text-center cursor-pointer transition-colors bg-slate-50/70 hover:bg-blue-50/40"
                >
                  {uploadingFile ? (
                    <div className="flex flex-col items-center gap-2 text-blue-700">
                      <Loader2 className="w-7 h-7 animate-spin" />
                      <span className="text-sm font-medium">
                        Đang tải tệp lên máy chủ...
                      </span>
                    </div>
                  ) : uploadedFileName ? (
                    <div className="flex flex-col items-center gap-1.5 text-emerald-700">
                      <CheckCircle2 className="w-7 h-7" />
                      <span className="text-sm font-semibold">
                        {uploadedFileName}
                      </span>
                      <span className="text-xs text-slate-500 tabular-nums">
                        Dung lượng: {fileSize} · Nhấn để chọn tệp khác
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-1.5 text-slate-600">
                      <UploadCloud className="w-8 h-8 text-blue-600" />
                      <span className="text-sm font-semibold text-slate-800">
                        Chọn hoặc kéo thả tệp .APK vào đây
                      </span>
                      <span className="text-xs text-slate-500">
                        Hỗ trợ .apk, .xapk, .zip (tối đa 150 MB)
                      </span>
                    </div>
                  )}
                </div>
                {isStaticMode ? (
                  <p className="mt-2 text-[11px] text-amber-700 bg-amber-50 border border-amber-200/80 rounded-lg px-3 py-1.5">
                    Chế độ GitHub Pages không có máy chủ lưu tệp: tệp APK tải lên chỉ lưu trên trình duyệt này. Để chia sẻ cho mọi người, hãy dùng tab <strong>GitHub Repo</strong> hoặc <strong>Link trực tiếp</strong>.
                  </p>
                ) : null}
              </div>
            ) : null}

            {sourceMode === 'github' ? (
              <div className="space-y-3">
                <label className="block text-xs font-semibold text-slate-600">
                  Kho GitHub (owner/repo hoặc URL)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={githubInput}
                    onChange={(e) => setGithubInput(e.target.value)}
                    placeholder="VD: yuliskov/SmartTube"
                    className="flex-1 h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                  />
                  <button
                    type="button"
                    onClick={handleFetchGithub}
                    disabled={fetchingGh}
                    className="h-11 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                  >
                    {fetchingGh ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Github className="w-4 h-4" />
                    )}
                    <span>Lấy Release</span>
                  </button>
                </div>

                {ghRelease && ghRelease.assets.length > 0 ? (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                    <p className="text-xs font-semibold text-slate-700">
                      Chọn tệp cài đặt từ bản {ghRelease.tagName}:
                    </p>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {ghRelease.assets.map((asset) => {
                        const selected = downloadUrl === asset.downloadUrl;
                        return (
                          <button
                            key={asset.downloadUrl}
                            type="button"
                            onClick={() => handleSelectGhAsset(asset)}
                            className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between gap-2 border transition-colors ${
                              selected
                                ? 'bg-blue-50 border-blue-500 text-blue-900 font-semibold'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <span className="truncate">{asset.name}</span>
                            <span className="text-slate-500 shrink-0 tabular-nums">
                              {(asset.size / (1024 * 1024)).toFixed(1)} MB
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {sourceMode === 'url' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Liên kết tải APK trực tiếp hoặc đường dẫn trong thư mục apk
                </label>
                <input
                  type="text"
                  value={downloadUrl}
                  onChange={(e) => setDownloadUrl(e.target.value)}
                  placeholder="https://... hoặc ./apk/ten-ung-dung.apk"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            ) : null}

            {/* App Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Tên ứng dụng *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VD: SmartTube Next"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Phiên bản
                  </label>
                  <input
                    type="text"
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    placeholder="v1.0.0"
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Dung lượng
                  </label>
                  <input
                    type="text"
                    value={fileSize}
                    onChange={(e) => setFileSize(e.target.value)}
                    placeholder="18.5 MB"
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            </div>

            {/* Platform & Tag */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <span className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Phân loại thiết bị (Tab dưới cùng)
                </span>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setPlatform('mobile')}
                    className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-all whitespace-nowrap ${
                      platform === 'mobile'
                        ? 'bg-white text-blue-700 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Mobile</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlatform('tv')}
                    className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-all whitespace-nowrap ${
                      platform === 'tv'
                        ? 'bg-white text-blue-700 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    <Tv className="w-3.5 h-3.5" />
                    <span>TV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlatform('both')}
                    className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-all whitespace-nowrap ${
                      platform === 'both'
                        ? 'bg-white text-blue-700 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    <span>Cả hai</span>
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Phân loại bản phát hành
                </span>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
                  {(['Miễn phí', 'MOD', 'Open Source'] as const).map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setTag(item)}
                      className={`py-2 px-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                        tag === item
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Category Selection */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-600">
                  Mục ứng dụng
                </label>
                <button
                  type="button"
                  onClick={() => setUseCustomCategory(!useCustomCategory)}
                  className="text-xs font-semibold text-blue-700 hover:underline flex items-center gap-1"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>
                    {useCustomCategory ? 'Chọn mục có sẵn' : 'Tạo mục mới'}
                  </span>
                </button>
              </div>
              {useCustomCategory ? (
                <input
                  type="text"
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  placeholder="VD: GAME ANDROID TV"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              ) : (
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {allCategoryOptions.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Icon Color & Monogram */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Màu biểu tượng
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  {ICON_COLOR_PALETTE.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setIconColor(color)}
                      aria-label={`Chọn màu ${color}`}
                      className={`w-7 h-7 rounded-lg transition-transform ${
                        iconColor === color
                          ? 'ring-2 ring-offset-2 ring-slate-900 scale-110'
                          : 'hover:scale-105'
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>

              <div className="w-28">
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Ký tự icon
                </label>
                <input
                  type="text"
                  maxLength={2}
                  value={iconText}
                  onChange={(e) => setIconText(e.target.value.toUpperCase())}
                  placeholder={name ? name.slice(0, 2).toUpperCase() : 'AP'}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-bold text-center uppercase focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Mô tả ngắn (tùy chọn)
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ghi chú tính năng, hướng dẫn cài đặt..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
              />
            </div>

            {errorMsg ? (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {errorMsg}
              </div>
            ) : null}

            {successMsg ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                {successMsg}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting || uploadingFile}
              className="w-full h-12 rounded-xl bg-[#16a34a] hover:bg-[#15803d] active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <UploadCloud className="w-4 h-4" />
              )}
              <span>Thêm vào kho ứng dụng</span>
            </button>
          </form>
        </section>

        {/* Uploaded Apps List */}
        <section className="lg:col-span-5 rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden">
          <header className="bg-gradient-to-r from-[#0d47a1] to-[#1976d2] px-4 py-3 flex items-center justify-between">
            <h2 className="text-white font-bold text-sm tracking-wide uppercase">
              Ứng dụng bạn đã tải lên
            </h2>
            <span className="bg-white text-[#0d47a1] font-bold text-xs px-2.5 py-1 rounded-full tabular-nums">
              {allApps.length} app
            </span>
          </header>

          {allApps.length === 0 ? (
            <div className="p-8 text-center">
              <UploadCloud className="w-10 h-10 text-slate-300 mx-auto mb-2.5" />
              <p className="text-sm font-medium text-slate-700">
                Chưa có ứng dụng tự tải lên
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Tải tệp .APK lên hoặc nhập từ GitHub ở biểu mẫu bên cạnh để hiển thị ngay trên trang chủ.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {allApps.map((app) => (
                <div
                  key={app.id}
                  className="px-4 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold text-xs shrink-0"
                      style={{ backgroundColor: app.iconColor }}
                    >
                      {app.iconText}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 truncate">
                        {app.name}
                      </h3>
                      <p className="text-xs text-slate-500 truncate tabular-nums">
                        {app.version} · {app.category}
                        {localOnlyIds?.has(app.id) ? (
                          <span className="text-amber-700 font-semibold">
                            {' '}
                            · Chưa lên repo
                          </span>
                        ) : null}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onEditApp(app)}
                      aria-label={`Sửa ${app.name}`}
                      title="Chỉnh sửa ứng dụng"
                      className="min-w-[38px] min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 text-slate-600 hover:text-blue-700 flex items-center justify-center transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDownloadApp(app)}
                      aria-label={`Tải ${app.name}`}
                      title="Tải xuống"
                      className="min-w-[38px] min-h-[38px] rounded-xl bg-[#16a34a] hover:bg-[#15803d] text-white flex items-center justify-center"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteApp(app)}
                      aria-label={`Xóa ${app.name}`}
                      title="Xóa ứng dụng"
                      className="min-w-[38px] min-h-[38px] rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
