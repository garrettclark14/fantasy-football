/**
 * 8-bit sound effects with the Web Audio API only. Muted by default; the AudioContext is created on the
 * first click of the sound button (browsers require a user gesture). Muting stops every sound at once.
 */
import type { SoundCue } from './scene';

type Ctor = typeof AudioContext;

export class ShameSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private live = new Set<AudioScheduledSourceNode>();
  private noiseBuf: AudioBuffer | null = null;
  enabled = false;

  /** Call from the click handler. Returns false if this browser has no Web Audio. */
  enable(): boolean {
    if (!this.ctx) {
      const AC: Ctor | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    this.enabled = true;
    void this.ctx.resume();
    return true;
  }
  disable() {
    this.enabled = false;
    this.stopAll();
    void this.ctx?.suspend();
  }
  /** Tab hidden: freeze sound along with the animation. */
  pause() { void this.ctx?.suspend(); }
  resume() { if (this.enabled) void this.ctx?.resume(); }
  stopAll() {
    for (const s of this.live) { try { s.stop(); } catch { /* already stopped */ } s.disconnect(); }
    this.live.clear();
  }
  dispose() {
    this.stopAll();
    void this.ctx?.close();
    this.ctx = null; this.master = null; this.enabled = false;
  }

  play(cue: SoundCue) {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + 0.01;
    switch (cue) {
      case 'sad': { // wah-wah-wah-waaah
        const notes = [392, 370, 349, 330];
        notes.forEach((f, i) => this.tone(f, now + i * 0.42, i === 3 ? 1.1 : 0.38, 'square', 0.09, i === 3 ? f * 0.94 : undefined, i === 3));
        break;
      }
      case 'hiss': this.noise(now, 0.45, 0.25, 'bandpass', 3200); break;
      case 'crack': this.noise(now, 0.07, 0.35, 'highpass', 2500); this.tone(1800, now, 0.04, 'square', 0.06); break;
      case 'gulp': this.tone(190, now, 0.14, 'sine', 0.35, 85); break;
      case 'crunch': this.noise(now, 0.28, 0.4, 'lowpass', 1400); this.tone(90, now, 0.16, 'square', 0.12, 50); break;
      case 'gameover': {
        const notes = [523, 392, 330, 262];
        notes.forEach((f, i) => this.tone(f, now + i * 0.18, 0.16, 'square', 0.09));
        this.tone(131, now + 0.75, 0.9, 'triangle', 0.18, 98);
        break;
      }
    }
  }

  private track(src: AudioScheduledSourceNode) {
    this.live.add(src);
    src.onended = () => { this.live.delete(src); src.disconnect(); };
  }
  private tone(freq: number, at: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, vibrato = false) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
    if (vibrato) {
      const lfo = c.createOscillator(), depth = c.createGain();
      lfo.frequency.value = 6; depth.gain.value = 8;
      lfo.connect(depth).connect(o.frequency);
      lfo.start(at); lfo.stop(at + dur);
      this.track(lfo);
    }
    g.gain.setValueAtTime(vol, at);
    g.gain.setValueAtTime(vol, at + dur * 0.7);
    g.gain.linearRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(this.master!);
    o.start(at); o.stop(at + dur + 0.02);
    this.track(o);
  }
  private noise(at: number, dur: number, vol: number, type: BiquadFilterType, freq: number) {
    const c = this.ctx!;
    if (!this.noiseBuf) {
      this.noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noiseBuf;
    f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    src.connect(f).connect(g).connect(this.master!);
    src.start(at); src.stop(at + dur);
    this.track(src);
  }
}
