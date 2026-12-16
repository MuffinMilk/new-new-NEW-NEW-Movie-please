const TMDB_API_KEY = '1070730380f5fee0d87cf0382670b255';
const BASE_URL = 'https://api.themoviedb.org/3';

export interface Movie {
  id: number;
  title: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date: string;
  vote_average: number;
}

export interface MovieDetails extends Movie {
  runtime: number;
  genres: { id: number; name: string }[];
  tagline: string;
  videos?: { results: any[] };
  credits?: { cast: any[] };
  images?: { logos: any[] };
  release_dates?: { results: any[] };
}

export interface Show {
  id: number;
  name: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  first_air_date: string;
  vote_average: number;
}

export interface ShowDetails extends Show {
  episode_run_time: number[];
  genres: { id: number; name: string }[];
  tagline: string;
  number_of_seasons: number;
  seasons: {
    id: number;
    name: string;
    season_number: number;
    episode_count: number;
  }[];
  videos?: { results: any[] };
  credits?: { cast: any[] };
  images?: { logos: any[] };
  content_ratings?: { results: any[] };
}

export const getPopularMovies = async (page: number = 1): Promise<Movie[]> => {
  const res = await fetch(`${BASE_URL}/movie/popular?api_key=${TMDB_API_KEY}&page=${page}`);
  if (!res.ok) throw new Error('Failed to fetch popular movies');
  const data = await res.json();
  return data.results;
};

export const searchMovies = async (query: string, page: number = 1): Promise<Movie[]> => {
  const res = await fetch(`${BASE_URL}/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(query)}&page=${page}`);
  if (!res.ok) throw new Error('Failed to search movies');
  const data = await res.json();
  return data.results;
};

export const getMovieDetails = async (id: string): Promise<MovieDetails> => {
  const res = await fetch(`${BASE_URL}/movie/${id}?api_key=${TMDB_API_KEY}&append_to_response=videos,credits,images,release_dates&include_image_language=en,null`);
  if (!res.ok) throw new Error('Failed to fetch movie details');
  return res.json();
};

export const getPopularShows = async (page: number = 1): Promise<Show[]> => {
  const res = await fetch(`${BASE_URL}/tv/popular?api_key=${TMDB_API_KEY}&page=${page}`);
  if (!res.ok) throw new Error('Failed to fetch popular shows');
  const data = await res.json();
  return data.results;
};

export const getTrending = async (): Promise<(Movie | Show)[]> => {
  const res = await fetch(`${BASE_URL}/trending/all/week?api_key=${TMDB_API_KEY}`);
  if (!res.ok) throw new Error('Failed to fetch trending');
  const data = await res.json();
  return data.results;
};

export const getNetflixOriginals = async (): Promise<Show[]> => {
  const res = await fetch(`${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_networks=213`);
  if (!res.ok) throw new Error('Failed to fetch originals');
  const data = await res.json();
  return data.results;
};

export const getTopRatedMovies = async (): Promise<Movie[]> => {
  const res = await fetch(`${BASE_URL}/movie/top_rated?api_key=${TMDB_API_KEY}`);
  if (!res.ok) throw new Error('Failed to fetch top rated');
  const data = await res.json();
  return data.results;
};

export const getActionMovies = async (): Promise<Movie[]> => {
  const res = await fetch(`${BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&with_genres=28`);
  if (!res.ok) throw new Error('Failed to fetch action movies');
  const data = await res.json();
  return data.results;
};

export const getComedyMovies = async (): Promise<Movie[]> => {
  const res = await fetch(`${BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&with_genres=35`);
  if (!res.ok) throw new Error('Failed to fetch comedy movies');
  const data = await res.json();
  return data.results;
};

export const getHorrorMovies = async (): Promise<Movie[]> => {
  const res = await fetch(`${BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&with_genres=27`);
  if (!res.ok) throw new Error('Failed to fetch horror movies');
  const data = await res.json();
  return data.results;
};

export const getRomanceMovies = async (): Promise<Movie[]> => {
  const res = await fetch(`${BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&with_genres=10749`);
  if (!res.ok) throw new Error('Failed to fetch romance movies');
  const data = await res.json();
  return data.results;
};

export const searchShows = async (query: string, page: number = 1): Promise<Show[]> => {
  const res = await fetch(`${BASE_URL}/search/tv?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(query)}&page=${page}`);
  if (!res.ok) throw new Error('Failed to search shows');
  const data = await res.json();
  return data.results;
};

export interface EpisodeItem {
  id: number;
  episode_number: number;
  season_number?: number;
  tmdb_season_number?: number;
  tmdb_episode_number?: number;
  production_code?: string;
  name: string;
  overview?: string;
  still_path?: string | null;
  air_date?: string;
  runtime?: number;
}

export const getShowDetails = async (id: string): Promise<ShowDetails> => {
  const res = await fetch(`${BASE_URL}/tv/${id}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=videos,credits,images,content_ratings&include_image_language=en,null`);
  if (!res.ok) throw new Error('Failed to fetch show details');
  return res.json();
};

export const normalizeSeasonEpisodes = (rawEpisodes: any[], seasonNumber: number): EpisodeItem[] => {
  if (!Array.isArray(rawEpisodes)) return [];
  const byNumber = new Map<number, EpisodeItem>();

  for (const ep of rawEpisodes) {
    if (!ep || typeof ep !== 'object') continue;
    const epNum = Number(ep.episode_number);
    if (!Number.isFinite(epNum) || epNum <= 0) continue;
    if (ep.season_number !== undefined && Number(ep.season_number) !== Number(seasonNumber)) {
      continue;
    }
    if (!byNumber.has(epNum)) {
      byNumber.set(epNum, {
        id: Number(ep.id) || seasonNumber * 10000 + epNum,
        episode_number: epNum,
        season_number: Number(seasonNumber),
        tmdb_season_number: Number(seasonNumber),
        tmdb_episode_number: epNum,
        production_code: typeof ep.production_code === 'string' ? ep.production_code : undefined,
        name: typeof ep.name === 'string' && ep.name.trim() ? ep.name.trim() : `Episode ${epNum}`,
        overview: typeof ep.overview === 'string' ? ep.overview : '',
        still_path: ep.still_path ?? null,
        air_date: typeof ep.air_date === 'string' ? ep.air_date : undefined,
        runtime: typeof ep.runtime === 'number' && ep.runtime > 0 ? ep.runtime : undefined,
      });
    }
  }

  return Array.from(byNumber.values()).sort((a, b) => a.episode_number - b.episode_number);
};

const episodeGroupListCache = new Map<string, any[]>();
const episodeGroupDetailCache = new Map<string, any>();

function scorePairedEpisodeGroup(group: any): number {
  const name = typeof group?.name === 'string' ? group.name.trim() : '';
  const type = Number(group?.type);
  if (/joined\s+packaging/i.test(name)) return 1;
  if (/paramount\+|paramount\s+plus/i.test(name)) return 2;
  if (/joined\s+order/i.test(name)) return 3;
  if (type === 4 && /^(digital|max|hbo max|netflix|prime video|itunes|disney\+|hulu|peacock)$/i.test(name)) return 4;
  if (type === 3 && /^dvd(\s*\(us\))?$/i.test(name)) return 5;
  return 99;
}

function buildPairedEpisodesFromGroup(groupDetail: any, seasonNumber: number, rawCount: number): EpisodeItem[] | null {
  const groups = Array.isArray(groupDetail?.groups) ? groupDetail.groups : [];
  const seasonRegex = new RegExp(`^season\\s*0*${seasonNumber}\\b`, 'i');
  const seasonGroup =
    groups.find((g: any) => typeof g?.name === 'string' && seasonRegex.test(g.name.trim())) ||
    groups.find((g: any) => Number(g?.order) === Number(seasonNumber));

  if (!seasonGroup || !Array.isArray(seasonGroup.episodes) || seasonGroup.episodes.length === 0) {
    return null;
  }

  const slotMap = new Map<number, any[]>();
  for (const ep of seasonGroup.episodes) {
    const slot = Number(ep?.order);
    if (!Number.isFinite(slot) || slot < 0) continue;
    if (!slotMap.has(slot)) slotMap.set(slot, []);
    slotMap.get(slot)!.push(ep);
  }

  const sortedSlots = Array.from(slotMap.entries()).sort((a, b) => a[0] - b[0]);
  const pairedCount = sortedSlots.length;
  const multiSegmentSlots = sortedSlots.filter(([, segs]) => segs.length >= 2).length;

  if (pairedCount < 6 || multiSegmentSlots < 3 || pairedCount >= rawCount * 0.72) {
    return null;
  }

  return sortedSlots.map(([, segs], idx) => {
    const orderedSegs = [...segs].sort((a, b) => {
      const sDiff = (Number(a?.season_number) || 0) - (Number(b?.season_number) || 0);
      if (sDiff !== 0) return sDiff;
      return (Number(a?.episode_number) || 0) - (Number(b?.episode_number) || 0);
    });
    const first = orderedSegs[0];
    const names = orderedSegs
      .map((s) => (typeof s?.name === 'string' ? s.name.trim() : ''))
      .filter(Boolean);
    const totalRuntime = orderedSegs.reduce(
      (sum, s) => sum + (typeof s?.runtime === 'number' && s.runtime > 0 ? s.runtime : 0),
      0
    );
    const still = orderedSegs.find((s) => s?.still_path)?.still_path ?? null;
    const airDate = orderedSegs.find((s) => typeof s?.air_date === 'string' && s.air_date)?.air_date;
    const overview = orderedSegs
      .map((s) => (typeof s?.overview === 'string' ? s.overview.trim() : ''))
      .filter(Boolean)
      .join(' ');
    const pairedNumber = idx + 1;

    return {
      id: Number(first?.id) || seasonNumber * 10000 + pairedNumber,
      episode_number: pairedNumber,
      season_number: seasonNumber,
      tmdb_season_number: seasonNumber,
      tmdb_episode_number: pairedNumber,
      production_code: typeof first?.production_code === 'string' ? first.production_code : undefined,
      name: names.length > 0 ? names.join(' / ') : `Episode ${pairedNumber}`,
      overview,
      still_path: still,
      air_date: airDate,
      runtime: totalRuntime > 0 ? totalRuntime : undefined,
    };
  });
}

async function resolvePairedSeasonEpisodes(
  showId: number | string,
  seasonNumber: number,
  airingEpisodes: EpisodeItem[]
): Promise<EpisodeItem[] | null> {
  if (airingEpisodes.length < 20) return null;

  const runtimes = airingEpisodes
    .map((ep) => ep.runtime)
    .filter((rt): rt is number => typeof rt === 'number' && rt > 0)
    .sort((a, b) => a - b);

  if (runtimes.length === 0) return null;
  const medianRuntime = runtimes[Math.floor(runtimes.length / 2)];
  if (medianRuntime > 16) return null;

  try {
    const idKey = String(showId);
    let groupList = episodeGroupListCache.get(idKey);
    if (!groupList) {
      const res = await fetch(`${BASE_URL}/tv/${showId}/episode_groups?api_key=${TMDB_API_KEY}`);
      if (!res.ok) return null;
      const payload = await res.json();
      groupList = Array.isArray(payload?.results) ? payload.results : [];
      episodeGroupListCache.set(idKey, groupList);
    }

    const candidates = groupList
      .filter((g) => scorePairedEpisodeGroup(g) < 99 && typeof g?.id === 'string')
      .sort((a, b) => scorePairedEpisodeGroup(a) - scorePairedEpisodeGroup(b))
      .slice(0, 3);

    for (const candidate of candidates) {
      let detail = episodeGroupDetailCache.get(candidate.id);
      if (!detail) {
        const res = await fetch(
          `${BASE_URL}/tv/episode_group/${encodeURIComponent(candidate.id)}?api_key=${TMDB_API_KEY}&language=en-US`
        );
        if (!res.ok) continue;
        detail = await res.json();
        episodeGroupDetailCache.set(candidate.id, detail);
      }

      const paired = buildPairedEpisodesFromGroup(detail, seasonNumber, airingEpisodes.length);
      if (!paired) continue;

      const alignParams = new URLSearchParams({
        tmdbId: idKey,
        season: String(seasonNumber),
        pairedCount: String(paired.length),
        rawCount: String(airingEpisodes.length),
      });
      const alignRes = await fetch(`/api/sources/season-alignment?${alignParams.toString()}`);
      if (alignRes.ok) {
        const alignData = await alignRes.json().catch(() => null);
        if (alignData?.mode === 'paired') {
          return paired;
        }
      }
      return null;
    }
  } catch {
    return null;
  }

  return null;
}

export const getSeasonDetails = async (showId: number | string, seasonNumber: number = 1): Promise<any> => {
  try {
    const seasonRes = await fetch(
      `${BASE_URL}/tv/${showId}/season/${seasonNumber}?api_key=${TMDB_API_KEY}&language=en-US`
    );
    if (!seasonRes.ok) return null;
    const seasonData = await seasonRes.json();
    const airingEpisodes = normalizeSeasonEpisodes(seasonData?.episodes, seasonNumber);
    const pairedEpisodes = await resolvePairedSeasonEpisodes(showId, seasonNumber, airingEpisodes);

    if (pairedEpisodes && pairedEpisodes.length > 0) {
      return {
        ...seasonData,
        season_number: seasonNumber,
        episodes: pairedEpisodes,
        airingEpisodes,
        hasPackagingOrder: true,
      };
    }

    return {
      ...seasonData,
      season_number: seasonNumber,
      episodes: airingEpisodes,
      airingEpisodes,
      hasPackagingOrder: false,
    };
  } catch (err) {
    console.error('Failed to fetch season details:', err);
    return null;
  }
};

export const getMediaLogo = async (id: number | string, type: 'movie' | 'show' | 'tv' = 'movie'): Promise<string | null> => {
  try {
    const mediaType = type === 'show' ? 'tv' : type;
    const res = await fetch(`${BASE_URL}/${mediaType}/${id}/images?api_key=${TMDB_API_KEY}&include_image_language=en,null`);
    if (!res.ok) return null;
    const data = await res.json();
    const logo = data.logos?.[0]?.file_path;
    return logo ? logo : null;
  } catch (err) {
    return null;
  }
};

export const getImdbId = async (
  id: number | string,
  type: 'movie' | 'show' | 'tv' = 'movie'
): Promise<string | null> => {
  try {
    const mediaType = type === 'show' ? 'tv' : type;
    const res = await fetch(`${BASE_URL}/${mediaType}/${id}/external_ids?api_key=${TMDB_API_KEY}`);
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.imdb_id === 'string' && /^tt\d{5,10}$/.test(data.imdb_id)
      ? data.imdb_id
      : null;
  } catch {
    return null;
  }
};

export const getNowPlayingMovies = async (): Promise<Movie[]> => {
  const res = await fetch(`${BASE_URL}/movie/now_playing?api_key=${TMDB_API_KEY}`);
  if (!res.ok) throw new Error('Failed to fetch now playing movies');
  const data = await res.json();
  return data.results;
};

export const searchMulti = async (query: string, page: number = 1): Promise<(Movie | Show)[]> => {
  const res = await fetch(`${BASE_URL}/search/multi?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(query)}&page=${page}`);
  if (!res.ok) throw new Error('Failed to search');
  const data = await res.json();
  return data.results.filter((item: any) => item.media_type === 'movie' || item.media_type === 'tv');
};

export const getAnime = async (page: number = 1, category?: string): Promise<Show[]> => {
  let endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=16&with_original_language=ja&page=${page}&sort_by=popularity.desc`;
  
  if (category === 'Trending') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=16&with_original_language=ja&sort_by=popularity.desc&page=${page}`;
  } else if (category === 'Top Rated') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=16&with_original_language=ja&sort_by=vote_average.desc&vote_count.gte=100&page=${page}`;
  } else if (category === 'Airing Now') {
    endpoint = `${BASE_URL}/tv/on_the_air?api_key=${TMDB_API_KEY}&page=${page}`;
  } else if (category === 'Upcoming') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=16&with_original_language=ja&first_air_date.gte=2025-01-01&page=${page}`;
  } else if (category === 'Action' || category === 'Adventure') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=16,10759&with_original_language=ja&page=${page}`;
  } else if (category === 'Comedy') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=16,35&with_original_language=ja&page=${page}`;
  } else if (category === 'Drama') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=16,18&with_original_language=ja&page=${page}`;
  } else if (category === 'Fantasy' || category === 'Sci-Fi' || category === 'Supernatural') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=16,10765&with_original_language=ja&page=${page}`;
  } else if (category === 'Romance' || category === 'Slice of Life') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=16,35&with_original_language=ja&page=${page}`;
  } else if (category === 'Sports') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=16&with_original_language=ja&page=${page}`;
  }

  const res = await fetch(endpoint);
  if (!res.ok) throw new Error('Failed to fetch anime');
  const data = await res.json();
  let results = data.results || [];
  if (category === 'Airing Now') {
    results = results.filter((item: any) => item.original_language === 'ja' && item.genre_ids?.includes(16));
  }
  return results;
};

export const getAnimeMovies = async (page: number = 1): Promise<Movie[]> => {
  const res = await fetch(`${BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&with_genres=16&with_original_language=ja&sort_by=popularity.desc&page=${page}`);
  if (!res.ok) throw new Error('Failed to fetch anime movies');
  const data = await res.json();
  return data.results;
};

export const getAllAnimeAllPages = async (maxPages: number = 5, category?: string): Promise<Show[]> => {
  try {
    const promises = Array.from({ length: maxPages }, (_, i) => getAnime(i + 1, category));
    const resultsArray = await Promise.all(promises);
    const combined = resultsArray.flat();
    // Remove duplicates
    const uniqueMap = new Map();
    combined.forEach(item => {
      if (item && item.id && !uniqueMap.has(item.id)) {
        uniqueMap.set(item.id, item);
      }
    });
    return Array.from(uniqueMap.values());
  } catch (err) {
    console.error('Failed to fetch all anime pages:', err);
    return getAnime(1, category);
  }
};

export const getShowsByCategory = async (category: string, page: number = 1): Promise<Show[]> => {
  let endpoint = `${BASE_URL}/tv/popular?api_key=${TMDB_API_KEY}&page=${page}`;
  
  if (category === 'Top Rated') {
    endpoint = `${BASE_URL}/tv/top_rated?api_key=${TMDB_API_KEY}&page=${page}`;
  } else if (category === 'Popular') {
    endpoint = `${BASE_URL}/tv/popular?api_key=${TMDB_API_KEY}&page=${page}`;
  } else if (category === 'New Seasons') {
    endpoint = `${BASE_URL}/tv/on_the_air?api_key=${TMDB_API_KEY}&page=${page}`;
  } else if (category === 'Action & Adventure') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=10759&page=${page}`;
  } else if (category === 'Animation') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=16&page=${page}`;
  } else if (category === 'Comedy') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=35&page=${page}`;
  } else if (category === 'Crime') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=80&page=${page}`;
  } else if (category === 'Documentary') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=99&page=${page}`;
  } else if (category === 'Drama') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=18&page=${page}`;
  } else if (category === 'Family') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=10751&page=${page}`;
  } else if (category === 'Mystery') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=9648&page=${page}`;
  } else if (category === 'Sci-Fi & Fantasy') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=10765&page=${page}`;
  } else if (category === 'War & Politics') {
    endpoint = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=10768&page=${page}`;
  }

  const res = await fetch(endpoint);
  if (!res.ok) throw new Error('Failed to fetch shows');
  const data = await res.json();
  return data.results || [];
};

export const getAllShowsAllPages = async (maxPages: number = 5, category: string = 'All Shows'): Promise<Show[]> => {
  try {
    const promises = Array.from({ length: maxPages }, (_, i) => getShowsByCategory(category, i + 1));
    const resultsArray = await Promise.all(promises);
    const combined = resultsArray.flat();
    const uniqueMap = new Map();
    combined.forEach(item => {
      if (item && item.id && !uniqueMap.has(item.id)) {
        uniqueMap.set(item.id, item);
      }
    });
    return Array.from(uniqueMap.values());
  } catch (err) {
    console.error('Failed to fetch all shows pages:', err);
    return getShowsByCategory(category, 1);
  }
};

export const getRecommendations = async (id: number | string, type: 'movie' | 'show' | 'tv' = 'movie'): Promise<any[]> => {
  try {
    const mediaType = type === 'show' ? 'tv' : type;
    let res = await fetch(`${BASE_URL}/${mediaType}/${id}/recommendations?api_key=${TMDB_API_KEY}`);
    if (!res.ok) {
      res = await fetch(`${BASE_URL}/${mediaType}/${id}/similar?api_key=${TMDB_API_KEY}`);
    }
    if (!res.ok) return [];
    const data = await res.json();
    return data.results || [];
  } catch (err) {
    console.error('Failed to fetch recommendations:', err);
    return [];
  }
};

export const getImageUrl = (path: string | null, size: 'w500' | 'original' = 'w500') => {
  if (!path) return 'https://images.unsplash.com/photo-1578632767115-351597cf2477?auto=format&fit=crop&w=500&q=80';
  if (path.startsWith('http')) return path;
  return `https://image.tmdb.org/t/p/${size}${path}`;
};

export const getMovieRating = (releaseDates?: { results: any[] }) => {
  if (!releaseDates?.results) return null;
  const usRelease = releaseDates.results.find((r: any) => r.iso_3166_1 === 'US');
  if (usRelease && usRelease.release_dates) {
    const certification = usRelease.release_dates.find((r: any) => r.certification)?.certification;
    if (certification) return certification;
  }
  return null;
};

export const getMoviesByCategoryOrGenre = async (category: string): Promise<Movie[]> => {
  if (category === 'All Movies') {
    const [p1, p2, top, now, action, comedy, horror, romance] = await Promise.all([
      getPopularMovies(1),
      getPopularMovies(2),
      getTopRatedMovies(),
      getNowPlayingMovies(),
      getActionMovies(),
      getComedyMovies(),
      getHorrorMovies(),
      getRomanceMovies(),
    ]);
    const combined = [...p1, ...p2, ...top, ...now, ...action, ...comedy, ...horror, ...romance];
    const uniqueMap = new Map();
    combined.forEach(m => {
      if (m && m.id && !uniqueMap.has(m.id)) {
        uniqueMap.set(m.id, m);
      }
    });
    return Array.from(uniqueMap.values());
  }

  if (category === 'Popular') return getPopularMovies();
  if (category === 'Top Rated') return getTopRatedMovies();
  if (category === 'In Theaters') return getNowPlayingMovies();
  if (category === 'Coming Soon') {
    const res = await fetch(`${BASE_URL}/movie/upcoming?api_key=${TMDB_API_KEY}`);
    const data = await res.json();
    return data.results || getPopularMovies();
  }

  const genreMap: Record<string, number> = {
    'Action & Adventure': 28,
    'Animation': 16,
    'Comedy': 35,
    'Crime': 80,
    'Documentary': 99,
    'Drama': 18,
    'Family': 10751,
    'Fantasy': 14,
    'Horror': 27,
    'Mystery': 9648,
    'Romance': 10749,
    'Sci-Fi': 878,
    'Thriller': 53,
  };

  const genreId = genreMap[category];
  if (genreId) {
    const res = await fetch(`${BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&with_genres=${genreId}`);
    if (!res.ok) throw new Error('Failed to fetch genre movies');
    const data = await res.json();
    return data.results || [];
  }

  return getPopularMovies();
};

export interface ChannelProvider {
  id: string;
  name: string;
  providerId: number;
  networkId?: number;
  logoUrl: string;
  description: string;
}

export const PROVIDERS: Record<string, ChannelProvider> = {
  netflix: {
    id: 'netflix',
    name: 'Netflix',
    providerId: 8,
    networkId: 213,
    logoUrl: 'https://upload.wikimedia.org/wikipedia/commons/0/08/Netflix_2015_logo.svg',
    description: 'Stream unlimited movies, TV shows, documentaries, and Netflix originals.',
  },
  prime: {
    id: 'prime',
    name: 'Prime Video',
    providerId: 119,
    networkId: 1024,
    logoUrl: 'https://upload.wikimedia.org/wikipedia/commons/f/f1/Prime_Video.svg',
    description: 'Watch Amazon Originals, blockbuster movies, and award-winning TV series.',
  },
  disney: {
    id: 'disney',
    name: 'Disney+',
    providerId: 337,
    networkId: 2739,
    logoUrl: 'https://upload.wikimedia.org/wikipedia/commons/3/3e/Disney%2B_logo.svg',
    description: 'The home of Disney, Pixar, Marvel, Star Wars, and National Geographic.',
  },
  hulu: {
    id: 'hulu',
    name: 'Hulu',
    providerId: 15,
    networkId: 453,
    logoUrl: 'https://upload.wikimedia.org/wikipedia/commons/e/e4/Hulu_Logo.svg',
    description: 'Stream full seasons of exclusive series, current episodes, and hit movies.',
  },
  hbomax: {
    id: 'hbomax',
    name: 'Max (HBO)',
    providerId: 1899,
    networkId: 3186,
    logoUrl: 'https://upload.wikimedia.org/wikipedia/commons/1/17/HBO_Max_Logo.svg',
    description: 'Stream iconic HBO series, Max Originals, and Warner Bros. blockbusters.',
  },
  appletv: {
    id: 'appletv',
    name: 'Apple TV+',
    providerId: 350,
    networkId: 2552,
    logoUrl: 'https://upload.wikimedia.org/wikipedia/commons/2/28/Apple_TV_Plus_Logo.svg',
    description: 'Watch acclaimed Apple Original series, movies, and documentaries.',
  },
  paramount: {
    id: 'paramount',
    name: 'Paramount+',
    providerId: 531,
    networkId: 4330,
    logoUrl: 'https://upload.wikimedia.org/wikipedia/commons/8/81/Paramount%2B_logo.svg',
    description: 'A mountain of entertainment from CBS, Showtime, Paramount Pictures, and MTV.',
  },
  peacock: {
    id: 'peacock',
    name: 'Peacock',
    providerId: 386,
    networkId: 3353,
    logoUrl: 'https://upload.wikimedia.org/wikipedia/commons/d/d3/NBCUniversal_Peacock_Logo.svg',
    description: 'Stream current NBC hits, live sports, news, and Peacock Originals.',
  },
  crunchyroll: {
    id: 'crunchyroll',
    name: 'Crunchyroll',
    providerId: 283,
    networkId: 1112,
    logoUrl: 'https://upload.wikimedia.org/wikipedia/commons/0/08/Crunchyroll_Logo.svg',
    description: 'The world’s largest anime library with thousands of anime series and movies.',
  },
  amc: {
    id: 'amc',
    name: 'AMC+',
    providerId: 528,
    networkId: 174,
    logoUrl: 'https://upload.wikimedia.org/wikipedia/commons/a/a2/AMC_Plus_logo.svg',
    description: 'The best of AMC, BBC America, IFC, Sundance Now, and Shudder.',
  },
};

export const getChannelMovies = async (channelId: string, page: number = 1): Promise<Movie[]> => {
  const provider = PROVIDERS[channelId];
  if (!provider) return getPopularMovies(page);

  try {
    let url = `${BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&with_watch_providers=${provider.providerId}&watch_region=US&sort_by=popularity.desc&page=${page}`;
    if (channelId === 'crunchyroll') {
      url = `${BASE_URL}/discover/movie?api_key=${TMDB_API_KEY}&with_genres=16&with_original_language=ja&sort_by=popularity.desc&page=${page}`;
    }
    const res = await fetch(url);
    if (!res.ok) throw new Error('Failed to fetch channel movies');
    const data = await res.json();
    if (!data.results || data.results.length === 0) {
      return getPopularMovies(page);
    }
    return data.results;
  } catch (err) {
    console.error('Error fetching channel movies:', err);
    return getPopularMovies(page);
  }
};

export const getChannelShows = async (channelId: string, page: number = 1): Promise<Show[]> => {
  const provider = PROVIDERS[channelId];
  if (!provider) return getPopularShows(page);

  try {
    let url = '';
    if (provider.networkId) {
      url = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_networks=${provider.networkId}&sort_by=popularity.desc&page=${page}`;
    } else {
      url = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_watch_providers=${provider.providerId}&watch_region=US&sort_by=popularity.desc&page=${page}`;
    }
    if (channelId === 'crunchyroll') {
      url = `${BASE_URL}/discover/tv?api_key=${TMDB_API_KEY}&with_genres=16&with_original_language=ja&sort_by=popularity.desc&page=${page}`;
    }

    const res = await fetch(url);
    if (!res.ok) throw new Error('Failed to fetch channel shows');
    const data = await res.json();
    if (!data.results || data.results.length === 0) {
      return getPopularShows(page);
    }
    return data.results;
  } catch (err) {
    console.error('Error fetching channel shows:', err);
    return getPopularShows(page);
  }
};

export const getShowRating = (contentRatings?: { results: any[] }) => {
  if (!contentRatings?.results) return null;
  const usRating = contentRatings.results.find((r: any) => r.iso_3166_1 === 'US');
  return usRating?.rating || null;
};
