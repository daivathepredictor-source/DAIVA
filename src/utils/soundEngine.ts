class SoundEngine {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private oscillatorNode: OscillatorNode | null = null;
  private gainNode: GainNode | null = null;
  private isPlayingAmbient: boolean = false;

  private initContext() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  public toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    if (this.isMuted && this.isPlayingAmbient) {
      this.stopAmbient();
    }
    return this.isMuted;
  }

  public getMutedState(): boolean {
    return this.isMuted;
  }

  // Play a soft high-tech harmonic chime
  public playChime(freq = 432, type: OscillatorType = 'sine', duration = 0.8) {
    if (this.isMuted) return;
    try {
      this.initContext();
      if (!this.ctx) return;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.5, this.ctx.currentTime + duration);

      gain.gain.setValueAtTime(0.08, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start();
      osc.stop(this.ctx.currentTime + duration);
    } catch (e) {
      console.warn('Audio play failed:', e);
    }
  }

  // Toggle ambient 432Hz Om Solfeggio harmonic frequency drone
  public toggleAmbient(): boolean {
    if (this.isPlayingAmbient) {
      this.stopAmbient();
      return false;
    } else {
      this.startAmbient();
      return true;
    }
  }

  public startAmbient() {
    if (this.isMuted || this.isPlayingAmbient) return;
    try {
      this.initContext();
      if (!this.ctx) return;

      this.oscillatorNode = this.ctx.createOscillator();
      this.gainNode = this.ctx.createGain();

      // 432Hz Root Om Frequency with binaural LFO modulation
      this.oscillatorNode.type = 'sine';
      this.oscillatorNode.frequency.setValueAtTime(108, this.ctx.currentTime); // 108Hz harmonic sub-harmonic

      this.gainNode.gain.setValueAtTime(0.001, this.ctx.currentTime);
      this.gainNode.gain.exponentialRampToValueAtTime(0.04, this.ctx.currentTime + 3);

      this.oscillatorNode.connect(this.gainNode);
      this.gainNode.connect(this.ctx.destination);

      this.oscillatorNode.start();
      this.isPlayingAmbient = true;
    } catch (e) {
      console.warn('Ambient drone start error:', e);
    }
  }

  public stopAmbient() {
    if (this.oscillatorNode && this.gainNode && this.ctx) {
      try {
        this.gainNode.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 1);
        setTimeout(() => {
          this.oscillatorNode?.stop();
          this.oscillatorNode?.disconnect();
          this.gainNode?.disconnect();
          this.isPlayingAmbient = false;
        }, 1000);
      } catch (e) {
        this.isPlayingAmbient = false;
      }
    }
  }

  public isAmbientActive(): boolean {
    return this.isPlayingAmbient;
  }

  // Speak AI Oracle response using browser Web Speech API
  public speak(text: string) {
    if (this.isMuted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      // Remove Markdown formatting before reading
      const cleanText = text.replace(/[*#_`]/g, '');
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.pitch = 0.95;
      utterance.rate = 0.95;

      // Select deep mystical voice if available
      const voices = window.speechSynthesis.getVoices();
      const celestialVoice = voices.find(
        (v) => v.lang.startsWith('en') && (v.name.includes('Natural') || v.name.includes('Google') || v.name.includes('Samantha'))
      );
      if (celestialVoice) {
        utterance.voice = celestialVoice;
      }

      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.warn('Speech synthesis failed:', e);
    }
  }

  public stopSpeech() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }
}

export const soundEngine = new SoundEngine();
