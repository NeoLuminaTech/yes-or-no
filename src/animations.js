/**
 * Ultra-realistic graphical decision animations for "Decide Yes or No"
 * 1. Spin Wheel (HiDPI Canvas with real peg physics & spring flapper)
 * 2. 3D Dice Roll (True 3D cube with multi-bounce gravity & dynamic shadow)
 * 3. 3D Metallic Coin Flip (Layered rim thickness, dynamic specular sheen & wobble settle)
 * 4. Magic Oracle Sphere (HiDPI Canvas liquid vortex, swirling particles & rising prism)
 * 5. Destiny Card Flip (3D deck riffle shuffle, foil sheen & crisp card reveal)
 */

import { soundEngine } from './sounds.js';
import { hapticFlip, hapticDecision } from './native.js';

export const ANIMATION_MODES = [
  { id: 'wheel', name: 'Spin Wheel', action: 'Spin Wheel', icon: '🎡' },
  { id: 'dice', name: '3D Dice', action: 'Roll Dice', icon: '🎲' },
  { id: 'coin', name: 'Coin Flip', action: 'Flip Coin', icon: '🪙' },
  { id: 'oracle', name: 'Oracle Orb', action: 'Ask Oracle', icon: '🔮' },
  { id: 'card', name: 'Destiny Card', action: 'Draw Card', icon: '🃏' },
  { id: 'random', name: 'Surprise Me', action: 'Decide', icon: '✨' }
];

const CONCRETE_MODES = ['wheel', 'dice', 'coin', 'oracle', 'card'];

function easeOutQuart(t) {
  return 1 - Math.pow(1 - t, 4);
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function getScriptFontFamily(lang) {
  const map = {
    'font-latin': '"Plus Jakarta Sans", -apple-system, sans-serif',
    'font-devanagari': '"Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif',
    'font-bengali': '"Noto Sans Bengali", "Plus Jakarta Sans", sans-serif',
    'font-gujarati': '"Noto Sans Gujarati", "Plus Jakarta Sans", sans-serif',
    'font-gurmukhi': '"Noto Sans Gurmukhi", "Plus Jakarta Sans", sans-serif',
    'font-kannada': '"Noto Sans Kannada", "Plus Jakarta Sans", sans-serif',
    'font-malayalam': '"Noto Sans Malayalam", "Plus Jakarta Sans", sans-serif',
    'font-meetei': '"Noto Sans Meetei Mayek", "Plus Jakarta Sans", sans-serif',
    'font-olchiki': '"Noto Sans Ol Chiki", "Plus Jakarta Sans", sans-serif',
    'font-odia': '"Noto Sans Oriya", "Plus Jakarta Sans", sans-serif',
    'font-tamil': '"Noto Sans Tamil", "Plus Jakarta Sans", sans-serif',
    'font-telugu': '"Noto Sans Telugu", "Plus Jakarta Sans", sans-serif',
    'font-urdu': '"Noto Nastaliq Urdu", "Noto Naskh Arabic", sans-serif',
    'font-arabic': '"Noto Naskh Arabic", sans-serif'
  };
  return map[lang.fontClass] || map['font-latin'];
}

export class DecisionStage {
  constructor(container) {
    this.container = container;
    this.mode = 'wheel'; // selected preference ('wheel' | 'dice' | 'coin' | 'oracle' | 'card' | 'random')
    this.renderedMode = 'wheel'; // actual concrete mode currently shown
    this.lang = null;
    this.outcome = null; // null | 'yes' | 'no'
    this.rafId = null;
    this.timers = [];
    this.animating = false;

    // Wheel persistent physics state
    this.wheelAngle = -Math.PI / 12; // start centered on a YES wedge
    this.flapperAngle = 0;
    this.flapperVel = 0;

    // Oracle persistent particle state
    this.oracleParticles = Array.from({ length: 48 }, () => ({
      angle: Math.random() * Math.PI * 2,
      radius: 0.14 + Math.random() * 0.72,
      size: 1.1 + Math.random() * 2.2,
      speed: 0.25 + Math.random() * 0.65,
      alpha: 0.2 + Math.random() * 0.55
    }));
    this.oracleIdleRaf = null;
    this.oracleRevealDepth = 0; // 0 = hidden in depths, 1 = surfaced
    this.oracleShake = { x: 0, y: 0 };
    this.oracleSwirlBoost = 0;

    // Resize listener for HiDPI canvas crispness
    this._onResize = () => {
      if (!this.animating) {
        if (this.renderedMode === 'wheel') this._drawWheel();
        if (this.renderedMode === 'oracle') this._drawOracle(performance.now());
      }
    };
    window.addEventListener('resize', this._onResize);

    // Redraw canvas scripts once web fonts (Devanagari, Tamil, Ol Chiki, Urdu, etc.) finish loading
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (!this.animating) this._refreshTextInPlace();
      });
    }
  }

  cancelActive() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.oracleIdleRaf) {
      cancelAnimationFrame(this.oracleIdleRaf);
      this.oracleIdleRaf = null;
    }
    this.timers.forEach((id) => clearTimeout(id));
    this.timers = [];
    this.animating = false;
  }

  setLanguage(lang) {
    this.lang = lang;
    this._refreshTextInPlace();
  }

  setMode(mode, lang, currentOutcome = null) {
    this.cancelActive();
    this.mode = mode;
    this.lang = lang;
    this.outcome = currentOutcome;
    this.renderedMode = mode === 'random' ? 'wheel' : mode;
    this._mountConcreteMode(this.renderedMode);
  }

  getActionLabel() {
    const found = ANIMATION_MODES.find((m) => m.id === this.mode);
    return found ? found.action : 'Decide';
  }

  /**
   * Run the full realistic animation and invoke onComplete(outcome) when settled.
   */
  play(outcome, lang, onComplete) {
    this.cancelActive();
    this.lang = lang;
    this.animating = true;

    let chosen = this.mode;
    if (chosen === 'random') {
      // Pick a concrete mode (avoid repeating same one twice in a row when possible)
      const pool = CONCRETE_MODES.filter((m) => m !== this.renderedMode);
      chosen = pool[Math.floor(Math.random() * pool.length)];
    }

    if (chosen !== this.renderedMode || !this.container.firstElementChild) {
      this.renderedMode = chosen;
      this._mountConcreteMode(chosen);
    }

    const done = () => {
      this.outcome = outcome;
      this.animating = false;
      hapticDecision(outcome);
      if (onComplete) onComplete(outcome, chosen);
    };

    switch (chosen) {
      case 'wheel':
        this._animateWheel(outcome, done);
        break;
      case 'dice':
        this._animateDice(outcome, done);
        break;
      case 'coin':
        this._animateCoin(outcome, done);
        break;
      case 'oracle':
        this._animateOracle(outcome, done);
        break;
      case 'card':
        this._animateCard(outcome, done);
        break;
      default:
        this._animateWheel(outcome, done);
    }
  }

  _mountConcreteMode(concrete) {
    this.container.innerHTML = '';
    this.container.dataset.mode = concrete;

    if (concrete === 'wheel') {
      this._mountWheel();
    } else if (concrete === 'dice') {
      this._mountDice();
    } else if (concrete === 'coin') {
      this._mountCoin();
    } else if (concrete === 'oracle') {
      this._mountOracle();
    } else if (concrete === 'card') {
      this._mountCard();
    }
  }

  _refreshTextInPlace() {
    if (!this.lang) return;
    if (this.renderedMode === 'wheel') {
      this._drawWheel();
    } else if (this.renderedMode === 'oracle') {
      this._drawOracle(performance.now());
    } else if (this.renderedMode === 'dice') {
      this._updateDiceLabels();
    } else if (this.renderedMode === 'coin') {
      this._updateCoinLabels();
    } else if (this.renderedMode === 'card') {
      this._updateCardLabels();
    }
  }

  // =========================================================================
  // 1. ULTRA-REALISTIC SPIN WHEEL (HiDPI Canvas)
  // =========================================================================
  _mountWheel() {
    const wrap = document.createElement('div');
    wrap.className = 'stage-canvas-wrap wheel-wrap';
    const canvas = document.createElement('canvas');
    canvas.className = 'stage-canvas';
    wrap.appendChild(canvas);
    this.container.appendChild(wrap);
    this.wheelCanvas = canvas;
    this._drawWheel();
  }

  _setupHiDPICanvas(canvas, cssSize) {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const px = Math.round(cssSize * dpr);
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
      canvas.style.width = `${cssSize}px`;
      canvas.style.height = `${cssSize}px`;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  _drawWheel(highlightWedge = -1) {
    if (!this.wheelCanvas || !this.lang) return;
    const size = Math.min(310, Math.max(240, this.container.clientWidth - 20 || 290));
    const ctx = this._setupHiDPICanvas(this.wheelCanvas, size);

    const cx = size / 2;
    const cy = size / 2 + 8;
    const outerR = size * 0.435;
    const wheelR = outerR - 11;
    const segments = 12;
    const slice = (Math.PI * 2) / segments;
    const fontFamily = getScriptFontFamily(this.lang);

    ctx.clearRect(0, 0, size, size);

    // Soft ambient drop shadow beneath wheel
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy + 7, outerR + 1, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.filter = 'blur(10px)';
    ctx.fill();
    ctx.restore();

    // Brushed gold metallic outer bezel
    const rimGrad = ctx.createLinearGradient(cx - outerR, cy - outerR, cx + outerR, cy + outerR);
    rimGrad.addColorStop(0, '#FDE68A');
    rimGrad.addColorStop(0.28, '#D97706');
    rimGrad.addColorStop(0.5, '#FEF3C7');
    rimGrad.addColorStop(0.75, '#92400E');
    rimGrad.addColorStop(1, '#F59E0B');

    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fillStyle = rimGrad;
    ctx.fill();

    // Dark recessed inner track
    ctx.beginPath();
    ctx.arc(cx, cy, wheelR + 3, 0, Math.PI * 2);
    ctx.fillStyle = '#18181B';
    ctx.fill();

    // Rotating wheel body
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.wheelAngle);

    for (let i = 0; i < segments; i++) {
      const start = i * slice;
      const end = start + slice;
      const isYes = i % 2 === 0;

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, wheelR, start, end);
      ctx.closePath();

      const wGrad = ctx.createRadialGradient(0, 0, wheelR * 0.14, 0, 0, wheelR);
      if (isYes) {
        wGrad.addColorStop(0, '#10B981');
        wGrad.addColorStop(0.65, '#059669');
        wGrad.addColorStop(1, '#065F46');
      } else {
        wGrad.addColorStop(0, '#F43F5E');
        wGrad.addColorStop(0.65, '#E11D48');
        wGrad.addColorStop(1, '#881337');
      }
      ctx.fillStyle = wGrad;
      ctx.fill();

      // Winning wedge golden shimmer overlay
      if (i === highlightWedge) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.fill();
      }

      // Crisp gold divider line
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Localized Yes / No label printed radially inside each wedge
      const label = isYes ? this.lang.yes : this.lang.no;
      ctx.save();
      ctx.rotate(start + slice / 2);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
      ctx.shadowBlur = 3;
      ctx.shadowOffsetY = 1;

      const fontSize = label.length > 5 ? 11.5 : label.length > 3 ? 13 : 15;
      ctx.font = `700 ${fontSize}px ${fontFamily}`;
      ctx.fillText(label, wheelR - 14, 0, wheelR * 0.56);
      ctx.restore();
    }

    // Metallic rim pegs (12 gleaming pins on wedge boundaries)
    for (let i = 0; i < segments; i++) {
      const a = i * slice;
      const px = Math.cos(a) * (wheelR - 3.5);
      const py = Math.sin(a) * (wheelR - 3.5);

      ctx.beginPath();
      ctx.arc(px + 0.8, py + 1.2, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.fill();

      const pegGrad = ctx.createRadialGradient(px - 1, py - 1, 0.4, px, py, 3.2);
      pegGrad.addColorStop(0, '#FFFFFF');
      pegGrad.addColorStop(0.55, '#FDE68A');
      pegGrad.addColorStop(1, '#92400E');
      ctx.beginPath();
      ctx.arc(px, py, 3.1, 0, Math.PI * 2);
      ctx.fillStyle = pegGrad;
      ctx.fill();
    }

    ctx.restore();

    // Specular glass sheen over upper half of wheel
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, wheelR, 0, Math.PI * 2);
    ctx.clip();
    const sheen = ctx.createLinearGradient(cx, cy - wheelR, cx, cy + wheelR * 0.2);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    sheen.addColorStop(0.45, 'rgba(255, 255, 255, 0.04)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(cx - wheelR, cy - wheelR, wheelR * 2, wheelR * 1.2);
    ctx.restore();

    // Center metallic hub cap
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy + 2, 22, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.fill();

    const hubGrad = ctx.createRadialGradient(cx - 6, cy - 6, 2, cx, cy, 21);
    hubGrad.addColorStop(0, '#FEF9C3');
    hubGrad.addColorStop(0.45, '#EAB308');
    hubGrad.addColorStop(1, '#78350F');
    ctx.beginPath();
    ctx.arc(cx, cy, 20, 0, Math.PI * 2);
    ctx.fillStyle = hubGrad;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#18181B';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#FDE68A';
    ctx.fill();
    ctx.restore();

    // Spring-loaded metallic top flapper pointer at 12 o'clock
    const pivotX = cx;
    const pivotY = cy - outerR + 1;
    ctx.save();
    ctx.translate(pivotX, pivotY);
    ctx.rotate(this.flapperAngle);

    // Flapper shadow
    ctx.beginPath();
    ctx.moveTo(-9, -4);
    ctx.lineTo(9, -4);
    ctx.lineTo(0, 26);
    ctx.closePath();
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fill();

    // Flapper body
    const ptrGrad = ctx.createLinearGradient(-8, -4, 8, 22);
    ptrGrad.addColorStop(0, '#FEF3C7');
    ptrGrad.addColorStop(0.5, '#F59E0B');
    ptrGrad.addColorStop(1, '#B45309');
    ctx.beginPath();
    ctx.moveTo(-8, -5);
    ctx.lineTo(8, -5);
    ctx.lineTo(0, 23);
    ctx.closePath();
    ctx.fillStyle = ptrGrad;
    ctx.fill();
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Pivot rivet
    ctx.beginPath();
    ctx.arc(0, -2, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#27272A';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-1, -3, 2, 0, Math.PI * 2);
    ctx.fillStyle = '#FDE68A';
    ctx.fill();
    ctx.restore();
  }

  _animateWheel(outcome, onComplete) {
    const segments = 12;
    const slice = (Math.PI * 2) / segments;

    // Pick a winning wedge index matching outcome (even = YES, odd = NO)
    const candidates = outcome === 'yes' ? [0, 2, 4, 6, 8, 10] : [1, 3, 5, 7, 9, 11];
    const targetWedge = candidates[Math.floor(Math.random() * candidates.length)];

    // Natural offset inside the winning wedge (safe inner 64% so it never looks ambiguous)
    const safeOffset = (0.18 + Math.random() * 0.64) * slice;
    const desiredLocal = targetWedge * slice + safeOffset;

    // Pointer is at -PI/2; local angle under pointer is (-PI/2 - wheelAngle) mod 2PI
    const desiredAngleMod = ((-Math.PI / 2 - desiredLocal) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    const currentMod = ((this.wheelAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    let extra = desiredAngleMod - currentMod;
    if (extra < 0) extra += Math.PI * 2;

    const fullSpins = 5 + Math.floor(Math.random() * 3); // 5-7 full revolutions
    const startAngle = this.wheelAngle;
    const totalDelta = fullSpins * Math.PI * 2 + extra;
    const duration = 3100;
    const startTime = performance.now();

    let lastPegIndex = Math.floor((startAngle + Math.PI / 2) / slice);

    const step = (now) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = easeOutQuart(t);

      const prevAngle = this.wheelAngle;
      this.wheelAngle = startAngle + totalDelta * eased;
      const instSpeed = Math.abs(this.wheelAngle - prevAngle);
      const speedNorm = Math.min(1, instSpeed / 0.24);

      // Detect exact peg crossing under 12-o'clock flapper
      const currentPegIndex = Math.floor((this.wheelAngle + Math.PI / 2) / slice);
      if (currentPegIndex !== lastPegIndex) {
        lastPegIndex = currentPegIndex;
        // Kick flapper backward proportional to wheel speed
        this.flapperAngle = -Math.min(0.62, 0.24 + speedNorm * 0.42);
        this.flapperVel = 0;
        soundEngine.playWheelTick(speedNorm);
        if (speedNorm < 0.65) hapticFlip();
      }

      // Spring-damper recovery for top flapper
      const springK = 0.28;
      const damping = 0.72;
      this.flapperVel = (this.flapperVel + -this.flapperAngle * springK) * damping;
      this.flapperAngle += this.flapperVel;

      this._drawWheel(t >= 1 ? targetWedge : -1);

      if (t < 1) {
        this.rafId = requestAnimationFrame(step);
      } else {
        this.flapperAngle = 0;
        this._drawWheel(targetWedge);
        soundEngine.playResultChime(outcome);
        onComplete();
      }
    };

    this.rafId = requestAnimationFrame(step);
  }

  // =========================================================================
  // 2. ULTRA-REALISTIC 3D DICE ROLL (Multi-Bounce Physics + Ground Shadow)
  // =========================================================================
  _mountDice() {
    const scene = document.createElement('div');
    scene.className = 'dice-scene';
    scene.innerHTML = `
      <div class="dice-shadow"></div>
      <div class="dice-mover">
        <div class="dice-cube">
          <div class="dice-face face-front face-yes"><span class="face-pip-tl"></span><span class="face-pip-br"></span><span class="face-label"></span></div>
          <div class="dice-face face-back face-no"><span class="face-pip-tl"></span><span class="face-pip-br"></span><span class="face-label"></span></div>
          <div class="dice-face face-right face-yes"><span class="face-pip-tl"></span><span class="face-pip-br"></span><span class="face-label"></span></div>
          <div class="dice-face face-left face-no"><span class="face-pip-tl"></span><span class="face-pip-br"></span><span class="face-label"></span></div>
          <div class="dice-face face-top face-yes"><span class="face-pip-tl"></span><span class="face-pip-br"></span><span class="face-label"></span></div>
          <div class="dice-face face-bottom face-no"><span class="face-pip-tl"></span><span class="face-pip-br"></span><span class="face-label"></span></div>
        </div>
      </div>
    `;
    this.container.appendChild(scene);
    this.diceMover = scene.querySelector('.dice-mover');
    this.diceCube = scene.querySelector('.dice-cube');
    this.diceShadow = scene.querySelector('.dice-shadow');

    this._updateDiceLabels();

    // Isometric idle tilt so the 3D volume is immediately unmistakable
    if (this.outcome === 'yes') {
      this.diceCube.style.transform = 'rotateX(-12deg) rotateY(14deg) rotateZ(-4deg)';
    } else if (this.outcome === 'no') {
      this.diceCube.style.transform = 'rotateX(-12deg) rotateY(194deg) rotateZ(4deg)';
    } else {
      this.diceCube.style.transform = 'rotateX(-24deg) rotateY(32deg) rotateZ(-6deg)';
    }
  }

  _updateDiceLabels() {
    if (!this.lang) return;
    const yesFaces = this.container.querySelectorAll('.dice-face.face-yes .face-label');
    const noFaces = this.container.querySelectorAll('.dice-face.face-no .face-label');
    yesFaces.forEach((el) => {
      el.textContent = this.lang.yes;
      el.className = `face-label ${this.lang.fontClass}`;
      el.setAttribute('dir', this.lang.dir);
    });
    noFaces.forEach((el) => {
      el.textContent = this.lang.no;
      el.className = `face-label ${this.lang.fontClass}`;
      el.setAttribute('dir', this.lang.dir);
    });
  }

  _animateDice(outcome, onComplete) {
    // 3 YES orientations (front, right, top) and 3 NO orientations (back, left, bottom)
    const yesTargets = [
      { x: 0, y: 0 },
      { x: 0, y: -90 },
      { x: -90, y: 0 }
    ];
    const noTargets = [
      { x: 0, y: 180 },
      { x: 0, y: 90 },
      { x: 90, y: 0 }
    ];
    const pool = outcome === 'yes' ? yesTargets : noTargets;
    const chosen = pool[Math.floor(Math.random() * pool.length)];

    const spinsX = (2 + Math.floor(Math.random() * 2)) * 360;
    const spinsY = (2 + Math.floor(Math.random() * 2)) * 360;
    const endX = chosen.x + spinsX;
    const endY = chosen.y + spinsY;
    const endZ = (Math.random() - 0.5) * 14; // organic table settle angle

    const startX = -24;
    const startY = 32;
    const duration = 1520;
    const startTime = performance.now();

    soundEngine.playDiceShake();
    hapticFlip();

    // Bounce contact checkpoints (exact parabolic bounce peaks & landings)
    const bounceFired = [false, false, false];

    const step = (now) => {
      const t = Math.min(1, (now - startTime) / duration);

      // Piecewise parabolic gravity bounce height (0..1)
      let height = 0;
      let driftX = 0;
      if (t < 0.46) {
        const u = t / 0.46;
        height = Math.sin(u * Math.PI) * 1.0;
        driftX = Math.sin(u * Math.PI) * -28;
      } else if (t < 0.74) {
        if (!bounceFired[0]) {
          bounceFired[0] = true;
          soundEngine.playDiceBounce(0.95);
          hapticFlip();
        }
        const u = (t - 0.46) / 0.28;
        height = Math.sin(u * Math.PI) * 0.44;
        driftX = Math.sin(u * Math.PI) * 14;
      } else if (t < 0.91) {
        if (!bounceFired[1]) {
          bounceFired[1] = true;
          soundEngine.playDiceBounce(0.55);
        }
        const u = (t - 0.74) / 0.17;
        height = Math.sin(u * Math.PI) * 0.16;
        driftX = Math.sin(u * Math.PI) * -5;
      } else {
        if (!bounceFired[2]) {
          bounceFired[2] = true;
          soundEngine.playDiceBounce(0.25);
        }
        height = 0;
        driftX = 0;
      }

      const rotEase = easeOutCubic(t);
      const curX = startX + (endX - startX) * rotEase;
      const curY = startY + (endY - startY) * rotEase;
      const curZ = endZ * rotEase;

      const liftY = -height * 84;
      const scale = 1 + height * 0.26;
      this.diceMover.style.transform = `translate3d(${driftX.toFixed(1)}px, ${liftY.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
      this.diceCube.style.transform = `rotateX(${curX.toFixed(1)}deg) rotateY(${curY.toFixed(1)}deg) rotateZ(${curZ.toFixed(1)}deg)`;

      // Dynamic shadow expands & softens as die rises into air
      const shScale = 1 - height * 0.28;
      const shOpacity = 0.42 - height * 0.24;
      this.diceShadow.style.transform = `translateX(${(driftX * 0.9).toFixed(1)}px) scale(${shScale.toFixed(3)})`;
      this.diceShadow.style.opacity = shOpacity.toFixed(2);

      if (t < 1) {
        this.rafId = requestAnimationFrame(step);
      } else {
        soundEngine.playResultChime(outcome);
        onComplete();
      }
    };

    this.rafId = requestAnimationFrame(step);
  }

  // =========================================================================
  // 3. ULTRA-REALISTIC 3D METALLIC COIN FLIP (Layered Thickness + Sheen)
  // =========================================================================
  _mountCoin() {
    const scene = document.createElement('div');
    scene.className = 'coin-scene';

    // Build 10 milled edge layers for genuine 3D metallic coin thickness
    let edgeLayers = '';
    for (let i = -5; i <= 5; i++) {
      edgeLayers += `<div class="coin-edge-layer" style="transform: translateZ(${i}px)"></div>`;
    }

    scene.innerHTML = `
      <div class="coin-shadow"></div>
      <div class="coin-mover">
        <div class="coin-body">
          ${edgeLayers}
          <div class="coin-face coin-front">
            <div class="coin-inner-ring"></div>
            <div class="coin-sheen"></div>
            <span class="coin-emblem">✓</span>
            <span class="coin-label"></span>
          </div>
          <div class="coin-face coin-back">
            <div class="coin-inner-ring"></div>
            <div class="coin-sheen"></div>
            <span class="coin-emblem">✕</span>
            <span class="coin-label"></span>
          </div>
        </div>
      </div>
    `;
    this.container.appendChild(scene);
    this.coinMover = scene.querySelector('.coin-mover');
    this.coinBody = scene.querySelector('.coin-body');
    this.coinShadow = scene.querySelector('.coin-shadow');
    this.coinSheens = scene.querySelectorAll('.coin-sheen');

    this._updateCoinLabels();

    if (this.outcome === 'no') {
      this.coinBody.style.transform = 'rotateX(180deg)';
    } else if (this.outcome === 'yes') {
      this.coinBody.style.transform = 'rotateX(0deg)';
    } else {
      this.coinBody.style.transform = 'rotateY(-18deg) rotateX(12deg)';
    }
  }

  _updateCoinLabels() {
    if (!this.lang) return;
    const front = this.container.querySelector('.coin-front .coin-label');
    const back = this.container.querySelector('.coin-back .coin-label');
    if (front) {
      front.textContent = this.lang.yes;
      front.className = `coin-label ${this.lang.fontClass}`;
      front.setAttribute('dir', this.lang.dir);
    }
    if (back) {
      back.textContent = this.lang.no;
      back.className = `coin-label ${this.lang.fontClass}`;
      back.setAttribute('dir', this.lang.dir);
    }
  }

  _animateCoin(outcome, onComplete) {
    const duration = 1620;
    const startTime = performance.now();
    // 6 full flips (even half-turns = YES / 0deg, odd half-turns = NO / 180deg)
    const halfTurns = outcome === 'yes' ? 12 : 13;
    const targetRotX = halfTurns * 180;
    let landedSoundPlayed = false;

    soundEngine.playCoinToss();
    hapticFlip();

    const step = (now) => {
      const t = Math.min(1, (now - startTime) / duration);

      let lift = 0;
      let scale = 1;
      let rotX = 0;
      let wobbleY = 0;
      let wobbleZ = 0;

      if (t < 0.78) {
        // Airborne parabolic toss & rapid metallic spin
        const u = t / 0.78;
        const arc = Math.sin(u * Math.PI);
        lift = -arc * 102;
        scale = 1 + arc * 0.36;
        rotX = targetRotX * easeInOutCubic(u);
        wobbleY = Math.sin(u * Math.PI * 3) * 14 * arc;
        wobbleZ = Math.sin(u * Math.PI * 2) * 8 * arc;
      } else {
        // Landing impact + rapid decaying coin wobble-settle
        if (!landedSoundPlayed) {
          landedSoundPlayed = true;
          soundEngine.playCoinLand();
          hapticFlip();
        }
        const u = (t - 0.78) / 0.22;
        const decay = Math.pow(1 - u, 2);
        rotX = targetRotX + Math.sin(u * Math.PI * 5) * 16 * decay;
        wobbleY = Math.cos(u * Math.PI * 5) * 14 * decay;
        lift = -Math.abs(Math.sin(u * Math.PI * 2.5)) * 10 * decay;
        scale = 1;
      }

      this.coinMover.style.transform = `translate3d(0, ${lift.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
      this.coinBody.style.transform = `rotateX(${rotX.toFixed(1)}deg) rotateY(${wobbleY.toFixed(1)}deg) rotateZ(${wobbleZ.toFixed(1)}deg)`;

      // Dynamic sweeping metallic reflection sheen
      const sheenPos = ((Math.sin((rotX * Math.PI) / 180) * 70) + 50).toFixed(1);
      this.coinSheens.forEach((s) => {
        s.style.backgroundPosition = `${sheenPos}% 50%`;
      });

      // Dynamic ground shadow
      const heightNorm = Math.max(0, -lift / 102);
      this.coinShadow.style.transform = `scale(${(1 - heightNorm * 0.42).toFixed(3)})`;
      this.coinShadow.style.opacity = (0.42 - heightNorm * 0.26).toFixed(2);

      if (t < 1) {
        this.rafId = requestAnimationFrame(step);
      } else {
        this.coinMover.style.transform = 'translate3d(0, 0, 0) scale(1)';
        this.coinBody.style.transform = `rotateX(${outcome === 'yes' ? 0 : 180}deg)`;
        this.coinShadow.style.transform = 'scale(1)';
        this.coinShadow.style.opacity = '0.42';
        soundEngine.playResultChime(outcome);
        onComplete();
      }
    };

    this.rafId = requestAnimationFrame(step);
  }

  // =========================================================================
  // 4. MAGIC ORACLE SPHERE / CRYSTAL 8-BALL (HiDPI Canvas Liquid Vortex)
  // =========================================================================
  _mountOracle() {
    const wrap = document.createElement('div');
    wrap.className = 'stage-canvas-wrap oracle-wrap';
    const canvas = document.createElement('canvas');
    canvas.className = 'stage-canvas';
    wrap.appendChild(canvas);
    this.container.appendChild(wrap);
    this.oracleCanvas = canvas;
    this.oracleRevealDepth = this.outcome ? 1 : 0;
    this.oracleShake = { x: 0, y: 0 };
    this.oracleSwirlBoost = 0;

    // Gentle living liquid idle loop
    const idleLoop = (now) => {
      if (this.renderedMode !== 'oracle' || this.animating) return;
      this._drawOracle(now);
      this.oracleIdleRaf = requestAnimationFrame(idleLoop);
    };
    this.oracleIdleRaf = requestAnimationFrame(idleLoop);
  }

  _drawOracle(now) {
    if (!this.oracleCanvas || !this.lang) return;
    const size = Math.min(300, Math.max(240, this.container.clientWidth - 20 || 280));
    const ctx = this._setupHiDPICanvas(this.oracleCanvas, size);

    const cx = size / 2 + this.oracleShake.x;
    const cy = size / 2 + this.oracleShake.y;
    const r = size * 0.43;
    const tSec = now * 0.001;
    const fontFamily = getScriptFontFamily(this.lang);

    ctx.clearRect(0, 0, size, size);

    // Ambient shadow underneath orb
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(size / 2, size / 2 + r + 8, r * 0.72, 12, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.filter = 'blur(8px)';
    ctx.fill();
    ctx.restore();

    // Outer glossy obsidian/indigo sphere body
    const shellGrad = ctx.createRadialGradient(cx - r * 0.32, cy - r * 0.34, r * 0.06, cx, cy, r);
    shellGrad.addColorStop(0, '#3F3F46');
    shellGrad.addColorStop(0.28, '#18181B');
    shellGrad.addColorStop(0.75, '#09090B');
    shellGrad.addColorStop(1, '#1E1B4B');

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = shellGrad;
    ctx.fill();

    // Recessed circular glass viewing window
    const winR = r * 0.56;
    const bezelGrad = ctx.createLinearGradient(cx - winR, cy - winR, cx + winR, cy + winR);
    bezelGrad.addColorStop(0, '#09090B');
    bezelGrad.addColorStop(0.5, '#312E81');
    bezelGrad.addColorStop(1, '#52525B');

    ctx.beginPath();
    ctx.arc(cx, cy, winR + 5, 0, Math.PI * 2);
    ctx.fillStyle = bezelGrad;
    ctx.fill();

    // Deep liquid window interior
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, winR, 0, Math.PI * 2);
    ctx.clip();

    const isYes = this.outcome === 'yes';
    const liqGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, winR);
    if (this.oracleRevealDepth > 0.15 && this.outcome) {
      liqGrad.addColorStop(0, isYes ? '#064E3B' : '#4C0519');
      liqGrad.addColorStop(0.65, '#0F172A');
      liqGrad.addColorStop(1, '#020617');
    } else {
      liqGrad.addColorStop(0, '#1E1B4B');
      liqGrad.addColorStop(0.7, '#0B1120');
      liqGrad.addColorStop(1, '#020617');
    }
    ctx.fillStyle = liqGrad;
    ctx.fillRect(cx - winR, cy - winR, winR * 2, winR * 2);

    // Swirling luminous liquid micro-particles
    const swirlVel = 0.008 + this.oracleSwirlBoost * 0.12;
    this.oracleParticles.forEach((p) => {
      p.angle += p.speed * swirlVel;
      const rad = p.radius * winR;
      const px = cx + Math.cos(p.angle) * rad;
      const py = cy + Math.sin(p.angle) * rad;
      ctx.beginPath();
      ctx.arc(px, py, p.size, 0, Math.PI * 2);
      const pColor =
        this.oracleRevealDepth > 0.25 && this.outcome
          ? isYes
            ? `rgba(52, 211, 153, ${p.alpha})`
            : `rgba(251, 113, 133, ${p.alpha})`
          : `rgba(129, 140, 248, ${p.alpha})`;
      ctx.fillStyle = pColor;
      ctx.fill();
    });

    // Buoyant triangular oracle prism rising from the dark liquid
    const depth = this.oracleRevealDepth;
    if (depth > 0.02 && this.outcome) {
      const bobX = Math.sin(tSec * 2.1) * 2.2 * depth;
      const bobY = Math.cos(tSec * 1.7) * 2.4 * depth;
      const tilt = Math.sin(tSec * 1.4) * 0.05 + (1 - depth) * 0.45;
      const triScale = 0.48 + depth * 0.52;
      const triR = winR * 0.78 * triScale;

      ctx.save();
      ctx.translate(cx + bobX, cy + bobY + (1 - depth) * 14);
      ctx.rotate(tilt);
      ctx.globalAlpha = Math.min(1, depth * 1.15);

      // Faceted triangle prism
      ctx.beginPath();
      ctx.moveTo(0, -triR * 0.96);
      ctx.lineTo(triR * 0.92, triR * 0.68);
      ctx.lineTo(-triR * 0.92, triR * 0.68);
      ctx.closePath();

      const triGrad = ctx.createLinearGradient(0, -triR, 0, triR);
      if (isYes) {
        triGrad.addColorStop(0, '#059669');
        triGrad.addColorStop(1, '#064E3B');
      } else {
        triGrad.addColorStop(0, '#E11D48');
        triGrad.addColorStop(1, '#881337');
      }
      ctx.fillStyle = triGrad;
      ctx.fill();
      ctx.strokeStyle = isYes ? 'rgba(110, 231, 183, 0.7)' : 'rgba(253, 164, 175, 0.7)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Glowing localized YES/NO text inside prism
      const label = isYes ? this.lang.yes : this.lang.no;
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = isYes ? 'rgba(52, 211, 153, 0.8)' : 'rgba(251, 113, 133, 0.8)';
      ctx.shadowBlur = 10;
      const fs = label.length > 4 ? 17 : 22;
      ctx.font = `800 ${fs}px ${fontFamily}`;
      ctx.fillText(label, 0, triR * 0.14, triR * 1.32);
      ctx.restore();
    } else {
      // Calm idle subtle localized "Yes / No" shimmer inside orb
      ctx.save();
      ctx.globalAlpha = 0.52 + Math.sin(tSec * 2) * 0.14;
      ctx.fillStyle = '#C7D2FE';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 18px ${fontFamily}`;
      ctx.fillText(`${this.lang.yes} / ${this.lang.no}`, cx, cy, winR * 1.6);
      ctx.restore();
    }

    // Inner glass rim shadow
    const innerSh = ctx.createRadialGradient(cx, cy, winR * 0.65, cx, cy, winR);
    innerSh.addColorStop(0, 'rgba(0,0,0,0)');
    innerSh.addColorStop(1, 'rgba(0,0,0,0.68)');
    ctx.fillStyle = innerSh;
    ctx.fillRect(cx - winR, cy - winR, winR * 2, winR * 2);
    ctx.restore();

    // Curved specular studio reflections on outer glass dome
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.34, cy - r * 0.42, r * 0.28, r * 0.12, -0.58, 0, Math.PI * 2);
    const refGrad = ctx.createLinearGradient(cx - r * 0.5, cy - r * 0.55, cx - r * 0.15, cy - r * 0.25);
    refGrad.addColorStop(0, 'rgba(255, 255, 255, 0.52)');
    refGrad.addColorStop(1, 'rgba(255, 255, 255, 0.02)');
    ctx.fillStyle = refGrad;
    ctx.fill();

    // Secondary soft rim light at bottom right
    ctx.beginPath();
    ctx.arc(cx, cy, r - 2, 0.25, 1.2);
    ctx.strokeStyle = 'rgba(165, 180, 252, 0.24)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  _animateOracle(outcome, onComplete) {
    const duration = 1850;
    const startTime = performance.now();
    let revealSoundPlayed = false;
    this.outcome = outcome;
    this.oracleRevealDepth = 0;

    soundEngine.playOracleShake();
    hapticFlip();

    const step = (now) => {
      const t = Math.min(1, (now - startTime) / duration);

      if (t < 0.44) {
        // Energetic shake + liquid vortex agitation
        const u = t / 0.44;
        const env = Math.sin(u * Math.PI);
        this.oracleShake.x = Math.sin(u * Math.PI * 7) * 14 * env;
        this.oracleShake.y = Math.cos(u * Math.PI * 5) * 9 * env;
        this.oracleSwirlBoost = 1.0 * env + 0.35;
        this.oracleRevealDepth = 0;
      } else {
        // Liquid settles; oracle prism floats up cleanly to glass window
        const u = (t - 0.44) / 0.56;
        this.oracleShake.x = 0;
        this.oracleShake.y = 0;
        this.oracleSwirlBoost = Math.max(0, (1 - u) * 0.45);
        this.oracleRevealDepth = easeOutCubic(u);

        if (u > 0.52 && !revealSoundPlayed) {
          revealSoundPlayed = true;
          soundEngine.playOracleReveal(outcome);
        }
      }

      this._drawOracle(now);

      if (t < 1) {
        this.rafId = requestAnimationFrame(step);
      } else {
        this.oracleRevealDepth = 1;
        this.oracleSwirlBoost = 0;
        this.oracleShake = { x: 0, y: 0 };
        onComplete();
        // Resume gentle living liquid idle loop
        const idleLoop = (ts) => {
          if (this.renderedMode !== 'oracle' || this.animating) return;
          this._drawOracle(ts);
          this.oracleIdleRaf = requestAnimationFrame(idleLoop);
        };
        this.oracleIdleRaf = requestAnimationFrame(idleLoop);
      }
    };

    this.rafId = requestAnimationFrame(step);
  }

  // =========================================================================
  // 5. LUXURY DESTINY / TAROT CARD SHUFFLE & 3D FOIL FLIP
  // =========================================================================
  _mountCard() {
    const scene = document.createElement('div');
    scene.className = 'tarot-scene';
    scene.innerHTML = `
      <div class="deck-card deck-c3"></div>
      <div class="deck-card deck-c2"></div>
      <div class="deck-card deck-c1"></div>
      <div class="tarot-active-wrap">
        <div class="tarot-card">
          <div class="tarot-face tarot-back">
            <div class="tarot-back-border">
              <div class="tarot-back-star">✦</div>
              <div class="tarot-back-idle-text"></div>
            </div>
          </div>
          <div class="tarot-face tarot-front">
            <div class="tarot-foil-sheen"></div>
            <div class="tarot-front-border">
              <span class="tarot-corner tarot-tl">✦</span>
              <span class="tarot-corner tarot-br">✦</span>
              <span class="tarot-front-emblem"></span>
              <span class="tarot-front-label"></span>
            </div>
          </div>
        </div>
      </div>
    `;
    this.container.appendChild(scene);
    this.tarotScene = scene;
    this.tarotWrap = scene.querySelector('.tarot-active-wrap');
    this.tarotCard = scene.querySelector('.tarot-card');
    this.tarotFront = scene.querySelector('.tarot-front');
    this.tarotEmblem = scene.querySelector('.tarot-front-emblem');
    this.tarotLabel = scene.querySelector('.tarot-front-label');
    this.tarotIdleText = scene.querySelector('.tarot-back-idle-text');

    this._updateCardLabels();

    if (this.outcome) {
      this._styleTarotFront(this.outcome);
      this.tarotCard.style.transform = 'rotateY(180deg)';
    } else {
      this.tarotCard.style.transform = 'rotateY(0deg)';
    }
  }

  _styleTarotFront(outcome) {
    if (!this.tarotFront || !this.lang) return;
    const isYes = outcome === 'yes';
    this.tarotFront.classList.toggle('tarot-yes', isYes);
    this.tarotFront.classList.toggle('tarot-no', !isYes);
    this.tarotEmblem.textContent = isYes ? '✓' : '✕';
    this.tarotLabel.textContent = isYes ? this.lang.yes : this.lang.no;
    this.tarotLabel.className = `tarot-front-label ${this.lang.fontClass}`;
    this.tarotLabel.setAttribute('dir', this.lang.dir);
  }

  _updateCardLabels() {
    if (!this.lang) return;
    if (this.tarotIdleText) {
      this.tarotIdleText.textContent = `${this.lang.yes} / ${this.lang.no}`;
      this.tarotIdleText.className = `tarot-back-idle-text ${this.lang.fontClass}`;
      this.tarotIdleText.setAttribute('dir', this.lang.dir);
    }
    if (this.outcome) {
      this._styleTarotFront(this.outcome);
    }
  }

  _animateCard(outcome, onComplete) {
    this._styleTarotFront(outcome);

    // Reset face-down cleanly before riffle
    this.tarotScene.classList.remove('is-shuffling');
    this.tarotCard.style.transition = 'none';
    this.tarotWrap.style.transition = 'none';
    this.tarotCard.style.transform = 'rotateY(0deg)';
    this.tarotWrap.style.transform = 'translate3d(0, 0, 0) scale(1)';
    void this.tarotScene.offsetWidth;

    // Phase 1: Crisp physical deck riffle shuffle
    this.tarotScene.classList.add('is-shuffling');
    soundEngine.playCardShuffle();
    hapticFlip();

    // Phase 2: Lift & slide top card off deck
    this.timers.push(
      setTimeout(() => {
        this.tarotScene.classList.remove('is-shuffling');
        soundEngine.playCardSlide();
        this.tarotWrap.style.transition = 'transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)';
        this.tarotWrap.style.transform = 'translate3d(0, -24px, 0) scale(1.08) rotateZ(-3deg)';
      }, 420)
    );

    // Phase 3: Smooth 3D flip reveal with foil shimmer
    this.timers.push(
      setTimeout(() => {
        this.tarotCard.style.transition = 'transform 0.56s cubic-bezier(0.22, 1, 0.36, 1)';
        this.tarotCard.style.transform = 'rotateY(180deg)';
      }, 660)
    );

    // Phase 4: Crisp card snap onto table
    this.timers.push(
      setTimeout(() => {
        this.tarotWrap.style.transition = 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)';
        this.tarotWrap.style.transform = 'translate3d(0, 0, 0) scale(1) rotateZ(0deg)';
        soundEngine.playCardSnap();
        hapticFlip();
      }, 1140)
    );

    this.timers.push(
      setTimeout(() => {
        soundEngine.playResultChime(outcome);
        onComplete();
      }, 1380)
    );
  }
}
