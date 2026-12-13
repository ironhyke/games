class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private musicEnabled = false;
  private musicTimer: number | null = null;
  private noteIndex = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopMusic();
    } else if (this.musicEnabled) {
      this.startMusicLoop();
    }
  }

  isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    if (enabled && !this.muted) {
      this.ensureContext();
      this.startMusicLoop();
    } else {
      this.stopMusic();
    }
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.14,
    delay = 0,
    endFreq?: number,
  ): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playDiceRoll(): void {
    if (this.muted) return;
    for (let i = 0; i < 5; i++) {
      this.playTone(220 + (i % 3) * 75, 0.045, 'triangle', 0.09, i * 0.065, 160);
    }
  }

  playDiceLand(roll: number): void {
    if (this.muted) return;
    if (roll === 6) {
      this.playTone(523.25, 0.1, 'triangle', 0.14, 0);
      this.playTone(659.25, 0.12, 'triangle', 0.14, 0.08);
      this.playTone(783.99, 0.18, 'triangle', 0.16, 0.16);
    } else {
      this.playTone(340 + roll * 35, 0.09, 'sine', 0.12, 0);
    }
  }

  playHop(stepIdx = 0): void {
    this.playTone(420 + (stepIdx % 5) * 42, 0.07, 'sine', 0.1, 0, 560 + (stepIdx % 5) * 40);
  }

  playCaptureBonk(): void {
    this.playTone(320, 0.14, 'sawtooth', 0.14, 0, 95);
    this.playTone(180, 0.18, 'square', 0.1, 0.06, 70);
  }

  playHomeChime(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      this.playTone(freq, 0.18, 'triangle', 0.14, idx * 0.07);
    });
  }

  playPowerUp(): void {
    this.playTone(587.33, 0.1, 'sine', 0.12, 0, 880);
    this.playTone(880, 0.18, 'triangle', 0.12, 0.08, 1174);
  }

  playWinFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const delays = [0, 0.1, 0.2, 0.3, 0.45, 0.58];
    notes.forEach((f, i) => {
      this.playTone(f, i === notes.length - 1 ? 0.45 : 0.15, 'triangle', 0.16, delays[i]);
    });
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null || this.muted || !this.musicEnabled) return;
    // Gentle cheerful pentatonic arpeggio
    const scale = [261.63, 329.63, 392.0, 440.0, 523.25, 440.0, 392.0, 329.63];
    this.musicTimer = window.setInterval(() => {
      if (this.muted || !this.musicEnabled) return;
      const freq = scale[this.noteIndex % scale.length];
      this.noteIndex += 1;
      this.playTone(freq, 0.32, 'sine', 0.035);
    }, 480);
  }

  private stopMusic(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const soundEngine = new SoundEngine();
