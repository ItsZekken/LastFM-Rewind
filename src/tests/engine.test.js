import test from 'node:test';
import assert from 'node:assert/strict';

import { parseScrobbleFile, parseTimestamp } from '../data/parsers.js';
import { buildRewindReport, pickSmartTrack } from '../data/analytics.js';

test('parseTimestamp handles unix seconds, unix ms, ISO, and Last.fm human dates', () => {
  assert.equal(parseTimestamp(1796218378), 1796218378);
  assert.equal(parseTimestamp(1796218378000), 1796218378);
  assert.equal(parseTimestamp('1796218378'), 1796218378);
  assert.equal(parseTimestamp({ uts: '1796218378' }), 1796218378);
  assert.ok(parseTimestamp('2026-12-02T13:32:58Z') > 1796000000);
  assert.ok(parseTimestamp('02 Dec 2026, 13:32') > 1796000000);
  assert.equal(parseTimestamp(''), null);
});

test('parseScrobbleFile parses lastfmstats JSON format', () => {
  const sample = JSON.stringify({
    username: 'itszekken',
    scrobbles: [
      { artist: 'Álvaro Díaz', track: 'SELEDA.', album: 'Sayonara', date: 1770000000000 },
      { artist: 'Magdalena Bay', track: 'Unoriginal', album: 'Imaginal Disk', date: 1770000300000 },
    ],
  });
  const res = parseScrobbleFile(sample, 'lastfmstats-itszekken.json');
  assert.equal(res.username, 'itszekken');
  assert.equal(res.scrobbles.length, 2);
  assert.equal(res.scrobbles[0].artist, 'Álvaro Díaz');
  assert.equal(res.scrobbles[0].ts, 1770000000);
});

test('parseScrobbleFile parses nested ghan.nl Last.fm JSON pages and ignores nowplaying', () => {
  const sample = JSON.stringify([
    [
      {
        artist: { '#text': 'BTS' },
        name: 'Track Now Playing',
        album: { '#text': 'ARIRANG' },
        '@attr': { nowplaying: 'true' },
      },
      {
        artist: { '#text': 'BTS' },
        name: 'Track One',
        album: { '#text': 'ARIRANG' },
        date: { uts: '1771000000' },
      },
    ],
    [
      {
        artist: { '#text': 'Milo j' },
        name: 'La Vida Era Más Corta',
        album: { '#text': 'La Vida Era Más Corta' },
        date: { uts: '1771000240' },
      },
    ],
  ]);
  const res = parseScrobbleFile(sample, 'recenttracks-itszekken.json');
  assert.equal(res.scrobbles.length, 2);
  assert.equal(res.scrobbles[0].album, 'ARIRANG');
  assert.equal(res.scrobbles[1].track, 'La Vida Era Más Corta');
});

test('parseScrobbleFile parses headerless lastfm-to-csv and quoted CSV fields', () => {
  const csv = [
    '"Bring Me the Horizon","POST HUMAN: NeX GEn","Top 10 staTues tHat CriEd bloOd","15 Mar 2026 22:15"',
    '"twenty one pilots","Breach","City Walls, Pt. 1","15 Mar 2026 22:20"',
  ].join('\n');
  const res = parseScrobbleFile(csv, 'scrobbles-itszekken.csv');
  assert.equal(res.username, 'itszekken');
  assert.equal(res.scrobbles.length, 2);
  assert.equal(res.scrobbles[1].track, 'City Walls, Pt. 1');
});

test('parseScrobbleFile parses ListenBrainz API JSON', () => {
  const lb = JSON.stringify({
    payload: {
      user_id: 'itszekken',
      listens: [
        {
          listened_at: 1796218378,
          track_metadata: {
            artist_name: 'Milo j',
            track_name: 'La Vida Era Más Corta',
            release_name: 'La Vida Era Más Corta',
            mbid_mapping: { caa_release_mbid: 'abc-123' },
          },
        },
      ],
    },
  });
  const res = parseScrobbleFile(lb, 'lb.json');
  assert.equal(res.username, 'itszekken');
  assert.equal(res.scrobbles[0].caaMbid, 'abc-123');
});

test('buildRewindReport computes streaks, Eddington, album sessions, loop binges & archetype', () => {
  // Build synthetic 2026 scrobbles across 3 consecutive days:
  // Day 1: 6 consecutive tracks of same album (triggers albumPuristSession!)
  // Day 2: 4 consecutive repeats of same track (triggers bestLoop!)
  // Day 3: 3 tracks
  const baseDay1 = Math.floor(new Date(2026, 4, 10, 22, 0, 0).getTime() / 1000);
  const baseDay2 = Math.floor(new Date(2026, 4, 11, 22, 0, 0).getTime() / 1000);
  const baseDay3 = Math.floor(new Date(2026, 4, 12, 23, 0, 0).getTime() / 1000);

  const scrobbles = [
    // Day 1: 6 tracks in a row from POST HUMAN: NeX GEn
    ...[1, 2, 3, 4, 5, 6].map((n) => ({
      artist: 'Bring Me the Horizon',
      track: `Track ${n}`,
      album: 'POST HUMAN: NeX GEn',
      ts: baseDay1 + n * 210,
    })),
    // Day 2: 4 consecutive plays of SELEDA.
    ...[0, 1, 2, 3].map((n) => ({
      artist: 'Álvaro Díaz',
      track: 'SELEDA.',
      album: 'Sayonara',
      ts: baseDay2 + n * 180,
    })),
    // Day 3: 3 plays
    ...[0, 1, 2].map((n) => ({
      artist: 'Magdalena Bay',
      track: `Song ${n}`,
      album: 'Imaginal Disk',
      ts: baseDay3 + n * 220,
    })),
  ];

  const report = buildRewindReport({
    username: 'itszekken',
    year: 2026,
    allScrobbles: scrobbles,
    source: 'Test',
  });

  assert.equal(report.totals.scrobbles, 13);
  assert.equal(report.totals.uniqueArtists, 3);
  assert.equal(report.totals.albumPuristSessions, 1);
  assert.equal(report.bestAlbumSession.tracksInRow, 6);
  assert.equal(report.bestLoop.track, 'SELEDA.');
  assert.equal(report.bestLoop.count, 4);
  assert.equal(report.longestStreak.days, 3);
  assert.equal(report.totals.eddington, 3); // 3 days with >= 3 scrobbles (6, 4, 3)
  assert.equal(report.topArtists[0].artist, 'Bring Me the Horizon');
  assert.equal(report.topArtists[0].cumulativeMonths.length, 12);
  assert.equal(report.topArtists[0].cumulativeMonths[11], 6);
  assert.equal(report.topTracks[0].track, 'SELEDA.');
  assert.equal(report.topTracks[0].monthlyCounts.length, 12);
  assert.equal(report.archetype.axes.length, 5);
  assert.ok(report.archetype.title.length > 0);
  assert.ok(report.soundStatus.status.length > 0);
  assert.ok(report.listeningPlace.name.length > 0);
  assert.ok(report.yearAsBook.title.length > 0);
  assert.ok(report.listeningAge.age >= 16);
});

test('pickSmartTrack favors clear #1 dominance and varies evenly-distributed top tracks', () => {
  // Dominant #1 (80% vs 20%) -> always picks #1
  const dominant = [
    { track: 'Anthem', count: 80, previewUrl: 'https://a' },
    { track: 'B-Side', count: 20, previewUrl: 'https://b' },
  ];
  assert.equal(pickSmartTrack(dominant, { rng: () => 0.99 }).track, 'Anthem');

  // Close distribution (156 vs 154 vs 140) -> varies across tracks!
  const close = [
    { track: 'Song A', count: 156, previewUrl: 'https://a' },
    { track: 'Song B', count: 154, previewUrl: 'https://b' },
    { track: 'Song C', count: 140, previewUrl: 'https://c' },
  ];
  const pickLow = pickSmartTrack(close, { rng: () => 0.05 });
  const pickMid = pickSmartTrack(close, { rng: () => 0.5 });
  const pickHigh = pickSmartTrack(close, { rng: () => 0.95 });
  assert.equal(pickLow.track, 'Song A');
  assert.equal(pickMid.track, 'Song B');
  assert.equal(pickHigh.track, 'Song C');

  // Respects excludeUrls to avoid repeating just-played track
  const nonRepeat = pickSmartTrack(close, { excludeUrls: new Set(['https://a']), rng: () => 0.01 });
  assert.notEqual(nonRepeat.track, 'Song A');
});

