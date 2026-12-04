// Sonido sintetizado (WebAudio): sin archivos, sin red. Nada suena hasta que el usuario lo activa (gesto) y siempre a volumen bajo.
import type { NoticeKind } from "./notify";

type Tone = [freq: number, at: number, dur: number];
export const CHIMES: Record<NoticeKind, Tone[]> = {
  waiting: [[880, 0, 0.16], [660, 0.17, 0.26]],                    // ding-dong: pide atención
  done: [[523.25, 0, 0.12], [659.25, 0.1, 0.12], [783.99, 0.2, 0.22]],   // arpegio ascendente: listo
  reminder: [[880, 0, 0.1], [880, 0.18, 0.1]],
};

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private murmur: GainNode | null = null;
  constructor(private make: () => AudioContext = () => new AudioContext()) {}

  /** Debe llamarse desde un gesto del usuario (clic en el ajuste). */
  enable(): boolean {
    try {
      if (!this.ctx) {
        this.ctx = this.make(); this.master = this.ctx.createGain(); this.master.gain.value = 0.18; this.master.connect(this.ctx.destination);
      }
      void this.ctx.resume?.();
      return true;
    } catch { this.ctx = null; return false; }
  }
  get ready() { return this.ctx !== null; }

  chime(kind: NoticeKind) {
    const c = this.ctx, m = this.master; if (!c || !m) return;
    for (const [f, at, dur] of CHIMES[kind]) {
      const o = c.createOscillator(), g = c.createGain(), t0 = c.currentTime + at;
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(1, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(m); o.start(t0); o.stop(t0 + dur + 0.02);
    }
  }

  /** Clic de tecla breve (ruido filtrado). */
  click() {
    const c = this.ctx, m = this.master; if (!c || !m) return;
    const len = Math.floor(c.sampleRate * 0.012), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
    f.type = "highpass"; f.frequency.value = 1800; g.gain.value = 0.12;
    s.buffer = buf; s.connect(f); f.connect(g); g.connect(m); s.start();
  }

  /** Murmullo de fondo continuo cuyo volumen sigue la cantidad de agentes activos. */
  setMurmur(level: number) {
    const c = this.ctx, m = this.master; if (!c || !m) return;
    if (!this.murmur) {
      const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
      let last = 0; for (let i = 0; i < len; i++) { last = (last + (Math.random() * 2 - 1) * 0.06) / 1.02; d[i] = last * 3; }   // ruido marrón
      const s = c.createBufferSource(), f = c.createBiquadFilter(); this.murmur = c.createGain(); this.murmur.gain.value = 0;
      s.buffer = buf; s.loop = true; f.type = "lowpass"; f.frequency.value = 500; s.connect(f); f.connect(this.murmur); this.murmur.connect(m); s.start();
    }
    this.murmur.gain.setTargetAtTime(Math.max(0, Math.min(0.6, level)), c.currentTime, 0.6);
  }
}

/** Cuánto murmullo corresponde a `working` agentes: crece rápido al principio y se satura. */
export const murmurLevel = (working: number) => (working <= 0 ? 0 : Math.min(0.6, 0.12 + 0.07 * Math.sqrt(working)));
