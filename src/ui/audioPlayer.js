/**
 * Lightweight 30-second audio preview controller using HTML5 Audio.
 */

class AudioPreviewController {
  constructor() {
    this.audio = typeof Audio !== 'undefined' ? new Audio() : null;
    this.current = null; // { url, track, artist }
    this.isPlaying = false;
    this.listeners = new Set();

    if (this.audio) {
      this.audio.volume = 0.72;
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
    };
  }

  toggle({ url, track, artist }) {
    if (!this.audio || !url) return;
    if (this.current?.url === url) {
      if (this.isPlaying) {
        this.audio.pause();
      } else {
        this.audio.play().catch(() => {});
      }
      return;
    }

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

  stop() {
    if (!this.audio) return;
    this.audio.pause();
    this.audio.currentTime = 0;
    this.isPlaying = false;
    this.emit();
  }
}

export const audioPlayer = new AudioPreviewController();
