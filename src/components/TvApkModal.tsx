import React, { useState, useEffect } from 'react';
import { X, Tv, Download, ExternalLink, Copy, Check, Keyboard } from 'lucide-react';

interface TvApkModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SAFE_GITHUB_REPO_REGEX = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;
const STORAGE_KEY = 'awdrex_apk_github_repo';

export default function TvApkModal({ isOpen, onClose }: TvApkModalProps) {
  const [repoSlug, setRepoSlug] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) || '';
      return SAFE_GITHUB_REPO_REGEX.test(saved) ? saved : '';
    } catch {
      return '';
    }
  });
  const [repoInput, setRepoInput] = useState<string>(repoSlug);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onTvBack = () => onClose();
    window.addEventListener('awdrex-tv-back', onTvBack);
    return () => window.removeEventListener('awdrex-tv-back', onTvBack);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const trimmedInput = repoInput.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
  const validRepo = SAFE_GITHUB_REPO_REGEX.test(trimmedInput) ? trimmedInput : '';

  const apkDirectUrl = validRepo
    ? `https://github.com/${validRepo}/releases/latest/download/AwdrexTV-FireStick-TV.apk`
    : '';
  const releasesPageUrl = validRepo
    ? `https://github.com/${validRepo}/releases`
    : 'https://github.com';

  const handleSaveRepo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validRepo) return;
    setRepoSlug(validRepo);
    setRepoInput(validRepo);
    try {
      localStorage.setItem(STORAGE_KEY, validRepo);
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleCopyApkLink = () => {
    if (!apkDirectUrl) return;
    navigator.clipboard.writeText(apkDirectUrl).then(() => {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    }).catch(() => {});
  };

  return (
    <div
      data-tv-modal="true"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="bg-[#141418] border border-white/15 rounded-2xl max-w-xl w-full p-6 sm:p-7 shadow-2xl space-y-5 relative text-left max-h-[90vh] overflow-y-auto scrollbar-hide">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-5 right-5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white transition-colors cursor-pointer"
          aria-label="Close APK download modal"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-start gap-3.5 pr-12">
          <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white shrink-0">
            <Tv className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-white tracking-tight">
              Fire Stick &amp; Android TV APK
            </h2>
            <p className="text-xs sm:text-sm text-gray-400">
              Auto-built Android TV wrapper with Leanback launcher and full D-pad remote support.
            </p>
          </div>
        </div>

        {/* GitHub Repo Configuration */}
        <form onSubmit={handleSaveRepo} className="space-y-2.5">
          <label className="text-xs font-semibold text-gray-300 block">
            GitHub Repository (owner/repo) for Auto-Built APK Releases
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              placeholder="e.g. yourname/awdrex-tv"
              className="flex-1 bg-black/60 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder-gray-500 focus:outline-none focus:border-white/40 min-h-[44px]"
            />
            <button
              type="submit"
              disabled={!validRepo}
              className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-45 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer min-h-[44px] whitespace-nowrap shrink-0"
            >
              Link Repo
            </button>
          </div>
        </form>

        {/* Primary APK Download Action */}
        <div className="bg-[#1b1b20] border border-white/10 rounded-xl p-4 space-y-3">
          {apkDirectUrl ? (
            <>
              <div className="space-y-1">
                <p className="text-xs font-semibold text-gray-300">
                  Direct APK Release Link
                </p>
                <p className="text-xs font-mono text-sky-300 break-all">
                  {apkDirectUrl}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={apkDirectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-w-[180px] min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-gray-200 text-black text-xs sm:text-sm font-bold transition-colors whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>Download TV APK</span>
                </a>
                <button
                  type="button"
                  onClick={handleCopyApkLink}
                  className="min-h-[44px] flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedUrl ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedUrl ? 'Copied' : 'Copy Link'}</span>
                </button>
                <a
                  href={releasesPageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-gray-200 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Releases</span>
                </a>
              </div>
            </>
          ) : (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-white">
                Enter your GitHub repository above after pushing
              </p>
              <p className="text-xs text-gray-400 leading-relaxed">
                Every push to <span className="text-gray-200 font-mono">main</span> triggers GitHub Actions to compile <span className="text-gray-200 font-mono">AwdrexTV-FireStick-TV.apk</span> and attach it to your latest GitHub Release automatically.
              </p>
            </div>
          )}
        </div>

        {/* Fire Stick Install Steps */}
        <div className="space-y-2.5 pt-1">
          <h3 className="text-xs font-semibold text-gray-300 uppercase tracking-wider">
            Install on Amazon Fire Stick &amp; Android TV
          </h3>
          <ol className="space-y-2 text-xs text-gray-300 leading-relaxed list-decimal list-inside">
            <li>
              Push these updates to GitHub so the <span className="text-white font-semibold">Build Fire TV APK</span> workflow publishes your release `.apk`.
            </li>
            <li>
              On Fire TV, open <span className="text-white font-semibold">Settings · My Fire TV · Developer Options</span> and enable <span className="text-white font-semibold">Install unknown apps</span> for Downloader.
            </li>
            <li>
              Open the <span className="text-white font-semibold">Downloader</span> app on your TV, enter your APK link above, and tap <span className="text-white font-semibold">Install</span>.
            </li>
          </ol>
        </div>

        {/* Remote Controls Cheat Sheet */}
        <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-400">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-gray-300 shrink-0" />
            <span>D-Pad moves · OK selects · Back closes · Play/Pause controls video</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
