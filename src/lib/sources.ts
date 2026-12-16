import {
  sources as rawSources,
  buildSourceEmbedUrl as rawBuildSourceEmbedUrl,
  isSafeHttpUrl as rawIsSafeHttpUrl,
  isSafePlayableStreamUrl as rawIsSafePlayableStreamUrl,
} from './sourcesData.mjs';

export interface Source {
  id: string;
  name: string;
  isFrench: boolean;
  directCapable?: boolean;
  url: string;
  tvUrl: string;
}

export type SourceStatus = 'checking' | 'available' | 'unavailable';
export type PlaybackMode = 'direct' | 'embed';

export interface SourceScanResult {
  sourceId: string;
  name: string;
  isFrench: boolean;
  status: SourceStatus;
  playbackMode: PlaybackMode;
  embedUrl: string;
  directStreamUrl?: string;
  latencyMs?: number;
  shielded?: boolean;
  hasBurnedInSubtitles?: boolean;
  reason?: string;
}

export const sources: Source[] = rawSources as Source[];

export function buildSourceEmbedUrl(
  source: Source,
  type: 'movie' | 'show',
  tmdbId: string | number,
  season = 1,
  episode = 1
): string {
  return rawBuildSourceEmbedUrl(source, type, tmdbId, season, episode);
}

export function isSafeHttpUrl(rawUrl?: string | null): boolean {
  return rawIsSafeHttpUrl(rawUrl);
}

export function isSafePlayableStreamUrl(rawUrl?: string | null): boolean {
  return rawIsSafePlayableStreamUrl(rawUrl);
}
