/**
 * High-resolution 1080x1500 Holographic Artist Trading Card PNG renderer.
 */

const TIERS = [
  { label: 'MYTHIC #01', accent: '#E03A24', foil: '#F3B43F', bg: '#151210' },
  { label: 'LEGENDARY #02', accent: '#E5A93C', foil: '#C8F542', bg: '#141510' },
  { label: 'ULTRA RARE #03', accent: '#38D9A9', foil: '#51CF66', bg: '#101614' },
  { label: 'SUPER RARE #04', accent: '#4C9AFF', foil: '#74C0FC', bg: '#10141A' },
  { label: 'COLLECTOR #05', accent: '#F06543', foil: '#FFD43B', bg: '#171211' },
];

function loadImageSafe(url) {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), 5000);
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = url;
  });
}

function trunc(ctx, text, maxW) {
  let s = String(text || '');
  if (ctx.measureText(s).width <= maxW) return s;
  while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
  return s + '…';
}

export async function downloadArtistTradingCard(artist, report) {
  const w = 1080;
  const h = 1500;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (document.fonts?.ready) await document.fonts.ready;

  const tier = TIERS[(artist.rank - 1) % TIERS.length];
  const yearLabel = report.year === 'all' ? 'ALL-TIME' : String(report.year);
  const img = await loadImageSafe(artist.artwork);

  // Outer card frame
  ctx.fillStyle = tier.bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle holographic diagonal sheen
  const sheen = ctx.createLinearGradient(0, 0, w, h);
  sheen.addColorStop(0, 'rgba(255,255,255,0.06)');
  sheen.addColorStop(0.35, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.5, 'rgba(244,240,232,0.1)');
  sheen.addColorStop(0.65, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(229,169,60,0.08)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  // Collector foil border
  ctx.strokeStyle = tier.accent;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(38, 38, w - 76, h - 76, 36);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(244,240,232,0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(56, 56, w - 112, h - 112, 26);
  ctx.stroke();

  // Header badge
  ctx.fillStyle = tier.accent;
  ctx.beginPath();
  ctx.roundRect(92, 92, 290, 52, 99);
  ctx.fill();

  ctx.fillStyle = '#0E0E0D';
  ctx.font = '700 23px "JetBrains Mono", monospace';
  ctx.fillText(tier.label, 120, 126);

  ctx.fillStyle = '#A09A8E';
  ctx.textAlign = 'right';
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText(`LFM-${yearLabel} // @${report.username.toUpperCase()}`, w - 92, 126);
  ctx.textAlign = 'left';

  // Portrait artwork
  const artX = 92;
  const artY = 178;
  const artW = w - 184;
  const artH = 680;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(artX, artY, artW, artH, 24);
  ctx.clip();
  if (img) {
    const ratio = Math.max(artW / img.width, artH / img.height);
    const dw = img.width * ratio;
    const dh = img.height * ratio;
    ctx.drawImage(img, artX + (artW - dw) / 2, artY + (artH - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = '#1E1D1A';
    ctx.fillRect(artX, artY, artW, artH);
  }
  // Bottom vignette inside portrait
  const vig = ctx.createLinearGradient(0, artY + artH * 0.55, 0, artY + artH);
  vig.addColorStop(0, 'rgba(14,14,13,0)');
  vig.addColorStop(1, 'rgba(14,14,13,0.92)');
  ctx.fillStyle = vig;
  ctx.fillRect(artX, artY, artW, artH);
  ctx.restore();

  // Artist name over bottom of portrait
  ctx.fillStyle = '#F4F0E8';
  ctx.font = '400 84px "Instrument Serif", Georgia, serif';
  ctx.fillText(trunc(ctx, artist.artist, artW - 56), artX + 28, artY + artH - 42);

  // Genre & Share subtitle
  ctx.fillStyle = tier.foil;
  ctx.font = '600 24px "JetBrains Mono", monospace';
  const subtitle = `${artist.genre ? artist.genre.toUpperCase() + ' · ' : ''}${artist.share.toFixed(1)}% DE TU AÑO`;
  ctx.fillText(trunc(ctx, subtitle, artW), 92, 920);

  // 4 Collector Power Stats
  const stats = [
    ['SCROBBLES', artist.count.toLocaleString('es-ES')],
    ['HORAS EST.', `${artist.estimatedHours}h`],
    ['TEMAS ÚNICOS', String(artist.uniqueTracks)],
    ['MES PICO', artist.peakMonth.toUpperCase()],
  ];

  const boxW = (w - 184 - 24) / 2;
  stats.forEach(([lbl, val], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const bx = 92 + col * (boxW + 24);
    const by = 964 + row * 144;

    ctx.fillStyle = 'rgba(244,240,232,0.05)';
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, 122, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(244,240,232,0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#A09A8E';
    ctx.font = '600 20px "JetBrains Mono", monospace';
    ctx.fillText(lbl, bx + 26, by + 42);

    ctx.fillStyle = '#F4F0E8';
    ctx.font = '700 44px "Space Grotesk", sans-serif';
    ctx.fillText(trunc(ctx, val, boxW - 52), bx + 26, by + 98);
  });

  // Signature Track Strip
  ctx.fillStyle = '#A09A8E';
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.fillText('HIMNO INSIGNIA', 92, 1300);

  ctx.fillStyle = '#F4F0E8';
  ctx.font = '600 32px "Space Grotesk", sans-serif';
  const sig = artist.topTrack ? `${artist.topTrack.track} (${artist.topTrack.count}×)` : '—';
  ctx.fillText(trunc(ctx, sig, w - 184), 92, 1344);

  // Card serial footer
  ctx.fillStyle = '#78736A';
  ctx.font = '500 19px "JetBrains Mono", monospace';
  ctx.fillText(`SERIE 0${artist.rank}/05 · RACHA MÁX ${artist.longestStreakDays} DÍAS`, 92, 1412);
  ctx.textAlign = 'right';
  ctx.fillStyle = tier.accent;
  ctx.fillText('LASTFM-REWIND', w - 92, 1412);
  ctx.textAlign = 'left';

  const link = document.createElement('a');
  const safeName = artist.artist.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  link.download = `trading-card-${artist.rank}-${safeName}-${report.year}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
