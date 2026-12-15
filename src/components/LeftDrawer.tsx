import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Search,
  Home,
  Tv,
  Film,
  Star,
  Compass,
  PlaySquare,
  Calendar,
  Grid,
  Map,
  X,
  User,
  Download,
} from 'lucide-react';

interface LeftDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenApkDownload: () => void;
  onOpenProfiles?: () => void;
}

export default function LeftDrawer({
  isOpen,
  onClose,
  onOpenApkDownload,
  onOpenProfiles,
}: LeftDrawerProps) {
  const location = useLocation();
  const [activeProfile, setActiveProfile] = useState<{
    name: string;
    avatarText: string;
  } | null>(() => {
    const saved = localStorage.getItem('dulo_active_profile');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        return { name: 'Default', avatarText: 'D' };
      }
    }
    return { name: 'Default', avatarText: 'D' };
  });

  useEffect(() => {
    const handleProfileChange = () => {
      const saved = localStorage.getItem('dulo_active_profile');
      if (saved) {
        try {
          setActiveProfile(JSON.parse(saved));
        } catch {}
      }
    };
    window.addEventListener('storage', handleProfileChange);
    const interval = setInterval(handleProfileChange, 1000);
    return () => {
      window.removeEventListener('storage', handleProfileChange);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onTvBack = () => onClose();
    window.addEventListener('awdrex-tv-back', onTvBack);
    return () => window.removeEventListener('awdrex-tv-back', onTvBack);
  }, [isOpen, onClose]);

  return (
    <>
      {/* Backdrop */}
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 transition-opacity"
        />
      )}

      {/* Drawer */}
      <div
        data-tv-modal={isOpen ? 'true' : undefined}
        className={`fixed top-4 left-4 bottom-4 w-72 bg-[#141414] border border-white/10 rounded-3xl z-50 flex flex-col justify-between p-4 shadow-2xl transition-transform duration-300 ease-out overflow-y-auto scrollbar-hide ${
          isOpen ? 'translate-x-0' : '-translate-x-[calc(100%+20px)] pointer-events-none'
        }`}
      >
        <div className="space-y-5">
          {/* Header Profile + Side APK Download Button */}
          <div className="space-y-2.5 px-1 pt-1">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenProfiles?.();
                }}
                className="flex items-center gap-2.5 min-w-0 text-left rounded-2xl p-1 hover:bg-white/10 transition-colors cursor-pointer"
                title="Switch Profile"
              >
                <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-cyan-500 to-blue-600 text-white flex items-center justify-center font-bold text-base shadow-md border border-white/20 shrink-0">
                  {activeProfile?.avatarText || 'D'}
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="font-extrabold text-white text-sm tracking-tight truncate">
                    {activeProfile?.name || 'Default'}
                  </span>
                  <span className="text-[11px] text-gray-400 font-medium">Profile</span>
                </div>
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenApkDownload();
                  }}
                  className="min-h-[40px] flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white text-black hover:bg-gray-200 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Download Fire Stick / Android TV APK"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>APK</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center p-1.5 rounded-full hover:bg-white/10 text-gray-400 hover:text-white transition-colors cursor-pointer"
                  aria-label="Close navigation menu"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Main Navigation */}
          <div className="space-y-1">
            {[
              { name: 'Search', path: '/search', icon: Search },
              { name: 'Home', path: '/', icon: Home },
              { name: 'Live', path: '/live', icon: Tv },
              { name: 'Movies', path: '/movies', icon: Film },
              { name: 'Shows', path: '/shows', icon: Tv },
              { name: 'Anime', path: '/anime', icon: Star },
            ].map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.path;
              return (
                <Link
                  key={item.name}
                  to={item.path}
                  onClick={onClose}
                  className={`min-h-[44px] flex items-center gap-3.5 px-4 py-2.5 rounded-2xl font-bold text-sm transition-all whitespace-nowrap ${
                    isActive
                      ? 'bg-white/20 text-white shadow-sm'
                      : 'text-gray-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </div>

          {/* More Section */}
          <div className="pt-2 border-t border-white/10 space-y-1">
            <span className="px-4 text-[11px] font-bold text-gray-500 uppercase tracking-wider block mb-2">
              More
            </span>
            {[
              { name: 'Discover', path: '/search', icon: Compass },
              { name: 'Shorts', path: '/', icon: PlaySquare },
              { name: 'Calendar', path: '/', icon: Calendar },
              { name: 'Genres', path: '/movies', icon: Grid },
              { name: 'Roadmap', path: '/', icon: Map },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.name}
                  to={item.path}
                  onClick={onClose}
                  className="min-h-[44px] flex items-center gap-3.5 px-4 py-2.5 rounded-2xl font-bold text-sm text-gray-400 hover:text-white hover:bg-white/10 transition-all whitespace-nowrap"
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.name}</span>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Bottom TV APK & Profile Actions */}
        <div className="pt-4 border-t border-white/10 space-y-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenApkDownload();
            }}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 py-2.5 px-3 bg-white text-black hover:bg-gray-200 font-bold text-sm rounded-2xl transition-all cursor-pointer whitespace-nowrap"
          >
            <Tv className="w-4 h-4" />
            <span>Fire Stick / TV APK</span>
          </button>

          <Link
            to="/library"
            onClick={onClose}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 py-2.5 bg-white/10 hover:bg-white/20 text-white font-bold text-sm rounded-2xl transition-all border border-white/10 whitespace-nowrap"
          >
            <User className="w-4 h-4" />
            <span>Library</span>
          </Link>
        </div>
      </div>
    </>
  );
}
