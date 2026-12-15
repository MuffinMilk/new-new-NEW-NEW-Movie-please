import React, { useState, useEffect, useRef, useMemo } from 'react';
import Hls from 'hls.js';
import {
  ArrowLeft,
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  Settings,
  Maximize,
  Minimize,
  Tv,
  Sparkles,
  Subtitles,
  Gauge,
  RefreshCw,
  HelpCircle,
  X,
  ChevronRight,
  Server,
  Code,
  Copy,
  ExternalLink,
  CheckCircle2,
  MonitorPlay,
  Globe,
  PictureInPicture2,
  FastForward,
  Check,
} from 'lucide-react';
import {
  sources,
  buildSourceEmbedUrl,
  isSafeHttpUrl,
  isSafePlayableStreamUrl,
  type Source,
  type SourceScanResult,
} from '../lib/sources';
import { getImdbId } from '../lib/tmdb';
import { useSourceScanner } from '../hooks/useSourceScanner';
import SourcesDrawer from './SourcesDrawer';
import { saveWatchProgress, getWatchHistory } from '../lib/watchHistory';

interface CaptionTrack {
  id: string;
  langCode: string;
  label: string;
  url: string;
}

interface VideoPlayerProps {
  title: string;
  type: 'movie' | 'show';
  tmdbId?: number | string;
  releaseYear?: string;
  season?: number;
  episode?: number;
  backdropPath?: string;
  posterPath?: string;
  videoUrl?: string;
  iframeUrl?: string;
  servers?: { name: string; url: string; type: 'hls' | 'iframe' }[];
  onClose: () => void;
}

const SPEED_OPTIONS = [
  { label: '0.5x', value: 0.5 },
  { label: '0.75x', value: 0.75 },
  { label: 'Normal', value: 1 },
  { label: '1.25x', value: 1.25 },
  { label: '1.5x', value: 1.5 },
  { label: '2x', value: 2 },
];

export default function VideoPlayer({
  title,
  type,
  tmdbId,
  releaseYear,
  season,
  episode,
  backdropPath,
  posterPath,
  videoUrl: initialVideoUrl,
  iframeUrl: initialIframeUrl,
  servers,
  onClose,
}: VideoPlayerProps) {
  const [currentSeason, setCurrentSeason] = useState<number>(season || 1);
  const [currentEpisode, setCurrentEpisode] = useState<number>(episode || 1);
  const [seasonDraft, setSeasonDraft] = useState<string>(String(season || 1));
  const [episodeDraft, setEpisodeDraft] = useState<string>(String(episode || 1));
  const [selectedSource, setSelectedSource] = useState<Source>(sources[0]);
  const [activeLiveServer, setActiveLiveServer] = useState<{
    name: string;
    url: string;
    type: 'hls' | 'iframe';
  } | null>(servers && servers.length > 0 ? servers[0] : null);

  const [hasUserPickedSource, setHasUserPickedSource] = useState(false);
  const [hasLaunchedPlayback, setHasLaunchedPlayback] = useState(!tmdbId);
  const [forceSourcePlayer, setForceSourcePlayer] = useState(false);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  const [showSourcesDrawer, setShowSourcesDrawer] = useState(false);
  const [showSourceInspector, setShowSourceInspector] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [showWalkthrough, setShowWalkthrough] = useState(false);
  const [walkthroughStep, setWalkthroughStep] = useState(0);

  const {
    resultsMap,
    orderedResults,
    isScanning,
    totalSources,
    scannedCount,
    availableCount,
    directCount,
    unavailableCount,
    statusMessage,
    autoSelectedResult,
    rescan,
  } = useSourceScanner({
    tmdbId,
    type,
    season: currentSeason,
    episode: currentEpisode,
    enabled: Boolean(tmdbId),
  });

  useEffect(() => {
    setSeasonDraft(String(currentSeason));
  }, [currentSeason]);

  useEffect(() => {
    setEpisodeDraft(String(currentEpisode));
  }, [currentEpisode]);

  useEffect(() => {
    if (!tmdbId) return;
    setHasUserPickedSource(false);
    setHasLaunchedPlayback(false);
    setForceSourcePlayer(false);
    setFallbackNotice(null);
  }, [tmdbId, type, currentSeason, currentEpisode]);

  useEffect(() => {
    if (!tmdbId || !autoSelectedResult || hasUserPickedSource) return;
    const matched = sources.find((s) => s.id === autoSelectedResult.sourceId);
    if (matched) {
      setSelectedSource(matched);
      setForceSourcePlayer(autoSelectedResult.playbackMode !== 'direct');
      setHasLaunchedPlayback(true);
    }
  }, [tmdbId, autoSelectedResult, hasUserPickedSource]);

  useEffect(() => {
    if (!tmdbId || hasUserPickedSource) return;
    const firstDirect = orderedResults.find(
      (r) => r.status === 'available' && r.playbackMode === 'direct'
    );
    if (firstDirect) {
      const matched = sources.find((s) => s.id === firstDirect.sourceId);
      if (matched && (forceSourcePlayer || selectedSource.id !== matched.id)) {
        const currentActiveResult = resultsMap[selectedSource.id];
        if (!currentActiveResult || currentActiveResult.playbackMode !== 'direct') {
          setSelectedSource(matched);
          setForceSourcePlayer(false);
          setHasLaunchedPlayback(true);
        }
      }
    }
  }, [orderedResults, tmdbId, hasUserPickedSource, forceSourcePlayer, selectedSource.id, resultsMap]);

  const activeScanResult: SourceScanResult | undefined = tmdbId
    ? resultsMap[selectedSource.id]
    : undefined;

  const directStreamUrl = useMemo(() => {
    if (tmdbId) {
      if (
        activeScanResult?.playbackMode === 'direct' &&
        isSafePlayableStreamUrl(activeScanResult.directStreamUrl)
      ) {
        return activeScanResult.directStreamUrl;
      }
      return undefined;
    }
    const liveStream =
      activeLiveServer && activeLiveServer.type === 'hls'
        ? activeLiveServer.url
        : initialVideoUrl;
    return isSafePlayableStreamUrl(liveStream) ? liveStream : undefined;
  }, [tmdbId, activeScanResult, activeLiveServer, initialVideoUrl]);

  const embedPlayerUrl = useMemo(() => {
    if (tmdbId) {
      const candidate =
        activeScanResult?.embedUrl ||
        buildSourceEmbedUrl(
          selectedSource,
          type,
          tmdbId,
          currentSeason,
          currentEpisode
        );
      return isSafeHttpUrl(candidate) ? candidate : undefined;
    }
    const liveEmbed =
      activeLiveServer && activeLiveServer.type === 'iframe'
        ? activeLiveServer.url
        : initialIframeUrl;
    return isSafeHttpUrl(liveEmbed) ? liveEmbed : undefined;
  }, [
    tmdbId,
    activeScanResult,
    selectedSource,
    type,
    currentSeason,
    currentEpisode,
    activeLiveServer,
    initialIframeUrl,
  ]);

  const usingCustomPlayer = Boolean(directStreamUrl && !forceSourcePlayer);
  const canSwitchToCustom = Boolean(directStreamUrl);
  const canSwitchToSource = Boolean(embedPlayerUrl);

  // Custom Player Controls State
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasStartedPlaying, setHasStartedPlaying] = useState(false);
  const [isStreamBuffering, setIsStreamBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showCaptionsMenu, setShowCaptionsMenu] = useState(false);
  const [captionTracks, setCaptionTracks] = useState<CaptionTrack[]>([]);
  const [activeCaptionId, setActiveCaptionId] = useState<string>('off');
  const [captionsLoading, setCaptionsLoading] = useState(false);
  const [hasSkippedIntro, setHasSkippedIntro] = useState(false);
  const [quality, setQuality] = useState('Auto');
  const [hlsLevels, setHlsLevels] = useState<{ index: number; label: string }[]>([]);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [autoplayNext, setAutoplayNext] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPip, setIsPip] = useState(false);
  const [showControls, setShowControls] = useState(true);

  const activeCaptionTrack = useMemo(
    () => captionTracks.find((t) => t.id === activeCaptionId) || null,
    [captionTracks, activeCaptionId]
  );

  const showSkipIntroButton =
    type === 'show' &&
    hasLaunchedPlayback &&
    usingCustomPlayer &&
    !hasSkippedIntro &&
    currentTime >= 5 &&
    currentTime <= 135 &&
    (!duration || currentTime < duration - 20);

  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const failedDirectIdsRef = useRef<Set<string>>(new Set());
  const hasRetried403Ref = useRef(false);
  const orderedResultsRef = useRef<SourceScanResult[]>(orderedResults);
  orderedResultsRef.current = orderedResults;

  const isInitialScanningScreen =
    Boolean(tmdbId) && !hasLaunchedPlayback && (isScanning || availableCount > 0);
  const noWorkingSourcesFound =
    Boolean(tmdbId) && !hasLaunchedPlayback && !isScanning && availableCount === 0;

  // Show the bottom custom player bar while scanning, when failed, or when playing in Custom Player mode.
  // Hide it when an external source's own embedded iframe player is active so its own controls aren't covered.
  const showBottomPlayerBar =
    isInitialScanningScreen || noWorkingSourcesFound || usingCustomPlayer;

  const showNotice = (msg: string) => {
    setFallbackNotice(msg);
    setTimeout(() => {
      setFallbackNotice((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const handleMouseMove = () => {
    setShowControls(true);
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    if (
      hasLaunchedPlayback &&
      isPlaying &&
      !showSettings &&
      !showCaptionsMenu &&
      !showSourceInspector &&
      !showWalkthrough &&
      !showSourcesDrawer
    ) {
      idleTimerRef.current = setTimeout(() => {
        setShowControls(false);
      }, 2500);
    }
  };

  useEffect(() => {
    if (
      !hasLaunchedPlayback ||
      !isPlaying ||
      showSettings ||
      showCaptionsMenu ||
      showSourceInspector ||
      showWalkthrough ||
      showSourcesDrawer
    ) {
      setShowControls(true);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    } else {
      idleTimerRef.current = setTimeout(() => {
        setShowControls(false);
      }, 2500);
    }
    return () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    };
  }, [
    hasLaunchedPlayback,
    isPlaying,
    showSettings,
    showCaptionsMenu,
    showSourceInspector,
    showWalkthrough,
    showSourcesDrawer,
  ]);

  useEffect(() => {
    setHasSkippedIntro(false);
    setShowCaptionsMenu(false);
    if (!tmdbId) {
      setCaptionTracks([]);
      setActiveCaptionId('off');
      return;
    }
    failedDirectIdsRef.current.clear();
    hasRetried403Ref.current = false;

    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      setCaptionsLoading(true);
      setCaptionTracks([]);
      setActiveCaptionId('off');
      try {
        const imdbId = await getImdbId(tmdbId, type);
        if (cancelled || controller.signal.aborted) return;

        const params = new URLSearchParams({
          type,
          tmdbId: String(tmdbId),
          season: String(currentSeason),
          episode: String(currentEpisode),
        });
        if (imdbId) {
          params.set('imdbId', imdbId);
        }

        const res = await fetch(`/api/subtitles/search?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;

        const data = await res.json();
        if (cancelled) return;

        const safeTracks: CaptionTrack[] = Array.isArray(data?.tracks)
          ? data.tracks.filter(
              (item: any) =>
                item &&
                typeof item.id === 'string' &&
                typeof item.langCode === 'string' &&
                typeof item.label === 'string' &&
                typeof item.url === 'string' &&
                item.url.startsWith('/api/subtitles/vtt?')
            )
          : [];

        setCaptionTracks(safeTracks);
      } catch {
        // Ignore aborted or failed subtitle lookup
      } finally {
        if (!cancelled) {
          setCaptionsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [tmdbId, type, currentSeason, currentEpisode]);

  const syncTextTracks = (trackList: CaptionTrack[], selectedId: string) => {
    const videoEl = videoRef.current;
    if (!videoEl || !videoEl.textTracks) return;

    const selected = trackList.find((t) => t.id === selectedId);
    const tracks = videoEl.textTracks;
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      if (selected && t.label === selected.label) {
        t.mode = 'showing';
      } else {
        t.mode = 'disabled';
      }
    }
  };

  useEffect(() => {
    syncTextTracks(captionTracks, activeCaptionId);
  }, [captionTracks, activeCaptionId, usingCustomPlayer, directStreamUrl]);

  useEffect(() => {
    if (!usingCustomPlayer || !directStreamUrl || !videoRef.current) return;

    const videoEl = videoRef.current;
    let hls: Hls | null = null;
    setCurrentTime(0);
    setDuration(0);
    setHasStartedPlaying(false);
    setIsStreamBuffering(true);
    setHlsLevels([]);
    setQuality('Auto');

    const handleFatalStreamError = (httpStatus?: number) => {
      setIsStreamBuffering(false);
      failedDirectIdsRef.current.add(selectedSource.id);
      const latestResults = orderedResultsRef.current;
      const nextDirect = latestResults.find(
        (r) =>
          r.status === 'available' &&
          r.playbackMode === 'direct' &&
          !failedDirectIdsRef.current.has(r.sourceId)
      );
      if (nextDirect) {
        const found = sources.find((s) => s.id === nextDirect.sourceId);
        if (found) {
          setSelectedSource(found);
          setForceSourcePlayer(false);
          showNotice(`Switched direct stream to ${nextDirect.name}`);
          return;
        }
      }
      if (httpStatus === 403 && tmdbId && !hasRetried403Ref.current) {
        hasRetried403Ref.current = true;
        failedDirectIdsRef.current.clear();
        showNotice('Refreshing custom stream token...');
        rescan();
        return;
      }
      const fallbackEmbed = latestResults.find(
        (r) => r.status === 'available' && r.playbackMode === 'embed'
      );
      if (fallbackEmbed) {
        const found = sources.find((s) => s.id === fallbackEmbed.sourceId);
        if (found) {
          setSelectedSource(found);
          setForceSourcePlayer(true);
          showNotice(`Switched to ${fallbackEmbed.name} source player`);
          return;
        }
      }
      if (canSwitchToSource) {
        setForceSourcePlayer(true);
        showNotice(
          `Direct stream unavailable on ${selectedSource.name} — switched to its source player.`
        );
      }
    };

    if (directStreamUrl.toLowerCase().includes('.m3u8')) {
      if (Hls.isSupported()) {
        hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: 60,
          maxBufferLength: 30,
        });
        hlsRef.current = hls;
        hls.loadSource(directStreamUrl);
        hls.attachMedia(videoEl);
        hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
          const parsedLevels = (data.levels || [])
            .map((lvl, idx) => ({
              index: idx,
              label: lvl.height ? `${lvl.height}p` : `Level ${idx + 1}`,
            }))
            .filter(
              (item, pos, arr) =>
                arr.findIndex((x) => x.label === item.label) === pos
            );
          setHlsLevels(parsedLevels);
          videoEl.playbackRate = playbackSpeed;
          videoEl
            .play()
            .then(() => setIsPlaying(true))
            .catch(() => {
              videoEl.muted = true;
              setIsMuted(true);
              videoEl
                .play()
                .then(() => setIsPlaying(true))
                .catch(() => {});
            });
        });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) {
            const status = data.response?.code;
            hls?.destroy();
            hlsRef.current = null;
            handleFatalStreamError(status);
          }
        });
      } else if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
        videoEl.src = directStreamUrl;
      } else {
        handleFatalStreamError();
      }
    } else {
      videoEl.src = directStreamUrl;
    }

    return () => {
      if (hls) {
        hls.destroy();
      }
      hlsRef.current = null;
    };
  }, [usingCustomPlayer, directStreamUrl, selectedSource.id, selectedSource.name, canSwitchToSource]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume;
      videoRef.current.muted = isMuted;
    }
  }, [volume, isMuted]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed]);

  const formatTime = (seconds: number) => {
    if (isNaN(seconds) || !isFinite(seconds) || seconds < 0) return '0:00';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    if (h > 0) {
      return `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
    }
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const handlePlayPause = () => {
    if (!usingCustomPlayer || !videoRef.current) return;
    if (isPlaying) {
      videoRef.current.pause();
      setIsPlaying(false);
    } else {
      videoRef.current
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          if (videoRef.current) {
            videoRef.current.muted = true;
            setIsMuted(true);
            videoRef.current
              .play()
              .then(() => setIsPlaying(true))
              .catch(() => {});
          }
        });
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    setCurrentTime(time);
    if (videoRef.current) {
      videoRef.current.currentTime = time;
    }
  };

  const handleSelectSourceResult = (result: SourceScanResult) => {
    const found = sources.find((s) => s.id === result.sourceId);
    if (!found) return;
    setHasUserPickedSource(true);
    setSelectedSource(found);
    setForceSourcePlayer(result.playbackMode !== 'direct');
    setHasLaunchedPlayback(true);
    setShowSourcesDrawer(false);
    setShowSettings(false);
  };

  const handleNextWorkingSource = () => {
    const readyList = orderedResults.filter((r) => r.status === 'available');
    const pool = readyList.length > 0 ? readyList : orderedResults;
    const currentIdx = pool.findIndex((r) => r.sourceId === selectedSource.id);
    const nextResult = pool[(currentIdx + 1) % pool.length];
    if (nextResult) {
      handleSelectSourceResult(nextResult);
      showNotice(`Switched to ${nextResult.name}`);
    }
  };

  const handleRescanAll = () => {
    setHasUserPickedSource(false);
    setHasLaunchedPlayback(false);
    setForceSourcePlayer(false);
    setShowSettings(false);
    rescan();
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const togglePictureInPicture = async () => {
    if (!usingCustomPlayer || !videoRef.current || !document.pictureInPictureEnabled) {
      return;
    }
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        setIsPip(false);
      } else {
        await videoRef.current.requestPictureInPicture();
        setIsPip(true);
      }
    } catch {
      // Ignore PiP gesture errors
    }
  };

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    const handleEnterPiP = () => setIsPip(true);
    const handleLeavePiP = () => setIsPip(false);
    videoEl.addEventListener('enterpictureinpicture', handleEnterPiP);
    videoEl.addEventListener('leavepictureinpicture', handleLeavePiP);
    return () => {
      videoEl.removeEventListener('enterpictureinpicture', handleEnterPiP);
      videoEl.removeEventListener('leavepictureinpicture', handleLeavePiP);
    };
  }, [usingCustomPlayer, directStreamUrl]);

  const handleSkipIntro = () => {
    if (!usingCustomPlayer || !videoRef.current) return;
    const rawTarget = currentTime + 85;
    const targetTime =
      duration > 0 ? Math.min(Math.max(0, duration - 5), rawTarget) : rawTarget;
    videoRef.current.currentTime = targetTime;
    setCurrentTime(targetTime);
    setHasSkippedIntro(true);
    showNotice('Skipped intro (+85s)');
  };

  const handleClose = () => {
    if (tmdbId && videoRef.current && videoRef.current.currentTime > 2) {
      saveWatchProgress({
        id: tmdbId,
        type,
        title,
        poster_path: posterPath,
        backdrop_path: backdropPath,
        release_date: releaseYear,
        season: type === 'show' ? currentSeason : undefined,
        episode: type === 'show' ? currentEpisode : undefined,
        currentTime: videoRef.current.currentTime,
        duration: videoRef.current.duration || 0,
      });
    }
    onClose();
  };

  useEffect(() => {
    const handleTvBack = (e: Event) => {
      e.preventDefault();
      const activeEl = document.activeElement as HTMLElement | null;
      const activeTag = activeEl?.tagName?.toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') {
        activeEl?.blur();
        return;
      }
      if (showCaptionsMenu) {
        setShowCaptionsMenu(false);
        return;
      }
      if (showSettings) {
        setShowSettings(false);
        return;
      }
      if (showSourceInspector) {
        setShowSourceInspector(false);
        return;
      }
      if (showWalkthrough) {
        setShowWalkthrough(false);
        return;
      }
      if (showSourcesDrawer) {
        setShowSourcesDrawer(false);
        return;
      }
      handleClose();
    };

    const handlePlayerKeys = (e: KeyboardEvent) => {
      setShowControls(true);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      if (
        hasLaunchedPlayback &&
        isPlaying &&
        !showSettings &&
        !showCaptionsMenu &&
        !showSourceInspector &&
        !showWalkthrough &&
        !showSourcesDrawer
      ) {
        idleTimerRef.current = setTimeout(() => {
          setShowControls(false);
        }, 2500);
      }

      const activeTag = document.activeElement?.tagName;
      const inInput =
        activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';

      if (e.key === 'MediaPlayPause' || (e.key.toLowerCase() === 'k' && !inInput)) {
        if (usingCustomPlayer) {
          e.preventDefault();
          handlePlayPause();
        }
      } else if (e.key === 'MediaPlay' && usingCustomPlayer && videoRef.current) {
        e.preventDefault();
        videoRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
      } else if (e.key === 'MediaPause' && usingCustomPlayer && videoRef.current) {
        e.preventDefault();
        videoRef.current.pause();
        setIsPlaying(false);
      } else if (e.key === 'MediaFastForward' && usingCustomPlayer && videoRef.current) {
        e.preventDefault();
        const nextTime = Math.min(duration || currentTime + 10, currentTime + 10);
        videoRef.current.currentTime = nextTime;
        setCurrentTime(nextTime);
      } else if (e.key === 'MediaRewind' && usingCustomPlayer && videoRef.current) {
        e.preventDefault();
        const nextTime = Math.max(0, currentTime - 10);
        videoRef.current.currentTime = nextTime;
        setCurrentTime(nextTime);
      } else if (e.key.toLowerCase() === 'f' && !inInput) {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 'c' && !inInput) {
        e.preventDefault();
        setShowSettings(false);
        setShowCaptionsMenu((prev) => !prev);
      }
    };

    window.addEventListener('awdrex-tv-back', handleTvBack);
    window.addEventListener('keydown', handlePlayerKeys);
    return () => {
      window.removeEventListener('awdrex-tv-back', handleTvBack);
      window.removeEventListener('keydown', handlePlayerKeys);
    };
  }, [
    showCaptionsMenu,
    showSettings,
    showSourceInspector,
    showWalkthrough,
    showSourcesDrawer,
    hasLaunchedPlayback,
    isPlaying,
    usingCustomPlayer,
    currentTime,
    duration,
  ]);

  return (
    <div
      ref={containerRef}
      data-tv-modal="true"
      onMouseMove={handleMouseMove}
      className="fixed inset-0 bg-black z-[60] flex flex-col justify-between overflow-hidden select-none font-sans"
    >
      {/* VIDEO / SOURCE EMBED VIEWPORT */}
      <div className="absolute inset-0 bg-black flex items-center justify-center">
        {hasLaunchedPlayback && usingCustomPlayer && directStreamUrl ? (
          <video
            ref={videoRef}
            src={
              !directStreamUrl.toLowerCase().includes('.m3u8')
                ? directStreamUrl
                : undefined
            }
            onClick={handlePlayPause}
            className="w-full h-full object-contain relative z-10 cursor-pointer"
            autoPlay
            playsInline
            muted={isMuted}
            onPlay={() => {
              setIsPlaying(true);
              setHasStartedPlaying(true);
              setIsStreamBuffering(false);
            }}
            onPlaying={() => {
              setIsPlaying(true);
              setHasStartedPlaying(true);
              setIsStreamBuffering(false);
            }}
            onPause={() => {
              setIsPlaying(false);
              if (tmdbId && videoRef.current && videoRef.current.currentTime > 2) {
                saveWatchProgress({
                  id: tmdbId,
                  type,
                  title,
                  poster_path: posterPath,
                  backdrop_path: backdropPath,
                  release_date: releaseYear,
                  season: type === 'show' ? currentSeason : undefined,
                  episode: type === 'show' ? currentEpisode : undefined,
                  currentTime: videoRef.current.currentTime,
                  duration: videoRef.current.duration || 0,
                });
              }
            }}
            onWaiting={() => setIsStreamBuffering(true)}
            onCanPlay={() => setIsStreamBuffering(false)}
            onLoadedMetadata={() => {
              if (videoRef.current) {
                if (
                  videoRef.current.duration &&
                  !isNaN(videoRef.current.duration) &&
                  isFinite(videoRef.current.duration)
                ) {
                  setDuration(videoRef.current.duration);
                }
                if (tmdbId) {
                  const history = getWatchHistory();
                  const found = history.find(
                    (h) =>
                      String(h.id) === String(tmdbId) &&
                      h.type === type &&
                      (type === 'movie' || (h.season === currentSeason && h.episode === currentEpisode))
                  );
                  if (found && found.currentTime > 5 && found.currentTime < (videoRef.current.duration - 15)) {
                    videoRef.current.currentTime = found.currentTime;
                  }
                }
                videoRef.current.volume = volume;
                videoRef.current.muted = isMuted;
                videoRef.current.playbackRate = playbackSpeed;
                syncTextTracks(captionTracks, activeCaptionId);
                setTimeout(() => syncTextTracks(captionTracks, activeCaptionId), 150);
                videoElPlaySafe(videoRef.current, () => setIsMuted(true));
              }
            }}
            onTimeUpdate={() => {
              if (videoRef.current) {
                const cur = videoRef.current.currentTime;
                setCurrentTime(cur);
                if (tmdbId && cur > 2 && videoRef.current.duration) {
                  saveWatchProgress({
                    id: tmdbId,
                    type,
                    title,
                    poster_path: posterPath,
                    backdrop_path: backdropPath,
                    release_date: releaseYear,
                    season: type === 'show' ? currentSeason : undefined,
                    episode: type === 'show' ? currentEpisode : undefined,
                    currentTime: cur,
                    duration: videoRef.current.duration,
                  });
                }
              }
            }}
            onError={() => {
              setIsStreamBuffering(false);
              failedDirectIdsRef.current.add(selectedSource.id);
              const latestResults = orderedResultsRef.current;
              const nextDirect = latestResults.find(
                (r) =>
                  r.status === 'available' &&
                  r.playbackMode === 'direct' &&
                  !failedDirectIdsRef.current.has(r.sourceId)
              );
              if (nextDirect) {
                const found = sources.find((s) => s.id === nextDirect.sourceId);
                if (found) {
                  setSelectedSource(found);
                  setForceSourcePlayer(false);
                  showNotice(`Switched direct stream to ${nextDirect.name}`);
                  return;
                }
              }
              if (canSwitchToSource) {
                setForceSourcePlayer(true);
                showNotice(
                  `Direct stream failed on ${selectedSource.name} — switched to its source player.`
                );
              }
            }}
          >
            {captionTracks.map((track) => (
              <track
                key={track.id}
                kind="subtitles"
                src={track.url}
                srcLang={track.langCode}
                label={track.label}
                default={track.id === activeCaptionId}
              />
            ))}
          </video>
        ) : hasLaunchedPlayback && embedPlayerUrl ? (
          <iframe
            key={`${selectedSource.id}-${tmdbId || 'live'}-${currentSeason}-${currentEpisode}-${embedPlayerUrl}`}
            src={embedPlayerUrl}
            className="w-full h-full border-0 relative z-10 bg-black"
            allowFullScreen={true}
            allow="autoplay; fullscreen *; encrypted-media; picture-in-picture; accelerometer; gyroscope"
            title={`${title} - ${selectedSource.name}`}
          />
        ) : null}
      </div>

      {/* INITIAL STREAM BUFFERING INDICATOR */}
      {hasLaunchedPlayback &&
        usingCustomPlayer &&
        isStreamBuffering &&
        !isInitialScanningScreen && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center pointer-events-none">
            <div
              className="w-9 h-9 rounded-full border-2 border-white/15 border-t-white animate-spin"
              aria-hidden="true"
            />
          </div>
        )}

      {/* SEQUENTIAL SOURCE SEARCH SPINNER (PURE BLACK PLAYER CENTER) */}
      {isInitialScanningScreen && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center px-6 pointer-events-none">
          <div className="flex flex-col items-center gap-3.5 text-center">
            <div
              className="w-9 h-9 rounded-full border-2 border-white/15 border-t-white animate-spin"
              aria-hidden="true"
            />
            <p className="text-xs sm:text-sm font-medium text-gray-300 tracking-wide">
              {statusMessage}
            </p>
          </div>
        </div>
      )}

      {/* NO SOURCES AVAILABLE STATE (PURE BLACK PLAYER CENTER) */}
      {noWorkingSourcesFound && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center px-6 text-center">
          <div className="max-w-md space-y-4">
            <p className="text-sm sm:text-base font-medium text-gray-200">
              None of the sources would play this. Try again in a moment.
            </p>
            <div className="flex items-center justify-center gap-2.5">
              <button
                onClick={handleRescanAll}
                className="px-4 py-2 rounded-lg bg-[#1c1c21] hover:bg-[#27272e] border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                Try again
              </button>
              <button
                onClick={handleClose}
                className="px-4 py-2 rounded-lg bg-[#1c1c21] hover:bg-[#27272e] border border-white/15 text-xs font-semibold text-gray-200 transition-colors cursor-pointer"
              >
                Back
              </button>
            </div>
            <div>
              <button
                onClick={() => setShowSourcesDrawer(true)}
                className="text-xs text-gray-400 hover:text-white underline underline-offset-4 transition-colors cursor-pointer"
              >
                View all {totalSources} scanned sources
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FALLBACK / STATUS TOAST */}
      {fallbackNotice && hasLaunchedPlayback && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-[#141418]/95 border border-white/15 text-xs font-medium text-gray-200 shadow-2xl backdrop-blur-md">
          {fallbackNotice}
        </div>
      )}

      {/* TOP OVERLAY HEADER */}
      <div
        className={`p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 z-30 bg-gradient-to-b from-black/85 via-black/40 to-transparent transition-opacity duration-300 ${
          showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={handleClose}
            className="w-9 h-9 rounded-full hover:bg-white/15 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            title="Back"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="flex flex-col min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
              {title}
            </h1>
            <span className="text-xs text-gray-400 font-medium flex items-center gap-1.5 truncate">
              {!tmdbId ? (
                <span className="text-red-400 font-semibold">Live Stream</span>
              ) : (
                <>
                  <span>
                    {type === 'movie'
                      ? releaseYear || 'Movie'
                      : `S${currentSeason} · E${currentEpisode}${releaseYear ? ` · ${releaseYear}` : ''}`}
                  </span>
                  {hasLaunchedPlayback && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          usingCustomPlayer ? 'text-sky-400' : 'text-emerald-400'
                        }
                      >
                        {usingCustomPlayer ? 'Custom Player' : selectedSource.name}
                      </span>
                    </>
                  )}
                </>
              )}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Unmute CTA when browser forces muted autoplay in Custom Player */}
          {hasLaunchedPlayback && usingCustomPlayer && isMuted && isPlaying && (
            <button
              onClick={() => {
                setIsMuted(false);
                if (videoRef.current) {
                  videoRef.current.muted = false;
                  videoRef.current.volume = volume || 0.8;
                }
              }}
              className="flex items-center gap-1.5 bg-red-600 hover:bg-red-500 text-white text-xs font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <VolumeX className="w-3.5 h-3.5" /> Tap to Unmute
            </button>
          )}

          {/* Switch between Custom Player and Source Player when direct stream exists */}
          {hasLaunchedPlayback && tmdbId && canSwitchToCustom && canSwitchToSource && (
            <button
              onClick={() => setForceSourcePlayer(!forceSourcePlayer)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-black/60 hover:bg-white/15 border border-white/15 rounded-lg text-xs font-semibold text-white transition-colors backdrop-blur-md cursor-pointer whitespace-nowrap"
              title="Switch between Custom Player and Source Player"
            >
              {usingCustomPlayer ? (
                <>
                  <Globe className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="hidden md:inline">Use Source Player</span>
                </>
              ) : (
                <>
                  <MonitorPlay className="w-3.5 h-3.5 text-sky-400" />
                  <span className="hidden md:inline">Use Custom Player</span>
                </>
              )}
            </button>
          )}

          {/* Sources Drawer Trigger */}
          {tmdbId && (
            <button
              onClick={() => setShowSourcesDrawer(true)}
              className="flex items-center gap-2 bg-black/60 hover:bg-white/15 border border-white/15 rounded-lg px-3 py-1.5 backdrop-blur-md text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
              title="Open all scanned sources"
            >
              <Server className="w-3.5 h-3.5 text-sky-400" />
              <span>
                {hasLaunchedPlayback ? selectedSource.name : 'Sources'}
              </span>
              <span className="text-gray-400 font-mono tabular-nums">
                {isScanning
                  ? `(${scannedCount}/${totalSources})`
                  : `(${availableCount}/${totalSources})`}
              </span>
            </button>
          )}

          {/* Live Channel Stream Selector */}
          {!tmdbId && servers && servers.length > 0 && (
            <div className="flex items-center gap-2 bg-black/60 border border-white/10 rounded-lg px-3 py-1.5 backdrop-blur-md">
              <Server className="w-3.5 h-3.5 text-red-500" />
              <select
                value={activeLiveServer?.name || servers[0].name}
                onChange={(e) => {
                  const found = servers.find((s) => s.name === e.target.value);
                  if (found) {
                    setActiveLiveServer(found);
                    setForceSourcePlayer(
                      found.type === 'iframe' ||
                        found.url.includes('.php') ||
                        found.url.includes('embed')
                    );
                  }
                }}
                className="bg-transparent text-white text-xs font-semibold focus:outline-none cursor-pointer py-0.5"
              >
                {servers.map((srv, idx) => (
                  <option key={idx} value={srv.name} className="bg-[#181818] text-white">
                    {srv.name} ({srv.type.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* TV Show Season & Episode Selectors */}
          {type === 'show' && tmdbId && (
            <div className="flex items-center gap-1.5 bg-black/60 border border-white/10 rounded-lg px-2 py-1 backdrop-blur-md">
              <span className="text-xs font-bold text-gray-300 pl-0.5">S</span>
              <button
                type="button"
                onClick={() => setCurrentSeason((s) => Math.max(1, s - 1))}
                className="w-5 h-5 rounded bg-white/10 hover:bg-white/20 text-xs font-bold text-white flex items-center justify-center cursor-pointer"
                aria-label="Previous season"
              >
                -
              </button>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={seasonDraft}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
                  setSeasonDraft(digits);
                  const parsed = parseInt(digits, 10);
                  if (Number.isFinite(parsed) && parsed >= 1) {
                    setCurrentSeason(Math.min(99, parsed));
                  }
                }}
                onBlur={() => {
                  const parsed = parseInt(seasonDraft, 10);
                  const safe = Number.isFinite(parsed) && parsed >= 1 ? Math.min(99, parsed) : currentSeason;
                  setCurrentSeason(safe);
                  setSeasonDraft(String(safe));
                }}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') {
                    const parsed = parseInt(seasonDraft, 10);
                    const safe = Number.isFinite(parsed) && parsed >= 1 ? Math.min(99, parsed) : currentSeason;
                    setCurrentSeason(safe);
                    setSeasonDraft(String(safe));
                    e.currentTarget.blur();
                  }
                }}
                aria-label="Season number"
                className="w-8 bg-white/10 border border-white/10 rounded px-1 text-center text-xs text-white font-bold font-mono tabular-nums focus:outline-none focus:border-sky-400"
              />
              <button
                type="button"
                onClick={() => setCurrentSeason((s) => Math.min(99, s + 1))}
                className="w-5 h-5 rounded bg-white/10 hover:bg-white/20 text-xs font-bold text-white flex items-center justify-center cursor-pointer"
                aria-label="Next season"
              >
                +
              </button>

              <span className="text-xs font-bold text-gray-300 pl-1">E</span>
              <button
                type="button"
                onClick={() => setCurrentEpisode((ep) => Math.max(1, ep - 1))}
                className="w-5 h-5 rounded bg-white/10 hover:bg-white/20 text-xs font-bold text-white flex items-center justify-center cursor-pointer"
                aria-label="Previous episode"
              >
                -
              </button>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={episodeDraft}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 3);
                  setEpisodeDraft(digits);
                  const parsed = parseInt(digits, 10);
                  if (Number.isFinite(parsed) && parsed >= 1) {
                    setCurrentEpisode(Math.min(999, parsed));
                  }
                }}
                onBlur={() => {
                  const parsed = parseInt(episodeDraft, 10);
                  const safe = Number.isFinite(parsed) && parsed >= 1 ? Math.min(999, parsed) : currentEpisode;
                  setCurrentEpisode(safe);
                  setEpisodeDraft(String(safe));
                }}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') {
                    const parsed = parseInt(episodeDraft, 10);
                    const safe = Number.isFinite(parsed) && parsed >= 1 ? Math.min(999, parsed) : currentEpisode;
                    setCurrentEpisode(safe);
                    setEpisodeDraft(String(safe));
                    e.currentTarget.blur();
                  }
                }}
                aria-label="Episode number"
                className="w-10 bg-white/10 border border-white/10 rounded px-1 text-center text-xs text-white font-bold font-mono tabular-nums focus:outline-none focus:border-sky-400"
              />
              <button
                type="button"
                onClick={() => setCurrentEpisode((ep) => Math.min(999, ep + 1))}
                className="w-5 h-5 rounded bg-white/10 hover:bg-white/20 text-xs font-bold text-white flex items-center justify-center cursor-pointer"
                aria-label="Next episode"
              >
                +
              </button>
            </div>
          )}

          {/* Top-bar Captions, Settings & Fullscreen when external source iframe is active */}
          {hasLaunchedPlayback && !usingCustomPlayer && (
            <>
              {tmdbId && (
                <button
                  onClick={() => {
                    setShowSettings(false);
                    setShowCaptionsMenu((prev) => !prev);
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-bold transition-colors backdrop-blur-md cursor-pointer ${
                    showCaptionsMenu || activeCaptionId !== 'off'
                      ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
                      : 'bg-black/60 hover:bg-white/15 border-white/15 text-gray-300 hover:text-white'
                  }`}
                  title="Captions"
                >
                  <Subtitles className="w-4 h-4" />
                  <span>CC</span>
                </button>
              )}
              <button
                onClick={() => setShowSourceInspector(true)}
                className="p-2 rounded-lg bg-black/60 hover:bg-white/15 border border-white/15 text-gray-300 hover:text-white transition-colors backdrop-blur-md cursor-pointer"
                title="Inspect source URL"
              >
                <Code className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  setShowCaptionsMenu(false);
                  setShowSettings(!showSettings);
                }}
                className="p-2 rounded-lg bg-black/60 hover:bg-white/15 border border-white/15 text-gray-300 hover:text-white transition-colors backdrop-blur-md cursor-pointer"
                title="Settings"
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                onClick={toggleFullscreen}
                className="p-2 rounded-lg bg-black/60 hover:bg-white/15 border border-white/15 text-gray-300 hover:text-white transition-colors backdrop-blur-md cursor-pointer"
                title="Fullscreen"
              >
                {isFullscreen ? (
                  <Minimize className="w-4 h-4" />
                ) : (
                  <Maximize className="w-4 h-4" />
                )}
              </button>
            </>
          )}
        </div>
      </div>

      {/* SUBTLE CENTER PLAY BUTTON WHEN PAUSED IN CUSTOM PLAYER MODE */}
      {hasLaunchedPlayback &&
        usingCustomPlayer &&
        hasStartedPlaying &&
        !isPlaying &&
        !isStreamBuffering &&
        !showWalkthrough &&
        !showSourcesDrawer && (
          <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
            <button
              onClick={handlePlayPause}
              className="w-16 h-16 rounded-full bg-black/70 hover:bg-black/85 border border-white/20 text-white flex items-center justify-center shadow-2xl backdrop-blur-md transition-transform hover:scale-105 pointer-events-auto cursor-pointer"
              aria-label="Resume playback"
            >
              <Play className="w-7 h-7 fill-white ml-0.5" />
            </button>
          </div>
        )}

      {/* SETTINGS POPOVER */}
      {showSettings && (
        <div
          className={`fixed right-5 ${
            showBottomPlayerBar ? 'bottom-20' : 'top-16'
          } w-72 bg-[#141418] border border-white/10 rounded-xl p-4 shadow-2xl z-50 text-sm space-y-3`}
        >
          <div className="flex items-center justify-between pb-2 border-b border-white/10">
            <span className="font-bold text-white text-sm">Player Settings</span>
            <button
              onClick={() => setShowSettings(false)}
              className="p-1 text-gray-400 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-1">
            {tmdbId && (
              <button
                onClick={() => {
                  setShowSettings(false);
                  setShowSourcesDrawer(true);
                }}
                className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-white/10 text-gray-200 transition-colors text-xs font-semibold cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <Server className="w-4 h-4 text-sky-400" />
                  <span>All Sources</span>
                </div>
                <span className="text-gray-400 flex items-center gap-1">
                  {selectedSource.name} <ChevronRight className="w-3 h-3" />
                </span>
              </button>
            )}

            {tmdbId && (
              <button
                onClick={handleNextWorkingSource}
                className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-white/10 text-gray-200 transition-colors text-xs font-semibold cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <RefreshCw className="w-4 h-4 text-emerald-400" />
                  <span>Try Next Working Source</span>
                </div>
                <ChevronRight className="w-3 h-3 text-gray-400" />
              </button>
            )}

            {tmdbId && canSwitchToCustom && canSwitchToSource && (
              <button
                onClick={() => {
                  setForceSourcePlayer(!forceSourcePlayer);
                  setShowSettings(false);
                }}
                className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-white/10 text-gray-200 transition-colors text-xs font-semibold cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <MonitorPlay className="w-4 h-4 text-sky-400" />
                  <span>Player Mode</span>
                </div>
                <span className="text-gray-400">
                  {usingCustomPlayer ? 'Custom' : 'Source'}
                </span>
              </button>
            )}

            {usingCustomPlayer && (
              <>
                <button
                  onClick={() => {
                    const options = [
                      { index: -1, label: 'Auto' },
                      ...hlsLevels,
                    ];
                    const curIdx = options.findIndex((o) => o.label === quality);
                    const next = options[(curIdx + 1) % options.length];
                    setQuality(next.label);
                    if (hlsRef.current) {
                      hlsRef.current.currentLevel = next.index;
                    }
                  }}
                  className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-white/10 text-gray-200 transition-colors text-xs font-semibold cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <Tv className="w-4 h-4 text-gray-300" />
                    <span>Quality</span>
                  </div>
                  <span className="text-gray-400">{quality}</span>
                </button>

                <button
                  onClick={() => {
                    setShowSettings(false);
                    setShowCaptionsMenu(true);
                  }}
                  className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-white/10 text-gray-200 transition-colors text-xs font-semibold cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <Subtitles className="w-4 h-4 text-emerald-400" />
                    <span>Captions (CC)</span>
                  </div>
                  <span className="text-gray-400 flex items-center gap-1">
                    {activeCaptionTrack ? activeCaptionTrack.label : 'Off'}{' '}
                    <ChevronRight className="w-3 h-3" />
                  </span>
                </button>

                <button
                  onClick={() => {
                    const currentIdx = SPEED_OPTIONS.findIndex(
                      (s) => s.value === playbackSpeed
                    );
                    const next =
                      SPEED_OPTIONS[(currentIdx + 1) % SPEED_OPTIONS.length];
                    setPlaybackSpeed(next.value);
                  }}
                  className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-white/10 text-gray-200 transition-colors text-xs font-semibold cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <Gauge className="w-4 h-4 text-amber-400" />
                    <span>Speed</span>
                  </div>
                  <span className="text-gray-400 font-mono tabular-nums">
                    {playbackSpeed === 1 ? 'Normal' : `${playbackSpeed}x`}
                  </span>
                </button>
              </>
            )}
          </div>

          <div className="pt-2 border-t border-white/10 flex items-center justify-between p-2">
            <div className="flex flex-col">
              <span className="text-xs font-bold text-white">
                Autoplay next episode
              </span>
              <span className="text-[11px] text-gray-400">
                Continue automatically
              </span>
            </div>
            <button
              onClick={() => setAutoplayNext(!autoplayNext)}
              className={`w-10 h-6 rounded-full p-1 transition-colors cursor-pointer ${
                autoplayNext ? 'bg-white' : 'bg-white/20'
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-black transition-transform ${
                  autoplayNext ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {tmdbId && (
            <div className="pt-2 border-t border-white/10 space-y-1">
              <button
                onClick={handleRescanAll}
                className="w-full flex items-center gap-2.5 p-2 rounded-lg hover:bg-white/10 text-sky-400 transition-colors text-xs font-semibold cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Rescan All {totalSources} Sources</span>
              </button>
              <button
                onClick={() => {
                  setShowSettings(false);
                  setWalkthroughStep(0);
                  setShowWalkthrough(true);
                }}
                className="w-full flex items-center gap-2.5 p-2 rounded-lg hover:bg-white/10 text-gray-300 transition-colors text-xs font-semibold cursor-pointer"
              >
                <HelpCircle className="w-4 h-4" />
                <span>Player Help</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* CAPTIONS LANGUAGE POPOVER */}
      {showCaptionsMenu && (
        <div
          className={`fixed right-5 ${
            showBottomPlayerBar ? 'bottom-20' : 'top-16'
          } w-72 bg-[#141418] border border-white/15 rounded-xl p-3.5 shadow-2xl z-50 text-sm space-y-2`}
        >
          <div className="flex items-center justify-between pb-2 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Subtitles className="w-4 h-4 text-sky-400" />
              <span className="font-bold text-white text-sm">Captions</span>
            </div>
            <button
              onClick={() => setShowCaptionsMenu(false)}
              className="p-1 text-gray-400 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
              aria-label="Close Captions menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {!usingCustomPlayer && (
            <div className="rounded-lg bg-white/5 border border-white/10 p-2.5 text-xs text-gray-300 space-y-2">
              <p>
                Custom Captions overlay works on direct Custom Player streams. Use the source player&apos;s own CC icon here, or switch to Custom Player if available.
              </p>
              {canSwitchToCustom && (
                <button
                  onClick={() => {
                    setForceSourcePlayer(false);
                    setShowCaptionsMenu(false);
                  }}
                  className="w-full py-2 px-3 rounded-lg bg-white text-black font-bold text-xs hover:bg-gray-200 transition-colors cursor-pointer"
                >
                  Switch to Custom Player
                </button>
              )}
            </div>
          )}

          <div className="max-h-60 overflow-y-auto space-y-1 pr-0.5">
            <button
              onClick={() => {
                setActiveCaptionId('off');
                setShowCaptionsMenu(false);
                showNotice('Captions off');
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                activeCaptionId === 'off'
                  ? 'bg-white/15 text-white'
                  : 'text-gray-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span>Off</span>
              {activeCaptionId === 'off' && <Check className="w-3.5 h-3.5 text-sky-400" />}
            </button>

            {captionsLoading && (
              <div className="px-3 py-2.5 text-xs text-gray-400">
                Searching captions...
              </div>
            )}

            {!captionsLoading && captionTracks.length === 0 && (
              <div className="px-3 py-2.5 text-xs text-gray-400">
                No auto-fetched captions found for this title.
              </div>
            )}

            {captionTracks.map((track) => {
              const isSelected = activeCaptionId === track.id;
              return (
                <button
                  key={track.id}
                  onClick={() => {
                    setActiveCaptionId(track.id);
                    setShowCaptionsMenu(false);
                    showNotice(`Captions: ${track.label}`);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-white/15 text-white'
                      : 'text-gray-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span>{track.label}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-sky-400" />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* SMART 85s SKIP INTRO BUTTON (TV SHOWS) */}
      {showSkipIntroButton && (
        <button
          onClick={handleSkipIntro}
          className="fixed bottom-24 right-5 sm:right-8 z-30 min-h-[44px] px-4 py-2.5 rounded-lg bg-white text-black hover:bg-gray-200 font-bold text-xs sm:text-sm shadow-2xl border border-white/20 flex items-center gap-2 transition-transform hover:scale-105 cursor-pointer"
        >
          <FastForward className="w-4 h-4" />
          <span>Skip Intro</span>
        </button>
      )}

      {/* BOTTOM CONTROL BAR (SHOWN WHILE SCANNING, ON NO-SOURCE STATE, AND IN CUSTOM PLAYER MODE) */}
      {showBottomPlayerBar && (
        <div
          className={`px-4 sm:px-6 pb-4 pt-3 z-30 bg-gradient-to-t from-black/90 via-black/40 to-transparent space-y-2.5 transition-opacity duration-300 ${
            showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="relative flex items-center">
            <input
              type="range"
              min={0}
              max={duration || 100}
              value={usingCustomPlayer ? currentTime : 0}
              onChange={handleSeek}
              disabled={!usingCustomPlayer}
              className="w-full h-1 bg-white/25 hover:h-1.5 rounded-full appearance-none cursor-pointer accent-white transition-all disabled:cursor-default"
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <button
                onClick={handlePlayPause}
                disabled={!usingCustomPlayer}
                className="p-1.5 text-white hover:text-gray-300 disabled:opacity-60 transition-colors cursor-pointer disabled:cursor-default"
                title={isPlaying ? 'Pause' : 'Play'}
              >
                {usingCustomPlayer && isPlaying ? (
                  <Pause className="w-5 h-5 fill-white" />
                ) : (
                  <Play className="w-5 h-5 fill-white" />
                )}
              </button>

              <button
                onClick={() => {
                  if (!usingCustomPlayer) return;
                  const newTime = Math.max(0, currentTime - 10);
                  setCurrentTime(newTime);
                  if (videoRef.current) videoRef.current.currentTime = newTime;
                }}
                disabled={!usingCustomPlayer}
                className="p-1.5 text-gray-300 hover:text-white disabled:opacity-50 transition-colors cursor-pointer disabled:cursor-default"
                title="Rewind 10s"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                onClick={() => {
                  if (!usingCustomPlayer) return;
                  const newTime = Math.min(
                    duration || currentTime + 10,
                    currentTime + 10
                  );
                  setCurrentTime(newTime);
                  if (videoRef.current) videoRef.current.currentTime = newTime;
                }}
                disabled={!usingCustomPlayer}
                className="p-1.5 text-gray-300 hover:text-white disabled:opacity-50 transition-colors cursor-pointer disabled:cursor-default"
                title="Forward 10s"
              >
                <RotateCw className="w-4 h-4" />
              </button>

              <div className="relative group/volume flex items-center gap-1.5">
                <button
                  onClick={() => setIsMuted(!isMuted)}
                  className="p-1.5 text-gray-300 hover:text-white transition-colors cursor-pointer"
                  title={isMuted ? 'Unmute' : 'Mute'}
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <div className="w-0 overflow-hidden group-hover/volume:w-20 transition-all duration-200 flex items-center">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setVolume(val);
                      setIsMuted(val === 0);
                      if (videoRef.current) videoRef.current.volume = val;
                    }}
                    className="w-20 h-1 bg-white/40 hover:bg-white rounded-full appearance-none cursor-pointer accent-white"
                  />
                </div>
              </div>

              <span className="text-xs font-mono tabular-nums font-medium text-gray-300 pl-1">
                {usingCustomPlayer && duration > 0
                  ? `${formatTime(currentTime)} / ${formatTime(duration)}`
                  : formatTime(currentTime)}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {playbackSpeed !== 1 && usingCustomPlayer && (
                <span className="text-xs font-mono tabular-nums text-gray-300 px-2">
                  {playbackSpeed}x
                </span>
              )}
              {tmdbId && (
                <button
                  onClick={() => {
                    setShowSettings(false);
                    setShowCaptionsMenu((prev) => !prev);
                  }}
                  disabled={!usingCustomPlayer}
                  className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-default ${
                    activeCaptionId !== 'off' || showCaptionsMenu
                      ? 'text-sky-300 bg-white/15'
                      : 'text-gray-300 hover:text-white hover:bg-white/10'
                  }`}
                  title={
                    activeCaptionTrack
                      ? `Captions: ${activeCaptionTrack.label}`
                      : 'Captions (CC)'
                  }
                  aria-label="Captions"
                >
                  <Subtitles className="w-4 h-4" />
                  <span className="text-xs font-bold tracking-wide">CC</span>
                </button>
              )}
              <button
                onClick={() => {
                  setShowCaptionsMenu(false);
                  setShowSettings(!showSettings);
                }}
                className="p-2 rounded-lg text-gray-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="Settings"
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                onClick={togglePictureInPicture}
                disabled={!usingCustomPlayer}
                className={`p-2 rounded-lg transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-default ${
                  isPip
                    ? 'text-white bg-white/15'
                    : 'text-gray-300 hover:text-white hover:bg-white/10'
                }`}
                title="Picture in Picture"
              >
                <PictureInPicture2 className="w-4 h-4" />
              </button>
              <button
                onClick={toggleFullscreen}
                className="p-2 rounded-lg text-gray-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="Fullscreen"
              >
                {isFullscreen ? (
                  <Minimize className="w-4 h-4" />
                ) : (
                  <Maximize className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SLIDE-OVER SOURCES DRAWER */}
      <SourcesDrawer
        isOpen={showSourcesDrawer}
        onClose={() => setShowSourcesDrawer(false)}
        results={orderedResults}
        activeSourceId={selectedSource.id}
        isScanning={isScanning}
        scannedCount={scannedCount}
        totalSources={totalSources}
        availableCount={availableCount}
        directCount={directCount}
        unavailableCount={unavailableCount}
        onSelectSource={handleSelectSourceResult}
        onRescan={handleRescanAll}
      />

      {/* ONBOARDING HELP MODAL */}
      {showWalkthrough && (
        <div className="absolute inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-[#141418] border border-white/10 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-5">
            <div className="grid grid-cols-3 gap-2">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className={`h-1 rounded-full ${
                    idx <= walkthroughStep ? 'bg-white' : 'bg-white/20'
                  }`}
                />
              ))}
            </div>
            {walkthroughStep === 0 && (
              <div className="space-y-2">
                <h3 className="text-lg font-bold text-white">
                  Parallel Multi-Source Search
                </h3>
                <p className="text-sm text-gray-300">
                  All {totalSources} sources are checked in parallel as soon as you press Play, automatically launching the first verified working source.
                </p>
              </div>
            )}
            {walkthroughStep === 1 && (
              <div className="space-y-2">
                <h3 className="text-lg font-bold text-white">
                  Custom Player + Source Player Fallback
                </h3>
                <p className="text-sm text-gray-300">
                  Direct streams play inside the app&apos;s own player with timeline, speed, and volume controls. Other sources play inside their own built-in player.
                </p>
              </div>
            )}
            {walkthroughStep === 2 && (
              <div className="space-y-2">
                <h3 className="text-lg font-bold text-white">
                  Live Sources Drawer
                </h3>
                <p className="text-sm text-gray-300">
                  Click the Sources button at the top right anytime to see every source&apos;s status, player mode, and latency, and switch servers in one click.
                </p>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-white/10">
              <button
                onClick={() => setShowWalkthrough(false)}
                className="text-xs font-semibold text-gray-400 hover:text-white cursor-pointer"
              >
                Close
              </button>
              <button
                onClick={() => {
                  if (walkthroughStep < 2) setWalkthroughStep(walkthroughStep + 1);
                  else setShowWalkthrough(false);
                }}
                className="px-4 py-2 rounded-lg bg-white text-black text-xs font-bold hover:bg-gray-200 cursor-pointer"
              >
                {walkthroughStep === 2 ? 'Got it' : 'Next'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SOURCE INSPECTOR MODAL */}
      {showSourceInspector && (
        <div className="absolute inset-0 bg-black/85 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-[#121215] border border-white/15 rounded-2xl p-6 sm:p-8 max-w-2xl w-full shadow-2xl space-y-6 relative text-left">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
                  <Code className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white tracking-tight">
                    Source Inspector
                  </h3>
                  <p className="text-xs text-gray-400">
                    Active stream mode, source URL, and measured probe status
                  </p>
                </div>
              </div>

              <button
                onClick={() => setShowSourceInspector(false)}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="bg-[#18181c] border border-white/10 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                    Active Source
                  </span>
                  <span className="text-xs font-mono tabular-nums font-semibold text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {activeScanResult?.reason || 'Ready'}
                    {activeScanResult?.latencyMs !== undefined
                      ? ` (${activeScanResult.latencyMs} ms)`
                      : ''}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-base font-bold text-white flex items-center gap-2">
                    <Server className="w-4 h-4 text-sky-400" />
                    <span>{selectedSource.name}</span>
                    <span className="text-xs font-medium text-gray-400">
                      · {usingCustomPlayer ? 'Custom Player' : 'Source Player'}
                    </span>
                  </div>

                  <button
                    onClick={() => {
                      setShowSourceInspector(false);
                      setShowSourcesDrawer(true);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer transition-colors"
                  >
                    Open Sources Drawer
                  </button>
                </div>
              </div>

              {directStreamUrl && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                    Direct Stream URL (Custom Player)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={directStreamUrl}
                    className="w-full bg-black/70 border border-white/15 rounded-lg px-3.5 py-2.5 text-xs font-mono text-sky-300 focus:outline-none select-all"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                    Source Player URL
                  </label>
                  {copiedUrl && (
                    <span className="text-emerald-400 font-semibold text-xs">
                      Copied!
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={embedPlayerUrl || 'N/A'}
                    className="flex-1 bg-black/70 border border-white/15 rounded-lg px-3.5 py-2.5 text-xs font-mono text-gray-200 focus:outline-none select-all"
                  />
                  <button
                    onClick={() => {
                      const target = directStreamUrl || embedPlayerUrl;
                      if (target) {
                        navigator.clipboard.writeText(target);
                        setCopiedUrl(true);
                        setTimeout(() => setCopiedUrl(false), 2000);
                      }
                    }}
                    className="px-3 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer border border-white/10 flex items-center gap-1.5 text-xs font-semibold shrink-0"
                    title="Copy URL"
                  >
                    <Copy className="w-4 h-4" />
                    <span className="hidden sm:inline">Copy</span>
                  </button>
                  {embedPlayerUrl && (
                    <a
                      href={embedPlayerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/10 transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-semibold shrink-0"
                      title="Open Source Player in New Tab"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span className="hidden sm:inline">Open</span>
                    </a>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setShowSourceInspector(false)}
                className="px-5 py-2 rounded-lg bg-white text-black font-bold text-xs hover:bg-gray-200 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function videoElPlaySafe(el: HTMLVideoElement, onMutedFallback: () => void) {
  el.play().catch(() => {
    el.muted = true;
    onMutedFallback();
    el.play().catch(() => {});
  });
}
