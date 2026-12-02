import { formatDateES } from '../data/analytics.js';
import { generateFallbackSleeve } from '../data/enrichment.js';
import { audioPlayer } from './audioPlayer.js';

function esc(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildYearHeatmapCells(report) {
  const yearNum = report.year === 'all' ? new Date().getFullYear() : Number(report.year);
  const start = new Date(yearNum, 0, 1);
  const end = new Date(yearNum, 11, 31);
  const maxDay = Math.max(1, report.peakDay?.count || 1);

  // Align Monday = 0
  const startOffset = (start.getDay() + 6) % 7;
  const cells = [];

  for (let i = 0; i < startOffset; i++) {
    cells.push('<span class="hm-cell empty" aria-hidden="true"></span>');
  }

  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const info = report.dailySeries[key];
    const count = info?.count || 0;
    let lvl = '';
    if (count > 0) {
      const ratio = count / maxDay;
      if (ratio >= 0.72) lvl = 'lvl-4';
      else if (ratio >= 0.42) lvl = 'lvl-3';
      else if (ratio >= 0.18) lvl = 'lvl-2';
      else lvl = 'lvl-1';
    }
    cells.push(
      `<button type="button" class="hm-cell ${lvl}" data-day-key="${key}" title="${key}: ${count} scrobbles" aria-label="${key}: ${count} scrobbles"></button>`
    );
  }

  return cells.join('');
}

export function createArchiveView(container, report, rawScrobbles) {
  let activeChart = 'artists'; // artists | albums | tracks
  let searchQuery = '';

  function renderChartRows() {
    const q = searchQuery.trim().toLowerCase();
    const playerState = audioPlayer.getState();

    if (activeChart === 'artists') {
      const rows = report.topArtists.filter((a) => !q || a.artist.toLowerCase().includes(q));
      const maxC = report.topArtists[0]?.count || 1;
      return rows
        .map(
          (ar) => `
        <div class="rank-row">
          <span class="rank-num">${String(ar.rank).padStart(2, '0')}</span>
          <img class="rank-thumb" src="${esc(ar.artwork || generateFallbackSleeve(ar.artist, '#' + ar.rank))}"
            data-fb-title="${esc(ar.artist)}" data-fb-sub="#${ar.rank}" alt="${esc(ar.artist)}" loading="lazy" />
          <div class="rank-info">
            <span class="rank-title">${esc(ar.artist)}</span>
            <span class="rank-sub">${ar.uniqueTracks} canciones · ${ar.uniqueAlbums} álbumes · Pico en ${esc(ar.peakMonth)} · ${ar.share.toFixed(1)}%</span>
          </div>
          <div class="rank-bar-wrap">
            <div class="rank-bar-track"><div class="rank-bar-fill" style="width:${Math.round((ar.count / maxC) * 100)}%"></div></div>
            <span class="rank-count">${ar.count.toLocaleString('es-ES')}</span>
          </div>
          ${
            ar.previewUrl
              ? `<button type="button" class="mini-play-btn ${playerState.isPlaying && playerState.current?.url === ar.previewUrl ? 'playing' : ''}"
                  data-preview-url="${esc(ar.previewUrl)}" data-preview-track="${esc(ar.topTrack?.track || ar.artist)}" data-preview-artist="${esc(ar.artist)}">
                  ${playerState.isPlaying && playerState.current?.url === ar.previewUrl ? '❚❚' : '▶'}
                </button>`
              : '<span></span>'
          }
        </div>
      `
        )
        .join('');
    }

    if (activeChart === 'albums') {
      const rows = report.topAlbums.filter(
        (al) => !q || al.album.toLowerCase().includes(q) || al.artist.toLowerCase().includes(q)
      );
      const maxC = report.topAlbums[0]?.count || 1;
      return rows
        .map(
          (al) => `
        <div class="rank-row">
          <span class="rank-num">${String(al.rank).padStart(2, '0')}</span>
          <img class="rank-thumb" src="${esc(al.artwork || generateFallbackSleeve(al.album, al.artist))}"
            data-fb-title="${esc(al.album)}" data-fb-sub="${esc(al.artist)}" alt="${esc(al.album)}" loading="lazy" />
          <div class="rank-info">
            <span class="rank-title">${esc(al.album)}</span>
            <span class="rank-sub">${esc(al.artist)} · ${al.uniqueTracks} temas distintos</span>
          </div>
          <div class="rank-bar-wrap">
            <div class="rank-bar-track"><div class="rank-bar-fill" style="width:${Math.round((al.count / maxC) * 100)}%"></div></div>
            <span class="rank-count">${al.count.toLocaleString('es-ES')}</span>
          </div>
          <span></span>
        </div>
      `
        )
        .join('');
    }

    const rows = report.topTracks.filter(
      (tr) => !q || tr.track.toLowerCase().includes(q) || tr.artist.toLowerCase().includes(q) || tr.album.toLowerCase().includes(q)
    );
    const maxC = report.topTracks[0]?.count || 1;
    return rows
      .map(
        (tr) => `
      <div class="rank-row">
        <span class="rank-num">${String(tr.rank).padStart(2, '0')}</span>
        <img class="rank-thumb" src="${esc(tr.artwork || generateFallbackSleeve(tr.track, tr.artist))}"
          data-fb-title="${esc(tr.track)}" data-fb-sub="${esc(tr.artist)}" alt="${esc(tr.track)}" loading="lazy" />
        <div class="rank-info">
          <span class="rank-title">${esc(tr.track)}</span>
          <span class="rank-sub">${esc(tr.artist)}${tr.album ? ` · ${esc(tr.album)}` : ''} · ${tr.monthsActive} ${tr.monthsActive === 1 ? 'mes' : 'meses'}</span>
        </div>
        <div class="rank-bar-wrap">
          <div class="rank-bar-track"><div class="rank-bar-fill" style="width:${Math.round((tr.count / maxC) * 100)}%"></div></div>
          <span class="rank-count">${tr.count.toLocaleString('es-ES')}×</span>
        </div>
        ${
          tr.previewUrl
            ? `<button type="button" class="mini-play-btn ${playerState.isPlaying && playerState.current?.url === tr.previewUrl ? 'playing' : ''}"
                data-preview-url="${esc(tr.previewUrl)}" data-preview-track="${esc(tr.track)}" data-preview-artist="${esc(tr.artist)}">
                ${playerState.isPlaying && playerState.current?.url === tr.previewUrl ? '❚❚' : '▶'}
              </button>`
            : '<span></span>'
        }
      </div>
    `
      )
      .join('');
  }

  function render() {
    const t = report.totals;
    const yearLabel = report.year === 'all' ? 'Histórico' : report.year;

    container.innerHTML = `
      <div class="archive-shell">
        <header class="section-head">
          <div>
            <span class="editorial-kicker">ANUARIO COMPLETO · @${esc(report.username)} · ${esc(yearLabel)}</span>
            <h1 class="section-title" style="margin-top:6px;">Archivo sonoro al detalle</h1>
          </div>
          <button type="button" id="download-json-backup" class="ghost-btn">
            ↓ Descargar respaldo JSON (${rawScrobbles.length.toLocaleString('es-ES')})
          </button>
        </header>

        <!-- 365-DAY HEATMAP -->
        <section>
          <div class="heatmap-panel">
            <div style="display:flex; justify-content:space-between; align-items:baseline; flex-wrap:wrap; gap:8px;">
              <div>
                <div class="field-label">CALENDARIO DE ESCUCHAS (${report.year === 'all' ? new Date().getFullYear() : report.year})</div>
                <div style="font-size:0.94rem; color:var(--ink-secondary); margin-top:2px;">
                  ${t.activeDays} días activos · Promedio de ${t.avgPerActiveDay} scrobbles por día activo
                </div>
              </div>
              <div class="heatmap-legend">
                <span>Menos</span>
                <span class="hm-cell"></span>
                <span class="hm-cell lvl-1"></span>
                <span class="hm-cell lvl-2"></span>
                <span class="hm-cell lvl-3"></span>
                <span class="hm-cell lvl-4"></span>
                <span>Más</span>
              </div>
            </div>

            <div class="heatmap-scroll">
              <div class="heatmap-grid" id="heatmap-grid">
                ${buildYearHeatmapCells(report)}
              </div>
            </div>

            <div class="heatmap-inspector" id="heatmap-inspector">
              <span style="color:var(--ink-secondary);">
                Pasa el cursor o toca cualquier día para inspeccionar qué sonó exactamente esa fecha.
              </span>
              ${
                report.peakDay
                  ? `<span class="mono" style="font-size:0.76rem; color:var(--accent-amber);">PICO: ${esc(formatDateES(report.peakDay.date))} (${report.peakDay.count} scrobbles)</span>`
                  : ''
              }
            </div>
          </div>
        </section>

        <!-- HALL OF FAME RECORDS -->
        <section style="display:flex; flex-direction:column; gap:18px;">
          <div class="section-head">
            <h2 class="section-title">Récords & curiosidades del año</h2>
            <span class="section-sub">Hallazgos ocultos entre tus ${t.scrobbles.toLocaleString('es-ES')} scrobbles</span>
          </div>
          <div class="records-grid">
            <article class="record-card">
              <span class="record-kicker">MAYOR MARATÓN EN UN DÍA</span>
              <span class="record-value" style="color:var(--accent-vermilion);">${report.peakDay?.count || 0} scrobbles</span>
              <span class="record-detail">${esc(formatDateES(report.peakDay?.date || ''))}</span>
              <span class="record-sub">Dominado por ${esc(report.peakDay?.topArtist || 'varios artistas')}</span>
            </article>

            <article class="record-card">
              <span class="record-kicker">MAYOR OBSESIÓN EN BUCLE</span>
              <span class="record-value">${report.bestLoop ? `${report.bestLoop.count}× seguidas` : 'Sin bucles'}</span>
              <span class="record-detail">${esc(report.bestLoop?.track || 'Siempre en aleatorio')}</span>
              <span class="record-sub">${report.bestLoop ? `${esc(report.bestLoop.artist)} · ${esc(formatDateES(report.bestLoop.date))}` : 'No repetiste la misma canción al hilo'}</span>
            </article>

            <article class="record-card">
              <span class="record-kicker">CANCIÓN MÁS FIEL DEL AÑO</span>
              <span class="record-value" style="color:var(--accent-amber);">${report.mostLoyalTrack?.monthsActive || 0} meses</span>
              <span class="record-detail">${esc(report.mostLoyalTrack?.track || '')}</span>
              <span class="record-sub">${esc(report.mostLoyalTrack?.artist || '')} · ${report.mostLoyalTrack?.count || 0} reproducciones totales</span>
            </article>

            <article class="record-card">
              <span class="record-kicker">SESIONES DE ÁLBUM COMPLETO</span>
              <span class="record-value">${t.albumPuristSessions} sesiones</span>
              <span class="record-detail">${report.bestAlbumSession ? esc(report.bestAlbumSession.album) : 'Escucha variada'}</span>
              <span class="record-sub">${report.bestAlbumSession ? `Récord: ${report.bestAlbumSession.tracksInRow} temas seguidos de ${esc(report.bestAlbumSession.artist)}` : '5+ canciones seguidas del mismo disco'}</span>
            </article>

            <article class="record-card">
              <span class="record-kicker">NÚMERO DE EDDINGTON</span>
              <span class="record-value">E = ${t.eddington}</span>
              <span class="record-detail">Tu índice de constancia musical</span>
              <span class="record-sub">Tuviste al menos ${t.eddington} días con ${t.eddington} o más scrobbles</span>
            </article>

            <article class="record-card">
              <span class="record-kicker">RACHA DIARIA MÁS LARGA</span>
              <span class="record-value">${report.longestStreak.days} días</span>
              <span class="record-detail">${esc(formatDateES(report.longestStreak.startDate))} → ${esc(formatDateES(report.longestStreak.endDate))}</span>
              <span class="record-sub">${t.oneHitWondersCount} artistas solo sonaron con 1 canción en tu año</span>
            </article>
          </div>
        </section>

        <!-- TOP 50 EXPLORER -->
        <section style="display:flex; flex-direction:column; gap:18px;">
          <div class="explorer-toolbar">
            <div class="subtab-group" role="tablist">
              <button type="button" class="subtab-btn ${activeChart === 'artists' ? 'active' : ''}" data-chart="artists">Top 50 Artistas</button>
              <button type="button" class="subtab-btn ${activeChart === 'albums' ? 'active' : ''}" data-chart="albums">Top 50 Álbumes</button>
              <button type="button" class="subtab-btn ${activeChart === 'tracks' ? 'active' : ''}" data-chart="tracks">Top 50 Canciones</button>
            </div>
            <input id="archive-search" class="search-input" type="search" placeholder="Filtrar artista, disco o canción…" value="${esc(searchQuery)}" />
          </div>

          <div class="rank-list" id="archive-rank-list">
            ${renderChartRows()}
          </div>
        </section>
      </div>
    `;

    attachArchiveListeners();
  }

  function attachArchiveListeners() {
    container.querySelectorAll('img[data-fb-title]').forEach((img) => {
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

    // Heatmap hover/click inspector
    const inspector = container.querySelector('#heatmap-inspector');
    const inspectDay = (dayKey) => {
      const info = report.dailySeries[dayKey];
      if (!info) {
        inspector.innerHTML = `
          <span><strong>${esc(formatDateES(dayKey))}</strong> · 0 scrobbles registrados</span>
          <span class="mono" style="font-size:0.74rem; color:var(--ink-muted);">${dayKey}</span>
        `;
      } else {
        inspector.innerHTML = `
          <span>
            <strong style="color:var(--accent-vermilion);">${esc(formatDateES(dayKey))}</strong> ·
            <strong>${info.count} scrobbles</strong> ·
            Artista rey: <strong>${esc(info.topArtist)}</strong>
            ${info.topTrack ? ` · Top tema: ${esc(info.topTrack)}` : ''}
          </span>
          <span class="mono" style="font-size:0.74rem; color:var(--ink-muted);">${dayKey}</span>
        `;
      }
    };

    container.querySelectorAll('.hm-cell[data-day-key]').forEach((cell) => {
      const key = cell.getAttribute('data-day-key');
      cell.addEventListener('mouseenter', () => inspectDay(key));
      cell.addEventListener('click', () => inspectDay(key));
    });

    // Chart tabs
    container.querySelectorAll('[data-chart]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeChart = btn.getAttribute('data-chart');
        render();
      });
    });

    // Search filter
    const searchEl = container.querySelector('#archive-search');
    searchEl?.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      const listEl = container.querySelector('#archive-rank-list');
      if (listEl) {
        listEl.innerHTML = renderChartRows();
        bindPlayButtons(listEl);
      }
    });

    bindPlayButtons(container);

    // Download JSON backup
    container.querySelector('#download-json-backup')?.addEventListener('click', () => {
      const payload = {
        username: report.username,
        exportedAt: new Date().toISOString(),
        source: report.source,
        scrobbles: rawScrobbles.map((s) => ({
          artist: s.artist,
          track: s.track,
          album: s.album,
          date: s.ts * 1000,
        })),
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lastfm-rewind-${report.username}-${report.year}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  function bindPlayButtons(scope) {
    scope.querySelectorAll('[data-preview-url]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioPlayer.toggle({
          url: btn.getAttribute('data-preview-url'),
          track: btn.getAttribute('data-preview-track'),
          artist: btn.getAttribute('data-preview-artist'),
        });
      });
    });
  }

  const unsubAudio = audioPlayer.subscribe(() => {
    const state = audioPlayer.getState();
    container.querySelectorAll('[data-preview-url]').forEach((btn) => {
      const url = btn.getAttribute('data-preview-url');
      const active = state.isPlaying && state.current?.url === url;
      btn.classList.toggle('playing', active);
      btn.textContent = active ? '❚❚' : '▶';
    });
  });

  render();

  return {
    refresh: () => render(),
    destroy: () => unsubAudio(),
  };
}
