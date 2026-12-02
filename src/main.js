import './styles/tokens.css';
import './styles/layout.css';
import './styles/story.css';
import './styles/archive.css';

import { parseScrobbleFile } from './data/parsers.js';
import {
  fetchUserScrobbles,
  listCachedSessions,
  loadCachedSession,
  saveCachedSession,
} from './data/fetchers.js';
import { buildRewindReport } from './data/analytics.js';
import { enrichReport } from './data/enrichment.js';
import { renderLanding, getSavedApiKey } from './ui/landing.js';
import { createStoryView } from './ui/storyView.js';
import { createArchiveView } from './ui/archiveView.js';
import { createCardStudio } from './ui/cardStudio.js';
import { audioPlayer } from './ui/audioPlayer.js';

const appRoot = document.getElementById('app');

const state = {
  screen: 'landing', // 'landing' | 'loading' | 'experience'
  activeTab: 'story', // 'story' | 'archive' | 'cards'
  session: null, // { id, username, year, source, scrobbles }
  report: null,
  activeView: null,
  abortController: null,
  enrichToken: 0,
};

function esc(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cleanupActiveView() {
  if (state.activeView?.destroy) {
    state.activeView.destroy();
  }
  state.activeView = null;
}

async function showLanding(error = null, initialMode = 'user') {
  cleanupActiveView();
  audioPlayer.stop();
  state.screen = 'landing';
  const savedSessions = await listCachedSessions();

  renderLanding(appRoot, {
    savedSessions,
    error,
    initialMode,
    onSubmitUser: ({ username, year, apiKey }) => loadByUsername({ username, year, apiKey }),
    onUploadFile: (file, year) => loadFromFile(file, year),
    onOpenCached: (id) => openCachedById(id),
  });
}

function renderLoadingScreen(username, year) {
  cleanupActiveView();
  audioPlayer.stop();
  state.screen = 'loading';
  const yearTxt = year === 'all' ? 'todo tu historial' : String(year);

  appRoot.innerHTML = `
    <div class="loader-screen">
      <div class="loader-card">
        <div class="turntable-disc" aria-hidden="true">
          <div class="turntable-label">33 RPM</div>
        </div>
        <h1 class="loader-title">Leyendo el año de <em>@${esc(username)}</em></h1>
        <div class="loader-progress-track">
          <div id="loader-bar" class="loader-progress-fill" style="width: 6%;"></div>
        </div>
        <div class="loader-stats">
          <span id="loader-stage">Iniciando conexión para ${esc(yearTxt)}…</span>
          <span id="loader-count" class="tabular">0 scrobbles</span>
        </div>
        <div id="loader-teaser" class="loader-teaser"></div>
        <button type="button" id="cancel-load-btn" class="ghost-btn">Cancelar</button>
      </div>
    </div>
  `;

  appRoot.querySelector('#cancel-load-btn')?.addEventListener('click', () => {
    state.abortController?.abort();
    showLanding(null, 'user');
  });
}

function updateLoaderProgress({ stage, loaded, percent, teaser }) {
  const bar = document.getElementById('loader-bar');
  const stageEl = document.getElementById('loader-stage');
  const countEl = document.getElementById('loader-count');
  const teaserEl = document.getElementById('loader-teaser');
  if (bar && percent != null) bar.style.width = `${Math.max(5, Math.min(100, percent))}%`;
  if (stageEl && stage) stageEl.textContent = stage;
  if (countEl && loaded != null) countEl.textContent = `${loaded.toLocaleString('es-ES')} scrobbles`;
  if (teaserEl && teaser) teaserEl.textContent = `♪ ${teaser}`;
}

async function loadByUsername({ username, year, apiKey, forceRefresh = false }) {
  if (state.abortController) state.abortController.abort();
  state.abortController = new AbortController();
  renderLoadingScreen(username, year);

  try {
    const session = await fetchUserScrobbles({
      username,
      year,
      apiKey,
      forceRefresh,
      onProgress: updateLoaderProgress,
      signal: state.abortController.signal,
    });
    launchExperience(session, year);
  } catch (err) {
    if (err.name === 'AbortError') return;
    showLanding(err, 'user');
  }
}

async function loadFromFile(file, year) {
  renderLoadingScreen(file.name.replace(/\.[^.]+$/, ''), year);
  updateLoaderProgress({ stage: `Procesando ${file.name}…`, percent: 35, loaded: 0 });

  try {
    const text = await file.text();
    const parsed = parseScrobbleFile(text, file.name);
    updateLoaderProgress({
      stage: `Detectado formato ${parsed.format}. Calculando tu Rewind…`,
      percent: 90,
      loaded: parsed.scrobbles.length,
    });

    const session = {
      id: `file::${parsed.username.toLowerCase()}::${parsed.scrobbles.length}`,
      username: parsed.username,
      year,
      source: parsed.format,
      scrobbles: parsed.scrobbles,
    };
    await saveCachedSession(session);
    launchExperience(session, year);
  } catch (err) {
    showLanding(err, 'file');
  }
}

async function openCachedById(id) {
  const cached = await loadCachedSession(id);
  if (!cached) {
    showLanding(new Error('No se pudo abrir la sesión guardada.'), 'user');
    return;
  }
  launchExperience(cached, cached.year);
}

function launchExperience(session, selectedYear) {
  state.session = session;
  state.screen = 'experience';
  state.activeTab = 'story';

  try {
    state.report = buildRewindReport({
      username: session.username,
      year: selectedYear,
      allScrobbles: session.scrobbles,
      source: session.source,
    });
  } catch (err) {
    showLanding(err, 'user');
    return;
  }

  // Update URL cleanly without reload
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('user', state.report.username);
    url.searchParams.set('year', String(state.report.year));
    window.history.replaceState({}, '', url);
  } catch {
    // ignore in restricted contexts
  }

  renderExperienceShell();

  // Start non-blocking enrichment for cover art, 30s audio previews, genres & dominant colors
  const myToken = ++state.enrichToken;
  enrichReport(state.report, () => {
    if (myToken !== state.enrichToken || state.screen !== 'experience') return;
    state.activeView?.refresh?.();
  });
}

function renderExperienceShell() {
  cleanupActiveView();
  const r = state.report;
  const years = r.availableYears || [];

  appRoot.innerHTML = `
    <header class="topbar">
      <button type="button" id="topbar-home-btn" class="topbar-brand" title="Volver al inicio">
        <span class="brand-disc" aria-hidden="true"></span>
        <span class="brand-meta">
          <span class="brand-title">Last.fm Rewind</span>
          <span class="brand-sub">@${esc(r.username)} · ${esc(r.source)}</span>
        </span>
      </button>

      <nav class="topbar-tabs" aria-label="Secciones del Rewind">
        <button type="button" class="tab-btn ${state.activeTab === 'story' ? 'active' : ''}" data-tab="story">Historia (14)</button>
        <button type="button" class="tab-btn ${state.activeTab === 'archive' ? 'active' : ''}" data-tab="archive">Anuario Completo</button>
        <button type="button" class="tab-btn ${state.activeTab === 'cards' ? 'active' : ''}" data-tab="cards">Tarjetas PNG</button>
      </nav>

      <div class="topbar-actions">
        <div id="topbar-audio-bar" class="audio-bar hidden">
          <button type="button" id="topbar-audio-toggle" class="audio-bar-btn" aria-label="Pausar o reanudar preview">❚❚</button>
          <div class="audio-bar-info">
            <span id="topbar-audio-track" class="audio-bar-track"></span>
            <span id="topbar-audio-artist" class="audio-bar-artist"></span>
          </div>
          <div id="topbar-eq" class="eq-bars" aria-hidden="true"><span></span><span></span><span></span></div>
        </div>

        ${
          years.length > 1
            ? `
          <select id="topbar-year-select" class="year-pill-select" aria-label="Cambiar año">
            ${years
              .map(
                (y) =>
                  `<option value="${y.year}" ${String(r.year) === String(y.year) ? 'selected' : ''}>${y.year} (${y.count.toLocaleString('es-ES')})</option>`
              )
              .join('')}
            <option value="all" ${r.year === 'all' ? 'selected' : ''}>Todo el historial</option>
          </select>
        `
            : `<span class="year-pill-select" style="cursor:default;">${r.year === 'all' ? 'Histórico' : r.year}</span>`
        }

        <button type="button" id="topbar-switch-user" class="ghost-btn">Cambiar usuario</button>
      </div>
    </header>

    <main id="experience-mount" style="flex:1; display:flex; flex-direction:column;"></main>
  `;

  appRoot.querySelector('#topbar-home-btn')?.addEventListener('click', () => showLanding());
  appRoot.querySelector('#topbar-switch-user')?.addEventListener('click', () => showLanding());

  appRoot.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTab = btn.getAttribute('data-tab');
      if (nextTab === state.activeTab) return;
      state.activeTab = nextTab;
      appRoot.querySelectorAll('[data-tab]').forEach((b) =>
        b.classList.toggle('active', b.getAttribute('data-tab') === state.activeTab)
      );
      mountActiveTab();
    });
  });

  appRoot.querySelector('#topbar-year-select')?.addEventListener('change', (e) => {
    const val = e.target.value;
    const nextYear = val === 'all' ? 'all' : Number(val);
    launchExperience(state.session, nextYear);
  });

  appRoot.querySelector('#topbar-audio-toggle')?.addEventListener('click', () => {
    const cur = audioPlayer.getState().current;
    if (cur) audioPlayer.toggle(cur);
  });

  syncTopbarAudio();
  mountActiveTab();
}

function syncTopbarAudio() {
  const bar = document.getElementById('topbar-audio-bar');
  if (!bar) return;
  const { current, isPlaying } = audioPlayer.getState();
  if (!current) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  document.getElementById('topbar-audio-track').textContent = current.track;
  document.getElementById('topbar-audio-artist').textContent = current.artist;
  document.getElementById('topbar-audio-toggle').textContent = isPlaying ? '❚❚' : '▶';
  document.getElementById('topbar-eq').classList.toggle('paused', !isPlaying);
}

audioPlayer.subscribe(syncTopbarAudio);

function mountActiveTab() {
  cleanupActiveView();
  const mount = document.getElementById('experience-mount');
  if (!mount || !state.report) return;

  window.scrollTo({ top: 0, behavior: 'instant' });

  if (state.activeTab === 'story') {
    state.activeView = createStoryView(mount, state.report, {
      onOpenCards: () => switchTab('cards'),
      onOpenArchive: () => switchTab('archive'),
    });
  } else if (state.activeTab === 'archive') {
    state.activeView = createArchiveView(mount, state.report, state.session.scrobbles);
  } else if (state.activeTab === 'cards') {
    state.activeView = createCardStudio(mount, state.report);
  }
}

function switchTab(tab) {
  state.activeTab = tab;
  appRoot.querySelectorAll('[data-tab]').forEach((b) =>
    b.classList.toggle('active', b.getAttribute('data-tab') === state.activeTab)
  );
  mountActiveTab();
}

// Boot: check if ?user=... is in the URL for direct shareable links
(async function boot() {
  const params = new URLSearchParams(window.location.search);
  const urlUser = params.get('user');
  const urlYear = params.get('year');

  if (urlUser) {
    const parsedYear = urlYear === 'all' ? 'all' : Number(urlYear) || new Date().getFullYear();
    await loadByUsername({
      username: urlUser,
      year: parsedYear,
      apiKey: getSavedApiKey(),
    });
  } else {
    await showLanding();
  }
})();
