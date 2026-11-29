import React, { useEffect, useRef, useState } from 'react';
import {
  FolderPlus,
  Loader2,
  Save,
  Smartphone,
  Tv,
  UploadCloud,
  X,
} from 'lucide-react';
import { DEFAULT_CATEGORIES, ICON_COLOR_PALETTE } from '../data/defaultApps';
import { updateAppLocal } from '../lib/storage';
import type { AppItem, PlatformType } from '../types';

interface EditAppModalProps {
  app: AppItem | null;
  existingCategories: string[];
  isStaticMode?: boolean;
  adminToken?: string | null;
  onClose: () => void;
  onSaved: (updated: AppItem) => void;
}

export const EditAppModal: React.FC<EditAppModalProps> = ({
  app,
  existingCategories,
  isStaticMode = false,
  adminToken,
  onClose,
  onSaved,
}) => {
  const [name, setName] = useState('');
  const [version, setVersion] = useState('v1.0.0');
  const [fileSize, setFileSize] = useState('');
  const [downloadUrl, setDownloadUrl] = useState('');
  const [platform, setPlatform] = useState<PlatformType>('both');
  const [tag, setTag] = useState<'Miễn phí' | 'MOD' | 'Open Source'>('Miễn phí');
  const [category, setCategory] = useState(DEFAULT_CATEGORIES[0]);
  const [useCustomCategory, setUseCustomCategory] = useState(false);
  const [customCategory, setCustomCategory] = useState('');
  const [iconColor, setIconColor] = useState(ICON_COLOR_PALETTE[0]);
  const [iconText, setIconText] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const allCategoryOptions = Array.from(
    new Set([...DEFAULT_CATEGORIES, ...existingCategories])
  );

  useEffect(() => {
    if (!app) return;
    setName(app.name);
    setVersion(app.version || 'v1.0.0');
    setFileSize(app.fileSize || '');
    setDownloadUrl(app.downloadUrl);
    setPlatform(app.platform);
    setTag(app.tag);
    setCategory(app.category);
    setUseCustomCategory(false);
    setCustomCategory('');
    setIconColor(app.iconColor || ICON_COLOR_PALETTE[0]);
    setIconText(app.iconText || app.name.slice(0, 2).toUpperCase());
    setDescription(app.description || '');
    setErrorMsg('');
  }, [app]);

  if (!app) return null;

  const handleReplaceFile = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg('');
    setUploadingFile(true);

    const mb = file.size / (1024 * 1024);
    const formattedSize =
      mb >= 1
        ? `${mb.toFixed(1)} MB`
        : `${Math.max(1, Math.round(file.size / 1024))} KB`;

    try {
      if (!isStaticMode) {
        const res = await fetch('/api/upload-file', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-File-Name': encodeURIComponent(file.name),
            ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
          },
          body: file,
        });
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || 'Tải tệp thất bại.');
          }
          setDownloadUrl(data.downloadUrl);
          setFileSize(data.fileSize);
        } else {
          setDownloadUrl(URL.createObjectURL(file));
          setFileSize(formattedSize);
        }
      } else {
        setDownloadUrl(URL.createObjectURL(file));
        setFileSize(formattedSize);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Không thể tải tệp thay thế.'
      );
    } finally {
      setUploadingFile(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const finalCategory = useCustomCategory
      ? customCategory.trim().toUpperCase()
      : category;

    if (!name.trim()) {
      setErrorMsg('Vui lòng nhập tên ứng dụng.');
      return;
    }
    if (!downloadUrl.trim()) {
      setErrorMsg('Vui lòng nhập liên kết tải xuống.');
      return;
    }
    if (!finalCategory) {
      setErrorMsg('Vui lòng chọn hoặc nhập tên mục ứng dụng.');
      return;
    }

    setSaving(true);
    try {
      const rawVer = version.trim() || 'v1.0.0';
      const normalizedVer = rawVer.startsWith('v') ? rawVer : `v${rawVer}`;
      const normalizedIconText = (
        iconText.trim() || name.trim().slice(0, 2)
      )
        .slice(0, 2)
        .toUpperCase();

      if (!isStaticMode) {
        const res = await fetch(`/api/apps/${encodeURIComponent(app.id)}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
          },
          body: JSON.stringify({
            name: name.trim(),
            version: normalizedVer,
            category: finalCategory,
            platform,
            tag,
            iconColor,
            iconText: normalizedIconText,
            downloadUrl: downloadUrl.trim(),
            fileSize: fileSize.trim() || undefined,
            description: description.trim() || undefined,
          }),
        });
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || 'Không thể cập nhật ứng dụng.');
          }
          onSaved(data.app as AppItem);
          onClose();
          return;
        }
      }

      const updated: AppItem = {
        ...app,
        name: name.trim(),
        version: normalizedVer,
        category: finalCategory,
        platform,
        tag,
        iconColor,
        iconText: normalizedIconText,
        downloadUrl: downloadUrl.trim(),
        fileSize: fileSize.trim() || undefined,
        description: description.trim() || undefined,
        isCustom: true,
      };
      updateAppLocal(updated);
      onSaved(updated);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Lỗi khi cập nhật ứng dụng.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-app-title"
    >
      <div
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-2xl shadow-xl border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sticky top-0 z-10 bg-gradient-to-r from-[#0d47a1] to-[#1976d2] px-5 py-3.5 flex items-center justify-between gap-3">
          <h2
            id="edit-app-title"
            className="text-white font-bold text-sm tracking-wide uppercase"
          >
            Chỉnh sửa ứng dụng
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chỉnh sửa"
            className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Tên ứng dụng *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-600">
                Liên kết tải trực tiếp *
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept=".apk,.xapk,.apks,.zip,application/vnd.android.package-archive"
                className="hidden"
                onChange={(e) => handleReplaceFile(e.target.files?.[0])}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingFile}
                className="text-xs font-semibold text-blue-700 hover:underline flex items-center gap-1 disabled:opacity-60"
              >
                {uploadingFile ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <UploadCloud className="w-3.5 h-3.5" />
                )}
                <span>Đổi tệp APK</span>
              </button>
            </div>
            <input
              type="text"
              value={downloadUrl}
              onChange={(e) => setDownloadUrl(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <span className="block text-xs font-semibold text-slate-600 mb-1.5">
                Phân loại thiết bị
              </span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setPlatform('mobile')}
                  className={`py-1.5 px-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-all ${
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
                  className={`py-1.5 px-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-all ${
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
                  className={`py-1.5 px-1.5 rounded-lg text-xs font-semibold flex items-center justify-center transition-all ${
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
                Nhãn phát hành
              </span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
                {(['Miễn phí', 'MOD', 'Open Source'] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setTag(item)}
                    className={`py-1.5 px-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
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
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            ) : (
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {allCategoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            )}
          </div>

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

            <div className="w-24">
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Ký tự icon
              </label>
              <input
                type="text"
                maxLength={2}
                value={iconText}
                onChange={(e) => setIconText(e.target.value.toUpperCase())}
                className="w-full h-10 px-2 rounded-xl border border-slate-300 text-sm font-bold text-center uppercase focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Mô tả ngắn
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
            />
          </div>

          {errorMsg ? (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          ) : null}

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-11 px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-sm transition-colors"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving || uploadingFile}
              className="flex-1 h-11 rounded-xl bg-[#0d47a1] hover:bg-[#1565c0] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>Lưu thay đổi</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
