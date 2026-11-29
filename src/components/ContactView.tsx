import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Heart,
  Landmark,
  MessageCircle,
} from 'lucide-react';

interface ContactViewProps {
  onNotify?: (msg: string) => void;
}

export const ContactView: React.FC<ContactViewProps> = ({ onNotify }) => {
  const [copiedBank, setCopiedBank] = useState(false);
  const [copiedFb, setCopiedFb] = useState(false);

  const bankAccount = '220011026789';
  const facebookDisplay = 'http://facebook.com/truongalone';
  const facebookHref = 'https://facebook.com/truongalone';

  const handleCopy = async (value: string, type: 'bank' | 'fb') => {
    try {
      await navigator.clipboard.writeText(value);
      if (type === 'bank') {
        setCopiedBank(true);
        window.setTimeout(() => setCopiedBank(false), 2000);
        onNotify?.('Đã sao chép số tài khoản MB Bank');
      } else {
        setCopiedFb(true);
        window.setTimeout(() => setCopiedFb(false), 2000);
        onNotify?.('Đã sao chép liên kết Facebook');
      }
    } catch {
      onNotify?.('Không thể sao chép tự động');
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <section className="rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden">
        <header className="bg-gradient-to-r from-[#0d47a1] to-[#1976d2] px-5 py-3.5 flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center text-white shrink-0">
            <MessageCircle className="w-4 h-4" />
          </div>
          <h1 className="text-white font-bold text-sm tracking-wide uppercase">
            Liên hệ &amp; Góp ý
          </h1>
        </header>

        <div className="p-5 space-y-4">
          {/* Facebook Contact */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Góp ý liên hệ Facebook
              </span>
              <p className="text-sm sm:text-base font-bold text-[#0d47a1] truncate">
                {facebookDisplay}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  void handleCopy(facebookDisplay, 'fb');
                }}
                className="h-10 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                {copiedFb ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedFb ? 'Đã chép' : 'Sao chép'}</span>
              </button>
              <a
                href={facebookHref}
                target="_blank"
                rel="noopener noreferrer"
                className="h-10 px-3.5 rounded-xl bg-[#0d47a1] hover:bg-[#1565c0] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Mở Facebook</span>
              </a>
            </div>
          </div>

          {/* Donate Card */}
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Landmark className="w-5 h-5" />
              </div>
              <div className="space-y-1 min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900">
                  Cúng dường bim bim xin gửi về MB Bank
                </p>
                <p className="text-lg sm:text-xl font-extrabold font-mono tracking-wider text-emerald-800 select-all tabular-nums">
                  {bankAccount}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1 border-t border-emerald-200/70">
              <span className="text-xs font-medium text-emerald-900 inline-flex items-center gap-1.5">
                <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500 shrink-0" />
                <span>Cảm ơn các khầy!</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  void handleCopy(bankAccount, 'bank');
                }}
                className="h-9 px-3.5 rounded-xl bg-[#16a34a] hover:bg-[#15803d] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors"
              >
                {copiedBank ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedBank ? 'Đã sao chép STK' : 'Sao chép STK'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
