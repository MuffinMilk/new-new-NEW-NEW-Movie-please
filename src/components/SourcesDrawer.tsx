import React, { useMemo, useState } from 'react';
import {
  X,
  Search,
  RefreshCw,
  Check,
  MonitorPlay,
  Globe,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import type { SourceScanResult } from '../lib/sources';

interface SourcesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  results: SourceScanResult[];
  activeSourceId: string;
  isScanning: boolean;
  scannedCount: number;
  totalSources: number;
  availableCount: number;
  directCount: number;
  unavailableCount: number;
  onSelectSource: (result: SourceScanResult) => void;
  onRescan: () => void;
}

type FilterTab = 'all' | 'ready' | 'direct' | 'offline';

export default function SourcesDrawer({
  isOpen,
  onClose,
  results,
  activeSourceId,
  isScanning,
  scannedCount,
  totalSources,
  availableCount,
  directCount,
  unavailableCount,
  onSelectSource,
  onRescan,
}: SourcesDrawerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<FilterTab>('all');

  const filteredResults = useMemo(() => {
    return results.filter((item) => {
      if (
        searchQuery.trim() &&
        !item.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
      ) {
        return false;
      }
      if (activeTab === 'ready') return item.status === 'available';
      if (activeTab === 'direct') {
        return item.status === 'available' && item.playbackMode === 'direct';
      }
      if (activeTab === 'offline') return item.status === 'unavailable';
      return true;
    });
  }, [results, searchQuery, activeTab]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="absolute inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
        aria-hidden="true"
      />

      {/* Slide-Over Panel */}
      <aside
        className="relative z-10 w-full max-w-md h-full bg-[#0f0f13] border-l border-white/10 flex flex-col shadow-2xl text-gray-200"
        aria-label="Video sources"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-white tracking-tight">
              Sources
            </h2>
            <p className="text-xs text-gray-400 font-mono tabular-nums mt-0.5">
              {isScanning
                ? `Checking ${scannedCount}/${totalSources} · ${availableCount} ready`
                : `${availableCount} ready · ${directCount} custom player · ${totalSources} total`}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onRescan}
              disabled={isScanning}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-50 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
              title="Rescan all sources"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`}
              />
              <span>{isScanning ? 'Scanning' : 'Rescan'}</span>
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Close sources drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div className="p-4 border-b border-white/10 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter sources by name..."
              className="w-full bg-black/50 border border-white/10 rounded-lg pl-9 pr-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-white/30"
            />
          </div>

          <div className="grid grid-cols-4 gap-1 p-1 bg-black/40 border border-white/10 rounded-lg">
            {[
              { id: 'all' as FilterTab, label: `All (${totalSources})` },
              { id: 'ready' as FilterTab, label: `Ready (${availableCount})` },
              { id: 'direct' as FilterTab, label: `Custom (${directCount})` },
              { id: 'offline' as FilterTab, label: `Down (${unavailableCount})` },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-2 py-1.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap truncate ${
                  activeTab === tab.id
                    ? 'bg-white text-black'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Sources List */}
        <div className="flex-1 overflow-y-auto divide-y divide-white/5">
          {filteredResults.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-gray-300">
                No matching sources
              </p>
              <p className="text-xs text-gray-500">
                {activeTab === 'direct' && !isScanning
                  ? 'Custom direct extractors timed out or are blocked on this title.'
                  : 'Try clearing your filter or running a fresh scan.'}
              </p>
              {activeTab === 'direct' && !isScanning && (
                <button
                  onClick={onRescan}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-black hover:bg-gray-200 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry custom scan</span>
                </button>
              )}
            </div>
          ) : (
            filteredResults.map((item) => {
              const isActive = item.sourceId === activeSourceId;
              const isDirect =
                item.status === 'available' && item.playbackMode === 'direct';

              return (
                <button
                  key={item.sourceId}
                  onClick={() => onSelectSource(item)}
                  className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-white/10'
                      : 'hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white truncate">
                        {item.name}
                      </span>
                      {item.isFrench && (
                        <span className="text-[11px] font-semibold text-gray-400">
                          · FR
                        </span>
                      )}
                      {isActive && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                          <Check className="w-3 h-3" /> Playing
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-xs">
                      {item.status === 'checking' && (
                        <span className="inline-flex items-center gap-1.5 text-amber-400">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Checking</span>
                        </span>
                      )}

                      {item.status === 'available' && isDirect && (
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium ${
                            item.hasBurnedInSubtitles
                              ? 'text-amber-400/90'
                              : 'text-sky-400'
                          }`}
                        >
                          <MonitorPlay className="w-3.5 h-3.5" />
                          <span>
                            {item.hasBurnedInSubtitles
                              ? 'Custom Player · Burned-in subs'
                              : 'Custom Player'}
                          </span>
                        </span>
                      )}

                      {item.status === 'available' && !isDirect && (
                        <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                          <Globe className="w-3.5 h-3.5" />
                          <span>
                            {item.shielded ? 'Source Player (Protected)' : 'Source Player'}
                          </span>
                        </span>
                      )}

                      {item.status === 'unavailable' && (
                        <span className="inline-flex items-center gap-1.5 text-rose-400/90">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>{item.reason || 'Unavailable'}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    {item.latencyMs !== undefined ? (
                      <span className="text-xs font-mono tabular-nums text-gray-400">
                        {item.latencyMs} ms
                      </span>
                    ) : (
                      <span className="text-xs font-mono tabular-nums text-gray-600">
                        --
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
