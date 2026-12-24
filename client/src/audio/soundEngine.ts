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

  playCaptureTier(tier: 1 | 2 | 3 | 4 | 5): void {
    if (this.muted) return;
    // Crisp tactical hitmarker tick
    this.playTone(1450, 0.045, 'square', 0.08, 0.14, 980);

    if (tier === 1) {
      // Sneaky bonk + mallet boink
      this.playTone(460, 0.1, 'triangle', 0.13, 0, 210);
      this.playTone(620, 0.09, 'sine', 0.11, 0.14, 280);
    } else if (tier === 2) {
      // Tactical takedown stinger
      this.playTone(260, 0.18, 'sawtooth', 0.14, 0, 85);
      this.playTone(587, 0.15, 'triangle', 0.12, 0.14, 440);
    } else if (tier === 3) {
      // Sniper lock + dramatic among-us style sting
      this.playTone(1100, 0.07, 'sine', 0.09, 0);
      this.playTone(180, 0.3, 'sawtooth', 0.16, 0.12, 55);
      this.playTone(622.25, 0.2, 'sawtooth', 0.11, 0.16, 523.25);
    } else if (tier === 4) {
      // Brutal finishing move stinger + cannon boom
      this.playTone(140, 0.44, 'sawtooth', 0.18, 0.1, 40);
      this.playTone(622.25, 0.25, 'sawtooth', 0.12, 0, 523.25);
      [740, 620, 520, 420].forEach((f, i) => {
        this.playTone(f, 0.11, 'triangle', 0.09, 0.28 + i * 0.08, f * 0.6);
      });
    } else {
      // Tier 5: Dramatic ejection stinger + cartoon sad trombone
      this.playTone(622.25, 0.26, 'sawtooth', 0.13, 0, 523.25);
      this.playTone(150, 0.35, 'sawtooth', 0.17, 0.15, 45);
      const notes = [311.13, 293.66, 277.18, 261.63];
      const delays = [0.46, 0.8, 1.14, 1.5];
      notes.forEach((f, i) => {
        const dur = i === 3 ? 0.85 : 0.28;
        this.playTone(f, dur, 'sawtooth', 0.11, delays[i], i === 3 ? f * 0.86 : f * 0.96);
      });
    }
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

  playSnipeLaser(): void {
    this.playTone(1650, 0.18, 'sawtooth', 0.14, 0, 140);
    this.playTone(110, 0.26, 'square', 0.15, 0.08, 45);
  }

  playBishopSnipe(): void {
    this.playTone(880, 0.14, 'triangle', 0.12, 0, 1320);
    this.playTone(220, 0.22, 'sawtooth', 0.14, 0.08, 65);
  }

  playPortalWarp(): void {
    this.playTone(280, 0.25, 'sine', 0.12, 0, 1120);
    this.playTone(420, 0.24, 'triangle', 0.09, 0.06, 1480);
  }

  playNinjaSmoke(): void {
    this.playTone(700, 0.14, 'triangle', 0.09, 0, 180);
  }

  playExplosion(): void {
    this.playTone(145, 0.36, 'sawtooth', 0.18, 0, 38);
    this.playTone(95, 0.28, 'square', 0.14, 0.04, 32);
  }

  playBetrayalSting(): void {
    this.playTone(493.88, 0.18, 'sawtooth', 0.13, 0, 466.16);
    this.playTone(349.23, 0.34, 'sawtooth', 0.14, 0.16, 220);
  }

  playTaunt(kind: 'airhorn' | 'laugh' | 'violin' | 'bonk'): void {
    if (this.muted) return;
    if (kind === 'airhorn') {
      this.playTone(392, 0.12, 'sawtooth', 0.12, 0);
      this.playTone(392, 0.12, 'sawtooth', 0.12, 0.14);
      this.playTone(523.25, 0.35, 'sawtooth', 0.14, 0.28);
    } else if (kind === 'laugh') {
      [520, 440, 520, 440, 560].forEach((f, i) => {
        this.playTone(f, 0.08, 'triangle', 0.11, i * 0.09, f * 0.85);
      });
    } else if (kind === 'violin') {
      [330, 311, 293, 277].forEach((f, i) => {
        this.playTone(f, 0.22, 'sawtooth', 0.09, i * 0.22, f * 0.94);
      });
    } else {
      this.playCaptureBonk();
    }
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
