import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  sources,
  buildSourceEmbedUrl,
  type SourceScanResult,
} from '../lib/sources';

interface UseSourceScannerParams {
  tmdbId?: number | string;
  type: 'movie' | 'show';
  season: number;
  episode: number;
  enabled?: boolean;
}

function createInitialResults(
  type: 'movie' | 'show',
  tmdbId?: number | string,
  season = 1,
  episode = 1
): Record<string, SourceScanResult> {
  const initial: Record<string, SourceScanResult> = {};
  for (const s of sources) {
    initial[s.id] = {
      sourceId: s.id,
      name: s.name,
      isFrench: s.isFrench,
      status: 'checking',
      playbackMode: 'embed',
      embedUrl: tmdbId ? buildSourceEmbedUrl(s, type, tmdbId, season, episode) : '',
    };
  }
  return initial;
}

function getTier(r: SourceScanResult): number {
  if (r.status === 'available') {
    if (r.playbackMode === 'direct') return 0;
    if (!r.shielded) return 1;
    return 2;
  }
  if (r.status === 'checking') return 3;
  return 4;
}

export function useSourceScanner({
  tmdbId,
  type,
  season,
  episode,
  enabled = true,
}: UseSourceScannerParams) {
  const [scanTrigger, setScanTrigger] = useState(0);
  const [resultsMap, setResultsMap] = useState<Record<string, SourceScanResult>>(() =>
    createInitialResults(type, tmdbId, season, episode)
  );
  const [isScanning, setIsScanning] = useState<boolean>(Boolean(tmdbId && enabled));
  const [scannedCount, setScannedCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string>(
    `Loading ${sources[0]?.name || 'sources'}...`
  );
  const [autoSelectedResult, setAutoSelectedResult] = useState<SourceScanResult | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  const autoSelectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stepTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hasAutoSelectedRef = useRef(false);

  const rescan = useCallback(() => {
    setScanTrigger((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!tmdbId || !enabled) {
      setIsScanning(false);
      return;
    }

    if (autoSelectTimerRef.current) {
      clearTimeout(autoSelectTimerRef.current);
      autoSelectTimerRef.current = null;
    }
    if (stepTimerRef.current) {
      clearInterval(stepTimerRef.current);
      stepTimerRef.current = null;
    }

    hasAutoSelectedRef.current = false;
    setAutoSelectedResult(null);
    setScanError(null);
    setScannedCount(0);
    setIsScanning(true);
    setStatusMessage(`Loading ${sources[0]?.name || 'sources'}...`);
    setResultsMap(createInitialResults(type, tmdbId, season, episode));

    let stepIdx = 0;
    stepTimerRef.current = setInterval(() => {
      stepIdx += 1;
      if (stepIdx < sources.length) {
        setStatusMessage(`Trying ${sources[stepIdx].name}...`);
      } else {
        setStatusMessage('Finding another source...');
      }
    }, 650);

    const params = new URLSearchParams({
      type,
      tmdbId: String(tmdbId),
      season: String(season),
      episode: String(episode),
    });

    const es = new EventSource(`/api/sources/scan?${params.toString()}`);
    const fallbackAbort = new AbortController();
    let isDisposed = false;
    let receivedSseMessage = false;
    let hasAttemptedDirectRetry = false;
    let bestUnshieldedEmbed: SourceScanResult | null = null;
    let bestShieldedEmbed: SourceScanResult | null = null;
    const directSourceIds = new Set(
      sources.filter((s) => s.directCapable).map((s) => s.id)
    );
    const finishedDirectIds = new Set<string>();
    let foundDirectViaSse = false;

    const commitAutoSelection = (chosen: SourceScanResult) => {
      if (hasAutoSelectedRef.current || isDisposed) return;
      hasAutoSelectedRef.current = true;
      if (autoSelectTimerRef.current) {
        clearTimeout(autoSelectTimerRef.current);
        autoSelectTimerRef.current = null;
      }
      if (stepTimerRef.current) {
        clearInterval(stepTimerRef.current);
        stepTimerRef.current = null;
      }
      setAutoSelectedResult(chosen);
    };

    const runDirectOnlyRetry = async () => {
      if (isDisposed || hasAttemptedDirectRetry) return false;
      hasAttemptedDirectRetry = true;
      try {
        setStatusMessage('Retrying custom sources...');
        const res = await fetch(
          `/api/sources/scan?${params.toString()}&format=json&mode=direct`,
          {
            method: 'GET',
            headers: { Accept: 'application/json' },
            signal: fallbackAbort.signal,
          }
        );
        if (isDisposed || !res.ok) return false;
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        if (!contentType.includes('application/json')) return false;

        const payload = (await res.json()) as {
          results?: SourceScanResult[];
        };
        if (isDisposed || !Array.isArray(payload.results)) return false;

        let firstDirect: SourceScanResult | null = null;
        const patch: Record<string, SourceScanResult> = {};
        for (const item of payload.results) {
          patch[item.sourceId] = item;
          if (item.status === 'available' && item.playbackMode === 'direct' && !firstDirect) {
            firstDirect = item;
          }
        }
        setResultsMap((prev) => ({ ...prev, ...patch }));
        if (firstDirect) {
          if (!hasAutoSelectedRef.current) {
            commitAutoSelection(firstDirect);
          }
          return true;
        }
      } catch {
        // Ignore retry failures
      }
      return false;
    };

    const applyClientEmbedFallback = () => {
      if (isDisposed) return;
      const fallbackMap: Record<string, SourceScanResult> = {};
      let firstAvailableEmbed: SourceScanResult | null = null;

      for (const s of sources) {
        const embedUrl = buildSourceEmbedUrl(s, type, tmdbId, season, episode);
        const canUseClientEmbed =
          !s.directCapable && s.id !== 'vidzee' && s.id !== '123embed' && !s.isFrench;
        const entry: SourceScanResult = {
          sourceId: s.id,
          name: s.name,
          isFrench: s.isFrench,
          status: canUseClientEmbed ? 'available' : 'unavailable',
          playbackMode: 'embed',
          embedUrl,
          reason: canUseClientEmbed
            ? 'Source player ready'
            : 'Direct scanner unavailable',
        };
        fallbackMap[s.id] = entry;
        if (canUseClientEmbed && !firstAvailableEmbed) {
          firstAvailableEmbed = entry;
        }
      }

      if (!firstAvailableEmbed && sources.length > 0) {
        for (const s of sources) {
          if (!s.directCapable) {
            const entry = fallbackMap[s.id];
            entry.status = 'available';
            entry.reason = 'Source player ready';
            if (!firstAvailableEmbed) firstAvailableEmbed = entry;
          }
        }
      }

      setResultsMap(fallbackMap);
      setScannedCount(sources.length);
      setIsScanning(false);
      if (stepTimerRef.current) {
        clearInterval(stepTimerRef.current);
        stepTimerRef.current = null;
      }

      if (firstAvailableEmbed) {
        commitAutoSelection(firstAvailableEmbed);
      } else {
        setScanError('Source scanner unavailable.');
      }
    };

    const runJsonFallbackScan = async (attempt = 0) => {
      try {
        setStatusMessage(attempt > 0 ? 'Retrying custom sources...' : 'Checking custom sources...');
        const res = await fetch(
          `/api/sources/scan?${params.toString()}&format=json`,
          {
            method: 'GET',
            headers: { Accept: 'application/json' },
            signal: fallbackAbort.signal,
          }
        );
        if (isDisposed) return;

        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || !contentType.includes('application/json')) {
          if (attempt < 1 && res.status >= 500) {
            await new Promise((r) => setTimeout(r, 700));
            if (!isDisposed) return runJsonFallbackScan(attempt + 1);
          }
          applyClientEmbedFallback();
          return;
        }

        const payload = (await res.json()) as {
          results?: SourceScanResult[];
        };
        if (isDisposed) return;

        if (!Array.isArray(payload.results) || payload.results.length === 0) {
          if (attempt < 1) {
            await new Promise((r) => setTimeout(r, 700));
            if (!isDisposed) return runJsonFallbackScan(attempt + 1);
          }
          applyClientEmbedFallback();
          return;
        }

        const nextMap: Record<string, SourceScanResult> = {};
        let firstDirect: SourceScanResult | null = null;
        let firstUnshielded: SourceScanResult | null = null;
        let firstShielded: SourceScanResult | null = null;

        for (const item of payload.results) {
          nextMap[item.sourceId] = item;
          if (item.status === 'available') {
            if (item.playbackMode === 'direct' && !firstDirect) {
              firstDirect = item;
            } else if (!item.shielded && !firstUnshielded) {
              firstUnshielded = item;
            } else if (!firstShielded) {
              firstShielded = item;
            }
          }
        }

        setResultsMap((prev) => ({ ...prev, ...nextMap }));
        setScannedCount(payload.results.length);

        if (!firstDirect && (firstUnshielded || firstShielded)) {
          await runDirectOnlyRetry();
        }

        if (isDisposed) return;
        setIsScanning(false);
        if (stepTimerRef.current) {
          clearInterval(stepTimerRef.current);
          stepTimerRef.current = null;
        }

        const best = firstDirect || firstUnshielded || firstShielded;
        if (best) {
          commitAutoSelection(best);
        } else {
          setScanError('None of the sources would play this.');
        }
      } catch {
        if (!isDisposed && !fallbackAbort.signal.aborted) {
          if (attempt < 1) {
            await new Promise((r) => setTimeout(r, 700));
            if (!isDisposed) return runJsonFallbackScan(attempt + 1);
          }
          applyClientEmbedFallback();
        }
      }
    };

    es.onmessage = (event) => {
      receivedSseMessage = true;
      try {
        const data = JSON.parse(event.data);

        if (data.type === 'result' && data.result) {
          const result: SourceScanResult = data.result;
          setResultsMap((prev) => ({
            ...prev,
            [result.sourceId]: result,
          }));
          setScannedCount((c) => c + 1);

          if (directSourceIds.has(result.sourceId)) {
            finishedDirectIds.add(result.sourceId);
          }

          if (result.status === 'available' && result.playbackMode === 'direct') {
            foundDirectViaSse = true;
          }

          if (!hasAutoSelectedRef.current && result.status === 'available') {
            if (result.playbackMode === 'direct') {
              commitAutoSelection(result);
              return;
            } else if (!result.shielded) {
              if (!bestUnshieldedEmbed) {
                bestUnshieldedEmbed = result;
                const delayMs =
                  finishedDirectIds.size >= directSourceIds.size ? 150 : 5000;
                autoSelectTimerRef.current = setTimeout(() => {
                  if (bestUnshieldedEmbed) {
                    commitAutoSelection(bestUnshieldedEmbed);
                  }
                }, delayMs);
              }
            } else if (!bestShieldedEmbed) {
              bestShieldedEmbed = result;
            }
          }

          if (
            !hasAutoSelectedRef.current &&
            bestUnshieldedEmbed &&
            finishedDirectIds.size >= directSourceIds.size
          ) {
            commitAutoSelection(bestUnshieldedEmbed);
          }
        } else if (data.type === 'done') {
          es.close();
          const finalize = async () => {
            if (!foundDirectViaSse && !isDisposed) {
              await runDirectOnlyRetry();
            }
            if (isDisposed) return;
            setIsScanning(false);
            if (stepTimerRef.current) {
              clearInterval(stepTimerRef.current);
              stepTimerRef.current = null;
            }

            if (!hasAutoSelectedRef.current) {
              if (bestUnshieldedEmbed) {
                commitAutoSelection(bestUnshieldedEmbed);
              } else if (bestShieldedEmbed) {
                commitAutoSelection(bestShieldedEmbed);
              }
            }
          };
          void finalize();
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };

    es.onerror = () => {
      es.close();
      if (isDisposed) return;

      if (!receivedSseMessage && !hasAutoSelectedRef.current) {
        void runJsonFallbackScan(0);
        return;
      }

      setIsScanning(false);
      if (stepTimerRef.current) {
        clearInterval(stepTimerRef.current);
        stepTimerRef.current = null;
      }

      if (!hasAutoSelectedRef.current) {
        if (bestUnshieldedEmbed) {
          commitAutoSelection(bestUnshieldedEmbed);
        } else if (bestShieldedEmbed) {
          commitAutoSelection(bestShieldedEmbed);
        } else {
          setScanError('Source scanner connection interrupted.');
        }
      }
    };

    return () => {
      isDisposed = true;
      fallbackAbort.abort();
      if (autoSelectTimerRef.current) {
        clearTimeout(autoSelectTimerRef.current);
        autoSelectTimerRef.current = null;
      }
      if (stepTimerRef.current) {
        clearInterval(stepTimerRef.current);
        stepTimerRef.current = null;
      }
      es.close();
    };
  }, [tmdbId, type, season, episode, enabled, scanTrigger]);

  const orderedResults = useMemo(() => {
    const indexById = new Map(sources.map((s, idx) => [s.id, idx]));
    const values = Object.values(resultsMap) as SourceScanResult[];
    return values.sort((a, b) => {
      const tierDiff = getTier(a) - getTier(b);
      if (tierDiff !== 0) return tierDiff;
      if (
        a.latencyMs !== undefined &&
        b.latencyMs !== undefined &&
        a.latencyMs !== b.latencyMs
      ) {
        return a.latencyMs - b.latencyMs;
      }
      return (indexById.get(a.sourceId) ?? 0) - (indexById.get(b.sourceId) ?? 0);
    });
  }, [resultsMap]);

  const availableCount = useMemo(
    () => orderedResults.filter((r) => r.status === 'available').length,
    [orderedResults]
  );

  const directCount = useMemo(
    () =>
      orderedResults.filter(
        (r) => r.status === 'available' && r.playbackMode === 'direct'
      ).length,
    [orderedResults]
  );

  const unavailableCount = useMemo(
    () => orderedResults.filter((r) => r.status === 'unavailable').length,
    [orderedResults]
  );

  return {
    resultsMap,
    orderedResults,
    isScanning,
    totalSources: sources.length,
    scannedCount,
    availableCount,
    directCount,
    unavailableCount,
    statusMessage,
    autoSelectedResult,
    scanError,
    rescan,
  };
}
