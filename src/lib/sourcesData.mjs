export const sources = [
  { id: 'vidsrcbuzz', name: 'VidSrcBuzz', isFrench: false, directCapable: true, url: 'https://vidsrc.buzz/embed/movie/{id}', tvUrl: 'https://vidsrc.buzz/embed/tv/{id}/{season}/{episode}' },
  { id: 'vidprime', name: 'VidPrime', isFrench: false, directCapable: true, url: 'https://vidprime.top/movie/{id}', tvUrl: 'https://vidprime.top/tv/{id}/{season}/{episode}' },
  { id: 'moviesapi', name: 'MoviesAPI', isFrench: false, directCapable: true, url: 'https://moviesapi.to/movie/{id}', tvUrl: 'https://moviesapi.to/tv/{id}/{season}/{episode}' },
  { id: 'vidrock', name: 'VidRock', isFrench: false, directCapable: true, url: 'https://vidrock.net/movie/{id}', tvUrl: 'https://vidrock.net/tv/{id}/{season}/{episode}' },
  { id: 'vidembuzz', name: 'VidEm', isFrench: false, directCapable: true, url: 'https://videm.buzz/embed/movie/{id}', tvUrl: 'https://videm.buzz/embed/tv/{id}/{season}/{episode}' },
  { id: '2embed', name: '2Embed', isFrench: false, directCapable: true, url: 'https://www.2embed.skin/movie/{id}', tvUrl: 'https://www.2embed.skin/tv/{id}/{season}/{episode}' },
  { id: 'vidlink', name: 'VidLink', isFrench: false, url: 'https://vidlink.pro/movie/{id}', tvUrl: 'https://vidlink.pro/tv/{id}/{season}/{episode}' },
  { id: 'vidfast', name: 'VidFast (4K)', isFrench: false, url: 'https://vidfast.pro/movie/{id}', tvUrl: 'https://vidfast.pro/tv/{id}/{season}/{episode}' },
  { id: 'mapple', name: 'MappleTv', isFrench: false, url: 'https://mappletv.uk/watch/movie/{id}', tvUrl: 'https://mappletv.uk/watch/tv/{id}/{season}/{episode}' },
  { id: 'vidsrcsu', name: 'VidSrcSU', isFrench: false, url: 'https://vidsrc.su/embed/movie/{id}', tvUrl: 'https://vidsrc.su/embed/tv/{id}/{season}/{episode}' },
  { id: 'hexa', name: 'Hexa', isFrench: false, url: 'https://hexa.su/watch/movie/{id}', tvUrl: 'https://hexa.su/watch/tv/{id}/{season}/{episode}' },
  { id: 'vidnest', name: 'VidNest', isFrench: false, url: 'https://vidnest.fun/movie/{id}', tvUrl: 'https://vidnest.fun/tv/{id}/{season}/{episode}' },
  { id: 'cinemaos', name: 'CinemaOS', isFrench: false, url: 'https://cinemaos.tech/player/{id}', tvUrl: 'https://cinemaos.tech/player/{id}/{season}/{episode}' },
  { id: 'vidsrcto', name: 'VidSrcTo', isFrench: false, url: 'https://vidsrc.to/embed/movie/{id}', tvUrl: 'https://vidsrc.to/embed/tv/{id}/{season}/{episode}' },
  { id: '123embed', name: '123Embed', isFrench: false, directCapable: true, url: 'https://play2.123embed.net/movie/{id}', tvUrl: 'https://play2.123embed.net/tv/{id}/{season}/{episode}' },
  { id: 'frembed', name: 'Frembed', isFrench: true, url: 'https://frembed.icu/api/film.php?id={id}', tvUrl: 'https://frembed.icu/api/serie.php?id={id}&sa={season}&epi={episode}' },
  { id: 'vidora', name: 'Vidora', isFrench: false, url: 'https://vidora.su/movie/{id}', tvUrl: 'https://vidora.su/tv/{id}/{season}/{episode}' },
  { id: 'videasy', name: 'VidEasy (4K)', isFrench: false, url: 'https://player.videasy.net/movie/{id}?color=8834ec', tvUrl: 'https://player.videasy.net/tv/{id}/{season}/{episode}?color=8834ec' },
  { id: '111movies', name: '111Movies', isFrench: false, url: 'https://111movies.com/movie/{id}', tvUrl: 'https://111movies.com/tv/{id}/{season}/{episode}' },
  { id: 'smashystream', name: 'SmashyStream', isFrench: false, url: 'https://player.smashy.stream/movie/{id}', tvUrl: 'https://player.smashy.stream/tv/{id}?s={season}&e={episode}' },
  { id: 'vidsrcrip', name: 'VidSrcRIP', isFrench: false, url: 'https://vidsrc.rip/embed/movie/{id}', tvUrl: 'https://vidsrc.rip/embed/tv/{id}/{season}/{episode}' },
  { id: 'vidzee', name: 'VidZee', isFrench: false, url: 'https://player.vidzee.wtf/embed/movie/{id}', tvUrl: 'https://player.vidzee.wtf/embed/tv/{id}/{season}/{episode}' },
];

export function buildSourceEmbedUrl(
  source,
  type,
  tmdbId,
  season = 1,
  episode = 1
) {
  const idStr = String(tmdbId);
  if (type === 'movie') {
    return source.url.replace('{id}', idStr);
  }
  return source.tvUrl
    .replace('{id}', idStr)
    .replace('{season}', String(season))
    .replace('{episode}', String(episode));
}

export function isSafeHttpUrl(rawUrl) {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafePlayableStreamUrl(rawUrl) {
  if (!rawUrl) return false;
  if (rawUrl.startsWith('/api/stream/')) {
    return true;
  }
  return isSafeHttpUrl(rawUrl);
}
