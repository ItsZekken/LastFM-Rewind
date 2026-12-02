import { audioPlayer } from './audioPlayer.js';

/**
 * 60fps Full-Bleed Reactive Canvas Visualizer & Confetti Engine.
 * Supports 6 bespoke visual modes reacting directly to real Web Audio FFT data:
 * - 'ribbons': Liquid layered sound waves
 * - 'spectrum': Full-width kinetic 64-band equalizer horizon
 * - 'rings': Concentric vinyl & bass shockwave rings
 * - 'orbs': Floating reactive geometric pigment spheres
 * - 'halo': Orbital pulse rays & sonic radar
 * - 'pulse': Heartbeat oscilloscope & kinetic bars
 */

export class StoryVisualizer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.mode = 'ribbons';
    this.colors = {
      primary: 'rgba(224, 58, 36, 0.45)',
      secondary: 'rgba(229, 169, 60, 0.28)',
      ink: 'rgba(244, 240, 232, 0.14)',
    };
    this.rafId = null;
    this.startTime = performance.now();
    this.confetti = [];
    this.width = 0;
    this.height = 0;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
    this.resize();
    this.start();
  }

  resize() {
    if (!this.canvas) return;
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    this.width = Math.max(320, Math.floor(rect?.width || window.innerWidth));
    this.height = Math.max(320, Math.floor(rect?.height || window.innerHeight));
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  setScene({ mode, primary, secondary, ink }) {
    if (mode) this.mode = mode;
    if (primary) this.colors.primary = primary;
    if (secondary) this.colors.secondary = secondary;
    if (ink) this.colors.ink = ink;
  }

  triggerConfetti(originX = 0.5, originY = 0.45) {
    const palette = ['#E03A24', '#C8F542', '#F4F0E8', '#E5A93C', '#38D9A9', '#FF6B4A'];
    const cx = this.width * originX;
    const cy = this.height * originY;
    for (let i = 0; i < 110; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 3.5 + Math.random() * 11;
      this.confetti.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 5.5,
        w: 6 + Math.random() * 8,
        h: 4 + Math.random() * 6,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.28,
        color: palette[i % palette.length],
        life: 1,
      });
    }
  }

  start() {
    if (this.rafId) return;
    const tick = (now) => {
      this.rafId = requestAnimationFrame(tick);
      this.draw((now - this.startTime) / 1000);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  draw(t) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    ctx.clearRect(0, 0, w, h);

    const audio = audioPlayer.getAudioMetrics(t);

    if (this.mode === 'ribbons') this.drawRibbons(ctx, w, h, t, audio);
    else if (this.mode === 'spectrum') this.drawSpectrum(ctx, w, h, t, audio);
    else if (this.mode === 'rings') this.drawRings(ctx, w, h, t, audio);
    else if (this.mode === 'orbs') this.drawOrbs(ctx, w, h, t, audio);
    else if (this.mode === 'halo') this.drawHalo(ctx, w, h, t, audio);
    else if (this.mode === 'pulse') this.drawPulse(ctx, w, h, t, audio);

    if (this.confetti.length > 0) {
      this.drawConfetti(ctx);
    }
  }

  drawRibbons(ctx, w, h, t, audio) {
    const layers = 4;
    for (let l = 0; l < layers; l++) {
      ctx.beginPath();
      const baseY = h * (0.28 + l * 0.18);
      const amp = (28 + l * 14) * (1 + audio.bass * 1.9);
      const freq = 0.0028 + l * 0.0009;

      for (let x = 0; x <= w; x += 24) {
        const binIdx = Math.min(63, Math.floor((x / w) * 48));
        const binBoost = audio.bins[binIdx] * 55;
        const y =
          baseY +
          Math.sin(x * freq + t * (0.9 + l * 0.25) + l * 1.3) * amp +
          Math.cos(x * freq * 1.7 - t * 0.6) * (amp * 0.35) -
          binBoost;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      ctx.strokeStyle = l % 2 === 0 ? this.colors.primary : this.colors.secondary;
      ctx.lineWidth = l === 0 ? 3 : 1.8;
      ctx.stroke();
    }
  }

  drawSpectrum(ctx, w, h, t, audio) {
    const count = 48;
    const gap = 8;
    const totalW = w - 64;
    const barW = Math.max(4, (totalW - gap * (count - 1)) / count);
    const startX = 32;
    const baseY = h;

    for (let i = 0; i < count; i++) {
      const val = audio.bins[i] || 0;
      const idle = (Math.sin(t * 1.6 + i * 0.25) * 0.5 + 0.5) * 0.08;
      const barH = Math.max(10, (val * 0.68 + idle) * h * 0.52);
      const x = startX + i * (barW + gap);
      ctx.fillStyle = i % 3 === 0 ? this.colors.primary : this.colors.secondary;
      ctx.beginPath();
      ctx.roundRect(x, baseY - barH, barW, barH + 10, [6, 6, 0, 0]);
      ctx.fill();
    }
  }

  drawRings(ctx, w, h, t, audio) {
    const cx = w * 0.78;
    const cy = h * 0.48;
    const maxR = Math.max(w, h) * 0.65;
    const count = 11;

    for (let i = 0; i < count; i++) {
      const progress = ((i / count) + t * 0.05) % 1;
      const bin = audio.bins[i * 4] || 0;
      const r = 45 + progress * maxR + bin * 36;
      const alpha = (1 - progress) * (0.28 + audio.bass * 0.45);
      ctx.save();
      ctx.globalAlpha = Math.max(0.03, Math.min(0.65, alpha));
      ctx.strokeStyle = i % 2 === 0 ? this.colors.primary : this.colors.ink;
      ctx.lineWidth = 1.5 + bin * 3;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawOrbs(ctx, w, h, t, audio) {
    const seeds = [
      { x: 0.16, y: 0.25, r: 160, spd: 0.6, bin: 2, col: 'primary' },
      { x: 0.84, y: 0.3, r: 210, spd: -0.5, bin: 8, col: 'secondary' },
      { x: 0.55, y: 0.82, r: 240, spd: 0.45, bin: 14, col: 'primary' },
      { x: 0.22, y: 0.78, r: 140, spd: -0.7, bin: 24, col: 'secondary' },
    ];
    for (const s of seeds) {
      const x = w * s.x + Math.sin(t * s.spd + s.bin) * 42;
      const y = h * s.y + Math.cos(t * s.spd * 0.8 + s.bin) * 34;
      const r = s.r * (0.85 + audio.bins[s.bin] * 0.65 + audio.bass * 0.25);
      const grad = ctx.createRadialGradient(x, y, 4, x, y, r);
      grad.addColorStop(0, this.colors[s.col]);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawHalo(ctx, w, h, t, audio) {
    const cx = w * 0.26;
    const cy = h * 0.5;
    const baseR = Math.min(w, h) * 0.22;
    const rays = 64;

    ctx.save();
    for (let i = 0; i < rays; i++) {
      const angle = (i / rays) * Math.PI * 2 + t * 0.18;
      const amp = audio.bins[i] || 0;
      const len = 18 + amp * 135;
      const x1 = cx + Math.cos(angle) * baseR;
      const y1 = cy + Math.sin(angle) * baseR;
      const x2 = cx + Math.cos(angle) * (baseR + len);
      const y2 = cy + Math.sin(angle) * (baseR + len);
      ctx.strokeStyle = i % 2 === 0 ? this.colors.primary : this.colors.secondary;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawPulse(ctx, w, h, t, audio) {
    const midY = h * 0.54;
    ctx.beginPath();
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const x = (i / steps) * w;
      const v = audio.bins[i % 64] || 0;
      const beat = Math.sin(t * 4.5 + i * 0.35) * (18 + v * 140);
      const y = midY + beat;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = this.colors.primary;
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Mirror subtle echo wave
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const x = (i / steps) * w;
      const v = audio.bins[(i + 12) % 64] || 0;
      const beat = Math.cos(t * 3.1 - i * 0.28) * (14 + v * 95);
      const y = midY + beat;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = this.colors.secondary;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  drawConfetti(ctx) {
    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const p = this.confetti[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.24;
      p.vx *= 0.99;
      p.rot += p.vrot;
      p.life -= 0.011;
      if (p.life <= 0) {
        this.confetti.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life * 1.4);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
  }

  destroy() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
  }
}
