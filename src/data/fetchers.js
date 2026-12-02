import { normalizeRawItem } from './parsers.js';

const DB_NAME = 'lastfm_rewind_db';
const DB_VERSION = 1;
const STORE_NAME = 'sessions';

function openDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCachedSession(session) {
  try {
    const db = await openDB();
    if (!db) return;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({
        ...session,
        savedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal if storage quota exceeded
  }
}

export async function loadCachedSession(id) {
  try {
    const db = await openDB();
    if (!db) return null;
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function listCachedSessions() {
  try {
    const db = await openDB();
    if (!db) return [];
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = (req.result || []).map((item) => ({
          id: item.id,
          username: item.username,
          year: item.year,
          source: item.source,
          count: item.scrobbles?.length || 0,
          savedAt: item.savedAt || 0,
        }));
        rows.sort((a, b) => b.savedAt - a.savedAt);
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function deleteCachedSession(id) {
  try {
    const db = await openDB();
    if (!db) return;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

const MONTHS_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

function formatMonthFromTs(ts) {
  const d = new Date(ts * 1000);
  return `${MONTHS_ES[d.getMonth()]} ${d.getFullYear()}`;
}

function getYearBounds(year) {
  if (year === 'all') {
    return {
      minTs: 0,
      maxTs: Math.floor(Date.now() / 1000) + 86400,
    };
  }
  const y = Number(year);
  const start = new Date(y, 0, 1, 0, 0, 0);
  const end = new Date(y, 11, 31, 23, 59, 59);
  return {
    minTs: Math.floor(start.getTime() / 1000),
    maxTs: Math.floor(end.getTime() / 1000),
  };
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true }
    );
  });
}

async function fetchWithRetry(url, { signal, retries = 4 } = {}) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      const res = await fetch(url, { signal });
      if (res.status === 429) {
        const resetSec = Number(res.headers.get('X-RateLimit-Reset-In') || 2);
        await sleep(Math.min(Math.max(resetSec * 1000, 1000), 8000), signal);
        continue;
      }
      if (res.status >= 500 && attempt < retries) {
        await sleep(600 * (attempt + 1), signal);
        continue;
      }
      return res;
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      lastErr = err;
      if (attempt < retries) {
        await sleep(650 * (attempt + 1), signal);
      }
    }
  }
  throw lastErr || new Error('Error de red al conectar con el servidor.');
}

/**
 * Fetch scrobbles directly from Last.fm Web Services 2.0 API.
 */
export async function fetchLastfmScrobbles({ username, apiKey, year, onProgress, signal }) {
  const cleanUser = username.trim();
  const { minTs, maxTs } = getYearBounds(year);
  const baseUrl = 'https://ws.audioscrobbler.com/2.0/';

  // Fetch page 1 first to discover total pages
  const buildUrl = (page) => {
    const params = new URLSearchParams({
      method: 'user.getrecenttracks',
      user: cleanUser,
      api_key: apiKey,
      format: 'json',
      limit: '200',
      page: String(page),
    });
    if (year !== 'all') {
      params.set('from', String(minTs));
      params.set('to', String(maxTs));
    }
    return `${baseUrl}?${params.toString()}`;
  };

  onProgress?.({
    stage: 'Conectando con Last.fm API…',
    loaded: 0,
    percent: 4,
    sourceLabel: 'Last.fm API',
  });

  const firstRes = await fetchWithRetry(buildUrl(1), { signal });
  const firstData = await firstRes.json();

  if (firstData.error) {
    const err = new Error(firstData.message || 'Error en la API de Last.fm');
    err.lfmCode = firstData.error;
    throw err;
  }

  const attr = firstData.recenttracks?.['@attr'] || {};
  const totalPages = Math.max(1, Number(attr.totalPages || 1));
  const totalExpected = Number(attr.total || 0);
  const allScrobbles = [];

  const ingestPage = (data) => {
    const tracks = data.recenttracks?.track;
    const arr = Array.isArray(tracks) ? tracks : tracks ? [tracks] : [];
    for (const item of arr) {
      const rec = normalizeRawItem(item);
      if (rec) allScrobbles.push(rec);
    }
  };

  ingestPage(firstData);

  const reportProgress = (page) => {
    const latest = allScrobbles[allScrobbles.length - 1];
    onProgress?.({
      stage: `Descargando página ${page} de ${totalPages} desde Last.fm…`,
      loaded: allScrobbles.length,
      expected: totalExpected,
      percent: Math.min(95, Math.round((page / totalPages) * 92) + 4),
      monthLabel: latest ? formatMonthFromTs(latest.ts) : '',
      teaser: latest ? `${latest.artist} — ${latest.track}` : '',
      sourceLabel: 'Last.fm API',
    });
  };

  reportProgress(1);

  // Fetch remaining pages with small concurrency (3 concurrent requests)
  const batchSize = 3;
  for (let p = 2; p <= totalPages; p += batchSize) {
    const pages = [];
    for (let k = p; k < p + batchSize && k <= totalPages; k++) {
      pages.push(k);
    }
    const results = await Promise.all(
      pages.map(async (pageNum) => {
        const res = await fetchWithRetry(buildUrl(pageNum), { signal });
        return res.json();
      })
    );
    for (const data of results) {
      if (!data.error) ingestPage(data);
    }
    reportProgress(Math.min(p + batchSize - 1, totalPages));
    await sleep(180, signal);
  }

  allScrobbles.sort((a, b) => a.ts - b.ts);

  // Deduplicate
  const seen = new Set();
  const deduped = [];
  for (const s of allScrobbles) {
    const k = `${s.ts}|${s.artist.toLowerCase()}|${s.track.toLowerCase()}`;
    if (!seen.has(k)) {
      seen.add(k);
      deduped.push(s);
    }
  }

  return {
    username: attr.user || cleanUser,
    scrobbles: deduped,
    source: 'Last.fm API',
  };
}

/**
 * Fetch scrobbles directly from ListenBrainz public API (no API key required!).
 */
export async function fetchListenBrainzScrobbles({ username, year, onProgress, signal }) {
  const cleanUser = username.trim();
  const { minTs, maxTs } = getYearBounds(year);

  onProgress?.({
    stage: `Buscando a @${cleanUser} en ListenBrainz…`,
    loaded: 0,
    percent: 4,
    sourceLabel: 'ListenBrainz (Sincronizado con Last.fm)',
  });

  const countUrl = `https://api.listenbrainz.org/1/user/${encodeURIComponent(cleanUser)}/listen-count`;
  const countRes = await fetchWithRetry(countUrl, { signal });
  if (countRes.status === 404) {
    const err = new Error(`El usuario "${cleanUser}" no existe en ListenBrainz.`);
    err.code = 'LB_NOT_FOUND';
    throw err;
  }
  if (!countRes.ok) {
    throw new Error(`ListenBrainz respondió con estado ${countRes.status}.`);
  }

  const countData = await countRes.json();
  const lifetimeCount = Number(countData?.payload?.count || 0);
  if (lifetimeCount === 0) {
    const err = new Error(`@${cleanUser} aún no tiene scrobbles registrados en ListenBrainz.`);
    err.code = 'LB_EMPTY';
    throw err;
  }

  const allScrobbles = [];
  let curMax = maxTs;
  let page = 0;
  const maxPages = year === 'all' ? 50 : 40;
  const spanSeconds = Math.max(1, Math.min(maxTs, Math.floor(Date.now() / 1000)) - minTs);

  while (page < maxPages) {
    page++;
    const url = `https://api.listenbrainz.org/1/user/${encodeURIComponent(cleanUser)}/listens?count=1000&max_ts=${curMax}`;
    const res = await fetchWithRetry(url, { signal });
    if (!res.ok) {
      throw new Error(`Error al leer historial (HTTP ${res.status}).`);
    }

    const remaining = Number(res.headers.get('X-RateLimit-Remaining') ?? 10);
    const resetIn = Number(res.headers.get('X-RateLimit-Reset-In') ?? 1);

    const data = await res.json();
    const listens = data?.payload?.listens || [];
    if (!listens.length) break;

    let reachedBeforeYear = false;
    for (const item of listens) {
      const rec = normalizeRawItem(item);
      if (!rec) continue;
      if (year !== 'all' && rec.ts < minTs) {
        reachedBeforeYear = true;
        continue;
      }
      if (rec.ts <= maxTs) {
        allScrobbles.push(rec);
      }
    }

    const lastTs = listens[listens.length - 1].listened_at;
    const latestRec = allScrobbles[allScrobbles.length - 1];

    let percent = 15;
    if (year !== 'all') {
      const covered = Math.max(0, Math.min(maxTs, Math.floor(Date.now() / 1000)) - lastTs);
      percent = Math.min(96, Math.max(8, Math.round((covered / spanSeconds) * 90) + 5));
    } else {
      percent = Math.min(96, Math.round((allScrobbles.length / Math.max(1, lifetimeCount)) * 90) + 5);
    }

    onProgress?.({
      stage: `Escaneando ${formatMonthFromTs(lastTs)}…`,
      loaded: allScrobbles.length,
      percent,
      monthLabel: formatMonthFromTs(lastTs),
      teaser: latestRec ? `${latestRec.artist} — ${latestRec.track}` : '',
      sourceLabel: 'ListenBrainz · Last.fm Sync',
    });

    if (reachedBeforeYear || listens.length < 1000 || lastTs >= curMax) {
      break;
    }

    curMax = lastTs;

    if (remaining <= 2) {
      await sleep(Math.min(resetIn * 1000 + 250, 5000), signal);
    } else {
      await sleep(140, signal);
    }
  }

  // Deduplicate & sort chronologically
  const seen = new Set();
  const deduped = [];
  for (const s of allScrobbles) {
    const k = `${s.ts}|${s.artist.toLowerCase()}|${s.track.toLowerCase()}`;
    if (!seen.has(k)) {
      seen.add(k);
      deduped.push(s);
    }
  }
  deduped.sort((a, b) => a.ts - b.ts);

  return {
    username: cleanUser,
    scrobbles: deduped,
    source: 'ListenBrainz · Last.fm',
  };
}

/**
 * Unified smart fetcher:
 * 1. Checks cache unless forceRefresh is true.
 * 2. Uses Last.fm API if an apiKey is provided (with automatic ListenBrainz fallback if Last.fm API key fails).
 * 3. Without an apiKey, automatically uses ListenBrainz public API (works natively for synced Last.fm accounts).
 */
export async function fetchUserScrobbles({
  username,
  year = 2026,
  apiKey = '',
  forceRefresh = false,
  onProgress,
  signal,
}) {
  const cleanUser = username.trim();
  if (!cleanUser) throw new Error('Escribe un nombre de usuario de Last.fm.');

  const cacheId = `${cleanUser.toLowerCase()}::${year}`;
  if (!forceRefresh) {
    const cached = await loadCachedSession(cacheId);
    if (cached && Array.isArray(cached.scrobbles) && cached.scrobbles.length > 0) {
      onProgress?.({
        stage: 'Cargando desde tu caché local…',
        loaded: cached.scrobbles.length,
        percent: 100,
        sourceLabel: `${cached.source} (Caché)`,
      });
      return cached;
    }
  }

  const effectiveKey = (apiKey || import.meta.env?.VITE_LASTFM_API_KEY || '').trim();
  let result = null;
  let lastfmErr = null;

  if (effectiveKey) {
    try {
      result = await fetchLastfmScrobbles({
        username: cleanUser,
        apiKey: effectiveKey,
        year,
        onProgress,
        signal,
      });
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      lastfmErr = err;
    }
  }

  if (!result) {
    try {
      result = await fetchListenBrainzScrobbles({
        username: cleanUser,
        year,
        onProgress,
        signal,
      });
    } catch (lbErr) {
      if (lbErr.name === 'AbortError') throw lbErr;
      if (lastfmErr) {
        const combined = new Error(
          `Last.fm devolvió: "${lastfmErr.message}". Tampoco se encontró a @${cleanUser} en ListenBrainz.`
        );
        combined.code = 'NEEDS_KEY_OR_FILE';
        throw combined;
      }
      const err = new Error(
        `No encontramos el historial público de @${cleanUser} en ListenBrainz. Desde el 1 de diciembre de 2026, Last.fm requiere API Key de cuenta Pro para consultas directas; puedes pegar tu API Key de Last.fm o subir un archivo JSON/CSV exportado.`
      );
      err.code = 'NEEDS_KEY_OR_FILE';
      throw err;
    }
  }

  if (!result.scrobbles.length) {
    throw new Error(
      `No se encontraron scrobbles para @${cleanUser} en ${year === 'all' ? 'su historial' : year}. Prueba otro año o sube tu exportación JSON/CSV.`
    );
  }

  const session = {
    id: cacheId,
    username: result.username,
    year,
    source: result.source,
    scrobbles: result.scrobbles,
  };

  await saveCachedSession(session);
  return session;
}
