import React, { useEffect, useState } from 'react';
import { Download, KeyRound, Loader2, ShieldCheck, X } from 'lucide-react';
import {
  buildRepoAdminJson,
  readRepoAdminCredential,
  verifyRepoAdminPassword,
} from '../lib/storage';

interface AdminAuthModalProps {
  open: boolean;
  isStaticMode: boolean;
  onClose: () => void;
  onAuthenticated: (token: string) => void;
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  open,
  isStaticMode,
  onClose,
  onAuthenticated,
}) => {
  const [checking, setChecking] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [generatedJsonMsg, setGeneratedJsonMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setPassword('');
    setConfirmPassword('');
    setErrorMsg('');
    setGeneratedJsonMsg('');

    let cancelled = false;
    setChecking(true);

    if (isStaticMode) {
      readRepoAdminCredential()
        .then((cred) => {
          if (!cancelled) {
            setNeedsSetup(!cred);
          }
        })
        .finally(() => {
          if (!cancelled) setChecking(false);
        });
      return () => {
        cancelled = true;
      };
    }

    fetch('/api/admin/status', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error('Status error');
        const data = (await res.json()) as { configured?: boolean };
        if (!cancelled) {
          setNeedsSetup(!data.configured);
        }
      })
      .catch(async () => {
        const cred = await readRepoAdminCredential();
        if (!cancelled) {
          setNeedsSetup(!cred);
        }
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, isStaticMode]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setGeneratedJsonMsg('');

    if (password.length < 4) {
      setErrorMsg('Mật khẩu Admin phải có ít nhất 4 ký tự.');
      return;
    }

    if (needsSetup && password !== confirmPassword) {
      setErrorMsg('Mật khẩu xác nhận không khớp.');
      return;
    }

    setSubmitting(true);
    try {
      if (isStaticMode) {
        if (needsSetup) {
          const jsonContent = await buildRepoAdminJson(password);
          const blob = new Blob([jsonContent], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'admin.json';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          setGeneratedJsonMsg(
            'Đã tải tệp admin.json. Hãy lưu tệp này vào thư mục public/admin.json trên repo GitHub để kích hoạt mật khẩu Admin duy nhất.'
          );
          return;
        }

        const ok = await verifyRepoAdminPassword(password);
        if (!ok) {
          throw new Error('Mật khẩu Admin không chính xác.');
        }
        onAuthenticated('repo-admin-session');
        onClose();
        return;
      }

      const endpoint = needsSetup ? '/api/admin/setup' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Xác thực Admin thất bại.');
      }

      onAuthenticated(data.token);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Không thể đăng nhập Admin.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-auth-title"
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="bg-gradient-to-r from-[#0d47a1] to-[#1976d2] px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-white">
            <ShieldCheck className="w-4 h-4" />
            <h2
              id="admin-auth-title"
              className="font-bold text-sm tracking-wide uppercase"
            >
              {needsSetup
                ? 'Thiết lập mật khẩu Admin trên Repo'
                : 'Đăng nhập Admin'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {checking ? (
          <div className="p-8 flex flex-col items-center justify-center gap-2 text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-[#0d47a1]" />
            <span className="text-xs font-medium">
              Đang kiểm tra cấu hình Admin trên repo...
            </span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              {needsSetup
                ? isStaticMode
                  ? 'Chưa có mật khẩu Admin trong public/admin.json trên repo. Nhập mật khẩu để tạo tệp admin.json (chỉ chứa mã băm an toàn) và tải lên public/admin.json trên GitHub.'
                  : 'Tạo mật khẩu quản trị viên duy nhất và lưu trực tiếp vào public/admin.json trên repo (dạng mã băm an toàn).'
                : 'Nhập mật khẩu quản trị viên đã lưu trên repo để mở khóa quyền tải lên, sửa và xóa.'}
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Mật khẩu Admin
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Nhập mật khẩu (tối thiểu 4 ký tự)"
                autoFocus
                required
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {needsSetup ? (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Xác nhận mật khẩu Admin
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu"
                  required
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            ) : null}

            {errorMsg ? (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs font-medium text-rose-700">
                {errorMsg}
              </div>
            ) : null}

            {generatedJsonMsg ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-medium text-emerald-800 leading-relaxed">
                {generatedJsonMsg}
              </div>
            ) : null}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="h-11 px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-sm transition-colors"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 h-11 rounded-xl bg-[#0d47a1] hover:bg-[#1565c0] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : needsSetup && isStaticMode ? (
                  <Download className="w-4 h-4" />
                ) : (
                  <KeyRound className="w-4 h-4" />
                )}
                <span>
                  {needsSetup
                    ? isStaticMode
                      ? 'Tạo tệp admin.json'
                      : 'Lưu lên Repo & Mở khóa'
                    : 'Xác nhận'}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
