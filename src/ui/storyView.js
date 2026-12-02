import { formatDateES, formatFullDateES, MONTHS_ES, MONTHS_SHORT_ES } from '../data/analytics.js';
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
  if (hours >= 800) return `Equivalente a cruzar el Atlántico ${Math.round(hours / 8)} veces sin quitarte los audífonos.`;
  if (hours >= 300) return `Equivalente a ${Math.round(hours / 2)} películas seguidas — solo que tú dirigiste la banda sonora.`;
  if (hours >= 80) return `Más de ${Math.round(hours / 24)} días enteros de música ininterrumpida.`;
  return `Cada minuto contado con precisión desde tu biblioteca personal.`;
}

function buildRadialClockSVG(hours, peakHour) {
  const maxVal = Math.max(...hours, 1);
  const cx = 160;
  const cy = 160;
  const innerR = 46;
  const maxBar = 78;

  let bars = '';
  for (let h = 0; h < 24; h++) {
    const angle = ((h / 24) * 360 - 90) * (Math.PI / 180);
    const ratio = hours[h] / maxVal;
    const len = 8 + ratio * maxBar;
    const x1 = cx + Math.cos(angle) * innerR;
    const y1 = cy + Math.sin(angle) * innerR;
    const x2 = cx + Math.cos(angle) * (innerR + len);
    const y2 = cy + Math.sin(angle) * (innerR + len);
    const isPeak = h === peakHour;
    const stroke = isPeak ? '#E03A24' : ratio > 0.6 ? '#E5A93C' : 'rgba(244, 240, 232, 0.48)';
    const width = isPeak ? 6.5 : 4;
    bars += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"><title>${String(h).padStart(2, '0')}:00 — ${hours[h]} scrobbles</title></line>`;
  }

  const markers = [
    { label: '00h', x: 160, y: 18 },
    { label: '06h', x: 300, y: 164 },
    { label: '12h', x: 160, y: 312 },
    { label: '18h', x: 20, y: 164 },
  ];

  return `
    <svg viewBox="0 0 320 320" width="100%" aria-label="Reloj de actividad musical de 24 horas">
      <circle cx="160" cy="160" r="124" fill="none" stroke="rgba(244,240,232,0.1)" stroke-width="1"/>
      <circle cx="160" cy="160" r="85" fill="none" stroke="rgba(244,240,232,0.08)" stroke-width="1" stroke-dasharray="3 4"/>
      <circle cx="160" cy="160" r="44" fill="rgba(14,14,13,0.75)" stroke="rgba(244,240,232,0.2)" stroke-width="1"/>
      ${bars}
      <text x="160" y="156" text-anchor="middle" fill="#F4F0E8" font-family="Space Grotesk, sans-serif" font-weight="700" font-size="22">${String(peakHour).padStart(2, '0')}:00</text>
      <text x="160" y="175" text-anchor="middle" fill="#B0A99D" font-family="JetBrains Mono, monospace" font-size="9" letter-spacing="1.5">HORA PICO</text>
      ${markers
        .map(
          (m) =>
            `<text x="${m.x}" y="${m.y}" text-anchor="middle" fill="#B0A99D" font-family="JetBrains Mono, monospace" font-size="11">${m.label}</text>`
        )
        .join('')}
    </svg>
  `;
}

function buildArchetypeRadarSVG(axes, isLight = false) {
  const cx = 165;
  const cy = 160;
  const maxR = 102;
  const n = axes.length;
  const lineCol = isLight ? 'rgba(20,19,17,0.16)' : 'rgba(244,240,232,0.14)';
  const labelCol = isLight ? '#141311' : '#F4F0E8';
  const valCol = isLight ? '#D9381E' : '#E5A93C';

  const pointAt = (idx, radius) => {
    const angle = (idx / n) * Math.PI * 2 - Math.PI / 2;
    return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
  };

  const rings = [0.33, 0.66, 1]
    .map((scale) => {
      const pts = axes.map((_, i) => pointAt(i, maxR * scale).map((v) => v.toFixed(1)).join(',')).join(' ');
      return `<polygon points="${pts}" fill="none" stroke="${lineCol}" stroke-width="1"/>`;
    })
    .join('');

  const spokes = axes
    .map((_, i) => {
      const [x, y] = pointAt(i, maxR);
      return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${lineCol}" stroke-width="1"/>`;
    })
    .join('');

  const valuePts = axes
    .map((a, i) => pointAt(i, Math.max(18, (a.value / 100) * maxR)).map((v) => v.toFixed(1)).join(','))
    .join(' ');

  const dots = axes
    .map((a, i) => {
      const [x, y] = pointAt(i, Math.max(18, (a.value / 100) * maxR));
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="#D9381E" stroke="${labelCol}" stroke-width="1.5"/>`;
    })
    .join('');

  const labels = axes
    .map((a, i) => {
      const [x, y] = pointAt(i, maxR + 24);
      const anchor = x < cx - 15 ? 'end' : x > cx + 15 ? 'start' : 'middle';
      return `
        <text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" fill="${labelCol}" font-family="JetBrains Mono, monospace" font-size="10">${esc(a.label.toUpperCase())}</text>
        <text x="${x.toFixed(1)}" y="${(y + 13).toFixed(1)}" text-anchor="${anchor}" fill="${valCol}" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700">${a.value}%</text>
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 330 325" width="100%" aria-label="Gráfico de personalidad musical en 5 ejes">
      ${rings}
      ${spokes}
      <polygon points="${valuePts}" fill="rgba(217, 56, 30, 0.24)" stroke="#D9381E" stroke-width="2.4"/>
      ${dots}
      ${labels}
    </svg>
  `;
}

function buildTopSongJourneySVG(top3) {
  const colors = ['#E03A24', '#C8F542', '#E5A93C'];
  const w = 640;
  const h = 155;
  const padX = 28;
  const padY = 18;
  const maxVal = Math.max(
    1,
    ...top3.flatMap((t) => t.monthlyCounts || [])
  );

  const lines = top3
    .map((tr, idx) => {
      const pts = (tr.monthlyCounts || new Array(12).fill(0))
        .map((v, m) => {
          const x = padX + (m / 11) * (w - padX * 2);
          const y = h - padY - (v / maxVal) * (h - padY * 2 - 14);
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
      return `<polyline points="${pts}" fill="none" stroke="${colors[idx]}" stroke-width="${idx === 0 ? 3.2 : 2.1}" stroke-linecap="round" stroke-linejoin="round" opacity="${idx === 0 ? 1 : 0.85}"/>`;
    })
    .join('');

  const xLabels = MONTHS_SHORT_ES.map((m, idx) => {
    const x = padX + (idx / 11) * (w - padX * 2);
    return `<text x="${x.toFixed(1)}" y="${h - 2}" text-anchor="middle" fill="rgba(244,240,232,0.55)" font-family="JetBrains Mono, monospace" font-size="10">${m}</text>`;
  }).join('');

  return {
    colors,
    svg: `
      <svg viewBox="0 0 ${w} ${h}" width="100%" aria-label="Evolución mensual de tus 3 canciones principales">
        <line x1="${padX}" y1="${h - padY}" x2="${w - padX}" y2="${h - padY}" stroke="rgba(244,240,232,0.14)" stroke-width="1"/>
        ${lines}
        ${xLabels}
      </svg>
    `,
  };
}

const SLIDE_CONFIGS = [
  { stage: 'stage-obsidian', viz: { mode: 'ribbons', primary: 'rgba(224,58,36,0.52)', secondary: 'rgba(229,169,60,0.32)', ink: 'rgba(244,240,232,0.14)' } },
  { stage: 'stage-lime', viz: { mode: 'spectrum', primary: 'rgba(200,245,66,0.34)', secondary: 'rgba(200,245,66,0.14)', ink: 'rgba(244,245,236,0.12)' } },
  { stage: 'stage-paper', viz: { mode: 'rings', primary: 'rgba(217,56,30,0.22)', secondary: 'rgba(20,19,17,0.1)', ink: 'rgba(20,19,17,0.14)' } },
  { stage: 'stage-cobalt', viz: { mode: 'orbs', primary: 'rgba(200,245,66,0.26)', secondary: 'rgba(76,154,255,0.32)', ink: 'rgba(245,243,236,0.14)' } },
  { stage: 'stage-vermilion', viz: { mode: 'pulse', primary: 'rgba(250,246,239,0.38)', secondary: 'rgba(20,19,17,0.28)', ink: 'rgba(250,246,239,0.16)' } },
  { stage: 'stage-album', viz: { mode: 'halo', primary: 'rgba(224,58,36,0.45)', secondary: 'rgba(229,169,60,0.28)', ink: 'rgba(244,240,232,0.12)' } },
  { stage: 'stage-obsidian', viz: { mode: 'spectrum', primary: 'rgba(224,58,36,0.3)', secondary: 'rgba(229,169,60,0.2)', ink: 'rgba(244,240,232,0.1)' } },
  { stage: 'stage-obsidian', viz: { mode: 'rings', primary: 'rgba(229,169,60,0.34)', secondary: 'rgba(56,217,169,0.22)', ink: 'rgba(244,240,232,0.12)' } },
  { stage: 'stage-emerald', viz: { mode: 'ribbons', primary: 'rgba(229,169,60,0.42)', secondary: 'rgba(77,190,139,0.28)', ink: 'rgba(244,240,232,0.12)' } },
  { stage: 'stage-amber', viz: { mode: 'spectrum', primary: 'rgba(229,169,60,0.32)', secondary: 'rgba(224,58,36,0.22)', ink: 'rgba(246,240,228,0.12)' } },
  { stage: 'stage-crimson', viz: { mode: 'pulse', primary: 'rgba(243,193,75,0.44)', secondary: 'rgba(249,243,235,0.22)', ink: 'rgba(249,243,235,0.12)' } },
  { stage: 'stage-obsidian', viz: { mode: 'halo', primary: 'rgba(229,169,60,0.36)', secondary: 'rgba(224,58,36,0.24)', ink: 'rgba(244,240,232,0.12)' } },
  { stage: 'stage-paper', viz: { mode: 'orbs', primary: 'rgba(217,56,30,0.14)', secondary: 'rgba(229,169,60,0.18)', ink: 'rgba(20,19,17,0.1)' } },
  { stage: 'stage-obsidian', viz: { mode: 'spectrum', primary: 'rgba(224,58,36,0.4)', secondary: 'rgba(200,245,66,0.26)', ink: 'rgba(244,240,232,0.12)' } },
];

const SPRINT_COLORS = ['#E03A24', '#C8F542', '#E5A93C', '#38D9A9', '#4C9AFF'];
const HOLO_TIERS = [
  { label: 'MYTHIC #01', color: '#E03A24' },
  { label: 'LEGENDARY #02', color: '#E5A93C' },
  { label: 'ULTRA RARE #03', color: '#38D9A9' },
  { label: 'SUPER RARE #04', color: '#4C9AFF' },
  { label: 'COLLECTOR #05', color: '#F06543' },
];

export function createStoryView(container, report, { onOpenCards, onOpenArchive }) {
  const TOTAL_SLIDES = SLIDE_CONFIGS.length;
  let currentSlide = 0;

  // Interactive per-chapter state preserved smoothly
  let ageGuess = 25;
  let ageRevealed = false;
  let quizChoice = null; // index chosen in shuffled contenders
  let sprintMonth = 0;
  let sprintTimer = null;
  let sprintPlaying = true;
  let crateIndex = 0;
  let selectedMonthIdx = report.months.findIndex((m) => m.isPeak);
  if (selectedMonthIdx < 0) selectedMonthIdx = Math.max(0, report.months.findIndex((m) => m.count > 0));
  let receiptOpen = false;
  const flippedCards = new Set();

  // Deterministic quiz contenders from Top 4 tracks (shuffled by username length)
  const quizContenders = report.topTracks.slice(0, 4).map((t) => ({ ...t }));
  const shift = (report.username.length + report.totals.scrobbles) % Math.max(1, quizContenders.length);
  const shuffledQuiz = quizContenders.slice(shift).concat(quizContenders.slice(0, shift));

  const yearLabel = report.year === 'all' ? 'HISTÓRICO' : String(report.year);

  // Build persistent shell once so Canvas Visualizer runs continuously at 60fps!
  container.innerHTML = `
    <div id="story-shell" class="story-shell stage-obsidian">
      <div class="story-ambient" aria-hidden="true"></div>
      <canvas id="story-viz-canvas" class="story-viz-canvas" aria-hidden="true"></canvas>

      <div id="story-progress-bar" class="story-progress-bar" role="tablist" aria-label="Capítulos del Rewind"></div>
      <div id="story-stage-wrap" class="story-stage-wrap"></div>

      <div class="story-controls">
        <div class="story-nav-group">
          <button type="button" id="story-prev-btn" class="story-nav-btn">← Anterior</button>
          <button type="button" id="story-next-btn" class="story-nav-btn primary">Siguiente →</button>
        </div>

        <div class="story-hud-right">
          <button type="button" id="story-soundtrack-btn" class="story-nav-btn" title="Activar o silenciar soundtrack automático">
            🔇 Audio OFF
          </button>
          <button type="button" id="story-receipt-btn" class="story-nav-btn" title="Ver recibo detallado de este capítulo">
            🧾 Recibo
          </button>
          <span id="story-counter" class="story-counter tabular">01 / ${TOTAL_SLIDES}</span>
        </div>
      </div>

      <div id="story-receipt-slot"></div>
    </div>
  `;

  const shellEl = container.querySelector('#story-shell');
  const progressBarEl = container.querySelector('#story-progress-bar');
  const stageWrapEl = container.querySelector('#story-stage-wrap');
  const receiptSlotEl = container.querySelector('#story-receipt-slot');
  const prevBtn = container.querySelector('#story-prev-btn');
  const nextBtn = container.querySelector('#story-next-btn');
  const soundtrackBtn = container.querySelector('#story-soundtrack-btn');
  const receiptBtn = container.querySelector('#story-receipt-btn');
  const counterEl = container.querySelector('#story-counter');

  const visualizer = new StoryVisualizer(container.querySelector('#story-viz-canvas'));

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
      if (currentSlide !== 6) {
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
    }, 850);
  }

  function getSlideSoundtrackCue(idx) {
    if (idx === 0 && report.firstScrobble?.previewUrl) {
      return { url: report.firstScrobble.previewUrl, track: report.firstScrobble.track, artist: report.firstScrobble.artist };
    }
    if (idx === 5 && report.topTracks[0]?.previewUrl) {
      return { url: report.topTracks[0].previewUrl, track: report.topTracks[0].track, artist: report.topTracks[0].artist };
    }
    if ((idx === 6 || idx === 7) && report.topArtists[0]?.previewUrl) {
      return { url: report.topArtists[0].previewUrl, track: report.topArtists[0].topTrack?.track || report.topArtists[0].artist, artist: report.topArtists[0].artist };
    }
    if (idx === 9 && report.months[selectedMonthIdx]?.previewUrl) {
      const m = report.months[selectedMonthIdx];
      return { url: m.previewUrl, track: m.topTrack?.track || m.topArtist?.artist || m.name, artist: m.topArtist?.artist || '' };
    }
    if (idx === 13 && report.topTracks[0]?.previewUrl) {
      return { url: report.topTracks[0].previewUrl, track: report.topTracks[0].track, artist: report.topTracks[0].artist };
    }
    return null;
  }

  function buildReceiptRows(idx) {
    const t = report.totals;
    switch (idx) {
      case 0:
      case 1:
        return [
          ['TOTAL SCROBBLES', t.scrobbles.toLocaleString('es-ES')],
          ['MINUTOS ESTIMADOS', `${t.estimatedMinutes.toLocaleString('es-ES')} min`],
          ['HORAS / DÍAS', `${t.estimatedHours}h (${t.estimatedDays} días)`],
          ['DÍAS ACTIVOS', `${t.activeDays} días`],
          ['PROMEDIO DIARIO', `${t.avgPerActiveDay} temas/día`],
          ['PRIMER TEMA', `${report.firstScrobble.track} — ${report.firstScrobble.artist}`],
        ];
      case 2:
        return [
          ['EDAD MUSICAL', `${report.listeningAge.age} años`],
          ['AÑO PROMEDIO LANZAMIENTO', String(report.listeningAge.avgReleaseYear)],
          ['JOYA MÁS ANTIGUA', report.listeningAge.oldest ? `${report.listeningAge.oldest.year} · ${report.listeningAge.oldest.label}` : 'Calculando…'],
          ['ESTRENO MÁS RECIENTE', report.listeningAge.newest ? `${report.listeningAge.newest.year} · ${report.listeningAge.newest.label}` : 'Calculando…'],
        ];
      case 3:
        return (report.topGenres.length ? report.topGenres : [{ genre: 'Enriqueciendo géneros…', share: 100 }]).map((g, i) => [
          `#${i + 1} ${g.genre.toUpperCase()}`,
          `${g.share}%`,
        ]);
      case 4:
      case 5:
        return report.topTracks.slice(0, 8).map((tr) => [
          `#${tr.rank} ${tr.track}`,
          `${tr.count}× (${tr.monthsActive}m)`,
        ]);
      case 6:
      case 7:
        return report.topArtists.slice(0, 8).map((ar) => [
          `#${ar.rank} ${ar.artist}`,
          `${ar.count.toLocaleString('es-ES')} (${ar.share.toFixed(1)}%)`,
        ]);
      case 8:
        return [
          ['SESIONES ÁLBUM COMPLETO', `${t.albumPuristSessions}`],
          ...report.topAlbums.slice(0, 6).map((al) => [`#${al.rank} ${al.album}`, `${al.count} (${al.uniqueTracks}t)`]),
        ];
      case 9:
        return report.months.map((m) => [
          m.name.toUpperCase(),
          `${m.count.toLocaleString('es-ES')} · ${m.topArtist?.artist || '—'}`,
        ]);
      case 10:
      case 11:
      case 12:
      case 13:
      default:
        return [
          ['SOUND STATUS', report.soundStatus.status],
          ['LUGAR DE ESCUCHA', report.listeningPlace.name],
          ['HORA PICO', `${String(report.peakHour).padStart(2, '0')}:00 (${report.nightShare}% noche)`],
          ['RACHA MÁXIMA', `${report.longestStreak.days} días`],
          ['EDDINGTON', `E = ${t.eddington}`],
          ['MAYOR BUCLE', report.bestLoop ? `${report.bestLoop.count}× ${report.bestLoop.track}` : '—'],
          ['ARQUETIPO', report.archetype.title],
        ];
    }
  }

  function renderReceiptOverlay() {
    if (!receiptOpen) {
      receiptSlotEl.innerHTML = '';
      return;
    }
    const rows = buildReceiptRows(currentSlide);
    receiptSlotEl.innerHTML = `
      <div class="receipt-backdrop" id="receipt-backdrop">
        <div class="receipt-slip" role="dialog" aria-label="Recibo de escucha detallado">
          <div class="receipt-slip-head">
            <div>
              <div style="font-weight:700; font-size:0.95rem;">RECIBO DE ESCUCHA</div>
              <div style="font-size:0.7rem; color:#5a554c;">@${esc(report.username).toUpperCase()} · CAPÍTULO ${String(currentSlide + 1).padStart(2, '0')}</div>
            </div>
            <button type="button" id="receipt-close-btn" class="receipt-close-btn">CERRAR ✕</button>
          </div>
          <div>
            ${rows
              .map(
                ([k, v]) => `
              <div class="receipt-line">
                <span style="color:#5a554c;">${esc(k)}</span>
                <strong style="text-align:right;">${esc(v)}</strong>
              </div>
            `
              )
              .join('')}
          </div>
          <div style="font-size:0.68rem; color:#6b6459; text-align:center; padding-top:6px;">
            LASTFM-REWIND // DATOS VERIFICADOS DE TU HISTORIAL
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

  function updateSprintDOM() {
    const badge = stageWrapEl.querySelector('#sprint-month-badge');
    const slider = stageWrapEl.querySelector('#sprint-slider');
    const playBtn = stageWrapEl.querySelector('#sprint-play-btn');
    const lanesWrap = stageWrapEl.querySelector('#sprint-lanes');
    if (!lanesWrap) return;

    const top5 = report.topArtists.slice(0, 5);
    const ranked = top5
      .map((ar, origIdx) => ({
        ar,
        origIdx,
        score: ar.cumulativeMonths?.[sprintMonth] || 0,
      }))
      .sort((a, b) => b.score - a.score);

    const maxScore = Math.max(1, ranked[0]?.score || 1);

    if (badge) badge.textContent = `${MONTHS_ES[sprintMonth].toUpperCase()} ${report.year === 'all' ? '' : report.year}`;
    if (slider) slider.value = String(sprintMonth);
    if (playBtn) playBtn.textContent = sprintPlaying ? '❚❚ Pausar' : sprintMonth >= 11 ? '↻ Repetir carrera' : '▶ Reanudar';

    ranked.forEach((entry, rankIdx) => {
      const lane = lanesWrap.querySelector(`[data-sprint-idx="${entry.origIdx}"]`);
      if (!lane) return;
      lane.style.transform = `translateY(${rankIdx * 62}px)`;
      const rankEl = lane.querySelector('.sprint-rank');
      const fillEl = lane.querySelector('.sprint-bar-fill');
      const scoreEl = lane.querySelector('.sprint-score');
      if (rankEl) rankEl.textContent = `#${rankIdx + 1}`;
      if (fillEl) fillEl.style.width = `${Math.max(4, Math.round((entry.score / maxScore) * 100))}%`;
      if (scoreEl) scoreEl.textContent = entry.score.toLocaleString('es-ES');
    });
  }

  function updateCrateDOM() {
    const albums = report.topAlbums.slice(0, 8);
    if (!albums.length) return;
    const sleeves = stageWrapEl.querySelectorAll('.crate-sleeve');
    sleeves.forEach((el, idx) => {
      const offset = idx - crateIndex;
      if (offset < 0) {
        el.style.transform = `translateX(-140px) translateY(30px) rotate(-14deg) scale(0.84)`;
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        el.style.zIndex = '1';
      } else {
        const z = Math.max(1, 20 - offset);
        const tx = offset * 26;
        const ty = offset * -14;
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
    const titleEl = stageWrapEl.querySelector('#crate-title');
    const artistEl = stageWrapEl.querySelector('#crate-artist');
    const metaEl = stageWrapEl.querySelector('#crate-meta');
    const rankEl = stageWrapEl.querySelector('#crate-rank');
    if (cur && titleEl) {
      rankEl.textContent = `VINILO #0${cur.rank} DE 0${albums.length}`;
      titleEl.textContent = cur.album;
      artistEl.textContent = cur.artist;
      metaEl.textContent = `${cur.count.toLocaleString('es-ES')} scrobbles · ${cur.uniqueTracks} temas distintos${cur.releaseYear ? ` · ${cur.releaseYear}` : ''}`;
    }
  }

  function renderSlideContent(idx) {
    const t = report.totals;
    const topTrack = report.topTracks[0];
    const topArtist = report.topArtists[0];
    const topAlbum = report.topAlbums[0];
    const fs = report.firstScrobble;
    const playerState = audioPlayer.getState();

    const miniPlayHtml = (url, track, artist) => {
      if (!url) return '<span></span>';
      const active = playerState.isPlaying && playerState.current?.url === url;
      return `
        <button type="button" class="mini-play-btn ${active ? 'playing' : ''}"
          title="${active ? 'Pausar preview' : 'Escuchar preview 30s'}"
          data-preview-url="${esc(url)}" data-preview-track="${esc(track)}" data-preview-artist="${esc(artist)}">
          ${active ? '❚❚' : '▶'}
        </button>
      `;
    };

    switch (idx) {
      /* 01: INTRO TRACK & OPENING */
      case 0:
        return `
          <div class="story-slide">
            <div class="cover-grid">
              <div style="display:flex; flex-direction:column; gap:18px;">
                <div class="slide-eyebrow"><strong>01 / ${TOTAL_SLIDES}</strong><span>INTRO TRACK · EDICIÓN ${esc(yearLabel)}</span></div>
                <div class="cover-year-huge tabular">${esc(yearLabel)}</div>
                <h1 class="slide-headline">El año sonoro de <em>@${esc(report.username)}</em></h1>
                <p class="slide-subcopy">
                  Visualizadores reactivos en vivo, carrera mes a mes, cartas holográficas 3D, cajón de vinilos y el perfil real de tu biblioteca local.
                </p>
                <div style="display:flex; flex-wrap:wrap; gap:10px; margin-top:4px;">
                  <button type="button" id="intro-start-sound-btn" class="stage-cta-btn">
                    🔊 Activar Soundtrack & Empezar →
                  </button>
                  <button type="button" id="intro-start-silent-btn" class="stage-ghost-btn">
                    Entrar en silencio
                  </button>
                </div>
              </div>

              <div class="cover-first-card">
                <span class="field-label" style="color:var(--stage-muted);">INTRO TRACK · LO PRIMERO QUE SONÓ EN TU ${esc(yearLabel)}</span>
                <div class="cover-first-row">
                  <img class="cover-first-art" src="${esc(sleeveSrc(fs.artwork, fs.track, fs.artist))}"
                    data-fb-title="${esc(fs.track)}" data-fb-sub="${esc(fs.artist)}" alt="${esc(fs.track)}" />
                  <div class="cover-first-meta">
                    <div class="cover-first-track">${esc(fs.track)}</div>
                    <div class="cover-first-artist">${esc(fs.artist)}</div>
                    <div class="cover-first-date">${esc(formatFullDateES(fs.ts))}</div>
                  </div>
                </div>
                ${
                  fs.previewUrl
                    ? `<button type="button" class="stage-ghost-btn" style="align-self:flex-start;"
                        data-preview-url="${esc(fs.previewUrl)}" data-preview-track="${esc(fs.track)}" data-preview-artist="${esc(fs.artist)}">
                        ${playerState.isPlaying && playerState.current?.url === fs.previewUrl ? '❚❚ Pausar Intro Track' : '▶ Escuchar Intro Track (30s)'}
                      </button>`
                    : ''
                }
              </div>
            </div>
          </div>
        `;

      /* 02: VOLUME & SPECTRUM */
      case 1:
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>02 / ${TOTAL_SLIDES}</strong><span>EL PULSO DEL AÑO · MINUTOS & SCROBBLES</span></div>
            <div class="volume-hero-row">
              <div>
                <div class="mega-stat-value" data-count-to="${t.estimatedMinutes}">${t.estimatedMinutes.toLocaleString('es-ES')}</div>
                <div class="mega-stat-unit">MINUTOS ESTIMADOS · ${t.scrobbles.toLocaleString('es-ES')} SCROBBLES (${t.estimatedHours} HORAS)</div>
              </div>
              <p class="slide-subcopy">
                Son <strong style="color:var(--stage-ink);">${t.estimatedDays} días completos</strong> de música sin parar. ${getFlightEquivalent(t.estimatedHours)}
              </p>
            </div>
            <div class="metrics-strip">
              <div class="metric-cell">
                <span class="metric-cell-val" data-count-to="${t.uniqueArtists}">${t.uniqueArtists.toLocaleString('es-ES')}</span>
                <span class="metric-cell-label">Artistas distintos</span>
              </div>
              <div class="metric-cell">
                <span class="metric-cell-val" data-count-to="${t.uniqueAlbums}">${t.uniqueAlbums.toLocaleString('es-ES')}</span>
                <span class="metric-cell-label">Álbumes distintos</span>
              </div>
              <div class="metric-cell">
                <span class="metric-cell-val" data-count-to="${t.uniqueTracks}">${t.uniqueTracks.toLocaleString('es-ES')}</span>
                <span class="metric-cell-label">Canciones únicas</span>
              </div>
              <div class="metric-cell">
                <span class="metric-cell-val" data-count-to="${t.avgPerActiveDay}" data-decimals="1">${t.avgPerActiveDay}</span>
                <span class="metric-cell-label">Temas / día activo</span>
              </div>
            </div>
          </div>
        `;

      /* 03: INTERACTIVE LISTENING AGE MINI-GAME */
      case 2: {
        const la = report.listeningAge;
        const diff = Math.abs(ageGuess - la.age);
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>03 / ${TOTAL_SLIDES}</strong><span>EDAD MUSICAL · MINIJUEGO</span></div>
            <div class="age-stage-grid">
              <div style="display:flex; flex-direction:column; gap:16px;">
                <h2 class="slide-headline">
                  ${ageRevealed ? `Tu edad musical es de <em>${la.age} años</em>.` : `¿Qué edad tienen <em>tus oídos</em> en ${esc(yearLabel)}?`}
                </h2>
                <p class="slide-subcopy">
                  ${
                    ageRevealed
                      ? esc(la.verdict)
                      : 'Analizamos los años reales de lanzamiento de tus discos y canciones más repetidas para calcular tu edad musical. Antes de ver el resultado, ¡intenta adivinarla!'
                  }
                </p>
                ${
                  ageRevealed && (la.oldest || la.newest)
                    ? `
                  <div style="display:flex; flex-direction:column; gap:6px; font-family:var(--font-mono); font-size:0.76rem; color:var(--stage-muted);">
                    ${la.oldest ? `<span>★ CLÁSICO DETECTADO: <strong style="color:var(--stage-ink);">${la.oldest.year}</strong> — ${esc(la.oldest.label)}</span>` : ''}
                    ${la.newest ? `<span>★ ESTRENO RECIENTE: <strong style="color:var(--stage-ink);">${la.newest.year}</strong> — ${esc(la.newest.label)}</span>` : ''}
                  </div>
                `
                    : ''
                }
              </div>

              ${
                !ageRevealed
                  ? `
                <div class="age-guess-card">
                  <span class="field-label" style="color:var(--stage-muted);">TU APUESTA DE EDAD MUSICAL</span>
                  <div id="age-guess-display" class="age-big-number">${ageGuess}</div>
                  <input id="age-slider" class="age-slider" type="range" min="16" max="68" value="${ageGuess}" aria-label="Adivina tu edad musical" />
                  <div style="display:flex; justify-content:space-between; font-family:var(--font-mono); font-size:0.72rem; color:var(--stage-muted);">
                    <span>16 (Gen-Z Radar)</span>
                    <span>40 (Nostálgico)</span>
                    <span>68 (Clásico Puro)</span>
                  </div>
                  <button type="button" id="reveal-age-btn" class="stage-cta-btn" style="justify-content:center;">
                    Revelar mi Edad Musical →
                  </button>
                </div>
              `
                  : `
                <div class="age-reveal-card">
                  <div style="display:flex; justify-content:space-between; align-items:baseline;">
                    <span class="field-label" style="color:var(--stage-muted);">AÑO PROMEDIO: ${la.avgReleaseYear}</span>
                    <span class="mono" style="font-size:0.76rem; font-weight:700; color:var(--stage-accent);">
                      ${diff <= 4 ? `¡CLAVASTE LA APUESTA! (Dijiste ${ageGuess})` : `APOSTASTE ${ageGuess} · DIFERENCIA ${diff} AÑOS`}
                    </span>
                  </div>
                  <div class="decade-bars">
                    ${la.decades
                      .map(
                        (d) => `
                      <div class="decade-row">
                        <strong>${esc(d.decade)}</strong>
                        <div class="decade-track"><div class="decade-fill" style="width:${Math.max(6, d.pct)}%"></div></div>
                        <span style="text-align:right;">${d.pct}%</span>
                      </div>
                    `
                      )
                      .join('')}
                  </div>
                  <button type="button" id="retry-age-btn" class="stage-ghost-btn" style="align-self:flex-start;">
                    ↺ Volver a apostar
                  </button>
                </div>
              `
              }
            </div>
          </div>
        `;
      }

      /* 04: TOP 5 INTERACTIVE TAP-TO-HEAR GENRES */
      case 3: {
        const genres = report.topGenres.length
          ? report.topGenres
          : [{ rank: 1, genre: 'Cargando géneros…', share: 100, sample: null }];
        const heights = [270, 235, 205, 180, 158];
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>04 / ${TOTAL_SLIDES}</strong><span>ADN SONORO · TOP 5 GÉNEROS INTERACTIVOS</span></div>
            <h2 class="slide-headline">Toca cualquier género para <em>escuchar tu sonido</em>.</h2>
            <div class="genre-blocks">
              ${genres
                .map((g, i) => {
                  const url = g.sample?.previewUrl || '';
                  const isPlaying = url && playerState.isPlaying && playerState.current?.url === url;
                  return `
                    <button type="button" class="genre-pillar ${isPlaying ? 'playing' : ''}"
                      style="--pillar-h: ${heights[i] || 160}px;"
                      ${url ? `data-preview-url="${esc(url)}" data-preview-track="${esc(g.sample.track)}" data-preview-artist="${esc(g.sample.artist)}"` : ''}>
                      <div style="display:flex; justify-content:space-between; width:100%;">
                        <span class="genre-pillar-rank">#0${g.rank}</span>
                        <span class="mono" style="font-size:0.74rem; color:var(--stage-muted);">${g.share}%</span>
                      </div>
                      <div class="genre-pillar-name">${esc(g.genre)}</div>
                      <div class="genre-pillar-sample">
                        <span>${url ? (isPlaying ? '❚❚ SONANDO' : '▶ OÍR MUESTRA') : '● DETECTADO'}</span>
                      </div>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `;
      }

      /* 05: INTERACTIVE TOP SONG QUIZ */
      case 4: {
        const winner = topTrack;
        const guessedCorrect = quizChoice !== null && shuffledQuiz[quizChoice]?.track === winner.track;
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>05 / ${TOTAL_SLIDES}</strong><span>TOP SONG QUIZ · ADIVINA TU #1</span></div>
            <h2 class="slide-headline">
              ${
                quizChoice === null
                  ? 'De estas 4 joyas… ¿cuál fue tu <em>Canción #1</em>?'
                  : guessedCorrect
                  ? '¡Exacto! Nadie conoce <em>tus obsesiones</em> mejor que tú.'
                  : `¡Sorpresa! Tu corona #1 fue para <em>${esc(winner.track)}</em>.`
              }
            </h2>

            <div class="quiz-grid">
              ${shuffledQuiz
                .map((tr, i) => {
                  const isWinner = tr.track === winner.track && tr.artist === winner.artist;
                  let cls = 'quiz-option';
                  if (quizChoice !== null) {
                    if (isWinner) cls += ' correct';
                    else cls += ' wrong';
                  }
                  return `
                    <button type="button" class="${cls}" data-quiz-idx="${i}" ${quizChoice !== null ? 'disabled' : ''}>
                      <img class="quiz-thumb" src="${esc(sleeveSrc(tr.artwork, tr.track, tr.artist))}"
                        data-fb-title="${esc(tr.track)}" data-fb-sub="${esc(tr.artist)}" alt="${esc(tr.track)}" />
                      <div style="min-width:0; flex:1;">
                        <div style="font-size:1.05rem; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(tr.track)}</div>
                        <div style="font-size:0.84rem; color:var(--stage-muted);">${esc(tr.artist)}</div>
                        ${
                          quizChoice !== null
                            ? `<div class="mono" style="font-size:0.74rem; margin-top:4px; color:${isWinner ? '#C8F542' : 'var(--stage-muted)'};">#${tr.rank} · ${tr.count} reproducciones</div>`
                            : ''
                        }
                      </div>
                    </button>
                  `;
                })
                .join('')}
            </div>

            ${
              quizChoice !== null
                ? `
              <div class="quiz-result-banner">
                <div>
                  <strong>${esc(winner.track)}</strong> — ${esc(winner.artist)} dominó tu año con <strong>${winner.count} reproducciones</strong>.
                </div>
                <button type="button" id="quiz-continue-btn" class="stage-cta-btn">Ver el viaje completo →</button>
              </div>
            `
                : ''
            }
          </div>
        `;
      }

      /* 06: #1 TRACK SPOTLIGHT + TOP 3 SONG JOURNEY */
      case 5: {
        const top3 = report.topTracks.slice(0, 3);
        const journey = buildTopSongJourneySVG(top3);
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>06 / ${TOTAL_SLIDES}</strong><span>TU HIMNO #1 & TOP SONG JOURNEY</span></div>
            <div class="spotlight-grid">
              <div class="vinyl-sleeve-wrap">
                <div class="vinyl-disc-peek" aria-hidden="true"></div>
                <img class="sleeve-art" src="${esc(sleeveSrc(topTrack.artwork, topTrack.track, topTrack.artist))}"
                  data-fb-title="${esc(topTrack.track)}" data-fb-sub="${esc(topTrack.artist)}" alt="${esc(topTrack.track)}" />
              </div>

              <div style="display:flex; flex-direction:column; gap:14px;">
                <h2 class="slide-headline" style="font-size:clamp(2.2rem,4.5vw,3.8rem);">${esc(topTrack.track)}</h2>
                <div style="font-size:1.1rem; color:var(--stage-muted);">
                  ${esc(topTrack.artist)} · <strong style="color:var(--stage-ink);">${topTrack.count}×</strong> · Pico en ${esc(topTrack.peakMonth)} · Sonó en ${topTrack.monthsActive} meses
                </div>
                <div style="display:flex; flex-wrap:wrap; gap:10px;">
                  ${
                    topTrack.previewUrl
                      ? `<button type="button" class="stage-cta-btn"
                          data-preview-url="${esc(topTrack.previewUrl)}" data-preview-track="${esc(topTrack.track)}" data-preview-artist="${esc(topTrack.artist)}">
                          ${playerState.isPlaying && playerState.current?.url === topTrack.previewUrl ? '❚❚ Pausar #1' : '▶ Escuchar #1 (30s)'}
                        </button>`
                      : ''
                  }
                </div>

                <div class="journey-card">
                  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <span class="field-label" style="color:var(--stage-muted);">TOP SONG JOURNEY · BATALLA MES A MES (TOP 3)</span>
                  </div>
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
            </div>
          </div>
        `;
      }

      /* 07: TOP ARTIST SPRINT (LIVE BAR-CHART RACE!) */
      case 6: {
        const top5 = report.topArtists.slice(0, 5);
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>07 / ${TOTAL_SLIDES}</strong><span>TOP ARTIST SPRINT · CARRERA EN VIVO MES A MES</span></div>
            <h2 class="slide-headline">Así se pelearon el trono tus <em>Top 5 Artistas</em>.</h2>

            <div class="sprint-panel">
              <div class="sprint-header">
                <div id="sprint-month-badge" class="sprint-month-badge">${MONTHS_ES[sprintMonth].toUpperCase()}</div>
                <div style="display:flex; gap:8px;">
                  <button type="button" id="sprint-play-btn" class="stage-cta-btn" style="padding:8px 16px; font-size:0.8rem;">
                    ❚❚ Pausar
                  </button>
                </div>
              </div>

              <div id="sprint-lanes" class="sprint-lanes">
                ${top5
                  .map(
                    (ar, i) => `
                  <div class="sprint-lane" data-sprint-idx="${i}" style="transform: translateY(${i * 62}px);">
                    <span class="sprint-rank">#${i + 1}</span>
                    <img class="sprint-avatar" src="${esc(sleeveSrc(ar.artwork, ar.artist, '#' + ar.rank))}"
                      data-fb-title="${esc(ar.artist)}" data-fb-sub="#${ar.rank}" alt="${esc(ar.artist)}" />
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
                <span class="mono" style="font-size:0.72rem; color:var(--stage-muted);">ENE</span>
                <input id="sprint-slider" type="range" min="0" max="11" value="${sprintMonth}" aria-label="Controlar mes de la carrera" />
                <span class="mono" style="font-size:0.72rem; color:var(--stage-muted);">DIC</span>
              </div>
            </div>
          </div>
        `;
      }

      /* 08: 3D HOLOGRAPHIC ARTIST TRADING CARDS */
      case 7: {
        const top5 = report.topArtists.slice(0, 5);
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>08 / ${TOTAL_SLIDES}</strong><span>COLECCIÓN 3D · TOP ARTIST TRADING CARDS</span></div>
            <div style="display:flex; justify-content:space-between; align-items:flex-end; flex-wrap:wrap; gap:12px;">
              <h2 class="slide-headline">Tus 5 cartas <em>holográficas</em> de colección.</h2>
              <span class="mono" style="font-size:0.74rem; color:var(--stage-muted);">MUEVE EL CURSOR · TOCA PARA VOLTEAR Y DESCARGAR PNG</span>
            </div>

            <div class="holo-deck">
              ${top5
                .map((ar, i) => {
                  const tier = HOLO_TIERS[i % HOLO_TIERS.length];
                  const isFlipped = flippedCards.has(i);
                  return `
                    <div class="holo-card-wrap">
                      <div class="holo-card ${isFlipped ? 'flipped' : ''}" data-holo-idx="${i}" style="--tier-color:${tier.color};">
                        <div class="holo-face holo-front">
                          <div class="holo-glare"></div>
                          <span class="holo-tier-pill">${tier.label}</span>
                          <img class="holo-front-art" src="${esc(sleeveSrc(ar.artwork, ar.artist, tier.label))}"
                            data-fb-title="${esc(ar.artist)}" data-fb-sub="${tier.label}" alt="${esc(ar.artist)}" />
                          <div class="holo-front-body">
                            <div>
                              <div class="holo-artist-name">${esc(ar.artist)}</div>
                              <div class="mono" style="font-size:0.66rem; color:${tier.color}; margin-top:4px;">${ar.share.toFixed(1)}% DEL AÑO</div>
                            </div>
                            <div class="holo-stats-mini">
                              <span>${ar.count.toLocaleString('es-ES')} SCR</span>
                              <span>${ar.estimatedHours}H</span>
                              <span>${ar.uniqueTracks}T</span>
                            </div>
                          </div>
                        </div>

                        <div class="holo-face holo-back">
                          <div style="display:flex; flex-direction:column; gap:8px;">
                            <span class="mono" style="font-size:0.68rem; color:${tier.color}; font-weight:700;">${tier.label}</span>
                            <div style="font-family:var(--font-serif); font-size:1.55rem; line-height:1.05;">${esc(ar.artist)}</div>
                            <div style="font-family:var(--font-mono); font-size:0.7rem; color:#b5ae9f; display:flex; flex-direction:column; gap:5px; margin-top:6px;">
                              <span>• Scrobbles: <strong style="color:#f4f0e8;">${ar.count.toLocaleString('es-ES')}</strong></span>
                              <span>• Mes pico: <strong style="color:#f4f0e8;">${esc(ar.peakMonth)}</strong></span>
                              <span>• Racha máx: <strong style="color:#f4f0e8;">${ar.longestStreakDays} días</strong></span>
                              <span>• Himno: <strong style="color:#f4f0e8;">${esc(ar.topTrack?.track || '—')}</strong></span>
                            </div>
                          </div>
                          <button type="button" class="holo-dl-btn" data-dl-card="${i}">
                            ↓ DESCARGAR CARTA PNG
                          </button>
                        </div>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        `;
      }

      /* 09: 3D INTERACTIVE DIGITAL RECORD CRATE (TOP 8 ALBUMS) */
      case 8: {
        const albums = report.topAlbums.slice(0, 8);
        const cur = albums[crateIndex] || albums[0];
        const session = report.bestAlbumSession;
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>09 / ${TOTAL_SLIDES}</strong><span>CAJÓN DE VINILOS 3D · TOP ÁLBUMES</span></div>
            <div class="crate-layout">
              <div class="crate-stage" id="crate-stage">
                ${
                  albums.length > 0
                    ? albums
                        .map(
                          (al, i) => `
                      <div class="crate-sleeve" data-crate-idx="${i}">
                        <img src="${esc(sleeveSrc(al.artwork, al.album, al.artist))}"
                          data-fb-title="${esc(al.album)}" data-fb-sub="${esc(al.artist)}" alt="${esc(al.album)}" />
                      </div>
                    `
                        )
                        .join('')
                    : `<p class="slide-subcopy">Sin etiquetas de álbum en este archivo.</p>`
                }
              </div>

              <div style="display:flex; flex-direction:column; gap:14px;">
                ${
                  cur
                    ? `
                  <span id="crate-rank" class="mono" style="font-size:0.76rem; color:var(--stage-accent); font-weight:700;">VINILO #0${cur.rank} DE 0${albums.length}</span>
                  <h2 id="crate-title" class="slide-headline" style="font-size:clamp(2.2rem,4.4vw,3.7rem);">${esc(cur.album)}</h2>
                  <div id="crate-artist" style="font-size:1.15rem; color:var(--stage-muted);">${esc(cur.artist)}</div>
                  <div id="crate-meta" class="mono" style="font-size:0.82rem; color:var(--stage-ink);">
                    ${cur.count.toLocaleString('es-ES')} scrobbles · ${cur.uniqueTracks} temas distintos${cur.releaseYear ? ` · ${cur.releaseYear}` : ''}
                  </div>
                  <div class="crate-controls">
                    <button type="button" id="crate-prev-btn" class="stage-ghost-btn">← Disco anterior</button>
                    <button type="button" id="crate-next-btn" class="stage-cta-btn">Pasar vinilo →</button>
                  </div>
                `
                    : ''
                }
                <div style="margin-top:8px; padding:14px 16px; border-radius:12px; background:var(--stage-surface); border:1px solid var(--stage-border); font-size:0.86rem;">
                  <strong style="color:var(--stage-accent);">${t.albumPuristSessions} sesiones de álbum completo</strong> (5+ temas seguidos)${
                    session ? ` · Récord: <em>${esc(session.album)}</em> (${session.tracksInRow} seguidas el ${esc(formatDateES(session.date))}).` : '.'
                  }
                </div>
              </div>
            </div>
          </div>
        `;
      }

      /* 10: 12 MONTHLY ERAS */
      case 9: {
        const maxM = Math.max(...report.months.map((m) => m.count), 1);
        const sel = report.months[selectedMonthIdx] || report.months[0];
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>10 / ${TOTAL_SLIDES}</strong><span>TUS 12 ERAS MUSICALES · MES A MES</span></div>
            <h2 class="slide-headline">Doce capítulos, doce <em>atmósferas</em> distintas.</h2>

            <div class="eras-bars" role="tablist" aria-label="Seleccionar mes">
              ${report.months
                .map((m) => {
                  const pct = m.count > 0 ? Math.max(8, Math.round((m.count / maxM) * 100)) : 2;
                  const cls = `era-col ${m.isPeak ? 'peak' : ''} ${m.index === selectedMonthIdx ? 'selected' : ''}`;
                  return `
                    <button type="button" class="${cls}" data-month-idx="${m.index}" role="tab" aria-selected="${m.index === selectedMonthIdx}">
                      <span class="era-bar-num tabular">${m.count || ''}</span>
                      <span class="era-bar-stick" style="height:${pct}%"></span>
                      <span class="era-bar-label">${m.short}</span>
                    </button>
                  `;
                })
                .join('')}
            </div>

            <div class="era-detail-card">
              ${
                sel && sel.count > 0
                  ? `
                <img class="era-detail-art" src="${esc(sleeveSrc(sel.artwork, sel.topArtist?.artist || sel.name, sel.name))}"
                  data-fb-title="${esc(sel.topArtist?.artist || sel.name)}" data-fb-sub="${esc(sel.short)}" alt="${esc(sel.name)}" />
                <div style="min-width:0; flex:1;">
                  <div class="mono" style="font-size:0.72rem; color:var(--stage-accent); font-weight:700;">
                    ${esc(sel.name.toUpperCase())} ${sel.isPeak ? '· MES PICO' : ''} · ${sel.count.toLocaleString('es-ES')} SCROBBLES
                  </div>
                  <div style="font-family:var(--font-serif); font-size:2rem; line-height:1.05;">Era ${esc(sel.topArtist?.artist || 'Variada')}</div>
                  <div style="font-size:0.86rem; color:var(--stage-muted); margin-top:4px;">
                    ${sel.topTrack ? `Tema rey: <strong style="color:var(--stage-ink);">${esc(sel.topTrack.track)}</strong> (${sel.topTrack.count}×)` : ''}
                    ${sel.topAlbum ? ` · Álbum: <strong style="color:var(--stage-ink);">${esc(sel.topAlbum.album)}</strong>` : ''}
                  </div>
                </div>
                ${miniPlayHtml(sel.previewUrl, sel.topTrack?.track || sel.topArtist?.artist || sel.name, sel.topArtist?.artist || '')}
              `
                  : `<div><strong>${esc(sel?.name || '')}</strong> · Sin scrobbles registrados.</div>`
              }
            </div>
          </div>
        `;
      }

      /* 11: SOUND STATUS & LISTENING PLACE (WRAPPED 2026!) */
      case 10:
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>11 / ${TOTAL_SLIDES}</strong><span>QUÍMICA MUSICAL · SOUND STATUS & LUGAR DE ESCUCHA</span></div>
            <h2 class="slide-headline">Tu relación con la música y <em>dónde vive</em> tu sonido.</h2>

            <div class="duo-editorial-grid">
              <article class="editorial-feature-box">
                <span class="mono" style="font-size:0.72rem; color:var(--stage-accent); font-weight:700;">${esc(report.soundStatus.badge)}</span>
                <div class="feature-big-title">${report.soundStatus.emoji} ${esc(report.soundStatus.status)}</div>
                <p style="font-size:0.95rem; color:var(--stage-muted); line-height:1.6;">${esc(report.soundStatus.desc)}</p>
              </article>

              <article class="editorial-feature-box">
                <span class="mono" style="font-size:0.72rem; color:var(--stage-accent); font-weight:700;">${esc(report.listeningPlace.tag)}</span>
                <div class="feature-big-title">${esc(report.listeningPlace.name)}</div>
                <p style="font-size:0.88rem; color:var(--stage-ink); font-style:italic;">“${esc(report.listeningPlace.vibe)}”</p>
                <p style="font-size:0.88rem; color:var(--stage-muted); line-height:1.55;">${esc(report.listeningPlace.why)}</p>
              </article>
            </div>
          </div>
        `;

      /* 12: 24H CIRCADIAN CLOCK & STREAKS */
      case 11:
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>12 / ${TOTAL_SLIDES}</strong><span>RITMO CIRCADIANO & RÉCORDS</span></div>
            <h2 class="slide-headline">${esc(report.chronotype.label)}</h2>
            <div class="clock-grid">
              <div style="max-width:320px; width:100%; margin:0 auto;">
                ${buildRadialClockSVG(report.hours, report.peakHour)}
              </div>
              <div style="display:flex; flex-direction:column; gap:14px;">
                <p class="slide-subcopy">${esc(report.chronotype.desc)}</p>
                <div class="clock-stats-grid">
                  <div class="clock-stat-box">
                    <span class="clock-stat-label">Racha más larga</span>
                    <span class="clock-stat-num" style="color:var(--stage-accent);">${report.longestStreak.days} días</span>
                    <span style="font-size:0.78rem; color:var(--stage-muted);">${esc(formatDateES(report.longestStreak.startDate))} → ${esc(formatDateES(report.longestStreak.endDate))}</span>
                  </div>
                  <div class="clock-stat-box">
                    <span class="clock-stat-label">Día más intenso</span>
                    <span class="clock-stat-num">${report.peakDay?.count || 0} scrobbles</span>
                    <span style="font-size:0.78rem; color:var(--stage-muted);">${esc(formatDateES(report.peakDay?.date))} · ${esc(report.peakDay?.topArtist || '')}</span>
                  </div>
                  <div class="clock-stat-box">
                    <span class="clock-stat-label">Número de Eddington</span>
                    <span class="clock-stat-num" style="color:#E5A93C;">E = ${t.eddington}</span>
                    <span style="font-size:0.78rem; color:var(--stage-muted);">${t.eddington} días con ≥${t.eddington} temas</span>
                  </div>
                  <div class="clock-stat-box">
                    <span class="clock-stat-label">Mayor bucle seguido</span>
                    <span class="clock-stat-num">${report.bestLoop ? `${report.bestLoop.count}×` : '—'}</span>
                    <span style="font-size:0.78rem; color:var(--stage-muted);">${report.bestLoop ? esc(report.bestLoop.track) : 'Siempre variado'}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        `;

      /* 13: ARCHETYPE RADAR & YEAR AS A BOOK */
      case 12:
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>13 / ${TOTAL_SLIDES}</strong><span>ARQUETIPO SONORO & TU AÑO COMO LIBRO</span></div>
            <div class="archetype-grid">
              <div style="display:flex; flex-direction:column; gap:14px;">
                <span class="mono" style="font-size:0.74rem; color:var(--stage-accent); font-weight:700;">${esc(report.archetype.code)}</span>
                <h2 class="slide-headline" style="font-size:clamp(2.2rem,4vw,3.5rem);">${esc(report.archetype.title)}</h2>
                <p style="font-size:1.05rem; font-weight:600;">${esc(report.archetype.tagline)}</p>
                <p class="slide-subcopy">${esc(report.archetype.story)}</p>
              </div>

              <div>
                ${buildArchetypeRadarSVG(report.archetype.axes, true)}
              </div>

              <div class="book-3d" title="Tu año convertido en edición literaria">
                <span class="book-edition">${esc(report.yearAsBook.edition)}</span>
                <div style="display:flex; flex-direction:column; gap:8px;">
                  <div class="book-title">${esc(report.yearAsBook.title)}</div>
                  <div class="book-sub">${esc(report.yearAsBook.subtitle)}</div>
                </div>
                <div class="book-author">POR ${esc(report.yearAsBook.author).toUpperCase()}</div>
              </div>
            </div>
          </div>
        `;

      /* 14: GRAND FINALE */
      case 13:
      default:
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>14 / ${TOTAL_SLIDES}</strong><span>LADO B · PRESUME TU REWIND ${esc(yearLabel)}</span></div>
            <div class="finale-grid">
              <div style="display:flex; flex-direction:column; gap:18px;">
                <h2 class="slide-headline">Tu Rewind ${esc(yearLabel)} ya está <em>listo para compartir</em>.</h2>
                <p class="slide-subcopy">
                  Descarga pósters HD en 4 estilos (Vinilo Editorial, Póster de Festival, Recibo de Disquería y Resumen 2×2), guarda tus Cartas Holográficas 3D o explora tu calendario completo de 365 días.
                </p>
                <div style="display:flex; flex-wrap:wrap; gap:10px; margin-top:4px;">
                  <button type="button" id="finale-open-cards" class="stage-cta-btn">
                    Estudio de Tarjetas PNG →
                  </button>
                  <button type="button" id="finale-open-archive" class="stage-ghost-btn">
                    Explorar Anuario 365 Días
                  </button>
                  <button type="button" id="finale-confetti-btn" class="stage-ghost-btn">
                    🎉 Celebrar
                  </button>
                </div>
              </div>

              <div class="cover-first-card">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <span class="mono" style="font-size:0.72rem; color:var(--stage-accent); font-weight:700;">REWIND ${esc(yearLabel)} · @${esc(report.username)}</span>
                  <span class="mono" style="font-size:0.72rem; color:var(--stage-muted);">EDAD MUSICAL ${report.listeningAge.age}</span>
                </div>
                <div style="display:flex; align-items:center; gap:14px;">
                  <img style="width:76px; height:76px; border-radius:10px; object-fit:cover;"
                    src="${esc(sleeveSrc(topAlbum?.artwork || topArtist?.artwork, topArtist?.artist, yearLabel))}"
                    data-fb-title="${esc(topArtist?.artist || 'LFM')}" data-fb-sub="${esc(yearLabel)}" alt="" />
                  <div>
                    <div class="mono" style="font-size:0.68rem; color:var(--stage-muted);">ARTISTA #1 · ${esc(report.soundStatus.status).toUpperCase()}</div>
                    <div style="font-family:var(--font-serif); font-size:1.85rem; line-height:1.05;">${esc(topArtist?.artist || '')}</div>
                    <div class="mono" style="font-size:0.72rem; color:#E5A93C; margin-top:2px;">${esc(report.archetype.title)}</div>
                  </div>
                </div>
                <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:10px; padding-top:12px; border-top:1px solid var(--stage-border);">
                  <div>
                    <div class="mono" style="font-size:1.1rem; font-weight:700;">${t.scrobbles.toLocaleString('es-ES')}</div>
                    <div class="mono" style="font-size:0.65rem; color:var(--stage-muted);">SCROBBLES</div>
                  </div>
                  <div>
                    <div class="mono" style="font-size:1.1rem; font-weight:700;">${t.estimatedHours}h</div>
                    <div class="mono" style="font-size:0.65rem; color:var(--stage-muted);">HORAS</div>
                  </div>
                  <div>
                    <div class="mono" style="font-size:1.1rem; font-weight:700;">E=${t.eddington}</div>
                    <div class="mono" style="font-size:0.65rem; color:var(--stage-muted);">EDDINGTON</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        `;
    }
  }

  function renderCurrentSlide({ autoCueAudio = false } = {}) {
    stopSprintTimer();

    const cfg = SLIDE_CONFIGS[currentSlide] || SLIDE_CONFIGS[0];
    shellEl.className = `story-shell ${cfg.stage}`;

    // Dynamic album mood color on Track #1 slide
    const mood = currentSlide === 5 ? report.palette.track?.css || '#E03A24' : '#E03A24';
    shellEl.style.setProperty('--mood-color', mood);

    visualizer.setScene(cfg.viz);

    // Update progress bar
    progressBarEl.innerHTML = Array.from({ length: TOTAL_SLIDES }, (_, i) => {
      const cls = i < currentSlide ? 'done' : i === currentSlide ? 'active' : '';
      return `<button type="button" class="story-seg ${cls}" data-goto="${i}" aria-label="Capítulo ${i + 1} de ${TOTAL_SLIDES}"><span class="story-seg-fill"></span></button>`;
    }).join('');

    progressBarEl.querySelectorAll('[data-goto]').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentSlide = Number(btn.getAttribute('data-goto'));
        renderCurrentSlide({ autoCueAudio: true });
      });
    });

    // Render slide body
    stageWrapEl.innerHTML = renderSlideContent(currentSlide);
    attachImageFallbacks(stageWrapEl);
    animateCounters(stageWrapEl);

    // Update HUD buttons
    prevBtn.disabled = currentSlide === 0;
    nextBtn.textContent = currentSlide === TOTAL_SLIDES - 1 ? 'Ir a Tarjetas PNG →' : 'Siguiente →';
    counterEl.textContent = `${String(currentSlide + 1).padStart(2, '0')} / ${TOTAL_SLIDES}`;
    syncSoundtrackButton();
    renderReceiptOverlay();

    // Auto-cue chapter soundtrack if enabled by user
    if (autoCueAudio && audioPlayer.getState().soundtrackEnabled) {
      const cue = getSlideSoundtrackCue(currentSlide);
      if (cue) audioPlayer.play(cue);
    }

    // Bind interactive slide widgets
    bindSlideInteractions();
  }

  function bindSlideInteractions() {
    // Slide 01 CTA buttons
    stageWrapEl.querySelector('#intro-start-sound-btn')?.addEventListener('click', () => {
      audioPlayer.setSoundtrackEnabled(true);
      const cue = getSlideSoundtrackCue(0) || getSlideSoundtrackCue(5);
      if (cue) audioPlayer.play(cue);
      syncSoundtrackButton();
      next();
    });
    stageWrapEl.querySelector('#intro-start-silent-btn')?.addEventListener('click', () => next());

    // Slide 03 Listening Age slider + reveal
    const ageSlider = stageWrapEl.querySelector('#age-slider');
    const ageDisplay = stageWrapEl.querySelector('#age-guess-display');
    ageSlider?.addEventListener('input', (e) => {
      ageGuess = Number(e.target.value);
      if (ageDisplay) ageDisplay.textContent = String(ageGuess);
    });
    stageWrapEl.querySelector('#reveal-age-btn')?.addEventListener('click', () => {
      ageRevealed = true;
      if (Math.abs(ageGuess - report.listeningAge.age) <= 5) {
        visualizer.triggerConfetti(0.55, 0.45);
      }
      renderCurrentSlide();
    });
    stageWrapEl.querySelector('#retry-age-btn')?.addEventListener('click', () => {
      ageRevealed = false;
      renderCurrentSlide();
    });

    // Slide 05 Top Song Quiz
    stageWrapEl.querySelectorAll('[data-quiz-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (quizChoice !== null) return;
        quizChoice = Number(btn.getAttribute('data-quiz-idx'));
        visualizer.triggerConfetti(0.5, 0.4);
        if (report.topTracks[0]?.previewUrl) {
          audioPlayer.setSoundtrackEnabled(true);
          audioPlayer.play({
            url: report.topTracks[0].previewUrl,
            track: report.topTracks[0].track,
            artist: report.topTracks[0].artist,
          });
        }
        renderCurrentSlide();
      });
    });
    stageWrapEl.querySelector('#quiz-continue-btn')?.addEventListener('click', () => next());

    // Slide 07 Top Artist Sprint live bar-chart race
    if (currentSlide === 6) {
      updateSprintDOM();
      if (sprintMonth >= 11) sprintMonth = 0;
      startSprintRace();

      stageWrapEl.querySelector('#sprint-play-btn')?.addEventListener('click', () => {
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

      stageWrapEl.querySelector('#sprint-slider')?.addEventListener('input', (e) => {
        sprintPlaying = false;
        stopSprintTimer();
        sprintMonth = Number(e.target.value);
        updateSprintDOM();
      });
    }

    // Slide 08 3D Holographic Trading Cards (tilt + flip + PNG download)
    stageWrapEl.querySelectorAll('.holo-card').forEach((card) => {
      const idx = Number(card.getAttribute('data-holo-idx'));

      card.addEventListener('mousemove', (e) => {
        if (card.classList.contains('flipped')) return;
        const rect = card.getBoundingClientRect();
        const px = (e.clientX - rect.left) / rect.width;
        const py = (e.clientY - rect.top) / rect.height;
        const rx = (0.5 - py) * 20;
        const ry = (px - 0.5) * 22;
        card.style.setProperty('--rx', `${rx.toFixed(1)}deg`);
        card.style.setProperty('--ry', `${ry.toFixed(1)}deg`);
        card.style.setProperty('--mx', `${(px * 100).toFixed(0)}%`);
        card.style.setProperty('--my', `${(py * 100).toFixed(0)}%`);
      });

      card.addEventListener('mouseleave', () => {
        card.style.setProperty('--rx', '0deg');
        card.style.setProperty('--ry', '0deg');
      });

      card.addEventListener('click', (e) => {
        if (e.target.closest('[data-dl-card]')) return;
        if (flippedCards.has(idx)) flippedCards.delete(idx);
        else flippedCards.add(idx);
        card.classList.toggle('flipped');
      });
    });

    stageWrapEl.querySelectorAll('[data-dl-card]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = Number(btn.getAttribute('data-dl-card'));
        const ar = report.topArtists[idx];
        if (ar) downloadArtistTradingCard(ar, report);
      });
    });

    // Slide 09 3D Interactive Record Crate
    if (currentSlide === 8) {
      const albums = report.topAlbums.slice(0, 8);
      updateCrateDOM();

      stageWrapEl.querySelector('#crate-next-btn')?.addEventListener('click', () => {
        if (!albums.length) return;
        crateIndex = (crateIndex + 1) % albums.length;
        updateCrateDOM();
      });
      stageWrapEl.querySelector('#crate-prev-btn')?.addEventListener('click', () => {
        if (!albums.length) return;
        crateIndex = (crateIndex - 1 + albums.length) % albums.length;
        updateCrateDOM();
      });
      stageWrapEl.querySelectorAll('.crate-sleeve').forEach((el) => {
        el.addEventListener('click', () => {
          const i = Number(el.getAttribute('data-crate-idx'));
          if (i === crateIndex) {
            crateIndex = (crateIndex + 1) % albums.length;
          } else {
            crateIndex = i;
          }
          updateCrateDOM();
        });
      });
    }

    // Slide 10 Monthly Eras
    stageWrapEl.querySelectorAll('[data-month-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedMonthIdx = Number(btn.getAttribute('data-month-idx'));
        renderCurrentSlide({ autoCueAudio: true });
      });
    });

    // Slide 14 Finale
    if (currentSlide === 13) {
      visualizer.triggerConfetti(0.5, 0.35);
      stageWrapEl.querySelector('#finale-open-cards')?.addEventListener('click', () => onOpenCards?.());
      stageWrapEl.querySelector('#finale-open-archive')?.addEventListener('click', () => onOpenArchive?.());
      stageWrapEl.querySelector('#finale-confetti-btn')?.addEventListener('click', () => visualizer.triggerConfetti(0.5, 0.4));
    }

    // Audio preview buttons across any slide
    stageWrapEl.querySelectorAll('[data-preview-url]').forEach((btn) => {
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

  function syncSoundtrackButton() {
    const st = audioPlayer.getState();
    soundtrackBtn.textContent = st.soundtrackEnabled ? (st.isPlaying ? '🔊 Sonando' : '🔊 Audio ON') : '🔇 Audio OFF';
  }

  function prev() {
    if (currentSlide > 0) {
      currentSlide--;
      renderCurrentSlide({ autoCueAudio: true });
    }
  }

  function next() {
    if (currentSlide < TOTAL_SLIDES - 1) {
      currentSlide++;
      renderCurrentSlide({ autoCueAudio: true });
    } else {
      onOpenCards?.();
    }
  }

  prevBtn.addEventListener('click', prev);
  nextBtn.addEventListener('click', next);
  receiptBtn.addEventListener('click', () => {
    receiptOpen = !receiptOpen;
    renderReceiptOverlay();
  });
  soundtrackBtn.addEventListener('click', () => {
    const st = audioPlayer.getState();
    if (st.soundtrackEnabled) {
      audioPlayer.setSoundtrackEnabled(false);
    } else {
      audioPlayer.setSoundtrackEnabled(true);
      const cue = getSlideSoundtrackCue(currentSlide) || getSlideSoundtrackCue(5) || getSlideSoundtrackCue(0);
      if (cue) audioPlayer.play(cue);
    }
    syncSoundtrackButton();
  });

  // Keyboard & touch swipe
  const onKeyDown = (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (e.key === 'Escape' && receiptOpen) {
      receiptOpen = false;
      renderReceiptOverlay();
      return;
    }
    if (e.key === 'ArrowRight' || e.key === ' ') {
      e.preventDefault();
      next();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      prev();
    }
  };

  let touchStartX = 0;
  const onTouchStart = (e) => { touchStartX = e.changedTouches[0].clientX; };
  const onTouchEnd = (e) => {
    const dx = e.changedTouches[0].clientX - touchStartX;
    if (Math.abs(dx) > 60) {
      if (dx < 0) next();
      else prev();
    }
  };

  window.addEventListener('keydown', onKeyDown);
  container.addEventListener('touchstart', onTouchStart, { passive: true });
  container.addEventListener('touchend', onTouchEnd, { passive: true });

  const unsubAudio = audioPlayer.subscribe(() => {
    syncSoundtrackButton();
    const state = audioPlayer.getState();
    stageWrapEl.querySelectorAll('[data-preview-url]').forEach((btn) => {
      const url = btn.getAttribute('data-preview-url');
      const active = state.isPlaying && state.current?.url === url;
      btn.classList.toggle('playing', active);
      if (btn.classList.contains('mini-play-btn')) {
        btn.textContent = active ? '❚❚' : '▶';
      } else if (btn.classList.contains('genre-pillar')) {
        const lbl = btn.querySelector('.genre-pillar-sample span');
        if (lbl) lbl.textContent = active ? '❚❚ SONANDO' : '▶ OÍR MUESTRA';
      }
    });
  });

  renderCurrentSlide();

  return {
    refresh: () => {
      // Refresh non-destructively when background enrichment finishes (avoid interrupting active quiz/race)
      if (currentSlide !== 6) {
        renderCurrentSlide({ autoCueAudio: false });
      }
    },
    destroy: () => {
      stopSprintTimer();
      visualizer.destroy();
      window.removeEventListener('keydown', onKeyDown);
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchend', onTouchEnd);
      unsubAudio();
    },
  };
}
