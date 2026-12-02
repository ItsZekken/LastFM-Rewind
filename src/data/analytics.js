/**
 * Deep Music Analytics Engine for Last.fm Rewind v3.
 * Includes distribution-aware song selection, Top Artist Sprint monthly curves,
 * Top Song Journey, Sound Status, Listening Place (with photo scenes),
 * Year as a Book, Listening Age baseline, 24h Clock, 365-day Heatmap & Archetype.
 */

export const MONTHS_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

export const MONTHS_SHORT_ES = [
  'ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN',
  'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC',
];

export const WEEKDAYS_ES = [
  'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo',
];

export const WEEKDAYS_SHORT_ES = ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM'];

const DEFAULT_TRACK_MINUTES = 3.55;

function toLocalDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function daysBetweenKeys(keyA, keyB) {
  const [ya, ma, da] = keyA.split('-').map(Number);
  const [yb, mb, db] = keyB.split('-').map(Number);
  const utcA = Date.UTC(ya, ma - 1, da);
  const utcB = Date.UTC(yb, mb - 1, db);
  return Math.round((utcB - utcA) / 86400000);
}

export function formatDateES(dateKeyOrTs) {
  let d;
  if (typeof dateKeyOrTs === 'number') {
    d = new Date(dateKeyOrTs * 1000);
  } else if (typeof dateKeyOrTs === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKeyOrTs)) {
    const [y, m, day] = dateKeyOrTs.split('-').map(Number);
    d = new Date(y, m - 1, day);
  } else {
    return '';
  }
  return `${d.getDate()} de ${MONTHS_ES[d.getMonth()].toLowerCase()}`;
}

export function formatFullDateES(ts) {
  const d = new Date(ts * 1000);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} de ${MONTHS_ES[d.getMonth()].toLowerCase()} de ${d.getFullYear()}, ${hh}:${mm}`;
}

/**
 * Distribution-aware intelligent track picker.
 * - If #1 clearly dominates the artist's listening (>=55% share or >=2.2x #2), favors #1.
 * - If listens are spread across multiple close favorites (e.g. 15.6% vs 15.4%),
 *   samples proportionally across the top competitive tracks and avoids repeating recently played ones.
 */
export function pickSmartTrack(tracks = [], { excludeUrls = new Set(), requirePreview = false, rng = Math.random } = {}) {
  const pool = requirePreview ? tracks.filter((t) => Boolean(t.previewUrl)) : [...tracks];
  if (!pool.length) return null;
  if (pool.length === 1) return pool[0];

  const sorted = [...pool].sort((a, b) => (b.count || 0) - (a.count || 0));
  const total = sorted.reduce((s, t) => s + (t.count || 1), 0) || 1;
  const top1 = sorted[0];
  const top2 = sorted[1];
  const top1Share = (top1.count || 1) / total;
  const ratio12 = (top1.count || 1) / Math.max(1, top2.count || 1);

  // Clear dominant anthem -> pick #1 unless excluded and #2 is reasonably strong
  if (top1Share >= 0.55 || ratio12 >= 2.2) {
    if (!excludeUrls.has(top1.previewUrl)) return top1;
    const alt = sorted.find((t) => !excludeUrls.has(t.previewUrl));
    return alt || top1;
  }

  // Spread distribution -> consider competitive tracks (at least 38% of leader's count)
  let candidates = sorted.filter((t) => (t.count || 1) >= (top1.count || 1) * 0.38).slice(0, 5);
  if (candidates.length < 2) candidates = sorted.slice(0, Math.min(4, sorted.length));

  const fresh = candidates.filter((t) => !t.previewUrl || !excludeUrls.has(t.previewUrl));
  const active = fresh.length > 0 ? fresh : candidates;

  // Weighted draw proportional to count^1.2 (preserves preference without locking onto #1)
  const weights = active.map((t) => Math.pow(Math.max(1, t.count || 1), 1.2));
  const wSum = weights.reduce((a, b) => a + b, 0);
  let r = rng() * wSum;
  for (let i = 0; i < active.length; i++) {
    r -= weights[i];
    if (r <= 0) return active[i];
  }
  return active[0];
}

export function getAvailableYears(scrobbles) {
  const counts = new Map();
  for (const s of scrobbles) {
    const y = new Date(s.ts * 1000).getFullYear();
    if (y >= 2002 && y <= 2035) {
      counts.set(y, (counts.get(y) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([year, count]) => ({ year, count }));
}

export function buildRewindReport({ username, year, allScrobbles, source = 'Last.fm' }) {
  const availableYears = getAvailableYears(allScrobbles);

  let targetYear = year;
  let filtered = [];
  if (targetYear === 'all') {
    filtered = [...allScrobbles];
  } else {
    const yNum = Number(targetYear);
    filtered = allScrobbles.filter((s) => new Date(s.ts * 1000).getFullYear() === yNum);
    if (!filtered.length && availableYears.length > 0) {
      targetYear = availableYears[0].year;
      filtered = allScrobbles.filter((s) => new Date(s.ts * 1000).getFullYear() === targetYear);
    }
  }

  filtered.sort((a, b) => a.ts - b.ts);

  const totalScrobbles = filtered.length;
  if (totalScrobbles === 0) {
    throw new Error('No hay suficientes scrobbles en este periodo para generar tu Rewind.');
  }

  const priorArtists = new Set();
  if (targetYear !== 'all') {
    const yNum = Number(targetYear);
    for (const s of allScrobbles) {
      if (new Date(s.ts * 1000).getFullYear() < yNum) {
        priorArtists.add(s.artist.toLowerCase());
      }
    }
  }

  const artistMap = new Map();
  const albumMap = new Map();
  const trackMap = new Map();
  const dailyMap = new Map();
  const hours = new Array(24).fill(0);
  const weekdays = new Array(7).fill(0);

  const monthlyBuckets = Array.from({ length: 12 }, (_, idx) => ({
    index: idx,
    short: MONTHS_SHORT_ES[idx],
    name: MONTHS_ES[idx],
    count: 0,
    artists: new Map(),
    albums: new Map(),
    tracks: new Map(),
    artwork: '',
    genre: '',
    previewUrl: '',
  }));

  let totalMinutes = 0;

  let albumPuristSessions = 0;
  let currentAlbumKey = '';
  let currentAlbumRun = 0;
  let currentAlbumStartDate = '';
  let currentAlbumObj = null;
  let bestAlbumSession = null;

  let currentLoopKey = '';
  let currentLoopRun = 0;
  let currentLoopObj = null;
  let bestLoop = null;
  let prevTs = 0;

  const commitAlbumRun = () => {
    if (currentAlbumRun >= 5 && currentAlbumObj) {
      albumPuristSessions++;
      if (!bestAlbumSession || currentAlbumRun > bestAlbumSession.tracksInRow) {
        bestAlbumSession = {
          album: currentAlbumObj.album,
          artist: currentAlbumObj.artist,
          tracksInRow: currentAlbumRun,
          date: currentAlbumStartDate,
        };
      }
    }
  };

  for (const s of filtered) {
    const d = new Date(s.ts * 1000);
    const month = d.getMonth();
    const hour = d.getHours();
    const weekday = (d.getDay() + 6) % 7;
    const dayKey = toLocalDateKey(d);

    const mins = s.durationMs && s.durationMs > 20000 && s.durationMs < 1800000
      ? s.durationMs / 60000
      : DEFAULT_TRACK_MINUTES;
    totalMinutes += mins;

    hours[hour]++;
    weekdays[weekday]++;

    const aKey = s.artist.toLowerCase();
    let aRec = artistMap.get(aKey);
    if (!aRec) {
      aRec = {
        artist: s.artist,
        count: 0,
        tracks: new Map(),
        albums: new Set(),
        months: new Array(12).fill(0),
        days: new Set(),
        firstTs: s.ts,
        lastTs: s.ts,
        caaMbid: s.caaMbid || '',
        imageUrl: s.imageUrl || '',
        artwork: '',
        genre: '',
        previewUrl: '',
        releaseYear: 0,
        sampleTrack: '',
        isNew: priorArtists.size > 0 && !priorArtists.has(aKey),
      };
      artistMap.set(aKey, aRec);
    }
    aRec.count++;
    aRec.months[month]++;
    aRec.days.add(dayKey);
    aRec.lastTs = s.ts;
    if (s.album) aRec.albums.add(s.album.toLowerCase());
    if (!aRec.caaMbid && s.caaMbid) aRec.caaMbid = s.caaMbid;
    if (!aRec.imageUrl && s.imageUrl) aRec.imageUrl = s.imageUrl;

    const tShortKey = s.track.toLowerCase();
    const prevATrack = aRec.tracks.get(tShortKey);
    if (!prevATrack) {
      aRec.tracks.set(tShortKey, {
        track: s.track,
        artist: s.artist,
        album: s.album || '',
        count: 1,
        previewUrl: '',
        artwork: '',
      });
    } else {
      prevATrack.count++;
      if (!prevATrack.album && s.album) prevATrack.album = s.album;
    }

    const tKey = `${aKey}|||${tShortKey}`;
    let tRec = trackMap.get(tKey);
    if (!tRec) {
      tRec = {
        track: s.track,
        artist: s.artist,
        album: s.album || '',
        count: 0,
        firstTs: s.ts,
        lastTs: s.ts,
        months: new Array(12).fill(0),
        monthsSet: new Set(),
        dayCounts: new Map(),
        caaMbid: s.caaMbid || '',
        imageUrl: s.imageUrl || '',
        artwork: '',
        previewUrl: '',
        genre: '',
        releaseYear: 0,
        durationMs: s.durationMs || 0,
      };
      trackMap.set(tKey, tRec);
    }
    tRec.count++;
    tRec.lastTs = s.ts;
    tRec.months[month]++;
    tRec.monthsSet.add(month);
    tRec.dayCounts.set(dayKey, (tRec.dayCounts.get(dayKey) || 0) + 1);
    if (!tRec.album && s.album) tRec.album = s.album;
    if (!tRec.caaMbid && s.caaMbid) tRec.caaMbid = s.caaMbid;
    if (!tRec.imageUrl && s.imageUrl) tRec.imageUrl = s.imageUrl;

    if (s.album) {
      const alKey = `${aKey}|||${s.album.toLowerCase()}`;
      let alRec = albumMap.get(alKey);
      if (!alRec) {
        alRec = {
          album: s.album,
          artist: s.artist,
          count: 0,
          tracksMap: new Map(),
          caaMbid: s.caaMbid || '',
          imageUrl: s.imageUrl || '',
          artwork: '',
          genre: '',
          releaseYear: 0,
        };
        albumMap.set(alKey, alRec);
      }
      alRec.count++;
      const alTrk = alRec.tracksMap.get(tShortKey);
      if (!alTrk) alRec.tracksMap.set(tShortKey, { track: s.track, count: 1 });
      else alTrk.count++;
      if (!alRec.caaMbid && s.caaMbid) alRec.caaMbid = s.caaMbid;
      if (!alRec.imageUrl && s.imageUrl) alRec.imageUrl = s.imageUrl;
    }

    const mb = monthlyBuckets[month];
    mb.count++;
    const mArtist = mb.artists.get(aKey);
    if (!mArtist) mb.artists.set(aKey, { artist: s.artist, count: 1, caaMbid: s.caaMbid || '' });
    else {
      mArtist.count++;
      if (!mArtist.caaMbid && s.caaMbid) mArtist.caaMbid = s.caaMbid;
    }
    const mTrack = mb.tracks.get(tKey);
    if (!mTrack) mb.tracks.set(tKey, { track: s.track, artist: s.artist, count: 1 });
    else mTrack.count++;
    if (s.album) {
      const alKey = `${aKey}|||${s.album.toLowerCase()}`;
      const mAlb = mb.albums.get(alKey);
      if (!mAlb) mb.albums.set(alKey, { album: s.album, artist: s.artist, count: 1 });
      else mAlb.count++;
    }

    let dayRec = dailyMap.get(dayKey);
    if (!dayRec) {
      dayRec = { date: dayKey, count: 0, artists: new Map(), tracks: new Map(), albums: new Map() };
      dailyMap.set(dayKey, dayRec);
    }
    dayRec.count++;
    dayRec.artists.set(s.artist, (dayRec.artists.get(s.artist) || 0) + 1);
    dayRec.tracks.set(`${s.artist} — ${s.track}`, (dayRec.tracks.get(`${s.artist} — ${s.track}`) || 0) + 1);
    if (s.album) {
      dayRec.albums.set(`${s.artist} — ${s.album}`, (dayRec.albums.get(`${s.artist} — ${s.album}`) || 0) + 1);
    }

    const gap = prevTs ? s.ts - prevTs : 0;
    const isContinuous = prevTs > 0 && gap <= 2700;

    const albSessionKey = s.album ? `${aKey}|||${s.album.toLowerCase()}` : '';
    if (albSessionKey && isContinuous && albSessionKey === currentAlbumKey) {
      currentAlbumRun++;
    } else {
      commitAlbumRun();
      if (albSessionKey) {
        currentAlbumKey = albSessionKey;
        currentAlbumRun = 1;
        currentAlbumStartDate = dayKey;
        currentAlbumObj = { album: s.album, artist: s.artist };
      } else {
        currentAlbumKey = '';
        currentAlbumRun = 0;
        currentAlbumObj = null;
      }
    }

    if (isContinuous && tKey === currentLoopKey) {
      currentLoopRun++;
    } else {
      currentLoopKey = tKey;
      currentLoopRun = 1;
      currentLoopObj = { track: s.track, artist: s.artist, date: dayKey };
    }
    if (currentLoopRun >= 2 && (!bestLoop || currentLoopRun > bestLoop.count)) {
      bestLoop = {
        track: currentLoopObj.track,
        artist: currentLoopObj.artist,
        count: currentLoopRun,
        date: currentLoopObj.date,
      };
    }

    prevTs = s.ts;
  }
  commitAlbumRun();

  const topArtists = Array.from(artistMap.values())
    .sort((a, b) => b.count - a.count)
    .map((a, idx) => {
      const sortedArtistTracks = Array.from(a.tracks.values()).sort((x, y) => y.count - x.count);
      const peakMonthIdx = a.months.indexOf(Math.max(...a.months));
      const sortedDays = Array.from(a.days).sort();
      let maxArtistStreak = sortedDays.length ? 1 : 0;
      let curStreak = 1;
      for (let i = 1; i < sortedDays.length; i++) {
        if (daysBetweenKeys(sortedDays[i - 1], sortedDays[i]) === 1) {
          curStreak++;
          if (curStreak > maxArtistStreak) maxArtistStreak = curStreak;
        } else {
          curStreak = 1;
        }
      }

      const cumulativeMonths = [];
      let acc = 0;
      for (let m = 0; m < 12; m++) {
        acc += a.months[m];
        cumulativeMonths.push(acc);
      }

      const estimatedArtistHours = Math.max(1, Math.round((a.count * DEFAULT_TRACK_MINUTES) / 60));

      return {
        rank: idx + 1,
        artist: a.artist,
        count: a.count,
        share: (a.count / totalScrobbles) * 100,
        estimatedHours: estimatedArtistHours,
        uniqueTracks: a.tracks.size,
        uniqueAlbums: a.albums.size,
        topTracks: sortedArtistTracks.slice(0, 5),
        topTrack: sortedArtistTracks[0] || null,
        peakMonth: MONTHS_ES[peakMonthIdx],
        peakMonthIdx,
        monthlyCounts: a.months,
        cumulativeMonths,
        longestStreakDays: maxArtistStreak,
        activeDays: a.days.size,
        firstTs: a.firstTs,
        isNew: a.isNew,
        caaMbid: a.caaMbid,
        imageUrl: a.imageUrl,
        artwork: a.imageUrl || (a.caaMbid ? `https://coverartarchive.org/release/${a.caaMbid}/front-500` : ''),
        genre: '',
        previewUrl: '',
        releaseYear: 0,
        sampleTrack: sortedArtistTracks[0]?.track || '',
      };
    });

  const topTracks = Array.from(trackMap.values())
    .sort((a, b) => b.count - a.count)
    .map((t, idx) => {
      let peakDay = '';
      let peakDayCount = 0;
      for (const [dk, c] of t.dayCounts.entries()) {
        if (c > peakDayCount) {
          peakDayCount = c;
          peakDay = dk;
        }
      }
      const peakMonthIdx = t.months.indexOf(Math.max(...t.months));
      return {
        rank: idx + 1,
        track: t.track,
        artist: t.artist,
        album: t.album,
        count: t.count,
        share: (t.count / totalScrobbles) * 100,
        firstTs: t.firstTs,
        peakDay,
        peakDayCount,
        peakMonth: MONTHS_ES[peakMonthIdx],
        monthlyCounts: t.months,
        monthsActive: t.monthsSet.size,
        caaMbid: t.caaMbid,
        imageUrl: t.imageUrl,
        artwork: t.imageUrl || (t.caaMbid ? `https://coverartarchive.org/release/${t.caaMbid}/front-500` : ''),
        previewUrl: '',
        genre: '',
        releaseYear: 0,
        durationMs: t.durationMs,
      };
    });

  const topAlbums = Array.from(albumMap.values())
    .sort((a, b) => b.count - a.count)
    .map((al, idx) => {
      const sortedAlbumTracks = Array.from(al.tracksMap.values()).sort((x, y) => y.count - x.count);
      return {
        rank: idx + 1,
        album: al.album,
        artist: al.artist,
        count: al.count,
        uniqueTracks: al.tracksMap.size,
        sampleTracks: sortedAlbumTracks.slice(0, 3).map((x) => x.track),
        sampleTrack: sortedAlbumTracks[0]?.track || '',
        share: (al.count / totalScrobbles) * 100,
        caaMbid: al.caaMbid,
        imageUrl: al.imageUrl,
        artwork: al.imageUrl || (al.caaMbid ? `https://coverartarchive.org/release/${al.caaMbid}/front-500` : ''),
        genre: '',
        releaseYear: 0,
      };
    });

  const maxMonthCount = Math.max(...monthlyBuckets.map((m) => m.count), 1);
  const months = monthlyBuckets.map((m) => {
    const topArtist = Array.from(m.artists.values()).sort((a, b) => b.count - a.count)[0] || null;
    const topTracksArr = Array.from(m.tracks.values()).sort((a, b) => b.count - a.count);
    const topTrack = topTracksArr[0] || null;
    const topAlbum = Array.from(m.albums.values()).sort((a, b) => b.count - a.count)[0] || null;
    return {
      index: m.index,
      short: m.short,
      name: m.name,
      count: m.count,
      uniqueArtists: m.artists.size,
      topArtist,
      topTrack,
      topTracks: topTracksArr.slice(0, 3),
      topAlbum,
      isPeak: m.count === maxMonthCount && m.count > 0,
      artwork: topArtist?.caaMbid ? `https://coverartarchive.org/release/${topArtist.caaMbid}/front-500` : '',
      genre: '',
      previewUrl: '',
    };
  });

  const sortedDayKeys = Array.from(dailyMap.keys()).sort();
  const dailySeries = {};
  const dayCountsArray = [];
  let peakDay = null;

  for (const dk of sortedDayKeys) {
    const rec = dailyMap.get(dk);
    dayCountsArray.push(rec.count);
    const topArtistEntry = Array.from(rec.artists.entries()).sort((a, b) => b[1] - a[1])[0];
    const topTrackEntry = Array.from(rec.tracks.entries()).sort((a, b) => b[1] - a[1])[0];
    const topAlbumEntry = Array.from(rec.albums.entries()).sort((a, b) => b[1] - a[1])[0];

    const summary = {
      date: dk,
      count: rec.count,
      topArtist: topArtistEntry ? topArtistEntry[0] : '',
      topTrack: topTrackEntry ? topTrackEntry[0] : '',
      topAlbum: topAlbumEntry ? topAlbumEntry[0] : '',
    };
    dailySeries[dk] = summary;

    if (!peakDay || rec.count > peakDay.count) peakDay = summary;
  }

  let longestStreak = { days: sortedDayKeys.length ? 1 : 0, startDate: sortedDayKeys[0] || '', endDate: sortedDayKeys[0] || '' };
  let curLen = 1;
  let curStart = sortedDayKeys[0] || '';
  for (let i = 1; i < sortedDayKeys.length; i++) {
    if (daysBetweenKeys(sortedDayKeys[i - 1], sortedDayKeys[i]) === 1) {
      curLen++;
      if (curLen > longestStreak.days) {
        longestStreak = { days: curLen, startDate: curStart, endDate: sortedDayKeys[i] };
      }
    } else {
      curLen = 1;
      curStart = sortedDayKeys[i];
    }
  }

  dayCountsArray.sort((a, b) => b - a);
  let eddington = 0;
  for (let i = 0; i < dayCountsArray.length; i++) {
    if (dayCountsArray[i] >= i + 1) eddington = i + 1;
    else break;
  }

  const peakHour = hours.indexOf(Math.max(...hours));
  const nightCount = hours[21] + hours[22] + hours[23] + hours[0] + hours[1] + hours[2] + hours[3] + hours[4];
  const morningCount = hours[5] + hours[6] + hours[7] + hours[8] + hours[9] + hours[10] + hours[11];
  const afternoonCount = hours[12] + hours[13] + hours[14] + hours[15] + hours[16] + hours[17] + hours[18] + hours[19] + hours[20];
  const nightShare = (nightCount / totalScrobbles) * 100;
  const peakWeekdayIdx = weekdays.indexOf(Math.max(...weekdays));
  const weekendShare = ((weekdays[5] + weekdays[6]) / totalScrobbles) * 100;

  let chronotype = { label: 'Ritmo Equilibrado', desc: 'Tu música fluye sin horario fijo a lo largo del día.' };
  if (nightShare >= 40 || peakHour >= 22 || peakHour <= 3) {
    chronotype = {
      label: 'Noctámbulo de Auriculares',
      desc: 'Cuando la ciudad se apaga, tu biblioteca despierta. Tus mejores sesiones ocurren de noche.',
    };
  } else if (morningCount >= afternoonCount && morningCount >= nightCount) {
    chronotype = {
      label: 'Madrugador Melódico',
      desc: 'Arrancas cada jornada con banda sonora propia antes que el resto del mundo.',
    };
  } else if (peakHour >= 12 && peakHour <= 17) {
    chronotype = {
      label: 'Motor de Media Tarde',
      desc: 'Tu pico sonoro golpea a plena luz del día, convirtiendo cada tarde en concierto privado.',
    };
  } else if (peakHour >= 18 && peakHour <= 21) {
    chronotype = {
      label: 'Atardecer en Hi-Fi',
      desc: 'El cierre del día es tu ritual sagrado para desconectar y subir el volumen.',
    };
  }

  const mostLoyalTrack = [...topTracks].sort((a, b) => {
    if (b.monthsActive !== a.monthsActive) return b.monthsActive - a.monthsActive;
    return b.count - a.count;
  })[0] || null;

  const oneHitWondersCount = topArtists.filter((a) => a.uniqueTracks === 1).length;
  const newArtistsCount = topArtists.filter((a) => a.isNew).length;
  const top5Share = topArtists.slice(0, 5).reduce((sum, a) => sum + a.share, 0);

  const loyaltyScore = Math.min(100, Math.round(top5Share * 1.9));
  const avgTracksPerTopAlbum =
    topAlbums.slice(0, 10).reduce((s, a) => s + a.uniqueTracks, 0) / Math.max(1, Math.min(10, topAlbums.length));
  const albumCraftScore = Math.min(100, Math.round(avgTracksPerTopAlbum * 7.5 + Math.min(35, albumPuristSessions * 0.9)));
  const nocturnalScore = Math.min(100, Math.round(nightShare * 1.95));
  const totalPossibleDays = targetYear === 'all'
    ? Math.max(1, daysBetweenKeys(sortedDayKeys[0], sortedDayKeys[sortedDayKeys.length - 1]) + 1)
    : Math.min(365, Math.max(sortedDayKeys.length, daysBetweenKeys(`${targetYear}-01-01`, sortedDayKeys[sortedDayKeys.length - 1]) + 1));
  const consistencyScore = Math.min(100, Math.round((sortedDayKeys.length / totalPossibleDays) * 75 + Math.min(25, longestStreak.days * 0.7)));
  const obsessionScore = Math.min(
    100,
    Math.round((topTracks[0]?.count || 0) * 0.85 + Math.min(40, (bestLoop?.count || 0) * 6))
  );

  const archetype = synthesizeArchetype({
    loyaltyScore,
    albumCraftScore,
    nocturnalScore,
    consistencyScore,
    obsessionScore,
    topArtist: topArtists[0],
    topAlbum: topAlbums[0],
    topTrack: topTracks[0],
    peakHour,
    longestStreak,
    uniqueArtists: artistMap.size,
    albumPuristSessions,
  });

  const soundStatus = computeSoundStatus({
    topArtists,
    months,
    uniqueArtists: artistMap.size,
    bestLoop,
    top5Share,
  });

  const listeningPlace = computeListeningPlace({
    peakHour,
    nightShare,
    albumPuristSessions,
    longestStreak,
    topArtist: topArtists[0],
    topAlbum: topAlbums[0],
    estimatedHours: Math.round(totalMinutes / 60),
  });

  const yearAsBook = computeYearAsBook({
    username,
    year: targetYear,
    archetype,
    soundStatus,
    peakHour,
    topArtist: topArtists[0],
    topTrack: topTracks[0],
    activeDays: sortedDayKeys.length,
    uniqueAlbums: albumMap.size,
  });

  const firstRaw = filtered[0];
  const lastRaw = filtered[filtered.length - 1];
  const estimatedHours = Math.round(totalMinutes / 60);
  const estimatedDays = Number((totalMinutes / 1440).toFixed(1));

  const listeningAge = {
    age: 24,
    avgReleaseYear: (targetYear === 'all' ? new Date().getFullYear() : Number(targetYear)) - 5,
    decades: [{ decade: '2020s', pct: 100 }],
    oldest: null,
    newest: null,
    verdict: 'Calculando los años reales de lanzamiento de tu música…',
    isEstimated: true,
  };

  return {
    username,
    year: targetYear,
    source,
    availableYears,
    totals: {
      scrobbles: totalScrobbles,
      uniqueArtists: artistMap.size,
      uniqueAlbums: albumMap.size,
      uniqueTracks: trackMap.size,
      estimatedMinutes: Math.round(totalMinutes),
      estimatedHours,
      estimatedDays,
      activeDays: sortedDayKeys.length,
      avgPerActiveDay: Number((totalScrobbles / Math.max(1, sortedDayKeys.length)).toFixed(1)),
      top5Share: Number(top5Share.toFixed(1)),
      newArtistsCount,
      hasPriorHistory: priorArtists.size > 0,
      oneHitWondersCount,
      albumPuristSessions,
      eddington,
    },
    firstScrobble: {
      ...firstRaw,
      artwork: firstRaw.imageUrl || (firstRaw.caaMbid ? `https://coverartarchive.org/release/${firstRaw.caaMbid}/front-500` : ''),
      previewUrl: '',
    },
    lastScrobble: lastRaw,
    topArtists: topArtists.slice(0, 50),
    topTracks: topTracks.slice(0, 50),
    topAlbums: topAlbums.slice(0, 50),
    topGenres: [],
    months,
    hours,
    peakHour,
    nightShare: Number(nightShare.toFixed(1)),
    chronotype,
    weekdays,
    peakWeekday: WEEKDAYS_ES[peakWeekdayIdx],
    weekendShare: Number(weekendShare.toFixed(1)),
    dailySeries,
    longestStreak,
    peakDay,
    bestAlbumSession,
    bestLoop,
    mostLoyalTrack,
    archetype,
    soundStatus,
    listeningPlace,
    yearAsBook,
    listeningAge,
    palette: {
      track: { h: 8, s: 75, l: 50, css: 'hsl(8, 75%, 50%)' },
      artist: { h: 35, s: 76, l: 52, css: 'hsl(35, 76%, 52%)' },
      album: { h: 155, s: 46, l: 46, css: 'hsl(155, 46%, 46%)' },
    },
  };
}

function computeSoundStatus({ topArtists, months, uniqueArtists, bestLoop, top5Share }) {
  const a1 = topArtists[0];
  const a2 = topArtists[1];
  const a3 = topArtists[2];
  const distinctMonthlyLeaders = new Set(months.filter((m) => m.topArtist).map((m) => m.topArtist.artist.toLowerCase())).size;

  if (a1 && a1.share >= 24) {
    return {
      type: 'marriage',
      kicker: 'Tu estado sentimental musical',
      status: 'Matrimonio de por Vida',
      desc: `Lo tuyo con ${a1.artist} (${a1.share.toFixed(1)}% de tu año) no fue un capricho: fue voto eterno de fidelidad.`,
    };
  }
  if (a1 && a2 && a2.count / a1.count >= 0.68) {
    return {
      type: 'triangle',
      kicker: 'Tu estado sentimental musical',
      status: 'En un Triángulo Amoroso',
      desc: `No pudiste quedarte con uno solo: ${a1.artist}, ${a2.artist}${a3 ? ` y ${a3.artist}` : ''} se disputaron tus audífonos todo el año.`,
    };
  }
  if (distinctMonthlyLeaders >= 7) {
    return {
      type: 'complicated',
      kicker: 'Tu estado sentimental musical',
      status: 'Es Complicado',
      desc: `Cambiaste de obsesión #1 en ${distinctMonthlyLeaders} meses distintos. Cada etapa tuvo su propio drama sonoro.`,
    };
  }
  if (uniqueArtists >= 300 && top5Share < 35) {
    return {
      type: 'free',
      kicker: 'Tu estado sentimental musical',
      status: 'Alma Libre',
      desc: `${uniqueArtists} artistas pasaron por tus oídos. Coqueteas con todos los sonidos sin jurarle exclusividad a ninguno.`,
    };
  }
  if (bestLoop && bestLoop.count >= 6) {
    return {
      type: 'loop',
      kicker: 'Tu estado sentimental musical',
      status: 'Obsesión Feliz',
      desc: `Cuando un tema te atrapa, lo exprimes sin culpa: llegaste a repetir "${bestLoop.track}" ${bestLoop.count} veces seguidas.`,
    };
  }
  return {
    type: 'open',
    kicker: 'Tu estado sentimental musical',
    status: 'Relación Abierta y Sana',
    desc: `Siempre vuelves a ${a1?.artist || 'tus pilares'}, pero mantienes la puerta abierta para nuevos flechazos cada mes.`,
  };
}

function computeListeningPlace({ peakHour, nightShare, albumPuristSessions, longestStreak, topArtist, topAlbum, estimatedHours }) {
  const hourStr = `${String(peakHour).padStart(2, '0')}:00`;
  if (nightShare >= 42 && albumPuristSessions >= 40) {
    return {
      photo: './places/record-shop.jpg',
      name: 'La Última Disquería Abierta a las 2 AM',
      vibe: 'Lluvia en el escaparate, neón cálido, cajas de vinilos y audífonos sobre el mostrador.',
      why: `Pico a las ${hourStr} y ${albumPuristSessions} sesiones de álbum completo. Aquí es donde "${topAlbum?.album || 'tu música'}" suena como debe.`,
    };
  }
  if (nightShare >= 38) {
    return {
      photo: './places/night-train.jpg',
      name: 'Ventanilla de un Tren Nocturno',
      vibe: 'Luces de ciudad pasando borrosas tras el cristal húmedo y pensamientos en alta definición.',
      why: `Con el ${nightShare.toFixed(0)}% de tu año sonando de noche junto a ${topArtist?.artist || 'tus favoritos'}, cada madrugada fue un viaje.`,
    };
  }
  if (albumPuristSessions >= 80) {
    return {
      photo: './places/hifi-room.jpg',
      name: 'Sala Hi-Fi con Tornamesa y Café',
      vibe: 'Estanterías de discos, luz dorada de tarde y respeto sagrado por el orden de cada álbum.',
      why: `${albumPuristSessions} veces te sentaste a vivir un disco entero de principio a fin. Pura cultura musical.`,
    };
  }
  if (longestStreak.days >= 40 || estimatedHours >= 500) {
    return {
      photo: './places/radio-booth.jpg',
      name: 'Cabina de Radio Independiente',
      vibe: 'Vúmetros ámbar bailando, luz baja y una transmisión privada que nunca se apagó.',
      why: `Racha de ${longestStreak.days} días seguidos y ${estimatedHours} horas al aire: tu señal nunca se cayó.`,
    };
  }
  return {
    photo: './places/rooftop-sunset.jpg',
    name: 'Azotea al Atardecer',
    vibe: 'Cielo encendido, guirnaldas de luz cálida y una selección curada a mano para cerrar el día.',
    why: `Tu pico a las ${hourStr} con ${topArtist?.artist || 'tus artistas'} le pone banda sonora exacta a la hora dorada.`,
  };
}

function computeYearAsBook({ username, year, archetype, soundStatus, peakHour, topArtist, topTrack, activeDays, uniqueAlbums }) {
  const yearLabel = year === 'all' ? 'Obras Completas' : String(year);
  const hourStr = `${String(peakHour).padStart(2, '0')}:00`;

  const titles = {
    albumCraft: 'Crónicas en Lado A y Lado B',
    nocturnal: `Manual de Supervivencia para las ${hourStr}`,
    obsession: 'El Arte de Repetir la Misma Canción',
    consistency: `${activeDays} Días con los Audífonos Puestos`,
    loyalty: `Cartas de Amor a ${topArtist?.artist || 'la Música'}`,
    explorer: 'Atlas de Frecuencias Desconocidas',
  };

  return {
    title: titles[archetype.id] || `Memorias Sonoras de ${yearLabel}`,
    subtitle: `Una historia de ${soundStatus.status.toLowerCase()}, ${uniqueAlbums} discos y "${topTrack?.track || 'un himno inolvidable'}".`,
    author: `@${username}`,
    edition: `EDICIÓN ${yearLabel} · ${activeDays} CAPÍTULOS`,
  };
}

function synthesizeArchetype(ctx) {
  const axes = [
    { key: 'loyalty', label: 'Fidelidad', value: ctx.loyaltyScore },
    { key: 'albumCraft', label: 'Álbumes', value: ctx.albumCraftScore },
    { key: 'nocturnal', label: 'Nocturnidad', value: ctx.nocturnalScore },
    { key: 'consistency', label: 'Constancia', value: ctx.consistencyScore },
    { key: 'obsession', label: 'Bucle', value: ctx.obsessionScore },
  ];

  const sorted = [...axes].sort((a, b) => b.value - a.value);
  const primary = sorted[0].key;
  const hourStr = `${String(ctx.peakHour).padStart(2, '0')}:00`;
  const artName = ctx.topArtist?.artist || 'tus favoritos';
  const albName = ctx.topAlbum?.album || 'tus discos clave';
  const trkName = ctx.topTrack?.track || 'tu canción insignia';

  const archetypes = {
    albumCraft: {
      id: 'albumCraft',
      code: 'ARQUETIPO DE ÁLBUM',
      title: 'El Arquitecto de Álbumes',
      tagline: 'No consumes canciones sueltas: habitas discos completos.',
      story: `Con ${ctx.albumPuristSessions} sesiones de álbum completo y "${albName}" girando como pieza central, escuchas como un coleccionista de vinilos.`,
    },
    nocturnal: {
      id: 'nocturnal',
      code: 'ARQUETIPO NOCTURNO',
      title: 'El Cronista Nocturno',
      tagline: 'Tu verdadera discografía suena cuando baja el ruido del día.',
      story: `Tu pico a las ${hourStr} delata el ritual: auriculares puestos, luces bajas y ${artName} marcando el pulso de la noche.`,
    },
    obsession: {
      id: 'obsession',
      code: 'ARQUETIPO DE BUCLE',
      title: 'El Devoto del Bucle',
      tagline: 'Cuando un tema te atrapa, lo exprimes hasta la última frecuencia.',
      story: `Lo tuyo con "${trkName}" fue devoción pura. Pulsas repetir sin miedo hasta memorizar cada detalle de la mezcla.`,
    },
    consistency: {
      id: 'consistency',
      code: 'ARQUETIPO CONSTANTE',
      title: 'El Ritualista Infalible',
      tagline: 'Un día sin música simplemente no existe en tu calendario.',
      story: `Una racha de ${ctx.longestStreak.days} días seguidos escuchando prueba que la música no es fondo para ti: es oxígeno.`,
    },
    loyalty: {
      id: 'loyalty',
      code: 'ARQUETIPO FIEL',
      title: 'El Guardián del Canon',
      tagline: 'Pocas bandas, lealtad absoluta y discografías dominadas al detalle.',
      story: `${artName} lidera un círculo íntimo que domina tu año. Sabes exactamente qué te mueve y vuelves a tus pilares sin fallar.`,
    },
  };

  if (ctx.uniqueArtists >= 250 && ctx.loyaltyScore < 42) {
    return {
      id: 'explorer',
      code: 'ARQUETIPO EXPLORADOR',
      title: 'El Cartógrafo Sonoro',
      tagline: 'Tu brújula nunca apunta al mismo género dos semanas seguidas.',
      story: `Exploraste ${ctx.uniqueArtists.toLocaleString('es-ES')} artistas distintos en un solo año, saltando de escenas con curiosidad feroz.`,
      axes,
    };
  }

  const chosen = archetypes[primary] || archetypes.albumCraft;
  return { ...chosen, axes };
}
