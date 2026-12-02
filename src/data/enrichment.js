/**
 * Artwork, 30-second audio preview, genre, duration & dynamic palette enrichment.
 * Uses Cover Art Archive (from MBIDs) + iTunes Search API (CORS-enabled, 600x600 art + previews).
 */

const CACHE_KEY = 'lfm_rewind_art_cache_v1';
const memoryCache = new Map();

function loadPersistedCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const obj = JSON.parse(raw);
    for (const [k, v] of Object.entries(obj)) {
      memoryCache.set(k, v);
    }
  } catch {
    // ignore storage errors
  }
}

let persistTimer = null;
function schedulePersist() {
  if (typeof localStorage === 'undefined') return;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      const entries = Array.from(memoryCache.entries()).slice(-300);
      localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // ignore quota errors
    }
  }, 1200);
}

if (typeof window !== 'undefined') {
  loadPersistedCache();
}

function normStr(s = '') {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function artistMatches(expected, candidate) {
  const a = normStr(expected);
  const b = normStr(candidate);
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const firstWord = a.split(' ')[0];
  return firstWord.length >= 3 && b.includes(firstWord);
}

/**
 * Search iTunes API for a track, album, or artist.
 */
async function queryITunes(term, entity = 'song', limit = 5) {
  const params = new URLSearchParams({
    term,
    media: 'music',
    entity,
    limit: String(limit),
  });
  const res = await fetch(`https://itunes.apple.com/search?${params.toString()}`);
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data.results) ? data.results : [];
}

/**
 * Enrich a track with artwork, 30s preview URL, genre, and duration.
 */
export async function enrichTrack({ artist, track, album = '', caaMbid = '', imageUrl = '' }) {
  const key = `t::${normStr(artist)}::${normStr(track)}`;
  if (memoryCache.has(key)) return memoryCache.get(key);

  let artwork = imageUrl || (caaMbid ? `https://coverartarchive.org/release/${caaMbid}/front-500` : '');
  let previewUrl = '';
  let genre = '';
  let durationMs = 0;

  try {
    const results = await queryITunes(`${artist} ${track}`, 'song', 6);
    const exact =
      results.find((r) => artistMatches(artist, r.artistName) && normStr(r.trackName).includes(normStr(track))) ||
      results.find((r) => artistMatches(artist, r.artistName)) ||
      results[0];

    if (exact) {
      if (exact.artworkUrl100) {
        artwork = exact.artworkUrl100.replace('100x100bb', '600x600bb');
      }
      previewUrl = exact.previewUrl || '';
      genre = exact.primaryGenreName || '';
      durationMs = Number(exact.trackTimeMillis) || 0;
    }
  } catch {
    // Graceful fallback
  }

  const info = { artwork, previewUrl, genre, durationMs };
  memoryCache.set(key, info);
  schedulePersist();
  return info;
}

/**
 * Enrich an album with 600x600 cover art and genre.
 */
export async function enrichAlbum({ artist, album, caaMbid = '', imageUrl = '' }) {
  const key = `al::${normStr(artist)}::${normStr(album)}`;
  if (memoryCache.has(key)) return memoryCache.get(key);

  let artwork = imageUrl || (caaMbid ? `https://coverartarchive.org/release/${caaMbid}/front-500` : '');
  let genre = '';

  try {
    const results = await queryITunes(`${artist} ${album}`, 'album', 5);
    const match =
      results.find((r) => artistMatches(artist, r.artistName) && normStr(r.collectionName).includes(normStr(album))) ||
      results.find((r) => artistMatches(artist, r.artistName)) ||
      results[0];

    if (match) {
      if (match.artworkUrl100) {
        artwork = match.artworkUrl100.replace('100x100bb', '600x600bb');
      }
      genre = match.primaryGenreName || '';
    }
  } catch {
    // fallback to caaMbid or generated sleeve
  }

  const info = { artwork, genre };
  memoryCache.set(key, info);
  schedulePersist();
  return info;
}

/**
 * Enrich an artist with representative cover artwork, genre, and a signature preview track.
 */
export async function enrichArtist({ artist, topTrack = '', caaMbid = '', imageUrl = '' }) {
  const key = `ar::${normStr(artist)}`;
  if (memoryCache.has(key)) return memoryCache.get(key);

  let artwork = imageUrl || (caaMbid ? `https://coverartarchive.org/release/${caaMbid}/front-500` : '');
  let genre = '';
  let previewUrl = '';

  try {
    const query = topTrack ? `${artist} ${topTrack}` : artist;
    const results = await queryITunes(query, 'song', 5);
    const match = results.find((r) => artistMatches(artist, r.artistName)) || results[0];
    if (match) {
      if (match.artworkUrl100) {
        artwork = match.artworkUrl100.replace('100x100bb', '600x600bb');
      }
      genre = match.primaryGenreName || '';
      previewUrl = match.previewUrl || '';
    }
  } catch {
    // fallback
  }

  const info = { artwork, genre, previewUrl };
  memoryCache.set(key, info);
  schedulePersist();
  return info;
}

/**
 * Extract a refined, editorial HSL ambient accent color from an image URL using an offscreen canvas.
 * Returns CSS color string like "hsl(14, 72%, 48%)" or fallback vermilion.
 */
const colorCache = new Map();

export function extractDominantColor(imageUrl) {
  if (!imageUrl || typeof document === 'undefined') {
    return Promise.resolve({ h: 8, s: 75, l: 50, css: 'hsl(8, 75%, 50%)' });
  }
  if (colorCache.has(imageUrl)) {
    return Promise.resolve(colorCache.get(imageUrl));
  }

  return new Promise((resolve) => {
    const fallback = { h: 8, s: 75, l: 50, css: 'hsl(8, 75%, 50%)' };
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timeout = setTimeout(() => resolve(fallback), 4500);

    img.onload = () => {
      clearTimeout(timeout);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;

        let bestScore = -1;
        let bestHsl = null;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i] / 255;
          const g = data[i + 1] / 255;
          const b = data[i + 2] / 255;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const l = (max + min) / 2;
          const d = max - min;
          const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));

          // Avoid very dark, washed out white, or near-purple hues if low sat
          if (l < 0.16 || l > 0.82 || s < 0.18) continue;

          let h = 0;
          if (d !== 0) {
            if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
            else if (max === g) h = ((b - r) / d + 2) * 60;
            else h = ((r - g) / d + 4) * 60;
          }

          // Favor vibrant mid-lightness pigments
          const score = s * (1 - Math.abs(l - 0.5) * 1.4);
          if (score > bestScore) {
            bestScore = score;
            bestHsl = {
              h: Math.round(h),
              s: Math.round(Math.min(78, Math.max(42, s * 100))),
              l: Math.round(Math.min(56, Math.max(38, l * 100))),
            };
          }
        }

        const out = bestHsl
          ? { ...bestHsl, css: `hsl(${bestHsl.h}, ${bestHsl.s}%, ${bestHsl.l}%)` }
          : fallback;
        colorCache.set(imageUrl, out);
        resolve(out);
      } catch {
        resolve(fallback);
      }
    };

    img.onerror = () => {
      clearTimeout(timeout);
      resolve(fallback);
    };

    img.src = imageUrl;
  });
}

/**
 * Deterministic, editorial vinyl sleeve fallback SVG data URI (no generic broken icons!).
 */
const SLEEVE_PALETTES = [
  ['#2A1713', '#E03A24', '#F4F0E8'],
  ['#1E2219', '#C89B3C', '#F4F0E8'],
  ['#152126', '#4DA3B8', '#F4F0E8'],
  ['#241C16', '#D96B2B', '#F4F0E8'],
  ['#19231E', '#4DBE8B', '#F4F0E8'],
  ['#251B1A', '#D64933', '#F4F0E8'],
];

function hashString(str = '') {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function generateFallbackSleeve(title = 'LFM', subtitle = '') {
  const hash = hashString(`${title}|${subtitle}`);
  const [bg, accent, ink] = SLEEVE_PALETTES[hash % SLEEVE_PALETTES.length];
  const initials = (title || 'FM')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('')
    .replace(/[<>&"']/g, '');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">
    <rect width="300" height="300" fill="${bg}"/>
    <circle cx="150" cy="150" r="108" fill="none" stroke="${ink}" stroke-opacity="0.12" stroke-width="1"/>
    <circle cx="150" cy="150" r="78" fill="none" stroke="${ink}" stroke-opacity="0.1" stroke-width="1"/>
    <circle cx="150" cy="150" r="46" fill="${accent}"/>
    <text x="150" y="160" text-anchor="middle" font-family="Space Grotesk, sans-serif" font-weight="700" font-size="30" fill="${bg}">${initials}</text>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

/**
 * Concurrently enrich the top items of an analytics report with artwork, audio previews & genres.
 */
export async function enrichReport(report, onUpdate) {
  const tasks = [];

  // Top 10 tracks
  for (const t of report.topTracks.slice(0, 10)) {
    tasks.push(async () => {
      const info = await enrichTrack({
        artist: t.artist,
        track: t.track,
        album: t.album,
        caaMbid: t.caaMbid,
        imageUrl: t.imageUrl,
      });
      if (info.artwork) t.artwork = info.artwork;
      if (info.previewUrl) t.previewUrl = info.previewUrl;
      if (info.genre) t.genre = info.genre;
      if (info.durationMs) t.durationMs = info.durationMs;
    });
  }

  // Top 10 artists
  for (const a of report.topArtists.slice(0, 10)) {
    tasks.push(async () => {
      const info = await enrichArtist({
        artist: a.artist,
        topTrack: a.topTrack?.track || '',
        caaMbid: a.caaMbid,
        imageUrl: a.imageUrl,
      });
      if (info.artwork) a.artwork = info.artwork;
      if (info.genre) a.genre = info.genre;
      if (info.previewUrl) a.previewUrl = info.previewUrl;
    });
  }

  // Top 10 albums
  for (const al of report.topAlbums.slice(0, 10)) {
    tasks.push(async () => {
      const info = await enrichAlbum({
        artist: al.artist,
        album: al.album,
        caaMbid: al.caaMbid,
        imageUrl: al.imageUrl,
      });
      if (info.artwork) al.artwork = info.artwork;
      if (info.genre) al.genre = info.genre;
    });
  }

  // Monthly era leaders (for months with scrobbles)
  for (const m of report.months) {
    if (!m.topArtist) continue;
    tasks.push(async () => {
      const info = await enrichArtist({
        artist: m.topArtist.artist,
        topTrack: m.topTrack?.track || '',
        caaMbid: m.topArtist.caaMbid || '',
      });
      if (info.artwork) m.artwork = info.artwork;
      if (info.genre) m.genre = info.genre;
    });
  }

  // First scrobble of the year
  if (report.firstScrobble) {
    tasks.push(async () => {
      const fs = report.firstScrobble;
      const info = await enrichTrack({
        artist: fs.artist,
        track: fs.track,
        album: fs.album,
        caaMbid: fs.caaMbid,
        imageUrl: fs.imageUrl,
      });
      if (info.artwork) fs.artwork = info.artwork;
      if (info.previewUrl) fs.previewUrl = info.previewUrl;
    });
  }

  // Execute with small concurrency (4 workers) so we don't trip iTunes rate limits
  const concurrency = 4;
  let index = 0;
  let completed = 0;

  async function worker() {
    while (index < tasks.length) {
      const i = index++;
      try {
        await tasks[i]();
      } catch {
        // continue
      }
      completed++;
      if (completed % 4 === 0 || completed === tasks.length) {
        recomputeGenresFromEnrichment(report);
        onUpdate?.();
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  // Extract dominant colors for hero items
  const heroArtworks = [
    report.topTracks[0]?.artwork,
    report.topArtists[0]?.artwork,
    report.topAlbums[0]?.artwork,
  ].filter(Boolean);

  if (heroArtworks[0]) {
    report.palette.track = await extractDominantColor(heroArtworks[0]);
  }
  if (report.topArtists[0]?.artwork) {
    report.palette.artist = await extractDominantColor(report.topArtists[0].artwork);
  }
  if (report.topAlbums[0]?.artwork) {
    report.palette.album = await extractDominantColor(report.topAlbums[0].artwork);
  }

  onUpdate?.();
}

function recomputeGenresFromEnrichment(report) {
  const counts = new Map();
  for (const a of report.topArtists.slice(0, 12)) {
    if (a.genre) {
      counts.set(a.genre, (counts.get(a.genre) || 0) + a.count);
    }
  }
  for (const t of report.topTracks.slice(0, 10)) {
    if (t.genre) {
      counts.set(t.genre, (counts.get(t.genre) || 0) + Math.round(t.count * 0.5));
    }
  }
  report.topGenres = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([genre, weight]) => ({ genre, weight }));
}
