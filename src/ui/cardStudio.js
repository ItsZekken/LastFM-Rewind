/**
 * High-Resolution HTML5 Canvas Share Card Studio.
 * Renders 4 bespoke editorial poster templates (1080x1920 Stories & 1080x1350 Feed)
 * with real CORS-safe album cover art and crisp typography, downloadable as PNG.
 */

const THEMES = [
  { id: 'vinyl', name: 'Vinilo Editorial', ratio: '9:16 STORY · 1080×1920', w: 1080, h: 1920 },
  { id: 'festival', name: 'Póster de Festival', ratio: '9:16 STORY · 1080×1920', w: 1080, h: 1920 },
  { id: 'receipt', name: 'Recibo de Disquería', ratio: '9:16 STORY · 1080×1920', w: 1080, h: 1920 },
  { id: 'square', name: 'Resumen Editorial', ratio: '4:5 FEED · 1080×1350', w: 1080, h: 1350 },
];

function loadImageSafe(url) {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function truncateText(ctx, text, maxWidth) {
  const str = String(text || '');
  if (ctx.measureText(str).width <= maxWidth) return str;
  let cut = str;
  while (cut.length > 1 && ctx.measureText(cut + '…').width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return cut + '…';
}

function drawRoundedImage(ctx, img, x, y, w, h, r) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.clip();
  if (img) {
    const imgRatio = img.width / img.height;
    const boxRatio = w / h;
    let dw = w;
    let dh = h;
    let dx = x;
    let dy = y;
    if (imgRatio > boxRatio) {
      dw = h * imgRatio;
      dx = x - (dw - w) / 2;
    } else {
      dh = w / imgRatio;
      dy = y - (dh - h) / 2;
    }
    ctx.drawImage(img, dx, dy, dw, dh);
  } else {
    ctx.fillStyle = '#22201D';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(244,240,232,0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h / 2, w * 0.32, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#E03A24';
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h / 2, w * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSubtleGrain(ctx, w, h, alpha = 0.04) {
  ctx.save();
  ctx.fillStyle = `rgba(244, 240, 232, ${alpha})`;
  for (let i = 0; i < 1600; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 19341.231) % 1;
    ctx.fillRect(Math.abs(x) * w, Math.abs(y) * h, 2, 2);
  }
  ctx.restore();
}

/* ============================================================
   TEMPLATE 1: VINILO EDITORIAL (1080 x 1920)
   ============================================================ */
async function drawVinylCard(ctx, report, w, h) {
  const yearLabel = report.year === 'all' ? 'HISTÓRICO' : String(report.year);
  const topArt = report.topArtists[0];
  const topAlbum = report.topAlbums[0];
  const heroUrl = topAlbum?.artwork || topArt?.artwork || report.topTracks[0]?.artwork || '';
  const heroImg = await loadImageSafe(heroUrl);

  // Obsidian base
  ctx.fillStyle = '#0E0E0D';
  ctx.fillRect(0, 0, w, h);

  // Ambient warm radial glow
  const mood = report.palette?.artist?.css || 'hsl(7, 75%, 51%)';
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.24, 40, w * 0.5, h * 0.24, 720);
  grad.addColorStop(0, mood.replace('hsl(', 'hsla(').replace(')', ', 0.34)'));
  grad.addColorStop(1, 'rgba(14,14,13,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  drawSubtleGrain(ctx, w, h, 0.035);

  const pad = 76;

  // Masthead
  ctx.fillStyle = '#E03A24';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText(`LAST.FM REWIND // ${yearLabel}`, pad, 108);

  ctx.fillStyle = '#A09A8E';
  ctx.font = '500 24px "JetBrains Mono", monospace';
  const userTag = `@${report.username}`;
  ctx.fillText(userTag, w - pad - ctx.measureText(userTag).width, 108);

  ctx.strokeStyle = 'rgba(244,240,232,0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, 136);
  ctx.lineTo(w - pad, 136);
  ctx.stroke();

  // Spinning vinyl disc peeking out behind album sleeve
  const sleeveSize = 460;
  const sleeveX = 150;
  const sleeveY = 200;

  ctx.save();
  const discCx = sleeveX + sleeveSize - 10;
  const discCy = sleeveY + sleeveSize / 2;
  const discR = sleeveSize * 0.47;
  ctx.fillStyle = '#141412';
  ctx.beginPath();
  ctx.arc(discCx, discCy, discR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(244,240,232,0.12)';
  ctx.lineWidth = 2;
  for (let r = discR - 18; r > 90; r -= 24) {
    ctx.beginPath();
    ctx.arc(discCx, discCy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#E03A24';
  ctx.beginPath();
  ctx.arc(discCx, discCy, 76, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0E0E0D';
  ctx.beginPath();
  ctx.arc(discCx, discCy, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Shadow + Sleeve Art
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.72)';
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 24;
  drawRoundedImage(ctx, heroImg, sleeveX, sleeveY, sleeveSize, sleeveSize, 18);
  ctx.restore();

  // Archetype & Headline
  ctx.fillStyle = '#E5A93C';
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText(report.archetype.code, pad, 742);

  ctx.fillStyle = '#F4F0E8';
  ctx.font = '400 72px "Instrument Serif", Georgia, serif';
  ctx.fillText(truncateText(ctx, report.archetype.title, w - pad * 2), pad, 818);

  // Two-column Top 5 Artists & Top 5 Tracks
  const colY = 910;
  const colGap = 48;
  const colW = (w - pad * 2 - colGap) / 2;

  ctx.strokeStyle = 'rgba(244,240,232,0.18)';
  ctx.beginPath();
  ctx.moveTo(pad, colY - 36);
  ctx.lineTo(w - pad, colY - 36);
  ctx.stroke();

  ctx.fillStyle = '#A09A8E';
  ctx.font = '600 21px "JetBrains Mono", monospace';
  ctx.fillText('TOP 5 ARTISTAS', pad, colY);
  ctx.fillText('TOP 5 CANCIONES', pad + colW + colGap, colY);

  report.topArtists.slice(0, 5).forEach((ar, i) => {
    const y = colY + 62 + i * 84;
    ctx.fillStyle = i === 0 ? '#E03A24' : '#78736A';
    ctx.font = '700 24px "JetBrains Mono", monospace';
    ctx.fillText(`0${i + 1}`, pad, y);

    ctx.fillStyle = '#F4F0E8';
    ctx.font = '600 30px "Space Grotesk", sans-serif';
    ctx.fillText(truncateText(ctx, ar.artist, colW - 56), pad + 52, y);

    ctx.fillStyle = '#A09A8E';
    ctx.font = '400 20px "JetBrains Mono", monospace';
    ctx.fillText(`${ar.count.toLocaleString('es-ES')} scrobbles`, pad + 52, y + 28);
  });

  const rightX = pad + colW + colGap;
  report.topTracks.slice(0, 5).forEach((tr, i) => {
    const y = colY + 62 + i * 84;
    ctx.fillStyle = i === 0 ? '#E03A24' : '#78736A';
    ctx.font = '700 24px "JetBrains Mono", monospace';
    ctx.fillText(`0${i + 1}`, rightX, y);

    ctx.fillStyle = '#F4F0E8';
    ctx.font = '600 28px "Space Grotesk", sans-serif';
    ctx.fillText(truncateText(ctx, tr.track, colW - 56), rightX + 52, y);

    ctx.fillStyle = '#A09A8E';
    ctx.font = '400 20px "Space Grotesk", sans-serif';
    ctx.fillText(truncateText(ctx, `${tr.artist} · ${tr.count}×`, colW - 56), rightX + 52, y + 28);
  });

  // Top Album spotlight strip
  const stripY = 1430;
  ctx.fillStyle = '#171614';
  ctx.beginPath();
  ctx.roundRect(pad, stripY, w - pad * 2, 134, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(244,240,232,0.12)';
  ctx.stroke();

  ctx.fillStyle = '#A09A8E';
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.fillText('ÁLBUM DEL AÑO', pad + 32, stripY + 46);

  ctx.fillStyle = '#F4F0E8';
  ctx.font = '600 34px "Space Grotesk", sans-serif';
  ctx.fillText(
    truncateText(ctx, `${topAlbum?.album || '—'} — ${topAlbum?.artist || ''}`, w - pad * 2 - 64),
    pad + 32,
    stripY + 96
  );

  // Bottom KPI Strip
  const kpiY = 1630;
  const kpis = [
    { val: report.totals.scrobbles.toLocaleString('es-ES'), lbl: 'SCROBBLES' },
    { val: `${report.totals.estimatedHours}h`, lbl: 'HORAS' },
    { val: String(report.totals.uniqueArtists), lbl: 'ARTISTAS' },
    { val: `${report.longestStreak.days}d`, lbl: 'RACHA MÁX.' },
  ];
  const kpiW = (w - pad * 2) / kpis.length;
  kpis.forEach((k, idx) => {
    const x = pad + idx * kpiW;
    ctx.fillStyle = '#F4F0E8';
    ctx.font = '700 48px "Space Grotesk", sans-serif';
    ctx.fillText(k.val, x, kpiY + 44);
    ctx.fillStyle = '#A09A8E';
    ctx.font = '500 20px "JetBrains Mono", monospace';
    ctx.fillText(k.lbl, x, kpiY + 80);
  });

  // Footer
  ctx.strokeStyle = 'rgba(244,240,232,0.14)';
  ctx.beginPath();
  ctx.moveTo(pad, 1790);
  ctx.lineTo(w - pad, 1790);
  ctx.stroke();

  ctx.fillStyle = '#A09A8E';
  ctx.font = '500 22px "JetBrains Mono", monospace';
  ctx.fillText(`HORA PICO ${String(report.peakHour).padStart(2, '0')}:00 · EDDINGTON E=${report.totals.eddington}`, pad, 1844);
  const brandEnd = 'LASTFM-REWIND';
  ctx.fillStyle = '#E03A24';
  ctx.fillText(brandEnd, w - pad - ctx.measureText(brandEnd).width, 1844);
}

/* ============================================================
   TEMPLATE 2: PÓSTER DE FESTIVAL (1080 x 1920)
   ============================================================ */
async function drawFestivalCard(ctx, report, w, h) {
  const yearLabel = report.year === 'all' ? 'ALL-TIME' : String(report.year);

  // Warm archival poster paper
  ctx.fillStyle = '#F2ECE1';
  ctx.fillRect(0, 0, w, h);

  // Outer editorial frame
  ctx.strokeStyle = '#141311';
  ctx.lineWidth = 4;
  ctx.strokeRect(48, 48, w - 96, h - 96);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(60, 60, w - 120, h - 120);

  // Vermilion festival top ribbon
  ctx.fillStyle = '#D9341E';
  ctx.fillRect(60, 60, w - 120, 120);

  ctx.fillStyle = '#F4F0E8';
  ctx.textAlign = 'center';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText(`EDICIÓN ${yearLabel} · PRESENTADO POR @${report.username.toUpperCase()}`, w / 2, 112);
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText(`${report.totals.scrobbles.toLocaleString('es-ES')} SCROBBLES · ${report.totals.estimatedHours} HORAS EN VIVO`, w / 2, 152);

  // Festival Name
  ctx.fillStyle = '#141311';
  ctx.font = '400 116px "Instrument Serif", Georgia, serif';
  ctx.fillText('REWIND FEST', w / 2, 305);

  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.fillStyle = '#D9341E';
  ctx.fillText(`— ${report.archetype.title.toUpperCase()} —`, w / 2, 355);

  const artists = report.topArtists.slice(0, 18).map((a) => a.artist.toUpperCase());

  // Divider
  const drawRule = (y) => {
    ctx.strokeStyle = 'rgba(20,19,17,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(110, y);
    ctx.lineTo(w - 110, y);
    ctx.stroke();
  };

  // DAY 1 — HEADLINER
  drawRule(405);
  ctx.fillStyle = '#6A645B';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText('ESCENARIO PRINCIPAL · HEADLINER', w / 2, 452);

  ctx.fillStyle = '#141311';
  ctx.font = '700 84px "Space Grotesk", sans-serif';
  ctx.fillText(truncateText(ctx, artists[0] || 'LAST.FM', 880), w / 2, 548);

  // CO-HEADLINERS
  ctx.fillStyle = '#D9341E';
  ctx.font = '700 52px "Space Grotesk", sans-serif';
  const row2 = artists.slice(1, 3).join('  •  ');
  ctx.fillText(truncateText(ctx, row2, 880), w / 2, 636);

  const row3 = artists.slice(3, 6).join('  ·  ');
  ctx.fillStyle = '#141311';
  ctx.font = '700 40px "Space Grotesk", sans-serif';
  ctx.fillText(truncateText(ctx, row3, 880), w / 2, 720);

  // SECOND WAVE
  drawRule(785);
  ctx.fillStyle = '#6A645B';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText('INVITADOS ESPECIALES', w / 2, 834);

  const wave2Lines = [
    artists.slice(6, 9).join('  ·  '),
    artists.slice(9, 12).join('  ·  '),
    artists.slice(12, 15).join('  ·  '),
    artists.slice(15, 18).join('  ·  '),
  ].filter(Boolean);

  ctx.fillStyle = '#1E1D1A';
  ctx.font = '600 32px "Space Grotesk", sans-serif';
  wave2Lines.forEach((line, idx) => {
    ctx.fillText(truncateText(ctx, line, 880), w / 2, 905 + idx * 66);
  });

  // HIMNOS DEL FESTIVAL (Top 5 Tracks)
  drawRule(1200);
  ctx.fillStyle = '#D9341E';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText('SETLIST IMPRESCINDIBLE (TOP 5 TEMAS)', w / 2, 1252);

  report.topTracks.slice(0, 5).forEach((tr, i) => {
    const y = 1320 + i * 68;
    ctx.fillStyle = '#141311';
    ctx.font = '600 30px "Space Grotesk", sans-serif';
    ctx.fillText(truncateText(ctx, `${i + 1}. ${tr.track} — ${tr.artist}`, 860), w / 2, y);
  });

  // Footer Ticket Stub
  drawRule(1685);
  ctx.fillStyle = '#141311';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText(
    `DISCO DEL AÑO: ${truncateText(ctx, (report.topAlbums[0]?.album || '—').toUpperCase(), 620)}`,
    w / 2,
    1745
  );
  ctx.fillStyle = '#6A645B';
  ctx.font = '500 21px "JetBrains Mono", monospace';
  ctx.fillText(
    `${report.totals.uniqueArtists} ARTISTAS · RACHA DE ${report.longestStreak.days} DÍAS · PICO ${String(report.peakHour).padStart(2, '0')}:00H`,
    w / 2,
    1798
  );

  ctx.textAlign = 'left';
}

/* ============================================================
   TEMPLATE 3: RECIBO DE DISQUERÍA / RECEIPT (1080 x 1920)
   ============================================================ */
async function drawReceiptCard(ctx, report, w, h) {
  const yearLabel = report.year === 'all' ? 'HISTÓRICO' : String(report.year);

  // Dark table background behind paper receipt
  ctx.fillStyle = '#121210';
  ctx.fillRect(0, 0, w, h);

  // Paper slip centered
  const rx = 96;
  const ry = 88;
  const rw = w - 192;
  const rh = h - 176;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 45;
  ctx.fillStyle = '#F6F2E8';
  ctx.fillRect(rx, ry, rw, rh);
  ctx.restore();

  // Serrated top & bottom edges
  ctx.fillStyle = '#121210';
  const tooth = 24;
  for (let x = rx; x < rx + rw; x += tooth) {
    ctx.beginPath();
    ctx.moveTo(x, ry);
    ctx.lineTo(x + tooth / 2, ry + 14);
    ctx.lineTo(x + tooth, ry);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, ry + rh);
    ctx.lineTo(x + tooth / 2, ry + rh - 14);
    ctx.lineTo(x + tooth, ry + rh);
    ctx.fill();
  }

  const px = rx + 58;
  const maxW = rw - 116;

  ctx.fillStyle = '#181715';
  ctx.textAlign = 'center';
  ctx.font = '700 44px "JetBrains Mono", monospace';
  ctx.fillText('DISQUERÍA LAST.FM', w / 2, ry + 106);

  ctx.font = '500 22px "JetBrains Mono", monospace';
  ctx.fillStyle = '#55514A';
  ctx.fillText(`COMPROBANTE ANUAL DE ESCUCHAS · ${yearLabel}`, w / 2, ry + 148);
  ctx.fillText(`CLIENTE: @${report.username.toUpperCase()}  |  ARCHIVO LOCAL`, w / 2, ry + 184);

  const dashed = (y) => {
    ctx.strokeStyle = '#999286';
    ctx.setLineDash([8, 8]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, y);
    ctx.lineTo(px + maxW, y);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  dashed(ry + 224);

  // Table header
  ctx.textAlign = 'left';
  ctx.fillStyle = '#181715';
  ctx.font = '700 21px "JetBrains Mono", monospace';
  ctx.fillText('CANT', px, ry + 266);
  ctx.fillText('TEMA / ARTISTA', px + 92, ry + 266);
  ctx.textAlign = 'right';
  ctx.fillText('EST. MIN', px + maxW, ry + 266);

  dashed(ry + 286);

  // Top 10 tracks as itemized receipt lines
  report.topTracks.slice(0, 10).forEach((tr, i) => {
    const y = ry + 342 + i * 86;
    ctx.textAlign = 'left';
    ctx.fillStyle = i === 0 ? '#D9341E' : '#181715';
    ctx.font = '700 23px "JetBrains Mono", monospace';
    ctx.fillText(`${String(tr.count).padStart(3, '0')}x`, px, y);

    ctx.fillStyle = '#181715';
    ctx.font = '700 24px "Space Grotesk", sans-serif';
    ctx.fillText(truncateText(ctx, tr.track.toUpperCase(), maxW - 210), px + 92, y);

    ctx.fillStyle = '#5F5B53';
    ctx.font = '500 20px "JetBrains Mono", monospace';
    ctx.fillText(truncateText(ctx, tr.artist, maxW - 210), px + 92, y + 29);

    const estMin = Math.round(tr.count * ((tr.durationMs ? tr.durationMs / 60000 : 3.55)));
    ctx.textAlign = 'right';
    ctx.fillStyle = '#181715';
    ctx.font = '600 22px "JetBrains Mono", monospace';
    ctx.fillText(`${estMin}m`, px + maxW, y);
  });

  const sumY = ry + 1230;
  dashed(sumY);

  const summaryRows = [
    ['TOTAL SCROBBLES', report.totals.scrobbles.toLocaleString('es-ES')],
    ['HORAS ESTIMADAS', `${report.totals.estimatedHours} HRS (${report.totals.estimatedDays} DÍAS)`],
    ['ARTISTA #1', report.topArtists[0]?.artist?.toUpperCase() || '—'],
    ['ÁLBUM #1', report.topAlbums[0]?.album?.toUpperCase() || '—'],
    ['ARQUETIPO', report.archetype.title.toUpperCase()],
  ];

  summaryRows.forEach(([k, v], idx) => {
    const y = sumY + 52 + idx * 48;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#55514A';
    ctx.font = '600 21px "JetBrains Mono", monospace';
    ctx.fillText(k, px, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = idx === 0 ? '#D9341E' : '#181715';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(truncateText(ctx, v, maxW * 0.62), px + maxW, y);
  });

  dashed(sumY + 294);

  // Decorative receipt barcode
  const barY = sumY + 328;
  const barW = 460;
  const barStartX = (w - barW) / 2;
  ctx.fillStyle = '#181715';
  let curX = barStartX;
  for (let i = 0; i < 64 && curX < barStartX + barW; i++) {
    const thick = ((i * 17 + report.totals.scrobbles) % 4) + 2;
    const gap = ((i * 13) % 3) + 2;
    ctx.fillRect(curX, barY, thick, 78);
    curX += thick + gap;
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#55514A';
  ctx.font = '500 19px "JetBrains Mono", monospace';
  ctx.fillText('GRACIAS POR MANTENER VIVA LA MÚSICA LOCAL', w / 2, barY + 114);
  ctx.textAlign = 'left';
}

/* ============================================================
   TEMPLATE 4: RESUMEN CUADRADO / 4:5 FEED (1080 x 1350)
   ============================================================ */
async function drawSquareCard(ctx, report, w, h) {
  const yearLabel = report.year === 'all' ? 'HISTÓRICO' : String(report.year);

  ctx.fillStyle = '#0E0E0D';
  ctx.fillRect(0, 0, w, h);
  drawSubtleGrain(ctx, w, h, 0.035);

  const pad = 68;

  // Header
  ctx.fillStyle = '#E03A24';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(`LAST.FM REWIND · ${yearLabel}`, pad, 86);

  ctx.fillStyle = '#A09A8E';
  ctx.textAlign = 'right';
  ctx.fillText(`@${report.username}`, w - pad, 86);
  ctx.textAlign = 'left';

  // 2x2 Album cover mosaic on left + Headline & stats on right
  const artUrls = report.topAlbums
    .slice(0, 4)
    .map((a) => a.artwork)
    .concat(report.topArtists.slice(0, 4).map((a) => a.artwork))
    .filter(Boolean)
    .slice(0, 4);

  const imgs = await Promise.all([0, 1, 2, 3].map((i) => loadImageSafe(artUrls[i])));

  const gridX = pad;
  const gridY = 128;
  const tile = 210;
  const gap = 12;

  drawRoundedImage(ctx, imgs[0], gridX, gridY, tile, tile, 10);
  drawRoundedImage(ctx, imgs[1], gridX + tile + gap, gridY, tile, tile, 10);
  drawRoundedImage(ctx, imgs[2], gridX, gridY + tile + gap, tile, tile, 10);
  drawRoundedImage(ctx, imgs[3], gridX + tile + gap, gridY + tile + gap, tile, tile, 10);

  const infoX = gridX + tile * 2 + gap + 48;
  const infoW = w - pad - infoX;

  ctx.fillStyle = '#E5A93C';
  ctx.font = '600 19px "JetBrains Mono", monospace';
  ctx.fillText(report.archetype.code, infoX, gridY + 34);

  ctx.fillStyle = '#F4F0E8';
  ctx.font = '400 58px "Instrument Serif", Georgia, serif';
  ctx.fillText(truncateText(ctx, report.archetype.title, infoW), infoX, gridY + 104);

  // Big metrics stacked cleanly
  const stats = [
    [report.totals.scrobbles.toLocaleString('es-ES'), 'SCROBBLES'],
    [`${report.totals.estimatedHours} HORAS`, `${report.totals.uniqueArtists} ARTISTAS · ${report.totals.uniqueAlbums} DISCOS`],
    [`${report.longestStreak.days} DÍAS`, `RACHA MÁX · PICO ${String(report.peakHour).padStart(2, '0')}:00H`],
  ];

  stats.forEach(([big, small], i) => {
    const sy = gridY + 206 + i * 94;
    ctx.fillStyle = i === 0 ? '#E03A24' : '#F4F0E8';
    ctx.font = '700 44px "Space Grotesk", sans-serif';
    ctx.fillText(big, infoX, sy);
    ctx.fillStyle = '#A09A8E';
    ctx.font = '500 18px "JetBrains Mono", monospace';
    ctx.fillText(truncateText(ctx, small, infoW), infoX, sy + 28);
  });

  // Divider
  ctx.strokeStyle = 'rgba(244,240,232,0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, 620);
  ctx.lineTo(w - pad, 620);
  ctx.stroke();

  // Top 5 Artists + Top 5 Tracks side by side
  const colW = (w - pad * 2 - 48) / 2;
  const listY = 678;

  ctx.fillStyle = '#A09A8E';
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.fillText('TOP 5 ARTISTAS', pad, listY);
  ctx.fillText('TOP 5 CANCIONES', pad + colW + 48, listY);

  report.topArtists.slice(0, 5).forEach((ar, i) => {
    const y = listY + 60 + i * 96;
    ctx.fillStyle = i === 0 ? '#E03A24' : '#78736A';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(`0${i + 1}`, pad, y);

    ctx.fillStyle = '#F4F0E8';
    ctx.font = '600 29px "Space Grotesk", sans-serif';
    ctx.fillText(truncateText(ctx, ar.artist, colW - 50), pad + 48, y);

    ctx.fillStyle = '#A09A8E';
    ctx.font = '400 19px "JetBrains Mono", monospace';
    ctx.fillText(`${ar.count.toLocaleString('es-ES')} scrobbles · ${ar.share.toFixed(1)}%`, pad + 48, y + 28);
  });

  const rx = pad + colW + 48;
  report.topTracks.slice(0, 5).forEach((tr, i) => {
    const y = listY + 60 + i * 96;
    ctx.fillStyle = i === 0 ? '#E03A24' : '#78736A';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(`0${i + 1}`, rx, y);

    ctx.fillStyle = '#F4F0E8';
    ctx.font = '600 27px "Space Grotesk", sans-serif';
    ctx.fillText(truncateText(ctx, tr.track, colW - 50), rx + 48, y);

    ctx.fillStyle = '#A09A8E';
    ctx.font = '400 19px "Space Grotesk", sans-serif';
    ctx.fillText(truncateText(ctx, `${tr.artist} · ${tr.count}×`, colW - 50), rx + 48, y + 28);
  });

  // Footer
  ctx.strokeStyle = 'rgba(244,240,232,0.14)';
  ctx.beginPath();
  ctx.moveTo(pad, 1244);
  ctx.lineTo(w - pad, 1244);
  ctx.stroke();

  ctx.fillStyle = '#A09A8E';
  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.fillText(`ÁLBUM #1: ${truncateText(ctx, report.topAlbums[0]?.album || '—', 580)}`, pad, 1296);
  ctx.fillStyle = '#E03A24';
  ctx.textAlign = 'right';
  ctx.fillText('LASTFM-REWIND', w - pad, 1296);
  ctx.textAlign = 'left';
}

export function createCardStudio(container, report) {
  let selectedTheme = THEMES[0];
  let renderSeq = 0;

  async function paintCanvas() {
    const canvas = container.querySelector('#share-card-canvas');
    if (!canvas) return;
    const seq = ++renderSeq;
    canvas.width = selectedTheme.w;
    canvas.height = selectedTheme.h;
    const ctx = canvas.getContext('2d');

    if (document.fonts?.ready) {
      await document.fonts.ready;
    }
    if (seq !== renderSeq) return;

    if (selectedTheme.id === 'vinyl') {
      await drawVinylCard(ctx, report, selectedTheme.w, selectedTheme.h);
    } else if (selectedTheme.id === 'festival') {
      await drawFestivalCard(ctx, report, selectedTheme.w, selectedTheme.h);
    } else if (selectedTheme.id === 'receipt') {
      await drawReceiptCard(ctx, report, selectedTheme.w, selectedTheme.h);
    } else {
      await drawSquareCard(ctx, report, selectedTheme.w, selectedTheme.h);
    }
  }

  function render() {
    container.innerHTML = `
      <div class="studio-shell">
        <header class="section-head">
          <div>
            <span class="editorial-kicker">ESTUDIO DE TARJETAS · PNG EN ALTA RESOLUCIÓN</span>
            <h1 class="section-title" style="margin-top:6px;">Comparte tu Rewind ${report.year === 'all' ? 'Histórico' : report.year}</h1>
          </div>
          <span class="section-sub">Renderizado nítido 1080px listo para Stories, Instagram, X o Discord</span>
        </header>

        <div class="studio-layout">
          <aside class="studio-controls">
            <div>
              <span class="field-label" style="display:block; margin-bottom:10px;">ELIGE UNA ESTÉTICA DE PÓSTER</span>
              <div class="theme-grid">
                ${THEMES.map(
                  (th) => `
                  <button type="button" class="theme-card-btn ${th.id === selectedTheme.id ? 'active' : ''}" data-theme-id="${th.id}">
                    <span class="theme-card-name">${th.name}</span>
                    <span class="theme-card-ratio">${th.ratio}</span>
                  </button>
                `
                ).join('')}
              </div>
            </div>

            <div style="display:flex; flex-direction:column; gap:10px; border-top:1px solid var(--rule-hairline); padding-top:18px;">
              <button type="button" id="download-png-btn" class="primary-btn">
                <span>↓ Descargar PNG (${selectedTheme.w}×${selectedTheme.h})</span>
              </button>
              <p class="api-note">
                Tip: Las portadas de tus discos se cargan en alta resolución automáticamente. Si acabas de cargar tu perfil, espera 2 segundos mientras terminan de llegar las portadas y vuelve a descargar.
              </p>
            </div>
          </aside>

          <div class="studio-preview-stage">
            <div class="studio-canvas-frame">
              <canvas id="share-card-canvas"></canvas>
            </div>
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-theme-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-theme-id');
        selectedTheme = THEMES.find((t) => t.id === id) || THEMES[0];
        render();
      });
    });

    container.querySelector('#download-png-btn')?.addEventListener('click', () => {
      const canvas = container.querySelector('#share-card-canvas');
      if (!canvas) return;
      const link = document.createElement('a');
      link.download = `lastfm-rewind-${report.username}-${report.year}-${selectedTheme.id}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    });

    paintCanvas();
  }

  render();

  return {
    refresh: () => paintCanvas(),
    destroy: () => {
      renderSeq++;
    },
  };
}
