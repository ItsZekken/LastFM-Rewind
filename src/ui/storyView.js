import { formatDateES, formatFullDateES, MONTHS_ES, MONTHS_SHORT_ES, pickSmartTrack } from '../data/analytics.js';
import { generateFallbackSleeve } from '../data/enrichment.js';
import { audioPlayer } from './audioPlayer.js';
import { StoryVisualizer } from './visualizer.js';
import { downloadArtistTradingCard } from './tradingCardCanvas.js';

function esc(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sleeveSrc(url, title, subtitle) {
  return url || generateFallbackSleeve(title, subtitle);
}

function attachImageFallbacks(root) {
  root.querySelectorAll('img[data-fb-title]').forEach((img) => {
    img.addEventListener(
      'error',
      () => {
        if (img.dataset.fbApplied) return;
        img.dataset.fbApplied = '1';
        img.src = generateFallbackSleeve(img.dataset.fbTitle || 'LFM', img.dataset.fbSub || '');
      },
      { once: true }
    );
  });
}

function animateCounters(root) {
  root.querySelectorAll('[data-count-to]').forEach((el) => {
    if (el.dataset.counted === '1') return;
    el.dataset.counted = '1';
    const target = Number(el.getAttribute('data-count-to'));
    const decimals = Number(el.getAttribute('data-decimals') || 0);
    if (!Number.isFinite(target)) return;
    const duration = 900;
    const start = performance.now();

    function tick(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const val = target * eased;
      el.textContent =
        decimals > 0
          ? val.toLocaleString('es-ES', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
          : Math.round(val).toLocaleString('es-ES');
      if (t < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });
}

function getFlightEquivalent(hours) {
  if (hours >= 800) return `Como cruzar el Atlántico ${Math.round(hours / 8)} veces sin quitarte los audífonos.`;
  if (hours >= 300) return `Equivalente a ${Math.round(hours / 2)} películas seguidas con tu propia banda sonora.`;
  if (hours >= 80) return `Más de ${Math.round(hours / 24)} días enteros de música sin pausa.`;
  return `Cada minuto guardado desde tu biblioteca personal.`;
}

function buildRadialClockSVG(hours, peakHour) {
  const maxVal = Math.max(...hours, 1);
  const cx = 140;
  const cy = 140;
  const innerR = 40;
  const maxBar = 66;

  let bars = '';
  for (let h = 0; h < 24; h++) {
    const angle = ((h / 24) * 360 - 90) * (Math.PI / 180);
    const ratio = hours[h] / maxVal;
    const len = 7 + ratio * maxBar;
    const x1 = cx + Math.cos(angle) * innerR;
    const y1 = cy + Math.sin(angle) * innerR;
    const x2 = cx + Math.cos(angle) * (innerR + len);
    const y2 = cy + Math.sin(angle) * (innerR + len);
    const isPeak = h === peakHour;
    const stroke = isPeak ? '#E03A24' : ratio > 0.6 ? '#E5A93C' : 'rgba(244, 240, 232, 0.46)';
    bars += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${stroke}" stroke-width="${isPeak ? 6 : 3.6}" stroke-linecap="round"/>`;
  }

  return `
    <svg viewBox="0 0 280 280" width="100%" aria-label="Reloj de actividad de 24 horas">
      <circle cx="140" cy="140" r="108" fill="none" stroke="rgba(244,240,232,0.1)" stroke-width="1"/>
      <circle cx="140" cy="140" r="38" fill="rgba(14,14,13,0.75)" stroke="rgba(244,240,232,0.2)" stroke-width="1"/>
      ${bars}
      <text x="140" y="137" text-anchor="middle" fill="#F4F0E8" font-family="Space Grotesk, sans-serif" font-weight="700" font-size="19">${String(peakHour).padStart(2, '0')}:00</text>
      <text x="140" y="153" text-anchor="middle" fill="#B0A99D" font-family="Space Grotesk, sans-serif" font-size="9">hora pico</text>
      <text x="140" y="16" text-anchor="middle" fill="#B0A99D" font-family="JetBrains Mono, monospace" font-size="10">00h</text>
      <text x="266" y="144" text-anchor="middle" fill="#B0A99D" font-family="JetBrains Mono, monospace" font-size="10">06h</text>
      <text x="140" y="274" text-anchor="middle" fill="#B0A99D" font-family="JetBrains Mono, monospace" font-size="10">12h</text>
      <text x="14" y="144" text-anchor="middle" fill="#B0A99D" font-family="JetBrains Mono, monospace" font-size="10">18h</text>
    </svg>
  `;
}

function buildArchetypeRadarSVG(axes) {
  const cx = 145;
  const cy = 140;
  const maxR = 84;
  const n = axes.length;
  const pointAt = (idx, radius) => {
    const angle = (idx / n) * Math.PI * 2 - Math.PI / 2;
    return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
  };

  const rings = [0.33, 0.66, 1]
    .map((scale) => {
      const pts = axes.map((_, i) => pointAt(i, maxR * scale).map((v) => v.toFixed(1)).join(',')).join(' ');
      return `<polygon points="${pts}" fill="none" stroke="rgba(20,19,17,0.16)" stroke-width="1"/>`;
    })
    .join('');

  const valuePts = axes
    .map((a, i) => pointAt(i, Math.max(15, (a.value / 100) * maxR)).map((v) => v.toFixed(1)).join(','))
    .join(' ');

  const labels = axes
    .map((a, i) => {
      const [x, y] = pointAt(i, maxR + 22);
      const anchor = x < cx - 12 ? 'end' : x > cx + 12 ? 'start' : 'middle';
      return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" fill="#141311" font-family="Space Grotesk, sans-serif" font-weight="600" font-size="10.5">${esc(a.label)}</text>`;
    })
    .join('');

  return `
    <svg viewBox="0 0 290 280" style="width:min(250px, 68vw);" aria-label="Radar de personalidad musical">
      ${rings}
      <polygon points="${valuePts}" fill="rgba(217, 56, 30, 0.24)" stroke="#D9381E" stroke-width="2.2"/>
      ${labels}
    </svg>
  `;
}

function buildTopSongJourneySVG(top3) {
  const colors = ['#E03A24', '#C8F542', '#E5A93C'];
  const w = 560;
  const h = 135;
  const padX = 24;
  const padY = 18;
  const maxVal = Math.max(1, ...top3.flatMap((t) => t.monthlyCounts || []));

  const lines = top3
    .map((tr, idx) => {
      const pts = (tr.monthlyCounts || new Array(12).fill(0))
        .map((v, m) => {
          const x = padX + (m / 11) * (w - padX * 2);
          const y = h - padY - (v / maxVal) * (h - padY * 2 - 10);
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
      return `<polyline points="${pts}" fill="none" stroke="${colors[idx]}" stroke-width="${idx === 0 ? 3 : 2}" stroke-linecap="round" stroke-linejoin="round"/>`;
    })
    .join('');

  const xLabels = MONTHS_SHORT_ES.map((m, idx) => {
    const x = padX + (idx / 11) * (w - padX * 2);
    return `<text x="${x.toFixed(1)}" y="${h - 2}" text-anchor="middle" fill="rgba(244,240,232,0.55)" font-family="JetBrains Mono, monospace" font-size="9.5">${m}</text>`;
  }).join('');

  return {
    colors,
    svg: `
      <svg viewBox="0 0 ${w} ${h}" width="100%" aria-label="Evolución mensual de tus top 3 canciones">
        <line x1="${padX}" y1="${h - padY}" x2="${w - padX}" y2="${h - padY}" stroke="rgba(244,240,232,0.14)" stroke-width="1"/>
        ${lines}
        ${xLabels}
      </svg>
    `,
  };
}

const REEL_VIZ_SCENES = [
  { mode: 'ribbons', primary: 'rgba(224,58,36,0.52)', secondary: 'rgba(229,169,60,0.3)', ink: 'rgba(244,240,232,0.14)' },
  { mode: 'spectrum', primary: 'rgba(200,245,66,0.34)', secondary: 'rgba(200,245,66,0.14)', ink: 'rgba(244,245,236,0.12)' },
  { mode: 'rings', primary: 'rgba(217,56,30,0.18)', secondary: 'rgba(20,19,17,0.08)', ink: 'rgba(20,19,17,0.12)' },
  { mode: 'orbs', primary: 'rgba(200,245,66,0.28)', secondary: 'rgba(76,154,255,0.32)', ink: 'rgba(245,243,236,0.14)' },
  { mode: 'pulse', primary: 'rgba(250,246,239,0.36)', secondary: 'rgba(20,19,17,0.25)', ink: 'rgba(250,246,239,0.16)' },
  { mode: 'halo', primary: 'rgba(224,58,36,0.45)', secondary: 'rgba(229,169,60,0.26)', ink: 'rgba(244,240,232,0.12)' },
  { mode: 'spectrum', primary: 'rgba(224,58,36,0.28)', secondary: 'rgba(229,169,60,0.18)', ink: 'rgba(244,240,232,0.1)' },
  { mode: 'rings', primary: 'rgba(229,169,60,0.34)', secondary: 'rgba(56,217,169,0.22)', ink: 'rgba(244,240,232,0.12)' },
  { mode: 'ribbons', primary: 'rgba(229,169,60,0.4)', secondary: 'rgba(77,190,139,0.26)', ink: 'rgba(244,240,232,0.12)' },
  { mode: 'spectrum', primary: 'rgba(229,169,60,0.32)', secondary: 'rgba(224,58,36,0.2)', ink: 'rgba(246,240,228,0.12)' },
  { mode: 'pulse', primary: 'rgba(243,193,75,0.4)', secondary: 'rgba(249,243,235,0.2)', ink: 'rgba(249,243,235,0.12)' },
  { mode: 'orbs', primary: 'rgba(244,240,232,0.06)', secondary: 'rgba(229,169,60,0.06)', ink: 'rgba(244,240,232,0.06)' },
  { mode: 'halo', primary: 'rgba(229,169,60,0.34)', secondary: 'rgba(224,58,36,0.22)', ink: 'rgba(244,240,232,0.12)' },
  { mode: 'orbs', primary: 'rgba(217,56,30,0.12)', secondary: 'rgba(229,169,60,0.16)', ink: 'rgba(20,19,17,0.08)' },
  { mode: 'spectrum', primary: 'rgba(224,58,36,0.38)', secondary: 'rgba(200,245,66,0.24)', ink: 'rgba(244,240,232,0.12)' },
];

const SPRINT_COLORS = ['#E03A24', '#C8F542', '#E5A93C', '#38D9A9', '#4C9AFF'];
const HOLO_TIERS = [
  { label: 'MYTHIC · #1', color: '#E03A24' },
  { label: 'LEGENDARY · #2', color: '#E5A93C' },
  { label: 'ULTRA RARE · #3', color: '#38D9A9' },
  { label: 'SUPER RARE · #4', color: '#4C9AFF' },
  { label: 'COLLECTOR · #5', color: '#F06543' },
];

export function createStoryView(container, report, { onOpenCards, onOpenArchive, onGoHome }) {
  const TOTAL_REELS = 15;
  let activeReel = 0;

  // Interactive per-reel state
  let ageGuess = 24;
  let ageRevealed = false;
  let ageSpinning = false;
  let quizChoice = null;
  let sprintMonth = 0;
  let sprintPlaying = false;
  let sprintTimer = null;

  // Booster Pack & 1-by-1 Trading Cards (#5 -> #4 -> #3 -> #2 -> #1)
  let packOpened = false;
  const availableCardCount = Math.min(5, report.topArtists.length);
  let activeCardRankIdx = Math.max(0, availableCardCount - 1); // starts at index 4 (#5) counting down to 0 (#1)!
  let cardFlipped = false;

  // Crate & Eras
  let crateIndex = 0;
  let selectedMonthIdx = report.months.findIndex((m) => m.isPeak);
  if (selectedMonthIdx < 0) selectedMonthIdx = Math.max(0, report.months.findIndex((m) => m.count > 0));
  let receiptOpen = false;

  // Recently played URLs so distribution-aware smart picker varies tracks smoothly!
  const recentPlayedUrls = new Set();

  // Deterministic quiz contenders from Top 4 tracks
  const quizContenders = report.topTracks.slice(0, 4).map((t) => ({ ...t }));
  const shift = (report.username.length + report.totals.scrobbles) % Math.max(1, quizContenders.length);
  const shuffledQuiz = quizContenders.slice(shift).concat(quizContenders.slice(0, shift));

  const yearLabel = report.year === 'all' ? 'Histórico' : String(report.year);

  function pickArtistCue(artist) {
    if (!artist) return null;
    const pool = (artist.topTracks || []).filter((t) => t.previewUrl);
    const chosen = pickSmartTrack(pool, { excludeUrls: recentPlayedUrls, requirePreview: true });
    if (chosen?.previewUrl) {
      recentPlayedUrls.add(chosen.previewUrl);
      if (recentPlayedUrls.size > 10) recentPlayedUrls.clear();
      return { url: chosen.previewUrl, track: chosen.track, artist: artist.artist };
    }
    if (artist.previewUrl) {
      recentPlayedUrls.add(artist.previewUrl);
      return { url: artist.previewUrl, track: artist.sampleTrack || artist.topTrack?.track || artist.artist, artist: artist.artist };
    }
    return null;
  }

  function getReelAudioCue(idx) {
    if (idx === 0 && report.firstScrobble?.previewUrl) {
      return { url: report.firstScrobble.previewUrl, track: report.firstScrobble.track, artist: report.firstScrobble.artist };
    }
    if (idx === 1) {
      return pickArtistCue(report.topArtists[1] || report.topArtists[0]);
    }
    if (idx === 5 && report.topTracks[0]?.previewUrl) {
      return { url: report.topTracks[0].previewUrl, track: report.topTracks[0].track, artist: report.topTracks[0].artist };
    }
    if (idx === 6) {
      return pickArtistCue(report.topArtists[0]);
    }
    if (idx === 7 && packOpened) {
      return pickArtistCue(report.topArtists[activeCardRankIdx]);
    }
    if (idx === 8) {
      const alb = report.topAlbums[crateIndex];
      const matchArtist = report.topArtists.find((a) => a.artist.toLowerCase() === alb?.artist?.toLowerCase());
      return pickArtistCue(matchArtist || report.topArtists[0]);
    }
    if (idx === 9) {
      const m = report.months[selectedMonthIdx];
      if (m?.previewUrl) return { url: m.previewUrl, track: m.previewTrack || m.topTrack?.track || m.name, artist: m.topArtist?.artist || '' };
    }
    if (idx === 10 || idx === 11) {
      return pickArtistCue(report.topArtists[2] || report.topArtists[0]);
    }
    if (idx === 14) {
      const smart = pickSmartTrack(report.topTracks.slice(0, 6), { excludeUrls: recentPlayedUrls, requirePreview: true });
      if (smart) return { url: smart.previewUrl, track: smart.track, artist: smart.artist };
    }
    return null;
  }

  // Build Reels root DOM
  container.innerHTML = `
    <div class="reels-root" id="reels-root">
      <canvas id="reels-viz-canvas" class="reels-viz-canvas" aria-hidden="true"></canvas>

      <div class="reels-hud-top">
        <button type="button" id="hud-home-btn" class="hud-pill" title="Cambiar usuario">
          <span>←</span>
          <span>@${esc(report.username)}</span>
        </button>

        <div class="hud-group">
          <button type="button" id="hud-sound-btn" class="hud-pill" title="Activar o silenciar soundtrack">
            <span>🔇</span>
            <span class="hud-pill-text">Audio</span>
          </button>
          <button type="button" id="hud-receipt-btn" class="hud-pill" title="Ver recibo de este capítulo">
            <span>🧾</span>
            <span class="hud-pill-text">Recibo</span>
          </button>
          <button type="button" id="hud-archive-btn" class="hud-pill" title="Anuario Completo">
            <span>Anuario</span>
          </button>
          <button type="button" id="hud-cards-btn" class="hud-pill" title="Estudio de Tarjetas PNG">
            <span>PNG</span>
          </button>
        </div>
      </div>

      <nav class="reels-rail" id="reels-rail" aria-label="Navegación rápida de Reels">
        ${Array.from({ length: TOTAL_REELS }, (_, i) => `<button type="button" class="rail-dot ${i === 0 ? 'active' : ''}" data-scroll-reel="${i}" aria-label="Ir a pantalla ${i + 1}"></button>`).join('')}
      </nav>

      <div class="reels-feed" id="reels-feed">
        ${Array.from({ length: TOTAL_REELS }, (_, i) => `<section class="reel-section" data-reel="${i}" id="reel-${i}"></section>`).join('')}
      </div>

      <div id="reels-receipt-slot"></div>
    </div>
  `;

  const feedEl = container.querySelector('#reels-feed');
  const railEl = container.querySelector('#reels-rail');
  const receiptSlotEl = container.querySelector('#reels-receipt-slot');
  const soundBtn = container.querySelector('#hud-sound-btn');

  const visualizer = new StoryVisualizer(container.querySelector('#reels-viz-canvas'));

  function scrollToReel(idx) {
    const target = container.querySelector(`#reel-${idx}`);
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function stopSprintTimer() {
    if (sprintTimer) {
      clearInterval(sprintTimer);
      sprintTimer = null;
    }
  }

  function startSprintRace() {
    stopSprintTimer();
    sprintPlaying = true;
    sprintTimer = setInterval(() => {
      if (activeReel !== 6) {
        stopSprintTimer();
        return;
      }
      if (sprintMonth < 11) {
        sprintMonth++;
        updateSprintDOM();
      } else {
        sprintPlaying = false;
        stopSprintTimer();
        updateSprintDOM();
      }
    }, 820);
  }

  function updateSprintDOM() {
    const sec = container.querySelector('#reel-6');
    if (!sec) return;
    const badge = sec.querySelector('#sprint-month-badge');
    const slider = sec.querySelector('#sprint-slider');
    const playBtn = sec.querySelector('#sprint-play-btn');
    const lanesWrap = sec.querySelector('#sprint-lanes');
    if (!lanesWrap) return;

    const top5 = report.topArtists.slice(0, 5);
    const ranked = top5
      .map((ar, origIdx) => ({ ar, origIdx, score: ar.cumulativeMonths?.[sprintMonth] || 0 }))
      .sort((a, b) => b.score - a.score);
    const maxScore = Math.max(1, ranked[0]?.score || 1);

    if (badge) badge.textContent = MONTHS_ES[sprintMonth];
    if (slider) slider.value = String(sprintMonth);
    if (playBtn) playBtn.textContent = sprintPlaying ? '❚❚ Pausar' : sprintMonth >= 11 ? '↻ Repetir' : '▶ Seguir';

    ranked.forEach((entry, rankIdx) => {
      const lane = lanesWrap.querySelector(`[data-sprint-idx="${entry.origIdx}"]`);
      if (!lane) return;
      lane.style.transform = `translateY(${rankIdx * 58}px)`;
      const rankEl = lane.querySelector('.sprint-rank');
      const fillEl = lane.querySelector('.sprint-bar-fill');
      const scoreEl = lane.querySelector('.sprint-score');
      if (rankEl) rankEl.textContent = `#${rankIdx + 1}`;
      if (fillEl) fillEl.style.width = `${Math.max(4, Math.round((entry.score / maxScore) * 100))}%`;
      if (scoreEl) scoreEl.textContent = entry.score.toLocaleString('es-ES');
    });
  }

  function updateCrateDOM() {
    const sec = container.querySelector('#reel-8');
    if (!sec) return;
    const albums = report.topAlbums.slice(0, 8);
    if (!albums.length) return;
    const sleeves = sec.querySelectorAll('.crate-sleeve');
    sleeves.forEach((el, idx) => {
      const offset = idx - crateIndex;
      if (offset < 0) {
        el.style.transform = `translateX(-150px) translateY(25px) rotate(-14deg) scale(0.84)`;
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        el.style.zIndex = '1';
      } else {
        const z = Math.max(1, 20 - offset);
        const tx = offset * 22;
        const ty = offset * -12;
        const scale = Math.max(0.76, 1 - offset * 0.06);
        const rot = offset * 2.5;
        el.style.transform = `translateX(${tx}px) translateY(${ty}px) rotate(${rot}deg) scale(${scale})`;
        el.style.opacity = offset > 4 ? '0' : String(Math.max(0.35, 1 - offset * 0.16));
        el.style.filter = offset === 0 ? 'none' : `brightness(${Math.max(0.45, 1 - offset * 0.15)})`;
        el.style.pointerEvents = offset <= 3 ? 'auto' : 'none';
        el.style.zIndex = String(z);
      }
    });

    const cur = albums[crateIndex];
    const titleEl = sec.querySelector('#crate-title');
    const artistEl = sec.querySelector('#crate-artist');
    const metaEl = sec.querySelector('#crate-meta');
    const rankEl = sec.querySelector('#crate-rank');
    if (cur && titleEl) {
      rankEl.textContent = `Disco #${cur.rank} de ${albums.length}`;
      titleEl.textContent = cur.album;
      artistEl.textContent = cur.artist;
      metaEl.textContent = `${cur.count.toLocaleString('es-ES')} scrobbles · ${cur.uniqueTracks} temas${cur.releaseYear ? ` · ${cur.releaseYear}` : ''}`;
    }
  }

  function renderSoundStatusVisual() {
    const st = report.soundStatus;
    const a1 = report.topArtists[0];
    const a2 = report.topArtists[1];
    const a3 = report.topArtists[2];

    if (st.type === 'triangle' && a1 && a2 && a3) {
      return `
        <div class="status-orbit-stage">
          <svg class="status-beam-svg" viewBox="0 0 300 260" aria-hidden="true">
            <line class="status-beam-line" x1="150" y1="50" x2="58" y2="205"/>
            <line class="status-beam-line" x1="58" y1="205" x2="242" y2="205"/>
            <line class="status-beam-line" x1="242" y1="205" x2="150" y2="50"/>
          </svg>
          <div class="status-orb orb-a" title="${esc(a1.artist)}">
            <img src="${esc(sleeveSrc(a1.artwork, a1.artist, '#1'))}" data-fb-title="${esc(a1.artist)}" alt="${esc(a1.artist)}"/>
          </div>
          <div class="status-orb orb-b" title="${esc(a2.artist)}">
            <img src="${esc(sleeveSrc(a2.artwork, a2.artist, '#2'))}" data-fb-title="${esc(a2.artist)}" alt="${esc(a2.artist)}"/>
          </div>
          <div class="status-orb orb-c" title="${esc(a3.artist)}">
            <img src="${esc(sleeveSrc(a3.artwork, a3.artist, '#3'))}" data-fb-title="${esc(a3.artist)}" alt="${esc(a3.artist)}"/>
          </div>
        </div>
      `;
    }

    return `
      <div class="status-orbit-stage">
        <div class="status-ring-spin" aria-hidden="true"></div>
        <div class="status-ring-spin r2" aria-hidden="true"></div>
        <div class="status-orb orb-center">
          <img src="${esc(sleeveSrc(a1?.artwork, a1?.artist || 'LFM', '#1'))}" data-fb-title="${esc(a1?.artist || 'LFM')}" alt="${esc(a1?.artist || '')}"/>
        </div>
      </div>
    `;
  }

  function renderReel(idx) {
    const sec = container.querySelector(`#reel-${idx}`);
    if (!sec) return;

    const t = report.totals;
    const topTrack = report.topTracks[0];
    const topArtist = report.topArtists[0];
    const topAlbum = report.topAlbums[0];
    const fs = report.firstScrobble;
    const playerState = audioPlayer.getState();

    const stages = [
      'stage-obsidian', // 0 Intro
      'stage-lime',     // 1 Pulse
      'stage-paper',    // 2 Listening Age
      'stage-cobalt',   // 3 Genres
      'stage-vermilion',// 4 Quiz
      'stage-album',    // 5 #1 Track + Journey
      'stage-obsidian', // 6 Top Artist Sprint
      'stage-obsidian', // 7 Booster Pack -> 3D Holo Cards
      'stage-emerald',  // 8 3D Record Crate
      'stage-amber',    // 9 12 Monthly Eras
      'stage-crimson',  // 10 Sound Status (dedicated!)
      'stage-obsidian reel-place', // 11 Listening Place (dedicated full-bleed photo!)
      'stage-obsidian', // 12 24h Clock & Records
      'stage-paper',    // 13 Archetype & Year as a Book
      'stage-obsidian', // 14 Finale
    ];

    const wasInView = sec.classList.contains('in-view');
    sec.className = `reel-section ${stages[idx]} ${wasInView ? 'in-view' : ''}`;
    if (idx === 5) {
      sec.style.setProperty('--mood-color', report.palette.track?.css || '#E03A24');
    }

    switch (idx) {
      /* REEL 0: INTRO TRACK & OPENING */
      case 0:
        sec.innerHTML = `
          <div class="reel-inner">
            <span class="reel-kicker reel-anim">Tu año en scrobbles · @${esc(report.username)}</span>
            <div class="intro-year reel-anim tabular">${esc(yearLabel)}</div>
            <h1 class="reel-headline reel-anim">Todo lo que sonó en tu <em>biblioteca</em>.</h1>

            <div class="intro-track-card reel-anim">
              <img class="intro-track-art" src="${esc(sleeveSrc(fs.artwork, fs.track, fs.artist))}"
                data-fb-title="${esc(fs.track)}" data-fb-sub="${esc(fs.artist)}" alt="${esc(fs.track)}"/>
              <div style="min-width:0; flex:1;">
                <div style="font-size:0.74rem; color:var(--stage-muted);">Así empezó tu año · ${esc(formatFullDateES(fs.ts))}</div>
                <div style="font-size:1.05rem; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(fs.track)}</div>
                <div style="font-size:0.86rem; color:var(--stage-muted);">${esc(fs.artist)}</div>
              </div>
              ${
                fs.previewUrl
                  ? `<button type="button" class="mini-play-btn ${playerState.isPlaying && playerState.current?.url === fs.previewUrl ? 'playing' : ''}"
                      data-preview-url="${esc(fs.previewUrl)}" data-preview-track="${esc(fs.track)}" data-preview-artist="${esc(fs.artist)}">
                      ${playerState.isPlaying && playerState.current?.url === fs.previewUrl ? '❚❚' : '▶'}
                    </button>`
                  : ''
              }
            </div>

            <div class="reel-anim" style="display:flex; flex-wrap:wrap; gap:10px;">
              <button type="button" id="intro-start-sound-btn" class="stage-cta-btn">🔊 Empezar con música</button>
              <button type="button" id="intro-start-silent-btn" class="stage-ghost-btn">Seguir en silencio</button>
            </div>
          </div>
          <div class="swipe-cue" aria-hidden="true"><span>Desliza hacia arriba</span><span>↓</span></div>
        `;
        break;

      /* REEL 1: VOLUME & PULSE */
      case 1:
        sec.innerHTML = `
          <div class="reel-inner">
            <span class="reel-kicker reel-anim">El pulso de tu ${esc(yearLabel)}</span>
            <div class="reel-anim">
              <div class="mega-stat-value" data-count-to="${t.estimatedMinutes}">${t.estimatedMinutes.toLocaleString('es-ES')}</div>
              <div style="font-size:1rem; font-weight:600; margin-top:6px;">minutos escuchados · ${t.scrobbles.toLocaleString('es-ES')} scrobbles</div>
            </div>
            <p class="reel-copy reel-anim">${getFlightEquivalent(t.estimatedHours)}</p>
            <div class="metrics-grid-2x2 reel-anim">
              <div class="metric-tile">
                <span class="metric-tile-val" data-count-to="${t.uniqueArtists}">${t.uniqueArtists.toLocaleString('es-ES')}</span>
                <span class="metric-tile-lbl">Artistas distintos</span>
              </div>
              <div class="metric-tile">
                <span class="metric-tile-val" data-count-to="${t.uniqueAlbums}">${t.uniqueAlbums.toLocaleString('es-ES')}</span>
                <span class="metric-tile-lbl">Álbumes distintos</span>
              </div>
              <div class="metric-tile">
                <span class="metric-tile-val" data-count-to="${t.uniqueTracks}">${t.uniqueTracks.toLocaleString('es-ES')}</span>
                <span class="metric-tile-lbl">Canciones únicas</span>
              </div>
              <div class="metric-tile">
                <span class="metric-tile-val" data-count-to="${t.avgPerActiveDay}" data-decimals="1">${t.avgPerActiveDay}</span>
                <span class="metric-tile-lbl">Temas por día activo</span>
              </div>
            </div>
          </div>
        `;
        break;

      /* REEL 2: PLAYFUL TACTILE LISTENING AGE (HUGE NUMBER, NO BAR CHART!) */
      case 2: {
        const la = report.listeningAge;
        const diff = Math.abs(ageGuess - la.age);
        const dialDeg = ((ageGuess - 16) / 52) * 300 - 150;
        sec.innerHTML = `
          <div class="reel-inner age-center">
            ${
              !ageRevealed
                ? `
              <span class="reel-kicker reel-anim">Antes de ver el resultado…</span>
              <h2 class="reel-headline reel-anim" style="font-size:clamp(2.1rem,6.5vw,3.4rem);">¿Qué edad tienen <em>tus oídos</em>?</h2>

              <div class="age-dial-stage reel-anim" id="age-dial-stage">
                <div class="age-dial-ring" id="age-dial-ring" style="transform: rotate(${dialDeg}deg);">
                  <div class="age-dial-knob"></div>
                </div>
                <div style="text-align:center;">
                  <div id="age-giant-display" class="age-giant-num">${ageGuess}</div>
                  <div style="font-size:0.84rem; color:var(--stage-muted); margin-top:4px;">gira el dial o ajusta</div>
                </div>
              </div>

              <div class="age-stepper-row reel-anim">
                <button type="button" class="age-step-btn" data-age-delta="-5">-5</button>
                <button type="button" class="age-step-btn" data-age-delta="-1">-1</button>
                <button type="button" id="reveal-age-btn" class="stage-cta-btn">Descubrirlo</button>
                <button type="button" class="age-step-btn" data-age-delta="1">+1</button>
                <button type="button" class="age-step-btn" data-age-delta="5">+5</button>
              </div>
            `
                : `
              <span class="reel-kicker reel-anim">
                ${diff <= 4 ? `¡Le pegaste! Dijiste ${ageGuess} y tu edad musical es…` : `Dijiste ${ageGuess}, pero tus oídos tienen…`}
              </span>
              <div id="age-reveal-num" class="age-giant-num reveal-pop">${la.age}</div>
              <div class="reel-anim" style="font-family:var(--font-serif); font-size:1.8rem; line-height:1.05;">años musicales</div>
              <p class="reel-copy reel-anim" style="margin:0 auto;">${esc(la.verdict)}</p>

              ${
                la.oldest && la.newest
                  ? `
                <div class="age-gems-row reel-anim">
                  <div class="age-gem-sticker" style="--tilt: -2.2deg;">
                    <img class="age-gem-art" src="${esc(sleeveSrc(la.oldest.artwork, la.oldest.title, String(la.oldest.year)))}"
                      data-fb-title="${esc(la.oldest.title)}" alt=""/>
                    <div style="min-width:0;">
                      <div class="age-gem-year">Viaje al ${la.oldest.year}</div>
                      <div style="font-size:0.82rem; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(la.oldest.title)}</div>
                      <div style="font-size:0.72rem; color:#5a554c; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(la.oldest.artist)}</div>
                    </div>
                  </div>
                  <div class="age-gem-sticker" style="--tilt: 2.2deg;">
                    <img class="age-gem-art" src="${esc(sleeveSrc(la.newest.artwork, la.newest.title, String(la.newest.year)))}"
                      data-fb-title="${esc(la.newest.title)}" alt=""/>
                    <div style="min-width:0;">
                      <div class="age-gem-year">Fresco del ${la.newest.year}</div>
                      <div style="font-size:0.82rem; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(la.newest.title)}</div>
                      <div style="font-size:0.72rem; color:#5a554c; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(la.newest.artist)}</div>
                    </div>
                  </div>
                </div>
              `
                  : ''
              }
            `
            }
          </div>
        `;
        break;
      }

      /* REEL 3: INTERACTIVE TAP-TO-HEAR TOP 5 GENRES */
      case 3: {
        const genres = report.topGenres.length
          ? report.topGenres
          : [{ rank: 1, genre: 'Descubriendo tus géneros…', share: 100, samples: [], sample: null }];
        const widths = [100, 92, 84, 76, 68];
        sec.innerHTML = `
          <div class="reel-inner">
            <span class="reel-kicker reel-anim">El mapa de tu gusto</span>
            <h2 class="reel-headline reel-anim">Toca un género para <em>escuchar cómo sonaste</em>.</h2>
            <div class="genre-stack reel-anim">
              ${genres
                .map((g, i) => {
                  const chosen = pickSmartTrack(g.samples || (g.sample ? [g.sample] : []), { requirePreview: true }) || g.sample;
                  const url = chosen?.previewUrl || '';
                  const isPlaying = url && playerState.isPlaying && playerState.current?.url === url;
                  return `
                    <button type="button" class="genre-pill-bar ${isPlaying ? 'playing' : ''}"
                      style="--bar-w:${widths[i] || 68}%;"
                      data-genre-idx="${i}"
                      ${url ? `data-preview-url="${esc(url)}" data-preview-track="${esc(chosen.track)}" data-preview-artist="${esc(chosen.artist)}"` : ''}>
                      <div style="display:flex; align-items:baseline; gap:12px;">
                        <span class="mono" style="font-size:0.78rem; color:var(--stage-accent); font-weight:700;">#${g.rank}</span>
                        <span class="genre-pill-title">${esc(g.genre)}</span>
                      </div>
                      <span class="mono" style="font-size:0.76rem; color:var(--stage-muted);">
                        ${url ? (isPlaying ? '❚❚' : '▶') : ''} ${g.share}%
                      </span>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `;
        break;
      }

      /* REEL 4: TOP SONG QUIZ */
      case 4: {
        const winner = topTrack;
        const guessedCorrect = quizChoice !== null && shuffledQuiz[quizChoice]?.track === winner.track;
        sec.innerHTML = `
          <div class="reel-inner">
            <span class="reel-kicker reel-anim">Hora de probar tu memoria</span>
            <h2 class="reel-headline reel-anim">
              ${
                quizChoice === null
                  ? '¿Cuál fue tu <em>canción #1</em> del año?'
                  : guessedCorrect
                  ? '¡Acertaste! Esa fue tu <em>obsesión absoluta</em>.'
                  : `¡Casi! La corona fue para <em>${esc(winner.track)}</em>.`
              }
            </h2>
            <div class="quiz-grid reel-anim">
              ${shuffledQuiz
                .map((tr, i) => {
                  const isWinner = tr.track === winner.track && tr.artist === winner.artist;
                  let cls = 'quiz-option';
                  if (quizChoice !== null) cls += isWinner ? ' correct' : ' wrong';
                  return `
                    <button type="button" class="${cls}" data-quiz-idx="${i}" ${quizChoice !== null ? 'disabled' : ''}>
                      <img class="quiz-thumb" src="${esc(sleeveSrc(tr.artwork, tr.track, tr.artist))}"
                        data-fb-title="${esc(tr.track)}" data-fb-sub="${esc(tr.artist)}" alt="${esc(tr.track)}"/>
                      <div style="min-width:0; flex:1;">
                        <div style="font-size:1rem; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(tr.track)}</div>
                        <div style="font-size:0.84rem; color:var(--stage-muted);">${esc(tr.artist)}</div>
                      </div>
                      ${
                        quizChoice !== null
                          ? `<span class="mono" style="font-size:0.8rem; font-weight:700; color:${isWinner ? '#C8F542' : 'var(--stage-muted)'};">${tr.count}×</span>`
                          : ''
                      }
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `;
        break;
      }

      /* REEL 5: #1 TRACK + TOP 3 SONG JOURNEY */
      case 5: {
        const top3 = report.topTracks.slice(0, 3);
        const journey = buildTopSongJourneySVG(top3);
        sec.innerHTML = `
          <div class="reel-inner">
            <span class="reel-kicker reel-anim">Tu himno del ${esc(yearLabel)}</span>
            <div class="track-hero-row reel-anim">
              <div class="vinyl-sleeve-mini">
                <div class="vinyl-disc-peek" aria-hidden="true"></div>
                <img class="sleeve-art" src="${esc(sleeveSrc(topTrack.artwork, topTrack.track, topTrack.artist))}"
                  data-fb-title="${esc(topTrack.track)}" data-fb-sub="${esc(topTrack.artist)}" alt="${esc(topTrack.track)}"/>
              </div>
              <div style="min-width:0; display:flex; flex-direction:column; gap:8px;">
                <h2 class="reel-headline" style="font-size:clamp(2rem,6vw,3.3rem);">${esc(topTrack.track)}</h2>
                <div style="font-size:1rem; color:var(--stage-muted);">${esc(topTrack.artist)}</div>
                <div style="font-size:0.9rem; font-weight:600;">${topTrack.count} veces · Sonó en ${topTrack.monthsActive} meses</div>
                ${
                  topTrack.previewUrl
                    ? `<button type="button" class="stage-cta-btn" style="align-self:flex-start; padding:9px 16px; font-size:0.82rem;"
                        data-preview-url="${esc(topTrack.previewUrl)}" data-preview-track="${esc(topTrack.track)}" data-preview-artist="${esc(topTrack.artist)}">
                        ${playerState.isPlaying && playerState.current?.url === topTrack.previewUrl ? '❚❚ Pausar' : '▶ Escuchar 30s'}
                      </button>`
                    : ''
                }
              </div>
            </div>

            <div class="journey-card reel-anim">
              <div style="font-size:0.8rem; color:var(--stage-muted); font-weight:600;">Así se disputaron el podio tus 3 favoritas</div>
              <div class="journey-legend">
                ${top3
                  .map(
                    (tr, i) => `
                  <span style="display:inline-flex; align-items:center;">
                    <span class="journey-dot" style="background:${journey.colors[i]};"></span>
                    <strong>${esc(tr.track)}</strong> (${tr.count})
                  </span>
                `
                  )
                  .join('')}
              </div>
              ${journey.svg}
            </div>
          </div>
        `;
        break;
      }

      /* REEL 6: TOP ARTIST SPRINT (LIVE BAR-CHART RACE!) */
      case 6: {
        const top5 = report.topArtists.slice(0, 5);
        sec.innerHTML = `
          <div class="reel-inner wide">
            <span class="reel-kicker reel-anim">La carrera de tus artistas</span>
            <h2 class="reel-headline reel-anim">Mira cómo se adelantaron <em>mes a mes</em>.</h2>
            <div class="sprint-panel reel-anim">
              <div class="sprint-header">
                <div id="sprint-month-badge" class="sprint-month-badge">${MONTHS_ES[sprintMonth]}</div>
                <button type="button" id="sprint-play-btn" class="stage-cta-btn" style="padding:8px 16px; font-size:0.8rem;">▶ Correr</button>
              </div>
              <div id="sprint-lanes" class="sprint-lanes">
                ${top5
                  .map(
                    (ar, i) => `
                  <div class="sprint-lane" data-sprint-idx="${i}" style="transform: translateY(${i * 58}px);">
                    <span class="sprint-rank">#${i + 1}</span>
                    <img class="sprint-avatar" src="${esc(sleeveSrc(ar.artwork, ar.artist, '#' + ar.rank))}"
                      data-fb-title="${esc(ar.artist)}" alt="${esc(ar.artist)}"/>
                    <span class="sprint-name" title="${esc(ar.artist)}">${esc(ar.artist)}</span>
                    <div class="sprint-bar-track">
                      <div class="sprint-bar-fill" style="width:12%; background:${SPRINT_COLORS[i]};"></div>
                    </div>
                    <span class="sprint-score">0</span>
                  </div>
                `
                  )
                  .join('')}
              </div>
              <div class="sprint-scrubber">
                <span class="mono" style="font-size:0.7rem; color:var(--stage-muted);">ENE</span>
                <input id="sprint-slider" type="range" min="0" max="11" value="${sprintMonth}" aria-label="Mes de la carrera"/>
                <span class="mono" style="font-size:0.7rem; color:var(--stage-muted);">DIC</span>
              </div>
            </div>
          </div>
        `;
        break;
      }

      /* REEL 7: BOOSTER PACK RIP-TO-OPEN -> 1-BY-1 3D HOLOGRAPHIC TRADING CARDS (#5 -> #1) */
      case 7: {
        const top5 = report.topArtists.slice(0, availableCardCount);
        const curArtist = top5[activeCardRankIdx] || top5[0];
        const tier = HOLO_TIERS[activeCardRankIdx % HOLO_TIERS.length];

        sec.innerHTML = `
          <div class="reel-inner" style="align-items:center; text-align:center;">
            ${
              !packOpened
                ? `
              <span class="reel-kicker reel-anim">Tus 5 cartas coleccionables del ${esc(yearLabel)}</span>
              <h2 class="reel-headline reel-anim" style="font-size:clamp(2rem,6vw,3.2rem);">Rasga el sobre para <em>revelarlas</em>.</h2>

              <div class="pack-stage reel-anim">
                <div class="foil-pack" id="foil-pack">
                  <div class="pack-tear-top" id="pack-tear-top" style="--rip: 0%;">
                    <div class="pack-rip-fill" id="pack-rip-fill"></div>
                    <span class="pack-rip-label">✂ DESLIZA PARA RASGAR →</span>
                  </div>
                  <div class="pack-body">
                    <span class="mono" style="font-size:0.72rem; letter-spacing:0.12em; color:#e5a93c;">EDICIÓN ${esc(yearLabel).toUpperCase()}</span>
                    <div class="pack-emblem">Top 5</div>
                    <div style="text-align:center;">
                      <div style="font-family:var(--font-serif); font-size:1.7rem; line-height:1;">Cartas de Artista</div>
                      <div style="font-size:0.78rem; color:#b0a99d; margin-top:4px;">5 cartas holográficas · @${esc(report.username)}</div>
                    </div>
                    <div class="pack-crimp-bottom"></div>
                  </div>
                </div>
                <button type="button" id="pack-tap-open-btn" class="stage-ghost-btn" style="font-size:0.78rem; padding:8px 16px;">
                  O toca aquí para abrir el sobre
                </button>
              </div>
            `
                : `
              <div class="single-card-stage">
                <span class="reel-kicker">
                  ${activeCardRankIdx === 0 ? '¡Tu Artista #1 del año!' : `Revelando Top ${activeCardRankIdx + 1} · Toca la carta para voltearla`}
                </span>

                <div class="holo-single-wrap" key="card-${activeCardRankIdx}">
                  <div class="holo-card ${cardFlipped ? 'flipped' : ''}" id="active-holo-card" style="--tier-color:${tier.color};">
                    <div class="holo-face holo-front">
                      <div class="holo-texture"></div>
                      <div class="holo-glare"></div>
                      <span class="holo-tier-pill">${tier.label}</span>
                      <span class="holo-flip-hint">↻ Girar 3D</span>
                      <img class="holo-front-art" src="${esc(sleeveSrc(curArtist.artwork, curArtist.artist, tier.label))}"
                        data-fb-title="${esc(curArtist.artist)}" data-fb-sub="${tier.label}" alt="${esc(curArtist.artist)}"/>
                      <div class="holo-front-body">
                        <div>
                          <div class="holo-artist-name">${esc(curArtist.artist)}</div>
                          <div style="font-size:0.82rem; color:${tier.color}; font-weight:600; margin-top:4px;">
                            ${curArtist.share.toFixed(1)}% de tu año${curArtist.genre ? ` · ${esc(curArtist.genre)}` : ''}
                          </div>
                        </div>
                        <div class="holo-stats-mini">
                          <span>${curArtist.count.toLocaleString('es-ES')} scr</span>
                          <span>${curArtist.estimatedHours}h</span>
                          <span>${curArtist.uniqueTracks} temas</span>
                        </div>
                      </div>
                    </div>

                    <div class="holo-face holo-back">
                      <div class="holo-texture"></div>
                      <div style="display:flex; flex-direction:column; gap:10px; position:relative; z-index:4;">
                        <span class="mono" style="font-size:0.74rem; color:${tier.color}; font-weight:700;">${tier.label}</span>
                        <div style="font-family:var(--font-serif); font-size:2.1rem; line-height:1;">${esc(curArtist.artist)}</div>
                        <div style="display:flex; flex-direction:column; gap:7px; font-size:0.86rem; color:#c8c0b4; margin-top:6px;">
                          <div>Scrobbles: <strong style="color:#f4f0e8;">${curArtist.count.toLocaleString('es-ES')}</strong> (${curArtist.estimatedHours} horas)</div>
                          <div>Mes pico: <strong style="color:#f4f0e8;">${esc(curArtist.peakMonth)}</strong></div>
                          <div>Racha con este artista: <strong style="color:#f4f0e8;">${curArtist.longestStreakDays} días</strong></div>
                          <div>Sus canciones más sonadas:</div>
                          <div style="font-size:0.8rem; color:#f4f0e8;">
                            ${(curArtist.topTracks || []).slice(0, 3).map((x) => `• ${esc(x.track)} (${x.count})`).join('<br/>')}
                          </div>
                        </div>
                      </div>

                      <div style="display:flex; gap:8px; position:relative; z-index:4;">
                        <button type="button" id="holo-play-smart-btn" class="stage-ghost-btn" style="flex:1; padding:9px 10px; font-size:0.76rem;">
                          ▶ Sonar tema
                        </button>
                        <button type="button" id="holo-download-btn" class="stage-cta-btn" style="flex:1; padding:9px 10px; font-size:0.76rem; background:${tier.color}; color:#0e0e0d;">
                          ↓ PNG
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:center; gap:10px;">
                  ${
                    activeCardRankIdx > 0
                      ? `<button type="button" id="next-card-reveal-btn" class="stage-cta-btn">Sacar carta #${activeCardRankIdx} →</button>`
                      : `<button type="button" id="next-card-reveal-btn" class="stage-ghost-btn">Ver desde #${availableCardCount} otra vez</button>`
                  }
                </div>

                <div class="card-nav-dots">
                  ${Array.from({ length: availableCardCount }, (_, idxRev) => {
                    const rankIdx = availableCardCount - 1 - idxRev; // 4,3,2,1,0
                    return `<button type="button" class="card-nav-chip ${rankIdx === activeCardRankIdx ? 'active' : ''}" data-pick-card="${rankIdx}">#${rankIdx + 1}</button>`;
                  }).join('')}
                </div>
              </div>
            `
            }
          </div>
        `;
        break;
      }

      /* REEL 8: 3D DIGITAL RECORD CRATE (TOP 8 ALBUMS — FIXED COVERS!) */
      case 8: {
        const albums = report.topAlbums.slice(0, 8);
        const cur = albums[crateIndex] || albums[0];
        const session = report.bestAlbumSession;
        sec.innerHTML = `
          <div class="reel-inner" style="align-items:center; text-align:center;">
            <span class="reel-kicker reel-anim">Tus discos de principio a fin</span>
            <div class="crate-stage reel-anim" id="crate-stage">
              ${
                albums.length
                  ? albums
                      .map(
                        (al, i) => `
                    <div class="crate-sleeve" data-crate-idx="${i}">
                      <img src="${esc(sleeveSrc(al.artwork, al.album, al.artist))}"
                        data-fb-title="${esc(al.album)}" data-fb-sub="${esc(al.artist)}" alt="${esc(al.album)}"/>
                    </div>
                  `
                      )
                      .join('')
                  : `<p class="reel-copy">Sin etiquetas de álbum en este archivo.</p>`
              }
            </div>
            ${
              cur
                ? `
              <div class="reel-anim" style="display:flex; flex-direction:column; align-items:center; gap:6px;">
                <span id="crate-rank" class="mono" style="font-size:0.76rem; color:var(--stage-accent); font-weight:700;">Disco #${cur.rank} de ${albums.length}</span>
                <h2 id="crate-title" class="reel-headline" style="font-size:clamp(2rem,6vw,3.1rem);">${esc(cur.album)}</h2>
                <div id="crate-artist" style="font-size:1.05rem; color:var(--stage-muted);">${esc(cur.artist)}</div>
                <div id="crate-meta" style="font-size:0.86rem; color:var(--stage-ink);">
                  ${cur.count.toLocaleString('es-ES')} scrobbles · ${cur.uniqueTracks} temas${cur.releaseYear ? ` · ${cur.releaseYear}` : ''}
                </div>
                <div style="display:flex; gap:10px; margin-top:8px;">
                  <button type="button" id="crate-prev-btn" class="stage-ghost-btn">← Anterior</button>
                  <button type="button" id="crate-next-btn" class="stage-cta-btn">Pasar vinilo →</button>
                </div>
              </div>
            `
                : ''
            }
            <div class="reel-anim" style="font-size:0.82rem; color:var(--stage-muted); max-width:44ch;">
              <strong style="color:var(--stage-accent);">${t.albumPuristSessions} sesiones de álbum completo</strong>${session ? ` · Récord: ${session.tracksInRow} temas seguidos de ${esc(session.album)}.` : '.'}
            </div>
          </div>
        `;
        break;
      }

      /* REEL 9: 12 MONTHLY ERAS */
      case 9: {
        const maxM = Math.max(...report.months.map((m) => m.count), 1);
        const sel = report.months[selectedMonthIdx] || report.months[0];
        sec.innerHTML = `
          <div class="reel-inner">
            <span class="reel-kicker reel-anim">Tus 12 eras del ${esc(yearLabel)}</span>
            <h2 class="reel-headline reel-anim">Cada mes tuvo su <em>propia atmósfera</em>.</h2>
            <div class="eras-bars reel-anim" role="tablist">
              ${report.months
                .map((m) => {
                  const pct = m.count > 0 ? Math.max(8, Math.round((m.count / maxM) * 100)) : 2;
                  const cls = `era-col ${m.isPeak ? 'peak' : ''} ${m.index === selectedMonthIdx ? 'selected' : ''}`;
                  return `
                    <button type="button" class="${cls}" data-month-idx="${m.index}">
                      <span class="era-bar-stick" style="height:${pct}%"></span>
                      <span class="era-bar-label">${m.short}</span>
                    </button>
                  `;
                })
                .join('')}
            </div>
            <div class="era-detail-card reel-anim">
              ${
                sel && sel.count > 0
                  ? `
                <img class="era-detail-art" src="${esc(sleeveSrc(sel.artwork, sel.topArtist?.artist || sel.name, sel.name))}"
                  data-fb-title="${esc(sel.topArtist?.artist || sel.name)}" alt="${esc(sel.name)}"/>
                <div style="min-width:0; flex:1;">
                  <div style="font-size:0.78rem; color:var(--stage-accent); font-weight:700;">${esc(sel.name)}${sel.isPeak ? ' · Mes pico' : ''} · ${sel.count.toLocaleString('es-ES')} scrobbles</div>
                  <div style="font-family:var(--font-serif); font-size:1.75rem; line-height:1.05;">Era ${esc(sel.topArtist?.artist || 'Variada')}</div>
                  <div style="font-size:0.82rem; color:var(--stage-muted); margin-top:2px;">
                    ${sel.topTrack ? `${esc(sel.topTrack.track)} (${sel.topTrack.count}×)` : ''}
                  </div>
                </div>
                ${
                  sel.previewUrl
                    ? `<button type="button" class="mini-play-btn ${playerState.isPlaying && playerState.current?.url === sel.previewUrl ? 'playing' : ''}"
                        data-preview-url="${esc(sel.previewUrl)}" data-preview-track="${esc(sel.previewTrack || sel.topTrack?.track || sel.name)}" data-preview-artist="${esc(sel.topArtist?.artist || '')}">
                        ${playerState.isPlaying && playerState.current?.url === sel.previewUrl ? '❚❚' : '▶'}
                      </button>`
                    : ''
                }
              `
                  : `<div><strong>${esc(sel?.name || '')}</strong> · Mes en silencio.</div>`
              }
            </div>
          </div>
        `;
        break;
      }

      /* REEL 10: DEDICATED ANIMATED SOUND STATUS REEL */
      case 10:
        sec.innerHTML = `
          <div class="reel-inner" style="align-items:center; text-align:center;">
            <span class="reel-kicker reel-anim">${esc(report.soundStatus.kicker)}</span>
            <div class="reel-anim">${renderSoundStatusVisual()}</div>
            <h2 class="reel-headline reel-anim">${esc(report.soundStatus.status)}</h2>
            <p class="reel-copy reel-anim" style="margin:0 auto;">${esc(report.soundStatus.desc)}</p>
          </div>
        `;
        break;

      /* REEL 11: DEDICATED FULL-BLEED PHOTOGRAPH LISTENING PLACE REEL */
      case 11:
        sec.innerHTML = `
          <img class="place-photo-bg" src="${esc(report.listeningPlace.photo)}" alt="${esc(report.listeningPlace.name)}"/>
          <div class="place-vignette" aria-hidden="true"></div>
          <div class="place-content">
            <span class="place-pin-badge reel-anim">📍 Tu lugar sonoro</span>
            <h2 class="reel-headline reel-anim" style="color:#faf6ef;">${esc(report.listeningPlace.name)}</h2>
            <p class="reel-anim" style="font-size:1rem; color:#f4f0e8; font-style:italic; line-height:1.45;">“${esc(report.listeningPlace.vibe)}”</p>
            <p class="reel-anim" style="font-size:0.9rem; color:#d4cec3; line-height:1.5;">${esc(report.listeningPlace.why)}</p>
          </div>
        `;
        break;

      /* REEL 12: 24H CLOCK & RECORDS */
      case 12:
        sec.innerHTML = `
          <div class="reel-inner">
            <span class="reel-kicker reel-anim">Tu reloj biológico musical</span>
            <h2 class="reel-headline reel-anim">${esc(report.chronotype.label)}</h2>
            <div class="clock-compact-grid reel-anim">
              <div style="width:min(225px, 60vw);">${buildRadialClockSVG(report.hours, report.peakHour)}</div>
              <div class="metrics-grid-2x2">
                <div class="metric-tile">
                  <span class="metric-tile-val" style="color:var(--stage-accent);">${report.longestStreak.days}d</span>
                  <span class="metric-tile-lbl">Racha más larga</span>
                </div>
                <div class="metric-tile">
                  <span class="metric-tile-val">${report.peakDay?.count || 0}</span>
                  <span class="metric-tile-lbl">Pico el ${esc(formatDateES(report.peakDay?.date))}</span>
                </div>
                <div class="metric-tile">
                  <span class="metric-tile-val" style="color:#E5A93C;">E=${t.eddington}</span>
                  <span class="metric-tile-lbl">Eddington</span>
                </div>
                <div class="metric-tile">
                  <span class="metric-tile-val">${report.bestLoop ? `${report.bestLoop.count}×` : '—'}</span>
                  <span class="metric-tile-lbl">Mayor bucle</span>
                </div>
              </div>
            </div>
          </div>
        `;
        break;

      /* REEL 13: ARCHETYPE & 3D YEAR AS A BOOK */
      case 13:
        sec.innerHTML = `
          <div class="reel-inner" style="align-items:center; text-align:center;">
            <span class="reel-kicker reel-anim">Tu personalidad sonora</span>
            <h2 class="reel-headline reel-anim">${esc(report.archetype.title)}</h2>
            <p class="reel-copy reel-anim" style="margin:0 auto;">${esc(report.archetype.story)}</p>
            <div class="archetype-duo reel-anim">
              ${buildArchetypeRadarSVG(report.archetype.axes)}
              <div class="book-3d" style="text-align:left;">
                <span class="mono" style="font-size:0.56rem; color:#e5a93c;">${esc(report.yearAsBook.edition)}</span>
                <div>
                  <div style="font-family:var(--font-serif); font-size:1.35rem; line-height:1.05;">${esc(report.yearAsBook.title)}</div>
                  <div style="font-size:0.68rem; color:#b5ae9f; margin-top:6px; line-height:1.35;">${esc(report.yearAsBook.subtitle)}</div>
                </div>
                <div class="mono" style="font-size:0.62rem; padding-top:8px; border-top:1px solid rgba(244,240,232,0.16);">${esc(report.yearAsBook.author).toUpperCase()}</div>
              </div>
            </div>
          </div>
        `;
        break;

      /* REEL 14: GRAND FINALE */
      case 14:
      default:
        sec.innerHTML = `
          <div class="reel-inner" style="align-items:center; text-align:center;">
            <span class="reel-kicker reel-anim">Todo tu ${esc(yearLabel)} en un solo lugar</span>
            <h2 class="reel-headline reel-anim">Listo para <em>presumir</em> tu Rewind.</h2>
            <div class="intro-track-card reel-anim" style="width:100%; max-width:460px; text-align:left;">
              <img class="intro-track-art" src="${esc(sleeveSrc(topAlbum?.artwork || topArtist?.artwork, topArtist?.artist, yearLabel))}"
                data-fb-title="${esc(topArtist?.artist || 'LFM')}" alt=""/>
              <div style="min-width:0; flex:1;">
                <div style="font-size:0.75rem; color:var(--stage-accent); font-weight:700;">${esc(report.soundStatus.status)} · Edad musical ${report.listeningAge.age}</div>
                <div style="font-family:var(--font-serif); font-size:1.7rem; line-height:1.05;">${esc(topArtist?.artist || '')}</div>
                <div style="font-size:0.8rem; color:var(--stage-muted);">${t.scrobbles.toLocaleString('es-ES')} scrobbles · ${t.estimatedHours}h · E=${t.eddington}</div>
              </div>
            </div>
            <div class="reel-anim" style="display:flex; flex-wrap:wrap; justify-content:center; gap:10px;">
              <button type="button" id="finale-open-cards" class="stage-cta-btn">Descargar Tarjetas PNG →</button>
              <button type="button" id="finale-open-archive" class="stage-ghost-btn">Explorar Anuario 365 Días</button>
              <button type="button" id="finale-confetti-btn" class="stage-ghost-btn">🎉</button>
            </div>
          </div>
        `;
        break;
    }

    attachImageFallbacks(sec);
    bindReelInteractions(idx, sec);
  }

  function bindReelInteractions(idx, sec) {
    // Reel 0: Start buttons
    if (idx === 0) {
      sec.querySelector('#intro-start-sound-btn')?.addEventListener('click', () => {
        audioPlayer.setSoundtrackEnabled(true);
        const cue = getReelAudioCue(0) || getReelAudioCue(5);
        if (cue) audioPlayer.play(cue);
        syncSoundHud();
        scrollToReel(1);
      });
      sec.querySelector('#intro-start-silent-btn')?.addEventListener('click', () => scrollToReel(1));
    }

    // Reel 2: Tactile Rotary Dial + Slot-Machine Reveal for Listening Age
    if (idx === 2) {
      const dialStage = sec.querySelector('#age-dial-stage');
      const dialRing = sec.querySelector('#age-dial-ring');
      const numDisplay = sec.querySelector('#age-giant-display');

      const setGuess = (val) => {
        ageGuess = Math.max(16, Math.min(68, Math.round(val)));
        const deg = ((ageGuess - 16) / 52) * 300 - 150;
        if (dialRing) dialRing.style.transform = `rotate(${deg}deg)`;
        if (numDisplay) numDisplay.textContent = String(ageGuess);
      };

      if (dialStage) {
        let dragging = false;
        const updateFromPointer = (clientX, clientY) => {
          const rect = dialStage.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          let angleDeg = (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI + 90;
          if (angleDeg > 180) angleDeg -= 360;
          const clamped = Math.max(-150, Math.min(150, angleDeg));
          const ratio = (clamped + 150) / 300;
          setGuess(16 + ratio * 52);
        };
        dialStage.addEventListener('pointerdown', (e) => {
          dragging = true;
          dialStage.setPointerCapture(e.pointerId);
          updateFromPointer(e.clientX, e.clientY);
        });
        dialStage.addEventListener('pointermove', (e) => {
          if (!dragging) return;
          updateFromPointer(e.clientX, e.clientY);
        });
        dialStage.addEventListener('pointerup', () => { dragging = false; });
        dialStage.addEventListener('pointercancel', () => { dragging = false; });
      }

      sec.querySelectorAll('[data-age-delta]').forEach((btn) => {
        btn.addEventListener('click', () => setGuess(ageGuess + Number(btn.getAttribute('data-age-delta'))));
      });

      sec.querySelector('#reveal-age-btn')?.addEventListener('click', () => {
        if (ageSpinning) return;
        ageSpinning = true;
        // Rapid slot-machine suspense spin before landing on the true age!
        let spins = 0;
        const spinInterval = setInterval(() => {
          spins++;
          if (numDisplay) numDisplay.textContent = String(16 + Math.floor(Math.random() * 48));
          if (spins >= 14) {
            clearInterval(spinInterval);
            ageSpinning = false;
            ageRevealed = true;
            visualizer.triggerConfetti(0.5, 0.42);
            renderReel(2);
          }
        }, 48);
      });
    }

    // Reel 3: Genres tap-to-hear (picks smart varied track from that genre on every tap!)
    if (idx === 3) {
      sec.querySelectorAll('[data-genre-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const gIdx = Number(btn.getAttribute('data-genre-idx'));
          const g = report.topGenres[gIdx];
          if (!g) return;
          const chosen = pickSmartTrack(g.samples || (g.sample ? [g.sample] : []), {
            excludeUrls: recentPlayedUrls,
            requirePreview: true,
          }) || g.sample;
          if (chosen?.previewUrl) {
            recentPlayedUrls.add(chosen.previewUrl);
            audioPlayer.toggle({ url: chosen.previewUrl, track: chosen.track, artist: chosen.artist });
          }
        });
      });
    }

    // Reel 4: Top Song Quiz
    if (idx === 4) {
      sec.querySelectorAll('[data-quiz-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (quizChoice !== null) return;
          quizChoice = Number(btn.getAttribute('data-quiz-idx'));
          visualizer.triggerConfetti(0.5, 0.42);
          if (report.topTracks[0]?.previewUrl) {
            audioPlayer.setSoundtrackEnabled(true);
            audioPlayer.play({
              url: report.topTracks[0].previewUrl,
              track: report.topTracks[0].track,
              artist: report.topTracks[0].artist,
            });
            syncSoundHud();
          }
          renderReel(4);
        });
      });
    }

    // Reel 6: Top Artist Sprint
    if (idx === 6) {
      updateSprintDOM();
      sec.querySelector('#sprint-play-btn')?.addEventListener('click', () => {
        if (sprintPlaying) {
          sprintPlaying = false;
          stopSprintTimer();
          updateSprintDOM();
        } else {
          if (sprintMonth >= 11) sprintMonth = 0;
          startSprintRace();
          updateSprintDOM();
        }
      });
      sec.querySelector('#sprint-slider')?.addEventListener('input', (e) => {
        sprintPlaying = false;
        stopSprintTimer();
        sprintMonth = Number(e.target.value);
        updateSprintDOM();
      });
    }

    // Reel 7: Booster Pack Rip-to-Open & 1-by-1 3D Holographic Card
    if (idx === 7) {
      const openPackNow = () => {
        if (packOpened) return;
        const packEl = sec.querySelector('#foil-pack');
        packEl?.classList.add('opened');
        visualizer.triggerConfetti(0.5, 0.36);
        setTimeout(() => {
          packOpened = true;
          activeCardRankIdx = Math.max(0, availableCardCount - 1);
          cardFlipped = false;
          renderReel(7);
          if (audioPlayer.getState().soundtrackEnabled) {
            const cue = pickArtistCue(report.topArtists[activeCardRankIdx]);
            if (cue) audioPlayer.play(cue);
          }
        }, 340);
      };

      const tearTop = sec.querySelector('#pack-tear-top');
      const packEl = sec.querySelector('#foil-pack');
      const ripFill = sec.querySelector('#pack-rip-fill');

      if (tearTop && packEl) {
        let ripping = false;
        let startX = 0;

        tearTop.addEventListener('pointerdown', (e) => {
          ripping = true;
          startX = e.clientX;
          packEl.classList.add('ripping');
          tearTop.setPointerCapture(e.pointerId);
        });
        tearTop.addEventListener('pointermove', (e) => {
          if (!ripping) return;
          const rect = tearTop.getBoundingClientRect();
          const dx = Math.max(0, e.clientX - startX);
          const pct = Math.min(100, Math.round((dx / (rect.width * 0.68)) * 100));
          if (ripFill) ripFill.style.width = `${pct}%`;
          tearTop.style.transform = `translateY(${-pct * 0.14}px) rotate(${pct * 0.08}deg)`;
          if (pct >= 72) {
            ripping = false;
            openPackNow();
          }
        });
        const cancelRip = () => {
          if (!ripping) return;
          ripping = false;
          packEl.classList.remove('ripping');
          if (ripFill) ripFill.style.width = '0%';
          tearTop.style.transform = '';
        };
        tearTop.addEventListener('pointerup', cancelRip);
        tearTop.addEventListener('pointercancel', cancelRip);
      }

      sec.querySelector('#pack-tap-open-btn')?.addEventListener('click', openPackNow);

      // Active 3D Holographic Card tilt + flip + smart audio + PNG download
      const holoCard = sec.querySelector('#active-holo-card');
      if (holoCard) {
        const handleTilt = (clientX, clientY) => {
          if (holoCard.classList.contains('flipped')) return;
          const rect = holoCard.getBoundingClientRect();
          const px = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
          const py = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
          const rx = (0.5 - py) * 24;
          const ry = (px - 0.5) * 26;
          holoCard.classList.add('tilting');
          holoCard.style.setProperty('--rx', `${rx.toFixed(1)}deg`);
          holoCard.style.setProperty('--ry', `${ry.toFixed(1)}deg`);
          holoCard.style.setProperty('--mx', `${(px * 100).toFixed(0)}%`);
          holoCard.style.setProperty('--my', `${(py * 100).toFixed(0)}%`);
        };

        holoCard.addEventListener('pointermove', (e) => handleTilt(e.clientX, e.clientY));
        holoCard.addEventListener('pointerleave', () => {
          holoCard.classList.remove('tilting');
          holoCard.style.setProperty('--rx', '0deg');
          holoCard.style.setProperty('--ry', '0deg');
        });
        holoCard.addEventListener('click', (e) => {
          if (e.target.closest('button')) return;
          cardFlipped = !cardFlipped;
          holoCard.classList.remove('tilting');
          holoCard.style.setProperty('--rx', '0deg');
          holoCard.style.setProperty('--ry', '0deg');
          holoCard.classList.toggle('flipped', cardFlipped);
        });
      }

      sec.querySelector('#holo-play-smart-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const cue = pickArtistCue(report.topArtists[activeCardRankIdx]);
        if (cue) {
          audioPlayer.setSoundtrackEnabled(true);
          audioPlayer.play(cue);
          syncSoundHud();
        }
      });

      sec.querySelector('#holo-download-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const ar = report.topArtists[activeCardRankIdx];
        if (ar) downloadArtistTradingCard(ar, report);
      });

      const switchToCard = (nextIdx) => {
        activeCardRankIdx = nextIdx;
        cardFlipped = false;
        if (activeCardRankIdx === 0) visualizer.triggerConfetti(0.5, 0.35);
        renderReel(7);
        if (audioPlayer.getState().soundtrackEnabled) {
          const cue = pickArtistCue(report.topArtists[activeCardRankIdx]);
          if (cue) audioPlayer.play(cue);
        }
      };

      sec.querySelector('#next-card-reveal-btn')?.addEventListener('click', () => {
        const nextIdx = activeCardRankIdx > 0 ? activeCardRankIdx - 1 : availableCardCount - 1;
        switchToCard(nextIdx);
      });

      sec.querySelectorAll('[data-pick-card]').forEach((btn) => {
        btn.addEventListener('click', () => switchToCard(Number(btn.getAttribute('data-pick-card'))));
      });
    }

    // Reel 8: 3D Record Crate
    if (idx === 8) {
      const albums = report.topAlbums.slice(0, 8);
      updateCrateDOM();
      sec.querySelector('#crate-next-btn')?.addEventListener('click', () => {
        if (!albums.length) return;
        crateIndex = (crateIndex + 1) % albums.length;
        updateCrateDOM();
      });
      sec.querySelector('#crate-prev-btn')?.addEventListener('click', () => {
        if (!albums.length) return;
        crateIndex = (crateIndex - 1 + albums.length) % albums.length;
        updateCrateDOM();
      });
      sec.querySelectorAll('.crate-sleeve').forEach((el) => {
        el.addEventListener('click', () => {
          const i = Number(el.getAttribute('data-crate-idx'));
          crateIndex = i === crateIndex ? (crateIndex + 1) % albums.length : i;
          updateCrateDOM();
        });
      });
    }

    // Reel 9: 12 Monthly Eras
    if (idx === 9) {
      sec.querySelectorAll('[data-month-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedMonthIdx = Number(btn.getAttribute('data-month-idx'));
          renderReel(9);
          if (audioPlayer.getState().soundtrackEnabled) {
            const cue = getReelAudioCue(9);
            if (cue) audioPlayer.play(cue);
          }
        });
      });
    }

    // Reel 14: Finale
    if (idx === 14) {
      sec.querySelector('#finale-open-cards')?.addEventListener('click', () => onOpenCards?.());
      sec.querySelector('#finale-open-archive')?.addEventListener('click', () => onOpenArchive?.());
      sec.querySelector('#finale-confetti-btn')?.addEventListener('click', () => visualizer.triggerConfetti(0.5, 0.4));
    }

    // Generic audio preview buttons
    sec.querySelectorAll('[data-preview-url]').forEach((btn) => {
      if (btn.hasAttribute('data-genre-idx')) return; // handled by genre smart picker above
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        audioPlayer.toggle({
          url: btn.getAttribute('data-preview-url'),
          track: btn.getAttribute('data-preview-track'),
          artist: btn.getAttribute('data-preview-artist'),
        });
      });
    });
  }

  function buildReceiptRows(idx) {
    const t = report.totals;
    if (idx <= 1) {
      return [
        ['SCROBBLES', t.scrobbles.toLocaleString('es-ES')],
        ['MINUTOS EST.', `${t.estimatedMinutes.toLocaleString('es-ES')} min`],
        ['HORAS / DÍAS', `${t.estimatedHours}h (${t.estimatedDays}d)`],
        ['DÍAS ACTIVOS', `${t.activeDays}`],
        ['PROMEDIO DIARIO', `${t.avgPerActiveDay}/día`],
      ];
    }
    if (idx === 2) {
      return [
        ['EDAD MUSICAL', `${report.listeningAge.age} años`],
        ['AÑO PROMEDIO', String(report.listeningAge.avgReleaseYear)],
        ['MÁS ANTIGUO', report.listeningAge.oldest ? `${report.listeningAge.oldest.year} · ${report.listeningAge.oldest.title}` : '—'],
        ['MÁS RECIENTE', report.listeningAge.newest ? `${report.listeningAge.newest.year} · ${report.listeningAge.newest.title}` : '—'],
      ];
    }
    if (idx === 3) {
      return report.topGenres.map((g, i) => [`#${i + 1} ${g.genre}`, `${g.share}%`]);
    }
    if (idx === 4 || idx === 5) {
      return report.topTracks.slice(0, 8).map((tr) => [`#${tr.rank} ${tr.track}`, `${tr.count}×`]);
    }
    if (idx === 6 || idx === 7) {
      return report.topArtists.slice(0, 8).map((ar) => [`#${ar.rank} ${ar.artist}`, `${ar.count.toLocaleString('es-ES')} (${ar.share.toFixed(1)}%)`]);
    }
    if (idx === 8) {
      return [
        ['SESIONES ÁLBUM', String(t.albumPuristSessions)],
        ...report.topAlbums.slice(0, 6).map((al) => [`#${al.rank} ${al.album}`, `${al.count} (${al.uniqueTracks}t)`]),
      ];
    }
    if (idx === 9) {
      return report.months.map((m) => [m.name, `${m.count.toLocaleString('es-ES')} · ${m.topArtist?.artist || '—'}`]);
    }
    return [
      ['RELACIÓN', report.soundStatus.status],
      ['LUGAR', report.listeningPlace.name],
      ['HORA PICO', `${String(report.peakHour).padStart(2, '0')}:00`],
      ['RACHA MÁXIMA', `${report.longestStreak.days} días`],
      ['EDDINGTON', `E = ${t.eddington}`],
      ['ARQUETIPO', report.archetype.title],
    ];
  }

  function renderReceiptOverlay() {
    if (!receiptOpen) {
      receiptSlotEl.innerHTML = '';
      return;
    }
    const rows = buildReceiptRows(activeReel);
    receiptSlotEl.innerHTML = `
      <div class="receipt-backdrop" id="receipt-backdrop">
        <div class="receipt-slip" role="dialog" aria-label="Recibo de escucha">
          <div class="receipt-slip-head">
            <div>
              <div style="font-weight:700; font-size:0.95rem;">RECIBO DE ESCUCHA</div>
              <div style="font-size:0.7rem; color:#5a554c;">@${esc(report.username)} · ${esc(yearLabel)}</div>
            </div>
            <button type="button" id="receipt-close-btn" class="receipt-close-btn">CERRAR ✕</button>
          </div>
          <div>
            ${rows.map(([k, v]) => `<div class="receipt-line"><span style="color:#5a554c;">${esc(k)}</span><strong style="text-align:right;">${esc(v)}</strong></div>`).join('')}
          </div>
        </div>
      </div>
    `;
    receiptSlotEl.querySelector('#receipt-close-btn')?.addEventListener('click', () => {
      receiptOpen = false;
      renderReceiptOverlay();
    });
    receiptSlotEl.querySelector('#receipt-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'receipt-backdrop') {
        receiptOpen = false;
        renderReceiptOverlay();
      }
    });
  }

  function syncSoundHud() {
    const st = audioPlayer.getState();
    soundBtn.classList.toggle('active-sound', st.soundtrackEnabled && st.isPlaying);
    const icon = soundBtn.querySelector('span:first-child');
    if (icon) icon.textContent = st.soundtrackEnabled ? (st.isPlaying ? '🔊' : '🔉') : '🔇';
  }

  function onReelActivated(idx) {
    activeReel = idx;
    const sec = container.querySelector(`#reel-${idx}`);
    if (sec) {
      sec.classList.add('in-view');
      animateCounters(sec);
    }

    // Update right rail
    railEl.querySelectorAll('.rail-dot').forEach((d, i) => d.classList.toggle('active', i === idx));

    // Update live visualizer scene
    visualizer.setScene(REEL_VIZ_SCENES[idx] || REEL_VIZ_SCENES[0]);

    // Auto-start Sprint race on arrival at Reel 6
    if (idx === 6) {
      if (sprintMonth >= 11) sprintMonth = 0;
      updateSprintDOM();
      startSprintRace();
    } else {
      stopSprintTimer();
    }

    // Finale confetti burst
    if (idx === 14) {
      visualizer.triggerConfetti(0.5, 0.35);
    }

    // Smart distribution-aware soundtrack crossfade if enabled
    if (audioPlayer.getState().soundtrackEnabled) {
      const cue = getReelAudioCue(idx);
      if (cue) audioPlayer.play(cue);
    }
  }

  // Render all 15 Reels initially
  for (let i = 0; i < TOTAL_REELS; i++) renderReel(i);

  // IntersectionObserver for Reels vertical snap activation
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
          const idx = Number(entry.target.getAttribute('data-reel'));
          if (idx !== activeReel || !entry.target.classList.contains('in-view')) {
            onReelActivated(idx);
          }
        }
      }
    },
    { root: feedEl, threshold: [0.55, 0.75] }
  );

  feedEl.querySelectorAll('.reel-section').forEach((el) => observer.observe(el));

  // Right rail clicks
  railEl.querySelectorAll('[data-scroll-reel]').forEach((dot) => {
    dot.addEventListener('click', () => scrollToReel(Number(dot.getAttribute('data-scroll-reel'))));
  });

  // Top HUD actions
  container.querySelector('#hud-home-btn')?.addEventListener('click', () => onGoHome?.());
  container.querySelector('#hud-archive-btn')?.addEventListener('click', () => onOpenArchive?.());
  container.querySelector('#hud-cards-btn')?.addEventListener('click', () => onOpenCards?.());
  container.querySelector('#hud-receipt-btn')?.addEventListener('click', () => {
    receiptOpen = !receiptOpen;
    renderReceiptOverlay();
  });
  soundBtn?.addEventListener('click', () => {
    const st = audioPlayer.getState();
    if (st.soundtrackEnabled) {
      audioPlayer.setSoundtrackEnabled(false);
    } else {
      audioPlayer.setSoundtrackEnabled(true);
      const cue = getReelAudioCue(activeReel) || getReelAudioCue(5) || getReelAudioCue(0);
      if (cue) audioPlayer.play(cue);
    }
    syncSoundHud();
  });

  // Keyboard vertical navigation (Up/Down/Space)
  const onKeyDown = (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (e.key === 'Escape' && receiptOpen) {
      receiptOpen = false;
      renderReceiptOverlay();
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') {
      e.preventDefault();
      if (activeReel < TOTAL_REELS - 1) scrollToReel(activeReel + 1);
    } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
      e.preventDefault();
      if (activeReel > 0) scrollToReel(activeReel - 1);
    }
  };
  window.addEventListener('keydown', onKeyDown);

  const unsubAudio = audioPlayer.subscribe(() => {
    syncSoundHud();
    const state = audioPlayer.getState();
    feedEl.querySelectorAll('[data-preview-url]').forEach((btn) => {
      const url = btn.getAttribute('data-preview-url');
      const active = state.isPlaying && state.current?.url === url;
      btn.classList.toggle('playing', active);
      if (btn.classList.contains('mini-play-btn')) {
        btn.textContent = active ? '❚❚' : '▶';
      }
    });
  });

  onReelActivated(0);
  syncSoundHud();

  return {
    refresh: () => {
      // Safely refresh reels that gain new artwork/genres/age without disrupting active sprint or age spin
      for (let i = 0; i < TOTAL_REELS; i++) {
        if (i === 6 && activeReel === 6) continue;
        if (i === 2 && ageSpinning) continue;
        if (i === 7 && !packOpened) continue;
        renderReel(i);
      }
    },
    destroy: () => {
      stopSprintTimer();
      observer.disconnect();
      visualizer.destroy();
      window.removeEventListener('keydown', onKeyDown);
      unsubAudio();
    },
  };
}
