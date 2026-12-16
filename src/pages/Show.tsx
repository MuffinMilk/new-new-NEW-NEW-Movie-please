import React, { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ShowDetails, EpisodeItem, getShowDetails, getSeasonDetails, getImageUrl, getMediaLogo } from '../lib/tmdb';
import { saveToContinueWatching } from '../lib/storage';
import { getWatchHistory } from '../lib/watchHistory';
import { ChevronLeft, ChevronRight, Play, Search, SlidersHorizontal, Loader2, ArrowUpDown } from 'lucide-react';
import VideoPlayer from '../components/VideoPlayer';

function getSortedSeasonNumbers(data: ShowDetails | null): number[] {
  if (!data) return [];
  if (Array.isArray(data.seasons) && data.seasons.length > 0) {
    const regular = data.seasons
      .filter((s) => s && Number(s.season_number) > 0)
      .sort((a, b) => Number(a.season_number) - Number(b.season_number));
    const nonEmpty = regular.filter((s) => Number(s.episode_count) > 0);
    const chosen = nonEmpty.length > 0 ? nonEmpty : regular;
    return Array.from(new Set(chosen.map((s) => Number(s.season_number))));
  }
  const total = Math.max(0, Number(data.number_of_seasons) || 0);
  return Array.from({ length: total }, (_, i) => i + 1);
}

export default function Show() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [show, setShow] = useState<ShowDetails | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);
  const [selectedSeason, setSelectedSeason] = useState(1);
  const [episodes, setEpisodes] = useState<EpisodeItem[]>([]);
  const [airingEpisodes, setAiringEpisodes] = useState<EpisodeItem[]>([]);
  const [hasPackagingOrder, setHasPackagingOrder] = useState(false);
  const [episodeOrder, setEpisodeOrder] = useState<'official' | 'airing'>('official');
  const [loading, setLoading] = useState(true);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeEpisode, setActiveEpisode] = useState<EpisodeItem | null>(null);
  const [filterUnwatched, setFilterUnwatched] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);

  const seasonsNavRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;

    const fetchShow = async () => {
      if (!id) {
        setShow(null);
        setEpisodes([]);
        setAiringEpisodes([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      setLoadingEpisodes(false);
      setError(null);
      setShow(null);
      setLogoUrl(null);
      setLogoFailed(false);
      setEpisodes([]);
      setAiringEpisodes([]);
      setHasPackagingOrder(false);
      setEpisodeOrder('official');
      setActiveEpisode(null);
      setSearchQuery('');
      setShowSearch(false);
      setSelectedSeason(1);

      try {
        const data = await getShowDetails(id);
        if (cancelled || String(data.id) !== String(id)) return;

        const validSeasons = getSortedSeasonNumbers(data);
        setSelectedSeason(validSeasons[0] ?? 1);
        setShow(data);
        saveToContinueWatching(data);

        const logo =
          data.images?.logos?.find((l: any) => l.iso_639_1 === 'en')?.file_path ||
          data.images?.logos?.[0]?.file_path;
        if (logo) {
          setLogoUrl(logo);
        } else {
          getMediaLogo(data.id, 'tv').then((l) => {
            if (!cancelled && l) setLogoUrl(l);
          });
        }
      } catch {
        if (!cancelled) {
          setError('Failed to load show details.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchShow();
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (!id || !show || String(show.id) !== String(id)) return;
    let cancelled = false;

    const fetchSeason = async () => {
      setLoadingEpisodes(true);
      setEpisodes([]);
      setAiringEpisodes([]);
      setHasPackagingOrder(false);
      setActiveEpisode(null);
      try {
        const seasonData = await getSeasonDetails(show.id, selectedSeason);
        if (cancelled) return;
        if (seasonData && Array.isArray(seasonData.episodes) && seasonData.episodes.length > 0) {
          setEpisodes(seasonData.episodes);
          setAiringEpisodes(
            Array.isArray(seasonData.airingEpisodes) ? seasonData.airingEpisodes : seasonData.episodes
          );
          setHasPackagingOrder(Boolean(seasonData.hasPackagingOrder));
        } else {
          setEpisodes([]);
          setAiringEpisodes([]);
          setHasPackagingOrder(false);
        }
      } catch (err) {
        console.error('Failed to fetch season episodes:', err);
        if (!cancelled) {
          setEpisodes([]);
          setAiringEpisodes([]);
          setHasPackagingOrder(false);
        }
      } finally {
        if (!cancelled) {
          setLoadingEpisodes(false);
        }
      }
    };

    fetchSeason();
    return () => {
      cancelled = true;
    };
  }, [id, selectedSeason, show]);

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-screen bg-[#0a0a0c]">
        <Loader2 className="w-8 h-8 text-white animate-spin" />
      </div>
    );
  }

  if (error || !show) {
    return (
      <div className="container mx-auto px-4 py-24 text-center min-h-screen bg-[#0a0a0c]">
        <div className="text-red-400 mb-4 font-bold">{error || 'Show not found'}</div>
        <button 
          onClick={() => navigate(-1)} 
          className="px-6 py-2.5 bg-white/10 hover:bg-white/20 text-white font-bold rounded-xl text-sm transition-all"
        >
          Go back
        </button>
      </div>
    );
  }

  const releaseYear = show.first_air_date ? show.first_air_date.split('-')[0] : '2023';
  const seasonsToDisplay = getSortedSeasonNumbers(show);

  const scrollSeasonsLeft = () => {
    if (seasonsNavRef.current) {
      seasonsNavRef.current.scrollBy({ left: -280, behavior: 'smooth' });
    }
  };

  const scrollSeasonsRight = () => {
    if (seasonsNavRef.current) {
      seasonsNavRef.current.scrollBy({ left: 280, behavior: 'smooth' });
    }
  };

  const displayedEpisodes =
    episodeOrder === 'airing' && hasPackagingOrder && airingEpisodes.length > 0
      ? airingEpisodes
      : episodes;

  const watchHistory = filterUnwatched ? getWatchHistory() : [];

  const filteredEpisodes = displayedEpisodes.filter((ep) => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const numMatch = String(ep.episode_number).includes(q) || `e${ep.episode_number}` === q;
      const nameMatch = ep.name.toLowerCase().includes(q);
      const codeMatch = (ep.production_code || '').toLowerCase().includes(q);
      if (!numMatch && !nameMatch && !codeMatch) {
        return false;
      }
    }
    if (filterUnwatched) {
      const targetSeason = ep.tmdb_season_number ?? selectedSeason;
      const targetEpisode = ep.tmdb_episode_number ?? ep.episode_number;
      const item = watchHistory.find(
        (h) =>
          String(h.id) === String(show.id) &&
          h.type === 'show' &&
          h.season === targetSeason &&
          h.episode === targetEpisode
      );
      if (item && item.duration > 0 && item.currentTime / item.duration >= 0.85) {
        return false;
      }
    }
    return true;
  });

  return (
    <div className="min-h-screen bg-[#0a0a0c] text-white pt-20 pb-20 relative select-none">
      {/* Video Player Modal */}
      {activeEpisode && (
        <VideoPlayer
          key={`${show.id}-${activeEpisode.tmdb_season_number ?? selectedSeason}-${activeEpisode.tmdb_episode_number ?? activeEpisode.episode_number}`}
          title={`${show.name} - S${selectedSeason} E${activeEpisode.episode_number}: ${activeEpisode.name}`}
          showName={show.name}
          type="show"
          tmdbId={show.id}
          releaseYear={releaseYear}
          season={activeEpisode.tmdb_season_number ?? selectedSeason}
          episode={activeEpisode.tmdb_episode_number ?? activeEpisode.episode_number}
          backdropPath={activeEpisode.still_path || show.backdrop_path || undefined}
          posterPath={show.poster_path || undefined}
          onClose={() => setActiveEpisode(null)}
        />
      )}

      {/* Floating Back Arrow (Hidden while VideoPlayer is open so it cannot hijack player Back clicks) */}
      {!activeEpisode && (
        <button
          onClick={() => navigate(-1)}
          className="fixed top-5 left-5 z-30 bg-[#1e1e22]/80 hover:bg-[#28282e] text-white p-2.5 rounded-full border border-white/15 backdrop-blur-md cursor-pointer transition-all shadow-2xl hover:scale-105"
          title="Go Back"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
      )}

      {/* Background Hero Image with Dark Gradient Backdrop */}
      <div className="absolute top-0 left-0 right-0 h-[480px] overflow-hidden -z-0 opacity-25 pointer-events-none">
        <img
          src={getImageUrl(show.backdrop_path || show.poster_path, 'original')}
          alt={show.name}
          className="w-full h-full object-cover filter blur-md scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#0a0a0c]/80 to-[#0a0a0c]" />
      </div>

      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-8 space-y-8 pt-8">
        {/* Centered Show Title / Logo & Metadata */}
        <div className="text-center space-y-3">
          {logoUrl && !logoFailed ? (
            <div className="flex justify-center items-center py-2 max-w-lg mx-auto">
              <img
                src={getImageUrl(logoUrl, 'w500')}
                alt={show.name}
                className="max-h-28 sm:max-h-36 md:max-h-44 w-auto object-contain filter drop-shadow-[0_12px_24px_rgba(0,0,0,0.95)] transition-all hover:scale-105"
                onError={() => setLogoFailed(true)}
              />
            </div>
          ) : (
            <h1 className="text-3xl sm:text-5xl md:text-6xl font-black tracking-tight text-white drop-shadow-2xl max-w-4xl mx-auto leading-tight">
              {show.name}
            </h1>
          )}

          <div className="flex items-center justify-center gap-3 text-xs sm:text-sm font-semibold text-gray-400">
            <span>{releaseYear}</span>
            <span className="w-1 h-1 rounded-full bg-gray-500" />
            <span>{seasonsToDisplay.length} {seasonsToDisplay.length === 1 ? 'Season' : 'Seasons'}</span>
          </div>

          {/* Season Title Header */}
          <div className="pt-6">
            <h2 className="text-xl sm:text-2xl font-black text-white">
              Season {selectedSeason}
            </h2>
          </div>

          {/* Filters & Search Row */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {/* Unwatched Filter Pill */}
            <button
              onClick={() => setFilterUnwatched(!filterUnwatched)}
              className={`flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                filterUnwatched
                  ? 'bg-white text-black border-white'
                  : 'bg-[#18181c]/80 hover:bg-[#222228] text-gray-300 border-white/15'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Unwatched</span>
            </button>

            {hasPackagingOrder && (
              <button
                onClick={() =>
                  setEpisodeOrder((prev) => (prev === 'official' ? 'airing' : 'official'))
                }
                className="flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-semibold border bg-[#18181c]/80 hover:bg-[#222228] text-gray-300 hover:text-white border-white/15 transition-all cursor-pointer"
                title="Switch between Official Packaging Order and TMDB Airing Order"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-sky-400" />
                <span>{episodeOrder === 'official' ? 'Official Order' : 'Airing Order'}</span>
              </button>
            )}

            {/* Search Toggle Icon */}
            <button
              onClick={() => setShowSearch(!showSearch)}
              className="p-2 rounded-full bg-[#18181c]/80 hover:bg-[#222228] text-gray-300 hover:text-white border border-white/15 transition-all cursor-pointer"
              title="Search episodes"
            >
              <Search className="w-4 h-4" />
            </button>
          </div>

          {/* Expandable Episode Search Field */}
          {showSearch && (
            <div className="max-w-md mx-auto pt-3 animate-fade-in">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search episode title..."
                autoFocus
                className="w-full bg-[#16161a] border border-white/20 rounded-full px-4 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-white/50"
              />
            </div>
          )}
        </div>

        {/* Season Navigation Tabs with Left and Right Scroll Arrows */}
        {seasonsToDisplay.length > 1 && (
          <div className="flex items-center justify-center gap-2 max-w-4xl mx-auto px-2 relative py-1">
            {/* Left Arrow Button */}
            <button
              onClick={scrollSeasonsLeft}
              className="p-2.5 rounded-full bg-[#18181c]/90 hover:bg-[#28282e] border border-white/15 text-white shadow-xl cursor-pointer transition-all hover:scale-110 active:scale-95 shrink-0 z-10"
              title="Previous Seasons"
              aria-label="Scroll left"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            {/* Scrollable Season Pills Container */}
            <div
              ref={seasonsNavRef}
              className="flex items-center gap-2.5 overflow-x-auto py-2 px-1 scroll-smooth no-scrollbar flex-1 whitespace-nowrap"
              style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
            >
              {seasonsToDisplay.map((sNum) => (
                <button
                  key={sNum}
                  onClick={() => setSelectedSeason(sNum)}
                  className={`px-5 py-2 rounded-full text-xs font-bold transition-all cursor-pointer shrink-0 shadow-md ${
                    selectedSeason === sNum
                      ? 'bg-white text-black scale-105 shadow-white/10'
                      : 'bg-[#18181c] hover:bg-[#222228] text-gray-300 hover:text-white border border-white/10'
                  }`}
                >
                  Season {sNum}
                </button>
              ))}
            </div>

            {/* Right Arrow Button */}
            <button
              onClick={scrollSeasonsRight}
              className="p-2.5 rounded-full bg-[#18181c]/90 hover:bg-[#28282e] border border-white/15 text-white shadow-xl cursor-pointer transition-all hover:scale-110 active:scale-95 shrink-0 z-10"
              title="Next Seasons"
              aria-label="Scroll right"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Episodes Grid (Matching Screenshot 3) */}
        {loadingEpisodes ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-8 h-8 text-white animate-spin" />
          </div>
        ) : filteredEpisodes.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 pt-2">
            {filteredEpisodes.map((ep) => {
              const epImage = ep.still_path 
                ? getImageUrl(ep.still_path, 'w500') 
                : getImageUrl(show.backdrop_path || show.poster_path, 'w500');

              return (
                <div
                  key={`${show.id}-${selectedSeason}-${ep.episode_number}`}
                  onClick={() => setActiveEpisode(ep)}
                  className="group flex flex-col space-y-2.5 cursor-pointer"
                >
                  {/* Episode Thumbnail Container */}
                  <div className="aspect-[16/9] w-full rounded-2xl overflow-hidden bg-[#18181c] relative border border-white/10 group-hover:border-white/30 transition-all duration-300 shadow-xl">
                    <img
                      src={epImage}
                      alt={ep.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />

                    {/* Dark Overlay with Play Icon */}
                    <div className="absolute inset-0 bg-black/40 group-hover:bg-black/20 flex items-center justify-center transition-colors">
                      <div className="w-12 h-12 rounded-full bg-white/20 group-hover:bg-white text-white group-hover:text-black backdrop-blur-md flex items-center justify-center transition-all duration-300 transform group-hover:scale-110 shadow-2xl border border-white/30">
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </div>
                    </div>
                  </div>

                  {/* Episode Text Metadata Below Card */}
                  <div className="space-y-1 px-1">
                    <span className="text-[11px] font-bold text-gray-400 block tracking-wide">
                      Season {selectedSeason}, Episode {ep.episode_number}
                    </span>
                    <h3 className="text-sm font-bold text-gray-100 group-hover:text-white transition-colors line-clamp-1">
                      {ep.name}
                    </h3>

                    {/* Badges & Runtime Row */}
                    <div className="flex items-center gap-2 pt-0.5 text-[11px] text-gray-400 font-semibold">
                      {ep.runtime ? <span>{ep.runtime} min</span> : null}
                      {ep.air_date && <span>{ep.runtime ? `• ${ep.air_date}` : ep.air_date}</span>}
                      <span className="px-1.5 py-0.5 rounded bg-white/10 text-[9px] font-bold text-gray-300 border border-white/10">
                        HD
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-white/10 text-[9px] font-bold text-gray-300 border border-white/10">
                        CC
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-16 text-gray-400">
            <p className="font-semibold text-sm">
              {searchQuery.trim()
                ? 'No episodes found matching your criteria.'
                : 'No episodes available for this season yet.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
