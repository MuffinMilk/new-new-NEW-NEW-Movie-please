import React, { useEffect, useState } from 'react';
import { Play, X, Clock } from 'lucide-react';
import { getImageUrl } from '../lib/tmdb';
import { getWatchHistory, removeWatchProgress, type WatchHistoryItem } from '../lib/watchHistory';
import VideoPlayer from './VideoPlayer';

export default function ContinueWatchingRow() {
  const [history, setHistory] = useState<WatchHistoryItem[]>([]);
  const [activeItem, setActiveItem] = useState<WatchHistoryItem | null>(null);

  const loadHistory = () => {
    setHistory(getWatchHistory());
  };

  useEffect(() => {
    loadHistory();
    window.addEventListener('storage', loadHistory);
    return () => window.removeEventListener('storage', loadHistory);
  }, []);

  if (history.length === 0) return null;

  return (
    <div className="w-full mb-10 space-y-4">
      <div className="flex items-center justify-between px-2">
        <h2 className="text-lg sm:text-xl font-black text-white tracking-tight flex items-center gap-2">
          <Clock className="w-5 h-5 text-sky-400" />
          <span>Continue Watching</span>
        </h2>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
        {history.map((item) => {
          const progressPercent =
            item.duration > 0
              ? Math.min(100, Math.max(5, (item.currentTime / item.duration) * 100))
              : 10;
          const subtitle =
            item.type === 'show' && item.season && item.episode
              ? `S${item.season} · E${item.episode}`
              : item.release_date
              ? item.release_date.split('-')[0]
              : 'Movie';

          return (
            <div
              key={`${item.type}-${item.id}`}
              className="group relative bg-[#141418] border border-white/10 rounded-2xl overflow-hidden shadow-lg hover:border-white/30 transition-all duration-300 flex flex-col cursor-pointer"
              onClick={() => setActiveItem(item)}
            >
              <div className="aspect-[16/9] w-full relative bg-black overflow-hidden">
                <img
                  src={getImageUrl(item.backdrop_path || item.poster_path, 'w500')}
                  alt={item.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-black/30 group-hover:bg-black/10 transition-colors" />

                <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/40 backdrop-blur-xs">
                  <div className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center shadow-xl">
                    <Play className="w-5 h-5 fill-black ml-0.5" />
                  </div>
                </div>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    removeWatchProgress(item.id, item.type);
                    loadHistory();
                  }}
                  className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 hover:bg-red-600 text-white flex items-center justify-center transition-colors opacity-0 group-hover:opacity-100 shadow-md"
                  title="Remove from history"
                >
                  <X className="w-3.5 h-3.5" />
                </button>

                {/* Progress bar */}
                <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-black/60">
                  <div
                    className="h-full bg-sky-400 transition-all"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>

              <div className="p-3 flex flex-col justify-between flex-1 space-y-1">
                <h3 className="text-xs sm:text-sm font-bold text-white line-clamp-1 group-hover:text-sky-300 transition-colors">
                  {item.title}
                </h3>
                <span className="text-[11px] text-gray-400 font-medium">
                  {subtitle}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {activeItem && (
        <VideoPlayer
          key={`${activeItem.type}-${activeItem.id}-${activeItem.season || 1}-${activeItem.episode || 1}`}
          title={activeItem.title}
          type={activeItem.type}
          tmdbId={activeItem.id}
          releaseYear={activeItem.release_date || activeItem.first_air_date}
          season={activeItem.season || 1}
          episode={activeItem.episode || 1}
          backdropPath={activeItem.backdrop_path || undefined}
          posterPath={activeItem.poster_path || undefined}
          onClose={() => {
            setActiveItem(null);
            loadHistory();
          }}
        />
      )}
    </div>
  );
}
