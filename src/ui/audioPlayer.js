/**
 * Live Web Audio API + HTML5 Audio 30-second preview controller.
 * Exposes real-time FFT spectrum & bass/mid/high energy metrics for 60fps canvas visualizers.
 */

class AudioPreviewController {
  constructor() {
    this.audio = typeof Audio !== 'undefined' ? new Audio() : null;
    this.current = null; // { url, track, artist }
    this.isPlaying = false;
    this.soundtrackEnabled = false; // User-opted auto-soundtrack across story slides
    this.listeners = new Set();

    // Web Audio FFT analyzer state
    this.ctx = null;
    this.analyser = null;
    this.sourceNode = null;
    this.freqData = null;
    this.webAudioFailed = false;

    if (this.audio) {
      this.audio.crossOrigin = 'anonymous';
      this.audio.volume = 0.78;
      this.audio.addEventListener('ended', () => {
        this.isPlaying = false;
        this.emit();
      });
      this.audio.addEventListener('pause', () => {
        this.isPlaying = false;
        this.emit();
      });
      this.audio.addEventListener('play', () => {
        this.isPlaying = true;
        this.emit();
      });
      this.audio.addEventListener('error', () => {
        this.isPlaying = false;
        this.emit();
      });
    }
  }

  ensureWebAudio() {
    if (this.webAudioFailed || !this.audio || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 256;
        this.analyser.smoothingTimeConstant = 0.8;
        this.sourceNode = this.ctx.createMediaElementSource(this.audio);
        this.sourceNode.connect(this.analyser);
        this.analyser.connect(this.ctx.destination);
        this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      this.webAudioFailed = true;
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    const state = this.getState();
    for (const fn of this.listeners) fn(state);
  }

  getState() {
    return {
      current: this.current,
      isPlaying: this.isPlaying,
      soundtrackEnabled: this.soundtrackEnabled,
    };
  }

  setSoundtrackEnabled(enabled) {
    this.soundtrackEnabled = Boolean(enabled);
    if (!this.soundtrackEnabled) {
      this.stop();
    } else {
      this.ensureWebAudio();
      this.emit();
    }
  }

  play({ url, track, artist }) {
    if (!this.audio || !url) return;
    this.ensureWebAudio();
    if (this.current?.url === url && this.isPlaying) return;

    this.audio.pause();
    this.current = { url, track, artist };
    this.audio.src = url;
    this.audio.currentTime = 0;
    this.audio.play().catch(() => {
      this.isPlaying = false;
      this.emit();
    });
    this.emit();
  }

  toggle({ url, track, artist }) {
    if (!this.audio || !url) return;
    this.ensureWebAudio();
    if (this.current?.url === url) {
      if (this.isPlaying) {
        this.audio.pause();
      } else {
        this.audio.play().catch(() => {});
      }
      return;
    }

    this.soundtrackEnabled = true;
    this.play({ url, track, artist });
  }

  stop() {
    if (!this.audio) return;
    this.audio.pause();
    this.audio.currentTime = 0;
    this.isPlaying = false;
    this.emit();
  }

  /**
   * Returns 64 normalized frequency bins [0..1] + bass/mid/high energy.
   * Falls back to smooth organic idle motion when paused or muted.
   */
  getAudioMetrics(timeSec) {
    const bins = new Float32Array(64);
    let hasLiveSignal = false;

    if (this.isPlaying && this.analyser && this.freqData) {
      this.analyser.getByteFrequencyData(this.freqData);
      let sum = 0;
      for (let i = 0; i < 64; i++) {
        const v = this.freqData[i] / 255;
        bins[i] = v;
        sum += v;
      }
      if (sum > 0.25) hasLiveSignal = true;
    }

    if (!hasLiveSignal) {
      const intensity = this.isPlaying ? 0.65 : 0.22;
      const speed = this.isPlaying ? 3.8 : 1.15;
      for (let i = 0; i < 64; i++) {
        const norm = i / 64;
        const wave1 = Math.sin(timeSec * speed + i * 0.24) * 0.5 + 0.5;
        const wave2 = Math.cos(timeSec * (speed * 0.65) - i * 0.17) * 0.5 + 0.5;
        const env = Math.exp(-norm * 1.4);
        bins[i] = Math.min(1, (wave1 * 0.6 + wave2 * 0.4) * env * intensity);
      }
    }

    let bass = 0;
    let mid = 0;
    let high = 0;
    for (let i = 0; i < 10; i++) bass += bins[i];
    for (let i = 10; i < 32; i++) mid += bins[i];
    for (let i = 32; i < 64; i++) high += bins[i];

    return {
      bins,
      bass: bass / 10,
      mid: mid / 22,
      high: high / 32,
      isPlaying: this.isPlaying,
      isLiveFFT: hasLiveSignal,
    };
  }
}

export const audioPlayer = new AudioPreviewController();
