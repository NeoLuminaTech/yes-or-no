/**
 * Procedural acoustic sound engine for "Decide Yes or No"
 * Synthesizes realistic physical sounds for Spin Wheel, Dice, Coin Flip,
 * Magic Oracle Sphere, and Destiny Card Flip using Web Audio API.
 */

class AcousticSoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.noiseBuffer = null;
    this.pinkBuffer = null;
  }

  setEnabled(val) {
    this.enabled = Boolean(val);
  }

  _ensureContext() {
    if (!this.enabled) return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      if (!this.noiseBuffer) {
        this._buildNoiseBuffers();
      }
      return this.ctx;
    } catch (_) {
      return null;
    }
  }

  _buildNoiseBuffers() {
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 2;

    // White noise buffer
    const white = this.ctx.createBuffer(1, length, sampleRate);
    const wData = white.getChannelData(0);
    for (let i = 0; i < length; i++) {
      wData[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = white;

    // Pink noise buffer (Voss-McCartney approximation for natural air/water/paper)
    const pink = this.ctx.createBuffer(1, length, sampleRate);
    const pData = pink.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.08;
      b6 = w * 0.115926;
    }
    this.pinkBuffer = pink;
  }

  _createNoiseSource(pink = false, offset = 0) {
    const src = this.ctx.createBufferSource();
    src.buffer = pink ? this.pinkBuffer : this.noiseBuffer;
    src.loop = true;
    return { src, offset: offset || Math.random() * 1.2 };
  }

  /**
   * 1. SPIN WHEEL: Exact wooden/acrylic peg click as each peg snaps past the flapper.
   * @param {number} speedNorm 0..1 normalized wheel velocity
   */
  playWheelTick(speedNorm = 0.5) {
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const speed = Math.max(0.08, Math.min(1, speedNorm));

    // Sharp flapper click transient (bandpass noise burst)
    const { src, offset } = this._createNoiseSource(false);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1900 + speed * 1400, now);
    bp.Q.setValueAtTime(3.2, now);

    const nGain = ctx.createGain();
    const peak = 0.16 + speed * 0.14;
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.linearRampToValueAtTime(peak, now + 0.002);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.026);

    src.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    src.start(now, offset, 0.035);

    // Resonant wooden peg knock body
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 520 + speed * 260 + (Math.random() - 0.5) * 40;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.42, now + 0.028);

    oGain.gain.setValueAtTime(0.11 + speed * 0.08, now);
    oGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

    osc.connect(oGain);
    oGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.036);
  }

  /**
   * 2. DICE: Authentic resin die rattle & multi-bounce wood-table impacts.
   */
  playDiceShake() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 4 rapid micro-clacks simulating shaking a die in hand/cup
    const delays = [0, 0.048, 0.095, 0.148];
    delays.forEach((d, idx) => {
      this._scheduleDieImpact(now + d, 0.35 + idx * 0.06, 1.25);
    });
  }

  playDiceBounce(intensity = 0.8) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    this._scheduleDieImpact(ctx.currentTime, intensity, 1.0);
  }

  _scheduleDieImpact(time, intensity = 0.8, pitchScale = 1.0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const vol = Math.max(0.08, Math.min(1, intensity));

    // Hard acrylic/ivory click transient
    const { src, offset } = this._createNoiseSource(false);
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime((2800 + Math.random() * 900) * pitchScale, time);
    hp.Q.setValueAtTime(2.6, time);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, time);
    nGain.gain.linearRampToValueAtTime(0.28 * vol, time + 0.0018);
    nGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.024);

    src.connect(hp);
    hp.connect(nGain);
    nGain.connect(ctx.destination);
    src.start(time, offset, 0.032);

    // Table wood resonance thud (two coupled modes)
    [165, 420].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i === 0 ? 'sine' : 'triangle';
      const f = (freq + (Math.random() - 0.5) * 35) * pitchScale;
      osc.frequency.setValueAtTime(f, time);
      osc.frequency.exponentialRampToValueAtTime(f * 0.55, time + (i === 0 ? 0.065 : 0.032));

      g.gain.setValueAtTime((i === 0 ? 0.24 : 0.13) * vol, time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + (i === 0 ? 0.075 : 0.038));

      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(time);
      osc.stop(time + 0.085);
    });
  }

  /**
   * 3. COIN FLIP: Metallic thumb-flick "PING!" + landing slap & rapid settling wobble.
   */
  playCoinToss() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Thumbnail snap transient
    const { src, offset } = this._createNoiseSource(false);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(4200, now);
    bp.Q.setValueAtTime(2.0, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.22, now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.015);
    src.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    src.start(now, offset, 0.02);

    // Real brass/silver coin inharmonic ringing partials
    const partials = [
      { f: 2640, a: 0.11, d: 0.72 },
      { f: 4185, a: 0.075, d: 0.56 },
      { f: 5890, a: 0.055, d: 0.42 },
      { f: 7720, a: 0.032, d: 0.28 }
    ];

    partials.forEach((p) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.f, now);
      // Tiny Doppler shimmer from spinning coin
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.setValueAtTime(14, now);
      lfoGain.gain.setValueAtTime(p.a * 0.28, now);
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(p.a, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + p.d);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      lfo.start(now);
      osc.stop(now + p.d + 0.02);
      lfo.stop(now + p.d + 0.02);
    });
  }

  playCoinLand() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Coin landing clink + rapid accelerating wobble taps as coin settles flat
    const taps = [
      { t: 0.0, a: 0.85, f: 2900 },
      { t: 0.085, a: 0.52, f: 3250 },
      { t: 0.145, a: 0.34, f: 3550 },
      { t: 0.19, a: 0.22, f: 3850 },
      { t: 0.222, a: 0.15, f: 4100 },
      { t: 0.246, a: 0.1, f: 4300 }
    ];

    taps.forEach((tap) => {
      const t = now + tap.t;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(tap.f, t);
      osc.frequency.exponentialRampToValueAtTime(tap.f * 0.92, t + 0.055);
      g.gain.setValueAtTime(0.095 * tap.a, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.065);

      const { src, offset } = this._createNoiseSource(false);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3200, t);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.14 * tap.a, t);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.016);
      src.connect(hp);
      hp.connect(ng);
      ng.connect(ctx.destination);
      src.start(t, offset, 0.02);
    });
  }

  /**
   * 4. MAGIC ORACLE SPHERE: Swirling liquid slosh + rising bubbles + crystalline chime.
   */
  playOracleShake() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Liquid swirl (swept resonant bandpass over pink noise)
    const { src, offset } = this._createNoiseSource(true);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(4.2, now);
    bp.frequency.setValueAtTime(280, now);
    bp.frequency.linearRampToValueAtTime(760, now + 0.22);
    bp.frequency.linearRampToValueAtTime(340, now + 0.48);
    bp.frequency.linearRampToValueAtTime(620, now + 0.72);
    bp.frequency.linearRampToValueAtTime(240, now + 1.05);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.14);
    g.gain.linearRampToValueAtTime(0.18, now + 0.65);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.08);

    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(now, offset, 1.12);

    // Subtle submerged bubble blips
    [0.14, 0.31, 0.47, 0.64, 0.82].forEach((d) => {
      const t = now + d;
      const osc = ctx.createOscillator();
      const bg = ctx.createGain();
      const startF = 380 + Math.random() * 260;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startF, t);
      osc.frequency.exponentialRampToValueAtTime(startF * 1.95, t + 0.07);
      bg.gain.setValueAtTime(0.0001, t);
      bg.gain.linearRampToValueAtTime(0.055, t + 0.015);
      bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
      osc.connect(bg);
      bg.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.085);
    });
  }

  playOracleReveal(outcome) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Glass harp / crystal shimmer chord
    const notes = outcome === 'yes' ? [523.25, 659.25, 783.99, 1046.5] : [440, 523.25, 659.25, 392];
    notes.forEach((freq, i) => {
      const t = now + i * 0.045;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.065, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.68);
    });
  }

  /**
   * 5. DESTINY CARD FLIP: Crisp paper riffle shuffle + slide whoosh + card snap reveal.
   */
  playCardShuffle() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 10 ultra-crisp riffled card leaf snaps
    for (let i = 0; i < 10; i++) {
      const t = now + i * 0.032 + Math.random() * 0.006;
      const { src, offset } = this._createNoiseSource(false);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200 + i * 160, t);
      bp.Q.setValueAtTime(1.8, t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);

      src.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      src.start(t, offset, 0.024);
    }
  }

  playCardSlide() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Silky linen paper slide whoosh
    const { src, offset } = this._createNoiseSource(true);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(1.5, now);
    bp.frequency.setValueAtTime(900, now);
    bp.frequency.exponentialRampToValueAtTime(3200, now + 0.16);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(now, offset, 0.2);
  }

  playCardSnap() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Crisp cardstock slap onto table
    const { src, offset } = this._createNoiseSource(false);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600, now);
    bp.Q.setValueAtTime(1.3, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);

    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(now, offset, 0.05);

    const thud = ctx.createOscillator();
    const tg = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(150, now);
    thud.frequency.exponentialRampToValueAtTime(65, now + 0.05);
    tg.gain.setValueAtTime(0.16, now);
    tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    thud.connect(tg);
    tg.connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.06);
  }

  /**
   * Subtle celebratory / settle finish chime for Wheel, Dice, Coin, Card.
   */
  playResultChime(outcome) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (outcome === 'yes') {
      [587.33, 880].forEach((freq, i) => {
        const t = now + i * 0.07;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.085, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.36);
      });
    } else {
      [392, 311.13].forEach((freq, i) => {
        const t = now + i * 0.085;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.075, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.35);
      });
    }
  }
}

export const soundEngine = new AcousticSoundEngine();
