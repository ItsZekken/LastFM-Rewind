/**
 * Universal Last.fm / ListenBrainz / Spotify scrobble file parser.
 * Supports:
 * - lastfmstats.com JSON & CSV
 * - lastfm.ghan.nl / mainstream.ghan.nl nested & flat JSON & CSV
 * - benjaminbenben/lastfm-to-csv (headerless & with header)
 * - Last.fm API recenttracks JSON
 * - ListenBrainz JSON & NDJSON / JSONL
 * - lastfm-export JSON / NDJSON / CSV
 * - Spotify Extended Streaming History JSON
 */

/**
 * Parse a timestamp from unix seconds, unix ms, numeric string, or human date string.
 * Returns integer unix timestamp in seconds, or null if invalid.
 */
export function parseTimestamp(value) {
  if (value == null || value === '') return null;

  if (typeof value === 'object') {
    if (value.uts != null) return parseTimestamp(value.uts);
    if (value['#text'] != null) return parseTimestamp(value['#text']);
    return null;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value <= 0) return null;
    // Milliseconds vs seconds threshold (year 2286 in seconds ~ 1e10)
    return value > 1e11 ? Math.floor(value / 1000) : Math.floor(value);
  }

  const str = String(value).trim();
  if (!str) return null;

  if (/^\d+(\.\d+)?$/.test(str)) {
    const num = Number(str);
    if (!Number.isFinite(num) || num <= 0) return null;
    return num > 1e11 ? Math.floor(num / 1000) : Math.floor(num);
  }

  // Try native Date.parse (handles ISO, RFC 2822, "02 Dec 2026 13:32", etc.)
  // If string lacks timezone like "02 Dec 2026 13:32" or "2026-12-02 13:32:00", treat as UTC.
  const normalized = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(str)
    ? str.replace(' ', 'T') + (/[zZ]|[+-]\d{2}:?\d{2}$/.test(str) ? '' : 'Z')
    : str;

  const parsed = Date.parse(normalized);
  if (!Number.isNaN(parsed) && parsed > 0) {
    return Math.floor(parsed / 1000);
  }

  // Fallback for "DD Mon YYYY, HH:MM" (Last.fm CSV/UI format)
  const commaClean = str.replace(',', '');
  const parsedClean = Date.parse(commaClean + ' UTC');
  if (!Number.isNaN(parsedClean) && parsedClean > 0) {
    return Math.floor(parsedClean / 1000);
  }

  return null;
}

function extractText(val) {
  if (val == null) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'object') {
    if (typeof val['#text'] === 'string') return val['#text'].trim();
    if (typeof val.name === 'string') return val.name.trim();
  }
  return String(val).trim();
}

function extractLastfmImage(images) {
  if (!Array.isArray(images)) return '';
  const preferred = ['extralarge', 'large', 'medium', 'small'];
  for (const size of preferred) {
    const match = images.find((img) => img && img.size === size && img['#text']);
    if (match && match['#text'] && !match['#text'].includes('2a96cbd8b46e442fc41c2b86b821562f')) {
      return match['#text'];
    }
  }
  return '';
}

/**
 * Normalize a single raw JSON item into our canonical scrobble record.
 */
export function normalizeRawItem(raw) {
  if (!raw || typeof raw !== 'object') return null;

  // Skip currently-playing items without a real timestamp
  if (raw['@attr'] && raw['@attr'].nowplaying === 'true') return null;

  // 1. ListenBrainz listen shape
  if (raw.track_metadata && raw.listened_at != null) {
    const meta = raw.track_metadata;
    const artist = extractText(meta.artist_name);
    const track = extractText(meta.track_name);
    const album = extractText(meta.release_name);
    const ts = parseTimestamp(raw.listened_at);
    if (!artist || !track || !ts) return null;
    const mapping = meta.mbid_mapping || {};
    const addInfo = meta.additional_info || {};
    const durationMs = Number(addInfo.duration_ms) || (Number(addInfo.duration) ? Number(addInfo.duration) * 1000 : 0);
    return {
      artist,
      track,
      album,
      ts,
      caaMbid: mapping.caa_release_mbid || '',
      durationMs: durationMs > 0 ? durationMs : 0,
    };
  }

  // 2. Spotify Extended Streaming History shape
  if ('master_metadata_track_name' in raw || 'endTime' in raw) {
    const artist = extractText(raw.master_metadata_album_artist_name || raw.artistName);
    const track = extractText(raw.master_metadata_track_name || raw.trackName);
    const album = extractText(raw.master_metadata_album_album_name || '');
    const msPlayed = Number(raw.ms_played ?? raw.msPlayed ?? 0);
    if (msPlayed > 0 && msPlayed < 25000) return null;
    const ts = parseTimestamp(raw.ts || raw.endTime);
    if (!artist || !track || !ts) return null;
    return {
      artist,
      track,
      album,
      ts,
      durationMs: msPlayed > 0 ? msPlayed : 0,
    };
  }

  // 3. Last.fm / lastfmstats / ghan.nl / generic JSON shape
  const artist = extractText(raw.artist ?? raw.artist_name ?? raw.artistName);
  const track = extractText(raw.track ?? raw.name ?? raw.track_name ?? raw.trackName ?? raw.song);
  const album = extractText(raw.album ?? raw.album_name ?? raw.albumName ?? raw.release_name ?? '');
  const ts = parseTimestamp(
    raw.ts ?? raw.uts ?? raw.timestamp ?? raw.date ?? raw.listened_at ?? raw.utc_time ?? raw.played_at
  );

  if (!artist || !track || !ts) return null;

  return {
    artist,
    track,
    album,
    ts,
    imageUrl: extractLastfmImage(raw.image),
    caaMbid: raw.caaMbid || raw.caa_release_mbid || '',
    durationMs: Number(raw.durationMs || raw.duration_ms || 0) || 0,
  };
}

/**
 * RFC 4180 compliant CSV parser supporting comma, semicolon, or tab delimiters.
 */
export function parseCSVRows(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const firstLineEnd = clean.indexOf('\n');
  const firstLine = (firstLineEnd === -1 ? clean : clean.slice(0, firstLineEnd)).trim();

  // Detect delimiter
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  let delimiter = ',';
  if (tabCount > commaCount && tabCount >= semiCount) delimiter = '\t';
  else if (semiCount > commaCount) delimiter = ';';

  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field.trim());
        if (row.some((cell) => cell !== '')) rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field.trim());
        if (row.some((cell) => cell !== '')) rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell !== '')) rows.push(row);
  }

  return rows;
}

function parseCSVScrobbles(text) {
  const rows = parseCSVRows(text);
  if (!rows.length) return [];

  const first = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9_]/g, ''));
  const hasHeader =
    first.some((h) => ['artist', 'artistname', 'artist_name'].includes(h)) &&
    first.some((h) => ['track', 'name', 'trackname', 'track_name', 'song'].includes(h));

  let artistIdx = 0;
  let albumIdx = 1;
  let trackIdx = 2;
  let dateIdx = 3;
  let startRow = 0;

  if (hasHeader) {
    startRow = 1;
    artistIdx = first.findIndex((h) => ['artist', 'artistname', 'artist_name'].includes(h));
    trackIdx = first.findIndex((h) => ['track', 'name', 'trackname', 'track_name', 'song'].includes(h));
    albumIdx = first.findIndex((h) => ['album', 'albumname', 'album_name', 'release', 'release_name'].includes(h));
    dateIdx = first.findIndex((h) =>
      ['uts', 'timestamp', 'ts', 'date', 'date_uts', 'utc_time', 'listened_at', 'time', 'datetime'].includes(h)
    );
    // Prefer numeric uts column if both uts and utc_time exist
    const utsIdx = first.findIndex((h) => ['uts', 'timestamp', 'ts', 'date_uts', 'listened_at'].includes(h));
    if (utsIdx !== -1) dateIdx = utsIdx;
  } else {
    // Headerless CSV: check benjaminbenben/lastfm-to-csv format: artist,album,track,date
    // Or ghan.nl format: uts,utc_time,artist,artist_mbid,album,album_mbid,track,track_mbid
    const sample = rows[0];
    if (sample.length >= 7 && /^\d{9,13}$/.test(sample[0])) {
      dateIdx = 0;
      artistIdx = 2;
      albumIdx = 4;
      trackIdx = 6;
    } else if (sample.length === 4) {
      // Check if col 0 is timestamp or col 3 is timestamp
      if (parseTimestamp(sample[0]) && !parseTimestamp(sample[3])) {
        dateIdx = 0;
        artistIdx = 1;
        albumIdx = 2;
        trackIdx = 3;
      } else {
        artistIdx = 0;
        albumIdx = 1;
        trackIdx = 2;
        dateIdx = 3;
      }
    }
  }

  const scrobbles = [];
  for (let i = startRow; i < rows.length; i++) {
    const r = rows[i];
    const artist = (r[artistIdx] || '').trim();
    const track = (r[trackIdx] || '').trim();
    const album = albumIdx >= 0 ? (r[albumIdx] || '').trim() : '';
    const ts = dateIdx >= 0 ? parseTimestamp(r[dateIdx]) : null;
    if (artist && track && ts) {
      scrobbles.push({ artist, track, album, ts, caaMbid: '', durationMs: 0 });
    }
  }

  return scrobbles;
}

function extractUsernameFromFilename(filename = '') {
  const base = filename.replace(/\.[^.]+$/, '');
  const patterns = [
    /lastfmstats[-_]([a-zA-Z0-9_-]+)/i,
    /recenttracks[-_]([a-zA-Z0-9_-]+)/i,
    /scrobbles[-_]([a-zA-Z0-9_-]+)/i,
    /lastfm[-_]([a-zA-Z0-9_-]+)/i,
  ];
  for (const re of patterns) {
    const m = base.match(re);
    if (m && m[1] && !/^\d+$/.test(m[1])) return m[1];
  }
  return '';
}

function dedupeAndSort(scrobbles) {
  const seen = new Set();
  const out = [];
  for (const s of scrobbles) {
    const key = `${s.ts}|${s.artist.toLowerCase()}|${s.track.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(s);
    }
  }
  // Sort chronologically ascending
  out.sort((a, b) => a.ts - b.ts);
  return out;
}

/**
 * Parse any supported JSON, NDJSON, or CSV scrobble export file.
 * Returns { username, scrobbles, format }
 */
export function parseScrobbleFile(text, filename = '') {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    throw new Error('El archivo está vacío.');
  }

  let detectedUsername = extractUsernameFromFilename(filename);
  let rawItems = [];
  let format = 'unknown';

  const looksJson = trimmed.startsWith('{') || trimmed.startsWith('[');

  if (looksJson) {
    let parsed = null;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      // Try NDJSON / JSONL (one JSON object per line)
      const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().startsWith('{'));
      if (lines.length > 0) {
        const ndItems = [];
        for (const line of lines) {
          try {
            ndItems.push(JSON.parse(line));
          } catch {
            // ignore malformed line
          }
        }
        if (ndItems.length > 0) {
          rawItems = ndItems;
          format = 'NDJSON';
        }
      }
      if (!rawItems.length) {
        throw new Error('No se pudo leer el archivo JSON. Verifica que no esté corrupto.');
      }
    }

    if (parsed != null) {
      if (Array.isArray(parsed)) {
        // Could be flat array OR nested pages (lastfm.ghan.nl)
        if (parsed.length > 0 && Array.isArray(parsed[0])) {
          format = 'Last.fm JSON (Páginas)';
          for (const page of parsed) {
            if (Array.isArray(page)) {
              for (const item of page) rawItems.push(item);
            } else if (page && page.track) {
              const tracks = Array.isArray(page.track) ? page.track : [page.track];
              for (const item of tracks) rawItems.push(item);
            }
          }
        } else {
          format = 'JSON Array';
          rawItems = parsed;
        }
      } else if (typeof parsed === 'object') {
        if (parsed.username) detectedUsername = String(parsed.username);
        else if (parsed.user_name) detectedUsername = String(parsed.user_name);
        else if (parsed.recenttracks?.['@attr']?.user) detectedUsername = String(parsed.recenttracks['@attr'].user);
        else if (parsed.payload?.user_id) detectedUsername = String(parsed.payload.user_id);

        if (Array.isArray(parsed.scrobbles)) {
          format = 'lastfmstats JSON';
          rawItems = parsed.scrobbles;
        } else if (Array.isArray(parsed.listens)) {
          format = 'ListenBrainz JSON';
          rawItems = parsed.listens;
        } else if (Array.isArray(parsed.payload?.listens)) {
          format = 'ListenBrainz API JSON';
          rawItems = parsed.payload.listens;
        } else if (Array.isArray(parsed.tracks)) {
          format = 'Last.fm Tracks JSON';
          rawItems = parsed.tracks;
        } else if (parsed.recenttracks?.track) {
          format = 'Last.fm API JSON';
          rawItems = Array.isArray(parsed.recenttracks.track)
            ? parsed.recenttracks.track
            : [parsed.recenttracks.track];
        } else {
          // Search first array value inside top-level object
          const firstArr = Object.values(parsed).find((v) => Array.isArray(v) && v.length > 0);
          if (firstArr) {
            format = 'JSON Export';
            rawItems = firstArr;
          }
        }
      }
    }

    const normalized = [];
    for (const item of rawItems) {
      const rec = normalizeRawItem(item);
      if (rec) normalized.push(rec);
    }

    if (!detectedUsername && rawItems[0]?.user_name) {
      detectedUsername = String(rawItems[0].user_name);
    }

    const scrobbles = dedupeAndSort(normalized);
    if (!scrobbles.length) {
      throw new Error('Se leyó el JSON pero no se encontraron scrobbles válidos (artista, canción y fecha).');
    }

    return {
      username: detectedUsername || 'melómano',
      scrobbles,
      format,
    };
  }

  // CSV path
  const csvScrobbles = dedupeAndSort(parseCSVScrobbles(trimmed));
  if (!csvScrobbles.length) {
    throw new Error('No se pudieron extraer scrobbles del archivo. Usa un JSON o CSV exportado de Last.fm.');
  }

  return {
    username: detectedUsername || 'melómano',
    scrobbles: csvScrobbles,
    format: 'CSV Export',
  };
}
