/**
 * Editorial Hi-Fi Landing View:
 * - Username + Year entry (supports Last.fm API with optional key & keyless ListenBrainz sync)
 * - Universal Drag & Drop JSON/CSV scrobble archive uploader
 * - Saved local IndexedDB sessions for instant reopen
 */

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const API_KEY_STORAGE = 'lfm_rewind_api_key';

export function getSavedApiKey() {
  try {
    return localStorage.getItem(API_KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function saveApiKey(key) {
  try {
    if (key.trim()) localStorage.setItem(API_KEY_STORAGE, key.trim());
    else localStorage.removeItem(API_KEY_STORAGE);
  } catch {
    // ignore
  }
}

export function renderLanding(container, { savedSessions = [], error = null, initialMode = 'user', onSubmitUser, onUploadFile, onOpenCached }) {
  let mode = initialMode;
  const savedKey = getSavedApiKey();
  const currentYear = new Date().getFullYear();
  const yearOptions = [currentYear, currentYear - 1, currentYear - 2, currentYear - 3, 'all'];

  container.innerHTML = `
    <div class="landing">
      <header class="landing-header">
        <div class="landing-masthead">
          <div class="brand-disc" aria-hidden="true"></div>
          <div class="brand-meta">
            <span class="brand-title">Last.fm Rewind</span>
            <span class="brand-sub">ARCHIVO SONORO ANUAL</span>
          </div>
        </div>
        <span class="landing-catalog">Edición ${currentYear} · 100% en tu navegador</span>
      </header>

      <main class="landing-main">
        <section class="landing-copy">
          <span class="editorial-kicker">Tu recap anual sin depender del streaming</span>
          <h1 class="landing-title">
            Tu año en música,<br/><em>a tu manera</em>.
          </h1>
          <p class="landing-lead">
            Escuches en local, reproductor hi-fi o donde sea: si guardas tus scrobbles en Last.fm, aquí tienes un Rewind tipo Reels con visualizador de audio en vivo, sobre rasgable de cartas holográficas 3D, carrera de artistas, cajón de vinilos y pósters PNG.
          </p>

          <div class="landing-highlights">
            <div class="highlight-item">
              <span class="highlight-num">01</span>
              <span class="highlight-label">Scroll tipo Reels + Audio</span>
              <span class="highlight-desc">15 pantallas a pantalla completa con visualizador FFT en vivo, Top Artist Sprint y minijuegos.</span>
            </div>
            <div class="highlight-item">
              <span class="highlight-num">02</span>
              <span class="highlight-label">Sobre 3D & Vinilos</span>
              <span class="highlight-desc">Rasga el sobre de tus 5 cartas holográficas, gira tus álbumes en 3D y descubre tu lugar sonoro.</span>
            </div>
            <div class="highlight-item">
              <span class="highlight-num">03</span>
              <span class="highlight-label">Anuario & Pósters PNG</span>
              <span class="highlight-desc">Calendario de 365 días, récords ocultos y tarjetas en alta resolución listas para Stories.</span>
            </div>
          </div>
        </section>

        <section class="entry-panel" aria-label="Cargar historial de scrobbles">
          <div class="mode-switch" role="tablist">
            <button type="button" id="mode-user-btn" class="mode-btn ${mode === 'user' ? 'active' : ''}" role="tab" aria-selected="${mode === 'user'}">
              Por usuario
            </button>
            <button type="button" id="mode-file-btn" class="mode-btn ${mode === 'file' ? 'active' : ''}" role="tab" aria-selected="${mode === 'file'}">
              Subir JSON / CSV
            </button>
          </div>

          <div id="landing-error-slot"></div>

          <form id="user-entry-form" style="display: ${mode === 'user' ? 'flex' : 'none'}; flex-direction: column; gap: 18px;">
            <div class="field-group">
              <div class="field-label-row">
                <label class="field-label" for="username-input">Usuario de Last.fm / ListenBrainz</label>
                <button type="button" id="quick-itszekken-btn" class="quick-chip" title="Probar al instante con el historial real de @itszekken">
                  Probar @itszekken →
                </button>
              </div>
              <div class="input-row">
                <input
                  id="username-input"
                  class="text-input"
                  type="text"
                  placeholder="ej. itszekken"
                  autocomplete="username"
                  spellcheck="false"
                  value="itszekken"
                  required
                />
                <select id="year-select" class="select-input" aria-label="Año del Rewind">
                  ${yearOptions
                    .map(
                      (y) =>
                        `<option value="${y}">${y === 'all' ? 'Histórico' : y}</option>`
                    )
                    .join('')}
                </select>
              </div>
            </div>

            <button type="submit" id="generate-rewind-btn" class="primary-btn">
              <span>Generar mi Rewind</span>
              <span aria-hidden="true">→</span>
            </button>

            <details class="api-drawer" ${savedKey ? 'open' : ''}>
              <summary>
                <span>¿Usar tu propia API Key de Last.fm? (Opcional)</span>
                <span class="mono" style="font-size: 0.72rem; color: var(--accent-amber);">${savedKey ? 'ACTIVA' : 'AUTO'}</span>
              </summary>
              <div class="api-drawer-body">
                <input
                  id="apikey-input"
                  class="text-input"
                  type="password"
                  placeholder="Pega tu API Key de Last.fm (se guarda solo en tu navegador)"
                  value="${escapeHtml(savedKey)}"
                  autocomplete="off"
                />
                <p class="api-note">
                  Sin API Key consultamos automáticamente tu historial sincronizado en ListenBrainz. Si solo usas Last.fm, puedes pegar tu API Key aquí o exportar gratis tu CSV en la pestaña de al lado.
                </p>
              </div>
            </details>
          </form>

          <div id="file-entry-panel" style="display: ${mode === 'file' ? 'flex' : 'none'}; flex-direction: column; gap: 16px;">
            <div id="scrobble-dropzone" class="dropzone" tabindex="0" role="button" aria-label="Seleccionar o arrastrar archivo JSON o CSV de scrobbles">
              <div class="dropzone-icon" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                  <polyline points="17 8 12 3 7 8"/>
                  <line x1="12" y1="3" x2="12" y2="15"/>
                </svg>
              </div>
              <div class="dropzone-title">Arrastra tu archivo de scrobbles aquí</div>
              <div class="dropzone-sub">
                O haz clic para elegir un archivo. Todo se procesa localmente en tu dispositivo: tus datos nunca salen de tu navegador.
              </div>
              <div class="format-tags">
                <span class="format-tag">lastfm-to-csv</span>
                <span class="format-tag">lastfmstats JSON</span>
                <span class="format-tag">ghan.nl JSON</span>
                <span class="format-tag">ListenBrainz JSON</span>
                <span class="format-tag">Spotify History</span>
              </div>
              <input id="file-input" type="file" accept=".json,.csv,.jsonl,.ndjson,.txt" class="sr-only" />
            </div>

            <p class="api-note">
              ¿Aún no tienes tu archivo? Expórtalo gratis sin cuenta Pro en
              <a href="https://benjaminbenben.com/lastfm-to-csv/" target="_blank" rel="noopener noreferrer" style="color:var(--accent-amber); text-decoration:underline;">benjaminbenben.com/lastfm-to-csv</a>
              y arrastra aquí el CSV descargado.
            </p>
          </div>

          ${
            savedSessions.length > 0
              ? `
            <div class="saved-sessions">
              <span class="field-label">Sesiones guardadas en caché local</span>
              <div class="saved-list">
                ${savedSessions
                  .slice(0, 5)
                  .map(
                    (s) => `
                  <button type="button" class="saved-pill" data-session-id="${escapeHtml(s.id)}">
                    <span>@${escapeHtml(s.username)} · ${s.year === 'all' ? 'Histórico' : s.year}</span>
                    <span class="saved-pill-count">${s.count.toLocaleString('es-ES')}</span>
                  </button>
                `
                  )
                  .join('')}
              </div>
            </div>
          `
              : ''
          }
        </section>
      </main>

      <footer class="landing-footer">
        <span>LAST.FM REWIND · HECHO CON CARIÑO PARA BIBLIOTECAS LOCALES</span>
        <span>PRIVACIDAD TOTAL · PROCESAMIENTO 100% CLIENT-SIDE</span>
      </footer>
    </div>
  `;

  // Render error if provided
  const errorSlot = container.querySelector('#landing-error-slot');
  if (error) {
    errorSlot.innerHTML = `
      <div class="alert-box" role="alert">
        <div>${escapeHtml(error.message || String(error))}</div>
        ${
          error.code === 'NEEDS_KEY_OR_FILE'
            ? `
          <div class="alert-actions">
            <a href="https://benjaminbenben.com/lastfm-to-csv/" target="_blank" rel="noopener noreferrer" class="alert-action-btn" style="text-decoration:none;">Exportar CSV gratis ↗</a>
            <button type="button" class="alert-action-btn" id="err-switch-file">Subir archivo JSON / CSV</button>
            <button type="button" class="alert-action-btn" id="err-try-zekken">Ver demo (@itszekken)</button>
          </div>
        `
            : ''
        }
      </div>
    `;
    errorSlot.querySelector('#err-switch-file')?.addEventListener('click', () => switchMode('file'));
    errorSlot.querySelector('#err-try-zekken')?.addEventListener('click', () => {
      onSubmitUser({ username: 'itszekken', year: currentYear, apiKey: '' });
    });
  }

  const userBtn = container.querySelector('#mode-user-btn');
  const fileBtn = container.querySelector('#mode-file-btn');
  const userForm = container.querySelector('#user-entry-form');
  const filePanel = container.querySelector('#file-entry-panel');

  function switchMode(nextMode) {
    mode = nextMode;
    userBtn.classList.toggle('active', mode === 'user');
    fileBtn.classList.toggle('active', mode === 'file');
    userBtn.setAttribute('aria-selected', String(mode === 'user'));
    fileBtn.setAttribute('aria-selected', String(mode === 'file'));
    userForm.style.display = mode === 'user' ? 'flex' : 'none';
    filePanel.style.display = mode === 'file' ? 'flex' : 'none';
  }

  userBtn.addEventListener('click', () => switchMode('user'));
  fileBtn.addEventListener('click', () => switchMode('file'));

  // Quick chip for @itszekken
  container.querySelector('#quick-itszekken-btn')?.addEventListener('click', () => {
    const input = container.querySelector('#username-input');
    const yearVal = container.querySelector('#year-select').value;
    const keyVal = container.querySelector('#apikey-input').value.trim();
    input.value = 'itszekken';
    saveApiKey(keyVal);
    onSubmitUser({
      username: 'itszekken',
      year: yearVal === 'all' ? 'all' : Number(yearVal),
      apiKey: keyVal,
    });
  });

  // Form submission
  userForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const username = container.querySelector('#username-input').value.trim();
    const yearVal = container.querySelector('#year-select').value;
    const apiKey = container.querySelector('#apikey-input').value.trim();
    saveApiKey(apiKey);
    if (!username) return;
    onSubmitUser({
      username,
      year: yearVal === 'all' ? 'all' : Number(yearVal),
      apiKey,
    });
  });

  // File dropzone & picker
  const dropzone = container.querySelector('#scrobble-dropzone');
  const fileInput = container.querySelector('#file-input');

  const handleFile = (file) => {
    if (!file) return;
    const yearVal = container.querySelector('#year-select')?.value || currentYear;
    onUploadFile(file, yearVal === 'all' ? 'all' : Number(yearVal));
  };

  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });
  fileInput.addEventListener('change', (e) => {
    if (e.target.files?.[0]) handleFile(e.target.files[0]);
  });

  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  });

  // Saved sessions
  container.querySelectorAll('.saved-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-session-id');
      if (id) onOpenCached(id);
    });
  });
}
