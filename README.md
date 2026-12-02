# Last.fm Rewind

Un **Rewind / Recap anual editorial, interactivo y compartible** pensado para quienes escuchan música en local, reproductores hi-fi o cualquier plataforma y llevan su historial en **Last.fm** (o sincronizado en **ListenBrainz**).

Todo corre **100% en tu navegador** — sin backend, sin rastreadores y sin subir tus archivos a ningún servidor.

## Qué incluye

- **Historia interactiva en 11 capítulos**: Portada personalizada con tu primer scrobble del año, pulso total de horas y canciones, tu Canción #1 y Artista #1 con funda y vinilo giratorio, Top 5 Artistas / Canciones / Álbumes, **sesiones de álbum completo**, **12 eras mensuales**, **reloj biológico de 24 horas**, **número de Eddington**, rachas y tu **Arquetipo Musical en 5 ejes**.
- **Previews de audio de 30 segundos + portadas HD**: Enriquecimiento automático usando Cover Art Archive e iTunes Search API, con extracción dinámica de color dominante de cada portada.
- **Anuario Completo**: Calendario mapa de calor interactivo de 365 días (inspecciona qué escuchaste cualquier fecha exacta), Hall of Fame de récords curiosos (mayor bucle seguido, canción más fiel, mayor maratón en un día), Top 50 filtrable y descarga de respaldo JSON.
- **Estudio de Tarjetas PNG en Alta Resolución**: Genera y descarga pósters nítidos listos para Instagram Stories (`1080×1920`) o Feed (`1080×1350`) en **4 estilos editoriales**:
  1. **Vinilo Editorial** (9:16)
  2. **Póster de Festival** (9:16)
  3. **Recibo de Disquería** (9:16)
  4. **Resumen Editorial 2×2** (4:5)
- **Múltiples fuentes de datos**:
  - **Por usuario (sin API Key)**: Consulta directa al historial público sincronizado en **ListenBrainz** (funciona al instante para `@itszekken` y cualquier cuenta sincronizada con Last.fm).
  - **Por usuario con API Key de Last.fm**: Consulta directa a `ws.audioscrobbler.com` si tienes una API Key de Last.fm (guardada únicamente en el `localStorage` de tu navegador o vía `VITE_LASTFM_API_KEY`).
  - **Importación universal de archivos JSON / CSV**: Arrastra cualquier exportación de `lastfmstats.com`, `lastfm.ghan.nl`, `benjaminbenben.com/lastfm-to-csv`, `lastfm-export`, ListenBrainz JSON o Spotify Extended History.
- **Caché local con IndexedDB**: Una vez cargado tu historial, volver a abrir tu Rewind es instantáneo.
- **Enlaces compartibles**: Abre directamente `?user=itszekken&year=2026`.

## Desarrollo local

```bash
npm install
npm run dev
```

## Pruebas y compilación

```bash
npm test
npm run build
```

## Despliegue en GitHub Pages

El repositorio incluye [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). Solo activa **Settings → Pages → Source: GitHub Actions** y cada `push` a `main` publicará automáticamente la app.
