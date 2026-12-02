/**
 * Strict, accurate artwork, 30s audio preview, genre, release year & palette enrichment.
 * Fixes mismatched album covers (never substitutes an unrelated album from the same artist!)
 * and enriches multiple top tracks per top artist for distribution-aware soundtrack variety.
 */

import { pickSmartTrack } from './analytics.js';

const CACHE_KEY = 'lfm_rewind_art_cache_v3';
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
      const entries = Array.from(memoryCache.entries()).slice(-420);
      localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // ignore quota errors
    }
  }, 1000);
}

if (typeof window !== 'undefined') {
  loadPersistedCache();
}

function normStr(s = '') {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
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
 * Strict album title matcher so e.g. "OMAKASE" NEVER matches "Felicilandia"!
 */
function albumMatches(expected, candidate) {
  const a = normStr(expected);
  const b = normStr(candidate);
  if (!a || !b) return false;
  if (a === b || b.includes(a) || a.includes(b)) return true;

  const stop = new Set(['the', 'deluxe', 'edition', 'explicit', 'single', 'ep', 'vol', 'pt', 'remastered', 'version']);
  const tokensA = a.split(' ').filter((w) => w.length >= 2 && !stop.has(w));
  const tokensB = new Set(b.split(' ').filter((w) => w.length >= 2 && !stop.has(w)));
  if (!tokensA.length) return false;

  let hits = 0;
  for (const tok of tokensA) {
    if (tokensB.has(tok)) hits++;
  }
  return hits / tokensA.length >= 0.6;
}

function trackMatches(expected, candidate) {
  const a = normStr(expected);
  const b = normStr(candidate);
  if (!a || !b) return false;
  if (a === b || b.includes(a) || a.includes(b)) return true;
  const tokensA = a.split(' ').filter((w) => w.length >= 2);
  const tokensB = new Set(b.split(' ').filter((w) => w.length >= 2));
  if (!tokensA.length) return false;
  const hits = tokensA.filter((w) => tokensB.has(w)).length;
  return hits / tokensA.length >= 0.6;
}

function parseReleaseYear(releaseDate) {
  if (!releaseDate) return 0;
  const m = String(releaseDate).match(/^(\d{4})/);
  if (!m) return 0;
  const y = Number(m[1]);
  return y >= 1950 && y <= 2030 ? y : 0;
}

async function queryITunes(term, entity = 'song', limit = 6) {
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

export async function enrichTrack({ artist, track, album = '', caaMbid = '', imageUrl = '' }) {
  const key = `t::${normStr(artist)}::${normStr(track)}`;
  if (memoryCache.has(key)) return memoryCache.get(key);

  let artwork = imageUrl || (caaMbid ? `https://coverartarchive.org/release/${caaMbid}/front-500` : '');
  let previewUrl = '';
  let genre = '';
  let durationMs = 0;
  let releaseYear = 0;

  try {
    const results = await queryITunes(`${artist} ${track}`, 'song', 8);
    // Prefer exact track + exact album match, then exact track + artist match
    const match =
      (album && results.find((r) => artistMatches(artist, r.artistName) && trackMatches(track, r.trackName) && albumMatches(album, r.collectionName))) ||
      results.find((r) => artistMatches(artist, r.artistName) && trackMatches(track, r.trackName)) ||
      results.find((r) => artistMatches(artist, r.artistName) && album && albumMatches(album, r.collectionName)) ||
      null;

    if (match) {
      if (match.artworkUrl100) {
        artwork = match.artworkUrl100.replace('100x100bb', '600x600bb');
      }
      previewUrl = match.previewUrl || '';
      genre = match.primaryGenreName || '';
      durationMs = Number(match.trackTimeMillis) || 0;
      releaseYear = parseReleaseYear(match.releaseDate);
    }
  } catch {
    // Graceful fallback
  }

  const info = { artwork, previewUrl, genre, durationMs, releaseYear };
  memoryCache.set(key, info);
  schedulePersist();
  return info;
}

/**
 * Strict multi-strategy album enrichment:
 * 1) iTunes entity=album with strict albumMatches()
 * 2) iTunes entity=song with one of the album's real tracks (solves albums like OMAKASE!)
 * 3) iTunes entity=song with cleaned album title
 * NEVER falls back to an unrelated album by the same artist!
 */
export async function enrichAlbum({ artist, album, sampleTrack = '', sampleTracks = [], caaMbid = '', imageUrl = '' }) {
  const key = `al::${normStr(artist)}::${normStr(album)}`;
  if (memoryCache.has(key)) return memoryCache.get(key);

  let artwork = imageUrl || (caaMbid ? `https://coverartarchive.org/release/${caaMbid}/front-500` : '');
  let genre = '';
  let releaseYear = 0;
  let matched = null;

  const cleanAlbum = normStr(album);

  try {
    // Strategy 1: direct album search with strict album title verification
    const albRes = await queryITunes(`${artist} ${cleanAlbum}`, 'album', 8);
    matched = albRes.find((r) => artistMatches(artist, r.artistName) && albumMatches(album, r.collectionName)) || null;

    // Strategy 2: search by an actual track from this album (e.g. "Alvaro Diaz SELEDA." -> returns OMAKASE!)
    if (!matched) {
      const tracksToTry = sampleTracks?.length ? sampleTracks.slice(0, 2) : sampleTrack ? [sampleTrack] : [];
      for (const trk of tracksToTry) {
        const songRes = await queryITunes(`${artist} ${trk}`, 'song', 8);
        matched =
          songRes.find((r) => artistMatches(artist, r.artistName) && albumMatches(album, r.collectionName)) || null;
        if (matched) break;
      }
    }

    // Strategy 3: song search with cleaned album name
    if (!matched && cleanAlbum) {
      const songRes = await queryITunes(`${artist} ${cleanAlbum}`, 'song', 8);
      matched =
        songRes.find((r) => artistMatches(artist, r.artistName) && albumMatches(album, r.collectionName)) || null;
    }

    if (matched) {
      if (matched.artworkUrl100) {
        artwork = matched.artworkUrl100.replace('100x100bb', '600x600bb');
      }
      genre = matched.primaryGenreName || '';
      releaseYear = parseReleaseYear(matched.releaseDate);
    }
  } catch {
    // Keep caaMbid/imageUrl fallback only
  }

  const info = { artwork, genre, releaseYear };
  memoryCache.set(key, info);
  schedulePersist();
  return info;
}

export async function enrichArtist({ artist, topTrack = '', caaMbid = '', imageUrl = '' }) {
  const key = `ar::${normStr(artist)}`;
  if (memoryCache.has(key)) return memoryCache.get(key);

  let artwork = imageUrl || (caaMbid ? `https://coverartarchive.org/release/${caaMbid}/front-500` : '');
  let genre = '';
  let previewUrl = '';
  let releaseYear = 0;
  let sampleTrack = topTrack || '';

  try {
    const query = topTrack ? `${artist} ${topTrack}` : artist;
    const results = await queryITunes(query, 'song', 6);
    const match =
      (topTrack && results.find((r) => artistMatches(artist, r.artistName) && trackMatches(topTrack, r.trackName))) ||
      results.find((r) => artistMatches(artist, r.artistName)) ||
      null;
    if (match) {
      if (match.artworkUrl100) {
        artwork = match.artworkUrl100.replace('100x100bb', '600x600bb');
      }
      genre = match.primaryGenreName || '';
      previewUrl = match.previewUrl || '';
      releaseYear = parseReleaseYear(match.releaseDate);
      sampleTrack = match.trackName || topTrack || artist;
    }
  } catch {
    // fallback
  }

  const info = { artwork, genre, previewUrl, releaseYear, sampleTrack };
  memoryCache.set(key, info);
  schedulePersist();
  return info;
}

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

          if (l < 0.16 || l > 0.82 || s < 0.18) continue;

          let h = 0;
          if (d !== 0) {
            if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
            else if (max === g) h = ((b - r) / d + 2) * 60;
            else h = ((r - g) / d + 4) * 60;
          }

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

function recomputeEnrichedInsights(report) {
  // 1. Top Genres with pool of playable tracks (distribution-aware!)
  const genreMap = new Map();

  const registerGenre = (genre, weight, sample) => {
    if (!genre) return;
    let rec = genreMap.get(genre);
    if (!rec) {
      rec = { genre, weight: 0, samples: [], artists: new Set() };
      genreMap.set(genre, rec);
    }
    rec.weight += weight;
    if (sample?.artist) rec.artists.add(sample.artist);
    if (sample?.previewUrl && !rec.samples.some((s) => s.previewUrl === sample.previewUrl)) {
      rec.samples.push(sample);
    }
  };

  for (const a of report.topArtists.slice(0, 15)) {
    const artistTracks = (a.topTracks || []).filter((t) => t.previewUrl);
    if (artistTracks.length) {
      for (const tr of artistTracks) {
        registerGenre(a.genre, tr.count, {
          artist: a.artist,
          track: tr.track,
          count: tr.count,
          previewUrl: tr.previewUrl,
          artwork: tr.artwork || a.artwork,
        });
      }
    } else {
      registerGenre(a.genre, a.count, {
        artist: a.artist,
        track: a.sampleTrack || a.topTrack?.track || a.artist,
        count: a.count,
        previewUrl: a.previewUrl,
        artwork: a.artwork,
      });
    }
  }
  for (const t of report.topTracks.slice(0, 14)) {
    registerGenre(t.genre, Math.round(t.count * 0.65), {
      artist: t.artist,
      track: t.track,
      count: t.count,
      previewUrl: t.previewUrl,
      artwork: t.artwork,
    });
  }

  const totalGenreWeight = Array.from(genreMap.values()).reduce((s, g) => s + g.weight, 0) || 1;
  report.topGenres = Array.from(genreMap.values())
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 5)
    .map((g, idx) => ({
      rank: idx + 1,
      genre: g.genre,
      weight: g.weight,
      share: Math.max(4, Math.round((g.weight / totalGenreWeight) * 100)),
      samples: g.samples,
      sample: pickSmartTrack(g.samples, { requirePreview: true }) || g.samples[0] || null,
      artistCount: g.artists.size,
    }));

  // 2. Real Listening Age with artwork-backed oldest & newest gems!
  const samples = [];
  for (const al of report.topAlbums.slice(0, 10)) {
    if (al.releaseYear) {
      samples.push({
        year: al.releaseYear,
        weight: al.count,
        title: al.album,
        artist: al.artist,
        artwork: al.artwork,
        label: `${al.album} (${al.artist})`,
      });
    }
  }
  for (const t of report.topTracks.slice(0, 14)) {
    if (t.releaseYear) {
      samples.push({
        year: t.releaseYear,
        weight: t.count * 1.3,
        title: t.track,
        artist: t.artist,
        artwork: t.artwork,
        label: `${t.track} — ${t.artist}`,
      });
    }
  }
  for (const a of report.topArtists.slice(0, 12)) {
    if (a.releaseYear) {
      samples.push({
        year: a.releaseYear,
        weight: a.count * 0.6,
        title: a.sampleTrack || a.artist,
        artist: a.artist,
        artwork: a.artwork,
        label: a.artist,
      });
    }
  }

  if (samples.length >= 3) {
    const refYear = report.year === 'all' ? new Date().getFullYear() : Number(report.year);
    const totalW = samples.reduce((s, x) => s + x.weight, 0);
    const weightedYear = samples.reduce((s, x) => s + x.year * x.weight, 0) / totalW;
    const avgGap = Math.max(0, refYear - weightedYear);
    const age = Math.max(16, Math.min(72, Math.round(18 + avgGap * 1.15)));

    const decadeCounts = new Map();
    for (const s of samples) {
      const dec = `${Math.floor(s.year / 10) * 10}s`;
      decadeCounts.set(dec, (decadeCounts.get(dec) || 0) + s.weight);
    }
    const decades = Array.from(decadeCounts.entries())
      .map(([decade, w]) => ({ decade, pct: Math.round((w / totalW) * 100) }))
      .sort((a, b) => Number(a.decade.slice(0, 4)) - Number(b.decade.slice(0, 4)));

    const sortedByYear = [...samples].sort((a, b) => a.year - b.year);
    const oldest = sortedByYear[0];
    const newest = sortedByYear[sortedByYear.length - 1];

    let verdict = 'Un pie en el presente y el otro en los clásicos que nunca pasan de moda.';
    if (age <= 21) {
      verdict = 'Radar 100% en tiempo real: tus oídos viven en el estreno de hoy.';
    } else if (age <= 28) {
      verdict = 'Mezclas estrenos fresquísimos con joyas de culto sin pestañear.';
    } else if (age <= 39) {
      verdict = 'Alma nostálgica con criterio propio: los 2000s y lo actual conviven en tu biblioteca.';
    } else {
      verdict = 'Espíritu clásico e inmortal: tu biblioteca respira historia pura.';
    }

    report.listeningAge = {
      age,
      avgReleaseYear: Math.round(weightedYear),
      decades,
      oldest: oldest
        ? { year: oldest.year, title: oldest.title, artist: oldest.artist, artwork: oldest.artwork, label: oldest.label }
        : null,
      newest: newest
        ? { year: newest.year, title: newest.title, artist: newest.artist, artwork: newest.artwork, label: newest.label }
        : null,
      verdict,
      isEstimated: false,
    };
  }
}

export async function enrichReport(report, onUpdate) {
  const tasks = [];

  // Enrich top 12 tracks
  for (const t of report.topTracks.slice(0, 12)) {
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
      if (info.releaseYear) t.releaseYear = info.releaseYear;
    });
  }

  // Enrich top 10 albums using their REAL sample tracks so covers NEVER mismatch!
  for (const al of report.topAlbums.slice(0, 10)) {
    tasks.push(async () => {
      const info = await enrichAlbum({
        artist: al.artist,
        album: al.album,
        sampleTrack: al.sampleTrack,
        sampleTracks: al.sampleTracks,
        caaMbid: al.caaMbid,
        imageUrl: al.imageUrl,
      });
      if (info.artwork) al.artwork = info.artwork;
      if (info.genre) al.genre = info.genre;
      if (info.releaseYear) al.releaseYear = info.releaseYear;
    });
  }

  // Enrich top 12 artists + Top 3 tracks of each Top 5 artist (for smart distribution-aware audio variety!)
  for (const a of report.topArtists.slice(0, 12)) {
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
      if (info.releaseYear) a.releaseYear = info.releaseYear;
      if (info.sampleTrack) a.sampleTrack = info.sampleTrack;
    });
  }

  for (const a of report.topArtists.slice(0, 5)) {
    for (const tr of (a.topTracks || []).slice(0, 4)) {
      tasks.push(async () => {
        const info = await enrichTrack({
          artist: a.artist,
          track: tr.track,
          album: tr.album,
        });
        if (info.previewUrl) tr.previewUrl = info.previewUrl;
        if (info.artwork) tr.artwork = info.artwork;
      });
    }
  }

  // Monthly era leaders (enrich top 2 tracks per month for variety)
  for (const m of report.months) {
    if (!m.topArtist) continue;
    tasks.push(async () => {
      const chosen = pickSmartTrack(m.topTracks || (m.topTrack ? [m.topTrack] : [])) || m.topTrack;
      const info = await enrichArtist({
        artist: m.topArtist.artist,
        topTrack: chosen?.track || '',
        caaMbid: m.topArtist.caaMbid || '',
      });
      if (info.artwork) m.artwork = info.artwork;
      if (info.genre) m.genre = info.genre;
      if (info.previewUrl) {
        m.previewUrl = info.previewUrl;
        m.previewTrack = chosen?.track || info.sampleTrack || m.topArtist.artist;
      }
    });
  }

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
      if (completed % 5 === 0 || completed === tasks.length) {
        recomputeEnrichedInsights(report);
        onUpdate?.();
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  if (report.topTracks[0]?.artwork) {
    report.palette.track = await extractDominantColor(report.topTracks[0].artwork);
  }
  if (report.topArtists[0]?.artwork) {
    report.palette.artist = await extractDominantColor(report.topArtists[0].artwork);
  }
  if (report.topAlbums[0]?.artwork) {
    report.palette.album = await extractDominantColor(report.topAlbums[0].artwork);
  }

  recomputeEnrichedInsights(report);
  onUpdate?.();
}
