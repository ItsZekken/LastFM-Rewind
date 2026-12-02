import { formatDateES, formatFullDateES } from '../data/analytics.js';
import { generateFallbackSleeve } from '../data/enrichment.js';
import { audioPlayer } from './audioPlayer.js';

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
    const duration = 850;
    const start = performance.now();

    function tick(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const val = target * eased;
      el.textContent = decimals > 0
        ? val.toLocaleString('es-ES', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
        : Math.round(val).toLocaleString('es-ES');
      if (t < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });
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
    const stroke = isPeak ? 'hsl(7, 75%, 51%)' : ratio > 0.6 ? 'hsl(38, 76%, 57%)' : 'hsla(38, 33%, 94%, 0.45)';
    const width = isPeak ? 6 : 4;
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
      <circle cx="160" cy="160" r="124" fill="none" stroke="hsla(38, 30%, 92%, 0.08)" stroke-width="1"/>
      <circle cx="160" cy="160" r="85" fill="none" stroke="hsla(38, 30%, 92%, 0.06)" stroke-width="1" stroke-dasharray="3 4"/>
      <circle cx="160" cy="160" r="44" fill="hsl(40, 7%, 9%)" stroke="hsla(38, 30%, 92%, 0.14)" stroke-width="1"/>
      ${bars}
      <text x="160" y="156" text-anchor="middle" fill="hsl(38, 33%, 94%)" font-family="Space Grotesk, sans-serif" font-weight="700" font-size="22">${String(peakHour).padStart(2, '0')}:00</text>
      <text x="160" y="175" text-anchor="middle" fill="hsl(36, 10%, 64%)" font-family="JetBrains Mono, monospace" font-size="9" letter-spacing="1.5">HORA PICO</text>
      ${markers
        .map(
          (m) =>
            `<text x="${m.x}" y="${m.y}" text-anchor="middle" fill="hsl(36, 10%, 64%)" font-family="JetBrains Mono, monospace" font-size="11">${m.label}</text>`
        )
        .join('')}
    </svg>
  `;
}

function buildArchetypeRadarSVG(axes) {
  const cx = 165;
  const cy = 160;
  const maxR = 104;
  const n = axes.length;

  const pointAt = (idx, radius) => {
    const angle = ((idx / n) * Math.PI * 2) - Math.PI / 2;
    return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
  };

  const rings = [0.33, 0.66, 1]
    .map((scale) => {
      const pts = axes.map((_, i) => pointAt(i, maxR * scale).map((v) => v.toFixed(1)).join(',')).join(' ');
      return `<polygon points="${pts}" fill="none" stroke="hsla(38, 30%, 92%, 0.11)" stroke-width="1"/>`;
    })
    .join('');

  const spokes = axes
    .map((_, i) => {
      const [x, y] = pointAt(i, maxR);
      return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="hsla(38, 30%, 92%, 0.09)" stroke-width="1"/>`;
    })
    .join('');

  const valuePts = axes
    .map((a, i) => pointAt(i, Math.max(18, (a.value / 100) * maxR)).map((v) => v.toFixed(1)).join(','))
    .join(' ');

  const dots = axes
    .map((a, i) => {
      const [x, y] = pointAt(i, Math.max(18, (a.value / 100) * maxR));
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="hsl(7, 75%, 51%)" stroke="hsl(38, 33%, 94%)" stroke-width="1.5"/>`;
    })
    .join('');

  const labels = axes
    .map((a, i) => {
      const [x, y] = pointAt(i, maxR + 24);
      const anchor = x < cx - 15 ? 'end' : x > cx + 15 ? 'start' : 'middle';
      return `
        <text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" fill="hsl(38, 33%, 94%)" font-family="JetBrains Mono, monospace" font-size="10.5">${esc(a.label.toUpperCase())}</text>
        <text x="${x.toFixed(1)}" y="${(y + 13).toFixed(1)}" text-anchor="${anchor}" fill="hsl(38, 76%, 57%)" font-family="JetBrains Mono, monospace" font-size="10">${a.value}%</text>
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 330 325" width="100%" aria-label="Gráfico de personalidad musical en 5 ejes">
      ${rings}
      ${spokes}
      <polygon points="${valuePts}" fill="hsla(7, 75%, 51%, 0.24)" stroke="hsl(7, 75%, 51%)" stroke-width="2.2"/>
      ${dots}
      ${labels}
    </svg>
  `;
}

function getFlightEquivalent(hours) {
  if (hours >= 800) return `Equivalente a cruzar el Atlántico en avión ${Math.round(hours / 8)} veces sin quitarte los audífonos.`;
  if (hours >= 300) return `Equivalente a ${Math.round(hours / 2)} películas completas — solo que elegiste tu propia banda sonora.`;
  if (hours >= 80) return `Más de ${Math.round(hours / 24)} días enteros de música ininterrumpida en tus oídos.`;
  return `Cada minuto contado con precisión desde tu biblioteca personal.`;
}

export function createStoryView(container, report, { onOpenCards, onOpenArchive }) {
  const TOTAL_SLIDES = 11;
  let currentSlide = 0;
  let selectedMonthIdx = report.months.findIndex((m) => m.isPeak);
  if (selectedMonthIdx < 0) {
    selectedMonthIdx = report.months.findIndex((m) => m.count > 0);
  }
  if (selectedMonthIdx < 0) selectedMonthIdx = 0;

  const yearLabel = report.year === 'all' ? 'HISTÓRICO' : String(report.year);

  function getSlideMood(idx) {
    if (idx === 2 || idx === 3) return report.palette.track?.css || 'hsl(7, 75%, 51%)';
    if (idx === 4 || idx === 5) return report.palette.artist?.css || 'hsl(38, 76%, 57%)';
    if (idx === 6) return report.palette.album?.css || 'hsl(153, 46%, 52%)';
    if (idx === 9) return 'hsl(38, 76%, 57%)';
    return 'hsl(7, 75%, 51%)';
  }

  function renderSlideHTML(idx) {
    const t = report.totals;
    const topTrack = report.topTracks[0];
    const topArtist = report.topArtists[0];
    const topAlbum = report.topAlbums[0];
    const fs = report.firstScrobble;
    const playerState = audioPlayer.getState();

    const playBtnHtml = (url, track, artist, label = 'Escuchar preview 30s') => {
      if (!url) return '';
      const active = playerState.isPlaying && playerState.current?.url === url;
      return `
        <button type="button" class="preview-play-btn ${active ? 'playing' : ''}"
          data-preview-url="${esc(url)}" data-preview-track="${esc(track)}" data-preview-artist="${esc(artist)}">
          <span>${active ? '❚❚' : '▶'}</span>
          <span>${active ? 'Pausar preview' : label}</span>
        </button>
      `;
    };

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
      /* 01: OPENING COVER */
      case 0:
        return `
          <div class="story-slide">
            <div class="cover-grid">
              <div style="display:flex; flex-direction:column; gap:18px;">
                <div class="slide-eyebrow"><strong>01 / 11</strong><span>LADO A · EDICIÓN PERSONALIZADA</span></div>
                <div class="cover-year-huge tabular">${esc(yearLabel)}</div>
                <h1 class="slide-headline">El año sonoro de <em>@${esc(report.username)}</em></h1>
                <p class="slide-subcopy">
                  Lejos de algoritmos cerrados, este es el registro fiel de cada álbum, cada madrugada y cada obsesión que guardaste en tus scrobbles.
                </p>
              </div>
              <div class="cover-first-card">
                <span class="field-label">LA PRIMERA CANCIÓN QUE ABRIÓ TU ${esc(yearLabel)}</span>
                <div class="cover-first-row">
                  <img class="cover-first-art" src="${esc(sleeveSrc(fs.artwork, fs.track, fs.artist))}"
                    data-fb-title="${esc(fs.track)}" data-fb-sub="${esc(fs.artist)}" alt="${esc(fs.track)}" />
                  <div class="cover-first-meta">
                    <div class="cover-first-track">${esc(fs.track)}</div>
                    <div class="cover-first-artist">${esc(fs.artist)}</div>
                    <div class="cover-first-date">${esc(formatFullDateES(fs.ts))}</div>
                  </div>
                </div>
                ${playBtnHtml(fs.previewUrl, fs.track, fs.artist, 'Revivir el primer tema (30s)')}
              </div>
            </div>
          </div>
        `;

      /* 02: VOLUME & TIME */
      case 1:
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>02 / 11</strong><span>EL PULSO DEL AÑO</span></div>
            <div class="volume-hero-row">
              <div>
                <div class="mega-stat-value" data-count-to="${t.scrobbles}">${t.scrobbles.toLocaleString('es-ES')}</div>
                <div class="mega-stat-unit">SCROBBLES REGISTRADOS EN ${esc(yearLabel)}</div>
              </div>
              <p class="slide-subcopy">
                Aproximadamente <strong style="color:var(--ink-primary);">${t.estimatedHours.toLocaleString('es-ES')} horas</strong> (${t.estimatedDays} días completos) con música sonando. ${getFlightEquivalent(t.estimatedHours)}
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
                <span class="metric-cell-label">Scrobbles / día activo</span>
              </div>
            </div>
          </div>
        `;

      /* 03: #1 TRACK SPOTLIGHT */
      case 2:
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>03 / 11</strong><span>TU OBSESIÓN #1 DEL AÑO</span></div>
            <div class="spotlight-grid">
              <div class="vinyl-sleeve-wrap">
                <div class="vinyl-disc-peek" aria-hidden="true"></div>
                <img class="sleeve-art" src="${esc(sleeveSrc(topTrack.artwork, topTrack.track, topTrack.artist))}"
                  data-fb-title="${esc(topTrack.track)}" data-fb-sub="${esc(topTrack.artist)}" alt="${esc(topTrack.track)}" />
              </div>
              <div class="spotlight-details">
                <h2 class="spotlight-title">${esc(topTrack.track)}</h2>
                <div class="spotlight-artist">${esc(topTrack.artist)}${topTrack.album ? ` · ${esc(topTrack.album)}` : ''}</div>
                <div class="spotlight-stats-row">
                  <div class="stat-chip">
                    <span class="stat-chip-val" data-count-to="${topTrack.count}">${topTrack.count}</span>
                    <span class="stat-chip-lbl">Reproducciones</span>
                  </div>
                  <div class="stat-chip">
                    <span class="stat-chip-val">${esc(formatDateES(topTrack.firstTs))}</span>
                    <span class="stat-chip-lbl">Primera escucha</span>
                  </div>
                  <div class="stat-chip">
                    <span class="stat-chip-val">${topTrack.monthsActive} ${topTrack.monthsActive === 1 ? 'mes' : 'meses'}</span>
                    <span class="stat-chip-lbl">Te acompañó</span>
                  </div>
                  ${
                    topTrack.peakDayCount > 1
                      ? `
                    <div class="stat-chip">
                      <span class="stat-chip-val">${topTrack.peakDayCount}×</span>
                      <span class="stat-chip-lbl">Pico el ${esc(formatDateES(topTrack.peakDay))}</span>
                    </div>
                  `
                      : ''
                  }
                </div>
                ${playBtnHtml(topTrack.previewUrl, topTrack.track, topTrack.artist, 'Escuchar tu canción #1 (30s)')}
              </div>
            </div>
          </div>
        `;

      /* 04: TOP 5 TRACKS */
      case 3: {
        const list = report.topTracks.slice(0, 5);
        const maxC = list[0]?.count || 1;
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>04 / 11</strong><span>LA ROTACIÓN PRINCIPAL · TOP 5 CANCIONES</span></div>
            <h2 class="slide-headline">Las cinco canciones que <em>marcaron</em> el año.</h2>
            <div class="rank-list">
              ${list
                .map(
                  (tr) => `
                <div class="rank-row">
                  <span class="rank-num">0${tr.rank}</span>
                  <img class="rank-thumb" src="${esc(sleeveSrc(tr.artwork, tr.track, tr.artist))}"
                    data-fb-title="${esc(tr.track)}" data-fb-sub="${esc(tr.artist)}" alt="${esc(tr.track)}" />
                  <div class="rank-info">
                    <span class="rank-title">${esc(tr.track)}</span>
                    <span class="rank-sub">${esc(tr.artist)}${tr.album ? ` · ${esc(tr.album)}` : ''}</span>
                  </div>
                  <div class="rank-bar-wrap">
                    <div class="rank-bar-track"><div class="rank-bar-fill" style="width:${Math.round((tr.count / maxC) * 100)}%"></div></div>
                    <span class="rank-count">${tr.count}×</span>
                  </div>
                  ${miniPlayHtml(tr.previewUrl, tr.track, tr.artist)}
                </div>
              `
                )
                .join('')}
            </div>
          </div>
        `;
      }

      /* 05: #1 ARTIST SPOTLIGHT */
      case 4:
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>05 / 11</strong><span>EN LA CIMA DE TU BIBLIOTECA · ARTISTA #1</span></div>
            <div class="spotlight-grid">
              <div class="vinyl-sleeve-wrap">
                <div class="vinyl-disc-peek" aria-hidden="true"></div>
                <img class="sleeve-art" src="${esc(sleeveSrc(topArtist.artwork, topArtist.artist, topArtist.peakMonth))}"
                  data-fb-title="${esc(topArtist.artist)}" data-fb-sub="ARTISTA #1" alt="${esc(topArtist.artist)}" />
              </div>
              <div class="spotlight-details">
                <h2 class="spotlight-title">${esc(topArtist.artist)}</h2>
                <div class="spotlight-artist">
                  Representó el <strong style="color:var(--accent-amber);">${topArtist.share.toFixed(1)}%</strong> de todo lo que escuchaste en ${esc(yearLabel)}.
                </div>
                <div class="spotlight-stats-row">
                  <div class="stat-chip">
                    <span class="stat-chip-val" data-count-to="${topArtist.count}">${topArtist.count.toLocaleString('es-ES')}</span>
                    <span class="stat-chip-lbl">Scrobbles</span>
                  </div>
                  <div class="stat-chip">
                    <span class="stat-chip-val">${topArtist.uniqueTracks}</span>
                    <span class="stat-chip-lbl">Temas distintos</span>
                  </div>
                  <div class="stat-chip">
                    <span class="stat-chip-val">${esc(topArtist.peakMonth)}</span>
                    <span class="stat-chip-lbl">Mes pico</span>
                  </div>
                  <div class="stat-chip">
                    <span class="stat-chip-val">${topArtist.activeDays} días</span>
                    <span class="stat-chip-lbl">Sonó en tu año</span>
                  </div>
                </div>
                ${
                  topArtist.topTracks?.length
                    ? `
                  <div style="font-family:var(--font-mono); font-size:0.76rem; color:var(--ink-secondary);">
                    TUS FAVORITAS: ${topArtist.topTracks.map((x) => `${esc(x.track)} (${x.count})`).join(' · ')}
                  </div>
                `
                    : ''
                }
                ${playBtnHtml(topArtist.previewUrl, topArtist.topTrack?.track || topArtist.artist, topArtist.artist, `Escuchar a ${topArtist.artist} (30s)`)}
              </div>
            </div>
          </div>
        `;

      /* 06: TOP 5 ARTISTS */
      case 5: {
        const list = report.topArtists.slice(0, 5);
        const maxC = list[0]?.count || 1;
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>06 / 11</strong><span>EL ESCENARIO PRINCIPAL · TOP 5 ARTISTAS</span></div>
            <h2 class="slide-headline">Tus cinco pilares concentraron el <em>${t.top5Share}%</em> del año.</h2>
            <div class="rank-list">
              ${list
                .map(
                  (ar) => `
                <div class="rank-row">
                  <span class="rank-num">0${ar.rank}</span>
                  <img class="rank-thumb" src="${esc(sleeveSrc(ar.artwork, ar.artist, ar.peakMonth))}"
                    data-fb-title="${esc(ar.artist)}" data-fb-sub="#${ar.rank}" alt="${esc(ar.artist)}" />
                  <div class="rank-info">
                    <span class="rank-title">${esc(ar.artist)}</span>
                    <span class="rank-sub">${ar.uniqueTracks} canciones · Pico en ${esc(ar.peakMonth)}${ar.genre ? ` · ${esc(ar.genre)}` : ''}</span>
                  </div>
                  <div class="rank-bar-wrap">
                    <div class="rank-bar-track"><div class="rank-bar-fill" style="width:${Math.round((ar.count / maxC) * 100)}%"></div></div>
                    <span class="rank-count">${ar.count.toLocaleString('es-ES')}</span>
                  </div>
                  ${miniPlayHtml(ar.previewUrl, ar.topTrack?.track || ar.artist, ar.artist)}
                </div>
              `
                )
                .join('')}
            </div>
          </div>
        `;
      }

      /* 07: TOP 5 ALBUMS & ALBUM PURIST */
      case 6: {
        const list = report.topAlbums.slice(0, 5);
        const session = report.bestAlbumSession;
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>07 / 11</strong><span>CULTURA DE ÁLBUM · TOP 5 DISCOS</span></div>
            <h2 class="slide-headline">Los discos que giraron <em>de principio a fin</em>.</h2>
            <div class="album-shelf">
              ${
                list.length > 0
                  ? list
                      .map(
                        (al) => `
                <article class="album-sleeve-card">
                  <div class="album-cover-box">
                    <span class="album-rank-badge">#${al.rank}</span>
                    <img src="${esc(sleeveSrc(al.artwork, al.album, al.artist))}"
                      data-fb-title="${esc(al.album)}" data-fb-sub="${esc(al.artist)}" alt="${esc(al.album)}" />
                  </div>
                  <div class="album-card-title" title="${esc(al.album)}">${esc(al.album)}</div>
                  <div class="album-card-artist">${esc(al.artist)}</div>
                  <div class="album-card-meta">${al.count} scrobbles · ${al.uniqueTracks} temas</div>
                </article>
              `
                      )
                      .join('')
                  : `<p class="slide-subcopy" style="grid-column: 1 / -1;">Este historial no incluye etiquetas de álbum en sus scrobbles.</p>`
              }
            </div>
            <div class="purist-banner">
              <div>
                <div class="field-label">SESIONES DE ÁLBUM COMPLETO (5+ TEMAS SEGUIDOS DEL MISMO DISCO)</div>
                <div style="font-size:1.05rem; font-weight:600; margin-top:3px;">
                  Completaste <span style="color:var(--accent-vermilion);">${t.albumPuristSessions}</span> sesiones de álbum sin interrupción${
                    session
                      ? ` · Mayor maratón: <em>${esc(session.album)}</em> (${session.tracksInRow} seguidas el ${esc(formatDateES(session.date))})`
                      : ''
                  }
                </div>
              </div>
            </div>
          </div>
        `;
      }

      /* 08: 12 MONTHLY ERAS */
      case 7: {
        const maxM = Math.max(...report.months.map((m) => m.count), 1);
        const sel = report.months[selectedMonthIdx] || report.months[0];
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>08 / 11</strong><span>CRONOLOGÍA · TUS 12 ERAS MUSICALES</span></div>
            <h2 class="slide-headline">Cómo cambió tu <em>banda sonora</em> mes a mes.</h2>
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
                <div class="era-detail-body">
                  <span class="era-detail-month">${esc(sel.name)} ${sel.isPeak ? '· MES MÁS INTENSO DEL AÑO' : ''} · ${sel.count.toLocaleString('es-ES')} SCROBBLES</span>
                  <div class="era-detail-artist">Era ${esc(sel.topArtist?.artist || 'Variada')}</div>
                  <div class="era-detail-sub">
                    ${sel.topTrack ? `Tema rey: <strong>${esc(sel.topTrack.track)}</strong> (${sel.topTrack.count}×)` : ''}
                    ${sel.topAlbum ? ` · Álbum: <strong>${esc(sel.topAlbum.album)}</strong>` : ''}
                    · ${sel.uniqueArtists} artistas distintos
                  </div>
                </div>
              `
                  : `
                <div class="era-detail-body">
                  <span class="era-detail-month">${esc(sel?.name || '')}</span>
                  <div class="era-detail-artist">Mes en silencio</div>
                  <div class="era-detail-sub">No hubo scrobbles registrados durante este mes.</div>
                </div>
              `
              }
            </div>
          </div>
        `;
      }

      /* 09: 24H CIRCADIAN CLOCK & STREAKS */
      case 8:
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>09 / 11</strong><span>RITMO CIRCADIANO & RACHAS</span></div>
            <h2 class="slide-headline">${esc(report.chronotype.label)}</h2>
            <div class="clock-grid">
              <div class="radial-clock-wrap">
                ${buildRadialClockSVG(report.hours, report.peakHour)}
              </div>
              <div style="display:flex; flex-direction:column; gap:16px;">
                <p class="slide-subcopy">${esc(report.chronotype.desc)}</p>
                <div class="clock-stats-grid">
                  <div class="clock-stat-box">
                    <span class="clock-stat-label">Racha más larga</span>
                    <span class="clock-stat-num" style="color:var(--accent-vermilion);">${report.longestStreak.days} días</span>
                    <span class="clock-stat-sub">${esc(formatDateES(report.longestStreak.startDate))} → ${esc(formatDateES(report.longestStreak.endDate))}</span>
                  </div>
                  <div class="clock-stat-box">
                    <span class="clock-stat-label">Día más intenso</span>
                    <span class="clock-stat-num">${report.peakDay?.count || 0} scrobbles</span>
                    <span class="clock-stat-sub">${esc(formatDateES(report.peakDay?.date))} · ${esc(report.peakDay?.topArtist || '')}</span>
                  </div>
                  <div class="clock-stat-box">
                    <span class="clock-stat-label">Número de Eddington</span>
                    <span class="clock-stat-num" style="color:var(--accent-amber);">E = ${t.eddington}</span>
                    <span class="clock-stat-sub">Al menos ${t.eddington} días con ≥${t.eddington} temas</span>
                  </div>
                  <div class="clock-stat-box">
                    <span class="clock-stat-label">Día favorito & noche</span>
                    <span class="clock-stat-num">${esc(report.peakWeekday)}</span>
                    <span class="clock-stat-sub">${report.nightShare}% de tus escuchas fueron nocturnas</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        `;

      /* 10: MUSICAL ARCHETYPE */
      case 9:
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>10 / 11</strong><span>PERFIL PSICOACÚSTICO · TU ARQUETIPO</span></div>
            <div class="archetype-grid">
              <div style="display:flex; flex-direction:column; gap:16px;">
                <span class="archetype-code">${esc(report.archetype.code)}</span>
                <h2 class="slide-headline">${esc(report.archetype.title)}</h2>
                <p class="archetype-tagline">${esc(report.archetype.tagline)}</p>
                <p class="archetype-story">${esc(report.archetype.story)}</p>
                ${
                  report.topGenres.length > 0
                    ? `
                  <div>
                    <span class="field-label" style="display:block; margin-bottom:8px;">PALETA DE GÉNEROS DETECTADA</span>
                    <div class="genre-chips">
                      ${report.topGenres.map((g) => `<span class="genre-chip">${esc(g.genre)}</span>`).join('')}
                    </div>
                  </div>
                `
                    : ''
                }
              </div>
              <div>
                ${buildArchetypeRadarSVG(report.archetype.axes)}
              </div>
            </div>
          </div>
        `;

      /* 11: FINALE — SHARE STUDIO & ARCHIVE */
      case 10:
      default:
        return `
          <div class="story-slide">
            <div class="slide-eyebrow"><strong>11 / 11</strong><span>LADO B · PRESUME TU AÑO MUSICAL</span></div>
            <div class="finale-grid">
              <div style="display:flex; flex-direction:column; gap:20px;">
                <h2 class="slide-headline">Tu Rewind ${esc(yearLabel)} está listo para <em>compartirse</em>.</h2>
                <p class="slide-subcopy">
                  Descarga pósters en alta resolución (Stories 9:16 y Feed 4:5) con 4 diseños editoriales distintos — Vinilo, Póster de Festival, Recibo de Disquería y Cuadrado — o sumérgete en tu Anuario Completo con el calendario de 365 días.
                </p>
                <div class="finale-actions">
                  <button type="button" id="finale-open-cards" class="story-nav-btn primary" style="padding:13px 24px; font-size:0.94rem;">
                    Crear y descargar Tarjetas PNG →
                  </button>
                  <button type="button" id="finale-open-archive" class="story-nav-btn" style="padding:13px 22px; font-size:0.94rem;">
                    Explorar Anuario Completo
                  </button>
                </div>
              </div>

              <div class="finale-mini-card">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <span class="mono" style="font-size:0.72rem; color:var(--accent-vermilion);">LAST.FM REWIND · ${esc(yearLabel)}</span>
                  <span class="mono" style="font-size:0.72rem; color:var(--ink-secondary);">@${esc(report.username)}</span>
                </div>
                <div style="display:flex; align-items:center; gap:14px;">
                  <img style="width:74px; height:74px; border-radius:8px; object-fit:cover;"
                    src="${esc(sleeveSrc(topAlbum?.artwork || topArtist?.artwork, topArtist?.artist, yearLabel))}"
                    data-fb-title="${esc(topArtist?.artist || 'LFM')}" data-fb-sub="${esc(yearLabel)}" alt="" />
                  <div>
                    <div class="field-label">ARTISTA #1</div>
                    <div style="font-family:var(--font-serif); font-size:1.75rem; line-height:1.05;">${esc(topArtist?.artist || '')}</div>
                    <div class="mono" style="font-size:0.74rem; color:var(--accent-amber); margin-top:2px;">${esc(report.archetype.title)}</div>
                  </div>
                </div>
                <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:10px; padding-top:12px; border-top:1px solid var(--rule-hairline);">
                  <div>
                    <div class="mono" style="font-size:1.1rem; font-weight:700;">${t.scrobbles.toLocaleString('es-ES')}</div>
                    <div class="field-label">SCROBBLES</div>
                  </div>
                  <div>
                    <div class="mono" style="font-size:1.1rem; font-weight:700;">${t.estimatedHours}h</div>
                    <div class="field-label">HORAS</div>
                  </div>
                  <div>
                    <div class="mono" style="font-size:1.1rem; font-weight:700;">${t.uniqueArtists}</div>
                    <div class="field-label">ARTISTAS</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        `;
    }
  }

  function render() {
    container.innerHTML = `
      <div class="story-shell" style="--mood-color: ${getSlideMood(currentSlide)}">
        <div class="story-ambient" aria-hidden="true"></div>

        <div class="story-progress-bar" role="tablist" aria-label="Capítulos del Rewind">
          ${Array.from({ length: TOTAL_SLIDES }, (_, i) => {
            const cls = i < currentSlide ? 'done' : i === currentSlide ? 'active' : '';
            return `<button type="button" class="story-seg ${cls}" data-goto="${i}" aria-label="Capítulo ${i + 1} de ${TOTAL_SLIDES}"><span class="story-seg-fill"></span></button>`;
          }).join('')}
        </div>

        <div class="story-stage-wrap">
          ${renderSlideHTML(currentSlide)}
        </div>

        <div class="story-controls">
          <div class="story-nav-group">
            <button type="button" id="story-prev-btn" class="story-nav-btn" ${currentSlide === 0 ? 'disabled' : ''}>← Anterior</button>
            <button type="button" id="story-next-btn" class="story-nav-btn primary">
              ${currentSlide === TOTAL_SLIDES - 1 ? 'Ir a Tarjetas PNG →' : 'Siguiente →'}
            </button>
          </div>
          <span class="story-counter tabular">CAPÍTULO ${String(currentSlide + 1).padStart(2, '0')} / ${TOTAL_SLIDES} · Usa ← →</span>
        </div>
      </div>
    `;

    attachImageFallbacks(container);
    animateCounters(container);

    // Progress segment clicks
    container.querySelectorAll('[data-goto]').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentSlide = Number(btn.getAttribute('data-goto'));
        render();
      });
    });

    // Prev / Next buttons
    container.querySelector('#story-prev-btn')?.addEventListener('click', prev);
    container.querySelector('#story-next-btn')?.addEventListener('click', next);

    // Month era buttons (Slide 8)
    container.querySelectorAll('[data-month-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedMonthIdx = Number(btn.getAttribute('data-month-idx'));
        render();
      });
    });

    // Audio preview buttons
    container.querySelectorAll('[data-preview-url]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        audioPlayer.toggle({
          url: btn.getAttribute('data-preview-url'),
          track: btn.getAttribute('data-preview-track'),
          artist: btn.getAttribute('data-preview-artist'),
        });
      });
    });

    // Finale actions
    container.querySelector('#finale-open-cards')?.addEventListener('click', () => onOpenCards?.());
    container.querySelector('#finale-open-archive')?.addEventListener('click', () => onOpenArchive?.());
  }

  function prev() {
    if (currentSlide > 0) {
      currentSlide--;
      render();
    }
  }

  function next() {
    if (currentSlide < TOTAL_SLIDES - 1) {
      currentSlide++;
      render();
    } else {
      onOpenCards?.();
    }
  }

  // Keyboard & touch swipe listeners
  const onKeyDown = (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (e.key === 'ArrowRight' || e.key === ' ') {
      e.preventDefault();
      next();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      prev();
    }
  };

  let touchStartX = 0;
  const onTouchStart = (e) => {
    touchStartX = e.changedTouches[0].clientX;
  };
  const onTouchEnd = (e) => {
    const dx = e.changedTouches[0].clientX - touchStartX;
    if (Math.abs(dx) > 55) {
      if (dx < 0) next();
      else prev();
    }
  };

  window.addEventListener('keydown', onKeyDown);
  container.addEventListener('touchstart', onTouchStart, { passive: true });
  container.addEventListener('touchend', onTouchEnd, { passive: true });

  const unsubAudio = audioPlayer.subscribe(() => {
    // Update play button states without re-running counter animations
    const state = audioPlayer.getState();
    container.querySelectorAll('[data-preview-url]').forEach((btn) => {
      const url = btn.getAttribute('data-preview-url');
      const active = state.isPlaying && state.current?.url === url;
      btn.classList.toggle('playing', active);
      if (btn.classList.contains('mini-play-btn')) {
        btn.textContent = active ? '❚❚' : '▶';
      } else {
        const spans = btn.querySelectorAll('span');
        if (spans[0]) spans[0].textContent = active ? '❚❚' : '▶';
        if (spans[1]) spans[1].textContent = active ? 'Pausar preview' : 'Escuchar preview (30s)';
      }
    });
  });

  render();

  return {
    refresh: () => render(),
    destroy: () => {
      window.removeEventListener('keydown', onKeyDown);
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchend', onTouchEnd);
      unsubAudio();
    },
  };
}
