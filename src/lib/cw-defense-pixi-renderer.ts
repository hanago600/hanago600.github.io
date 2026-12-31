import { Application, CanvasSource, Container, FillGradient, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';

export type HitEffectType = 'supernova' | 'lightning' | 'shatter' | 'morse_burst' | 'cross_flare' | 'vortex';

export interface DefenseEnemySnapshot {
  id: number;
  kind: 'standard' | 'scout' | 'carrier' | 'boss';
  payload: string;
  progress: number;
  x: number;
  y: number;
  speed: number;
  activeChar?: string;
  activeMorse?: string;
}

export interface DefenseSnapshot {
  state: 'idle' | 'playing' | 'paused' | 'gameover';
  mode: 'send' | 'listen';
  difficulty?: string;
  hintsEnabled?: boolean;
  wave: number;
  score: number;
  shields: number;
  maxShields: number;
  combo: number;
  comboMultiplier: number;
  comboTier: number;
  comboTierProgress?: number;
  empCharge: number;
  empReady: boolean;
  buffer: string;
  prefixMatchIds?: number[];
  lockedEnemyId?: number | null;
  enemies: DefenseEnemySnapshot[];
}

export interface HitEffectOptions {
  destroyed?: boolean;
  char?: string;
  includeBeam?: boolean;
  comboTier?: number;
  forcedType?: HitEffectType;
}

interface Palette {
  isLight: boolean;
  tier: number;
  bgTop: number;
  bgBottom: number;
  grid: number;
  gridAlpha: number;
  sweep: number;
  tierAccent: number;
  tierAccent2: number;
  tierAccentCss: string;
  tierAccent2Css: string;
  star: number;
  defenseLine: number;
  defenseWarn: number;
  defenseDanger: number;
  standardFill: number;
  standardStroke: number;
  scoutFill: number;
  scoutStroke: number;
  carrierFill: number;
  carrierStroke: number;
  bossFill: number;
  bossStroke: number;
  enemyTextCss: string;
  enemyClearedCss: string;
  hintCss: string;
  reticleExact: number;
  reticleLock: number;
  beamCore: number;
  empColor: number;
  fxColors: Record<HitEffectType, number>;
  bannerBg: number;
  bannerTextCss: string;
}

interface StarParticle {
  sprite: Sprite;
  nx: number;
  ny: number;
  depth: number; // 0.3..1.0
  baseScale: number;
  phase: number;
}

interface BeamFx {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  maxLife: number;
  color: number;
  color2: number;
  tier: number;
  style: 'laser' | 'lightning';
  points?: Array<{ x: number; y: number }>;
}

interface SparkFx {
  sprite: Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  drag: number;
  life: number;
  maxLife: number;
  scale: number;
  stretch: boolean;
  swirl?: number;
  cx?: number;
  cy?: number;
}

interface RingFx {
  sprite: Sprite;
  x: number;
  y: number;
  startR: number;
  endR: number;
  life: number;
  maxLife: number;
  alpha: number;
}

interface ShardFx {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  size: number;
  sides: number;
  color: number;
  life: number;
  maxLife: number;
}

interface LightningFx {
  points: Array<{ x: number; y: number }>;
  color: number;
  life: number;
  maxLife: number;
}

interface GlyphFx {
  text: Text;
  x: number;
  y: number;
  vx: number;
  vy: number;
  vAngle: number;
  life: number;
  maxLife: number;
}

interface PopupFx {
  text: Text;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
}

interface BannerFx {
  title: string;
  subtitle: string;
  kind: 'normal' | 'boss' | 'tier' | 'emp';
  life: number;
  maxLife: number;
}

interface EnemyNode {
  container: Container;
  glow: Sprite;
  thruster: Sprite;
  hull: Graphics;
  reticle: Graphics;
  plate: Graphics;
  clearedText: Text;
  activeText: Text;
  remText: Text;
  hintText: Text;
  lastKey: string;
  spawnAge: number;
}

const HIT_EFFECT_TYPES: HitEffectType[] = [
  'supernova',
  'lightning',
  'shatter',
  'morse_burst',
  'cross_flare',
  'vortex',
];

function hslToHex(h: number, s: number, l: number): number {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const R = Math.round((r + m) * 255);
  const G = Math.round((g + m) * 255);
  const B = Math.round((b + m) * 255);
  return (R << 16) | (G << 8) | B;
}

function hexToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

function createProceduralTexture(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void): Texture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) draw(ctx, size);
  return new Texture({ source: new CanvasSource({ resource: c }) });
}

export class CWDefensePixiRenderer {
  private app: Application | null = null;
  private hostEl: HTMLElement | null = null;
  private initialized = false;
  private destroyed = false;

  public width = 800;
  public height = 600;
  private topInset = 76;
  private bottomInset = 190;
  private isCoarsePointer = false;
  private reducedMotion = false;

  // Root & scene graph layers
  private worldRoot = new Container();
  private bgLayer = new Container();
  private bgBackdrop = new Graphics();
  private bgGradient: FillGradient | null = null;
  private bgGradientKey = '';
  private gridGraphics = new Graphics();
  private starLayer = new Container();
  private nebulaA!: Sprite;
  private nebulaB!: Sprite;
  private defenseLayer = new Container();
  private shieldGraphics = new Graphics();
  private bastionContainer = new Container();
  private bastionGlow!: Sprite;
  private bastionThrusterL!: Sprite;
  private bastionThrusterR!: Sprite;
  private bastionGraphics = new Graphics();
  private muzzleFlash!: Sprite;
  private enemyLayer = new Container();
  private beamLayer = new Container();
  private beamGraphics = new Graphics();
  private fxLayer = new Container();
  private fxGraphics = new Graphics();
  private popupLayer = new Container();
  private screenFxLayer = new Container();
  private screenFxGraphics = new Graphics();
  private bannerContainer = new Container();
  private bannerBg = new Graphics();
  private bannerTitleText!: Text;
  private bannerSubText!: Text;

  // Shared procedural textures
  private glowTex!: Texture;
  private sparkTex!: Texture;
  private ringTex!: Texture;
  private flareTex!: Texture;

  // Dynamic simulation/visual state
  private time = 0;
  private gridScroll = 0;
  private radarAngle = 0;
  private turretAim = 0;
  private turretRecoil = 0;
  private muzzleLife = 0;
  private shakeTime = 0;
  private shakeMagnitude = 0;
  private misfireFlash = 0;
  private breachFlash = 0;
  private tierPulse = 0;
  private tierPulseColor = 0x38bdf8;
  private empFlash = 0;
  private lastEffectType: HitEffectType | null = null;
  private bgDirty = true;
  private lastBgKey = '';

  // Entity & FX pools
  private stars: StarParticle[] = [];
  private enemyNodes = new Map<number, EnemyNode>();
  private beams: BeamFx[] = [];
  private sparks: SparkFx[] = [];
  private rings: RingFx[] = [];
  private shards: ShardFx[] = [];
  private lightningArcs: LightningFx[] = [];
  private glyphs: GlyphFx[] = [];
  private popups: PopupFx[] = [];
  private banner: BannerFx | null = null;

  private readonly maxSparks = 140;

  async init(host: HTMLElement): Promise<boolean> {
    if (this.destroyed) return false;
    this.hostEl = host;
    this.isCoarsePointer =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(pointer: coarse)').matches);
    this.reducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    const rect = host.getBoundingClientRect();
    this.width = Math.max(320, Math.round(rect.width || window.innerWidth || 800));
    this.height = Math.max(320, Math.round(rect.height || window.innerHeight || 600));

    const dpr = Math.min(window.devicePixelRatio || 1, this.isCoarsePointer ? 1.5 : 2);

    try {
      const app = new Application();
      await app.init({
        width: this.width,
        height: this.height,
        resolution: dpr,
        autoDensity: true,
        antialias: !this.isCoarsePointer && dpr <= 1.25,
        preference: 'webgl',
        powerPreference: 'low-power',
        backgroundAlpha: 1,
        backgroundColor: 0x050914,
        autoStart: false,
      });

      if (this.destroyed) {
        app.destroy(true, { children: true, texture: true });
        return false;
      }

      this.app = app;
      app.canvas.id = 'defense-canvas';
      app.canvas.style.display = 'block';
      app.canvas.style.width = '100%';
      app.canvas.style.height = '100%';
      app.canvas.setAttribute('data-renderer', 'pixi-webgl');
      host.innerHTML = '';
      host.appendChild(app.canvas);

      this._createTextures();
      this._buildSceneGraph();
      this.initialized = true;
      return true;
    } catch {
      return false;
    }
  }

  getCanvas(): HTMLCanvasElement | null {
    return this.app ? (this.app.canvas as HTMLCanvasElement) : null;
  }

  setInsets(topInset: number, bottomInset: number): void {
    const nextTop = Math.max(40, Math.min(this.height * 0.35, Math.round(topInset)));
    const nextBottom = Math.max(80, Math.min(this.height * 0.55, Math.round(bottomInset)));
    if (nextTop !== this.topInset || nextBottom !== this.bottomInset) {
      this.topInset = nextTop;
      this.bottomInset = nextBottom;
    }
  }

  resize(width?: number, height?: number): void {
    if (!this.app || !this.hostEl) return;
    const rect = this.hostEl.getBoundingClientRect();
    const nextW = Math.max(240, Math.round(width ?? rect.width));
    const nextH = Math.max(240, Math.round(height ?? rect.height));
    if (nextW === this.width && nextH === this.height) return;
    this.width = nextW;
    this.height = nextH;
    this.app.renderer.resize(nextW, nextH);
    this.bgDirty = true;
  }

  refreshTheme(): void {
    this.bgDirty = true;
    // Invalidate cached enemy label colors on next frame
    for (const node of this.enemyNodes.values()) {
      node.lastKey = '';
    }
  }

  hasActiveEffects(): boolean {
    return (
      this.beams.length > 0 ||
      this.sparks.length > 0 ||
      this.rings.length > 0 ||
      this.shards.length > 0 ||
      this.lightningArcs.length > 0 ||
      this.glyphs.length > 0 ||
      this.popups.length > 0 ||
      this.banner !== null ||
      this.shakeTime > 0 ||
      this.misfireFlash > 0.01 ||
      this.breachFlash > 0.01 ||
      this.tierPulse > 0.01 ||
      this.empFlash > 0.01
    );
  }

  clearEffects(): void {
    this.beams = [];
    this.shards = [];
    this.lightningArcs = [];
    this.banner = null;
    this.shakeTime = 0;
    this.misfireFlash = 0;
    this.breachFlash = 0;
    this.tierPulse = 0;
    this.empFlash = 0;
    this.turretRecoil = 0;
    this.muzzleLife = 0;

    for (const s of this.sparks) s.sprite.destroy();
    this.sparks = [];
    for (const r of this.rings) r.sprite.destroy();
    this.rings = [];
    for (const g of this.glyphs) g.text.destroy();
    this.glyphs = [];
    for (const p of this.popups) p.text.destroy();
    this.popups = [];
    this.bannerContainer.visible = false;
  }

  destroy(): void {
    this.destroyed = true;
    this.initialized = false;
    this.clearEffects();
    for (const node of this.enemyNodes.values()) {
      node.container.destroy({ children: true });
    }
    this.enemyNodes.clear();
    if (this.app) {
      this.app.destroy(true, { children: true, texture: true });
      this.app = null;
    }
  }

  // Coordinate mapping respecting floating top HUD & bottom control dock
  private _getPlayBounds() {
    const topY = this.topInset + 14;
    const bastionMargin = this.height < 640 ? 44 : 58;
    const defenseY = Math.max(topY + 120, this.height - this.bottomInset - bastionMargin);
    const towerY = Math.min(this.height - this.bottomInset - 18, defenseY + (this.height < 640 ? 24 : 32));
    const sidePad = Math.max(26, Math.min(68, this.width * 0.06));
    return { topY, defenseY, towerY, sidePad };
  }

  private _toStageCoords(nx: number, ny: number): { x: number; y: number } {
    const { topY, defenseY, sidePad } = this._getPlayBounds();
    const usableW = Math.max(120, this.width - sidePad * 2);
    return {
      x: sidePad + Math.max(0, Math.min(1, nx)) * usableW,
      y: topY + ny * (defenseY - topY),
    };
  }

  private _getTowerPos(): { x: number; y: number } {
    const { towerY } = this._getPlayBounds();
    return { x: this.width * 0.5, y: towerY };
  }

  findEnemyAtPoint(localX: number, localY: number, enemies: DefenseEnemySnapshot[]): DefenseEnemySnapshot | null {
    if (!enemies?.length) return null;
    let closest: DefenseEnemySnapshot | null = null;
    let bestDist = Infinity;
    for (const enemy of enemies) {
      const pos = this._toStageCoords(enemy.x, enemy.y);
      const hitRadius = enemy.kind === 'boss' ? 54 : enemy.kind === 'carrier' ? 44 : 34;
      const dist = Math.hypot(localX - pos.x, localY - pos.y);
      if (dist <= hitRadius && dist < bestDist) {
        bestDist = dist;
        closest = enemy;
      }
    }
    return closest;
  }

  // --- Palette synced with Site Themes (slate / zinc / stone / sage × dark / light) ---
  private _getPalette(tier = 0): Palette {
    const isLight =
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('light-theme');
    const styleId =
      (typeof document !== 'undefined' &&
        (document.documentElement.dataset.style || document.body.dataset.style)) ||
      'slate';
    const t = Math.max(0, Math.min(4, tier || 0));
    const apexHue = Math.round((this.time * 75) % 360);
    const apexHue2 = (apexHue + 70) % 360;

    if (isLight) {
      const baseByStyle: Record<string, { bgTop: number; bgBottom: number; accent: number; accent2: number }> = {
        slate: { bgTop: 0xf1f5f9, bgBottom: 0xdbeafe, accent: 0x2563eb, accent2: 0x0891b2 },
        zinc:  { bgTop: 0xf4f4f5, bgBottom: 0xe4e4e7, accent: 0x18181b, accent2: 0x0284c7 },
        stone: { bgTop: 0xfaf7f2, bgBottom: 0xede5d8, accent: 0xb45309, accent2: 0x0f766e },
        sage:  { bgTop: 0xecfdf5, bgBottom: 0xd1fae5, accent: 0x047857, accent2: 0x0284c7 },
      };
      const base = baseByStyle[styleId] || baseByStyle.slate;
      const tierOverrides = [
        base,
        { bgTop: 0xecfdf5, bgBottom: 0xd1fae5, accent: 0x059669, accent2: 0x0891b2 },
        { bgTop: 0xecfeff, bgBottom: 0xcffafe, accent: 0x0891b2, accent2: 0x2563eb },
        { bgTop: 0xfffbeb, bgBottom: 0xfed7aa, accent: 0xd97706, accent2: 0xea580c },
        { bgTop: 0xf0fdfa, bgBottom: 0xe0f2fe, accent: hslToHex(apexHue, 78, 42), accent2: hslToHex(apexHue2, 80, 44) },
      ][t];

      return {
        isLight: true,
        tier: t,
        bgTop: tierOverrides.bgTop,
        bgBottom: tierOverrides.bgBottom,
        grid: tierOverrides.accent,
        gridAlpha: 0.14,
        sweep: tierOverrides.accent,
        tierAccent: tierOverrides.accent,
        tierAccent2: tierOverrides.accent2,
        tierAccentCss: hexToCss(tierOverrides.accent),
        tierAccent2Css: hexToCss(tierOverrides.accent2),
        star: tierOverrides.accent,
        defenseLine: tierOverrides.accent,
        defenseWarn: 0xd97706,
        defenseDanger: 0xdc2626,
        standardFill: 0xffffff,
        standardStroke: tierOverrides.accent,
        scoutFill: 0xfffbeb,
        scoutStroke: 0xd97706,
        carrierFill: 0xecfeff,
        carrierStroke: 0x0891b2,
        bossFill: 0xfef2f2,
        bossStroke: 0xdc2626,
        enemyTextCss: '#0f172a',
        enemyClearedCss: '#94a3b8',
        hintCss: hexToCss(tierOverrides.accent),
        reticleExact: 0x059669,
        reticleLock: tierOverrides.accent,
        beamCore: 0xffffff,
        empColor: 0x0891b2,
        fxColors: {
          supernova: 0xea580c,
          lightning: 0x0284c7,
          shatter: 0x0891b2,
          morse_burst: 0x059669,
          cross_flare: 0xd97706,
          vortex: 0x0d9488,
        },
        bannerBg: 0xffffff,
        bannerTextCss: '#0f172a',
      };
    }

    const darkBaseByStyle: Record<string, { bgTop: number; bgBottom: number; accent: number; accent2: number }> = {
      slate: { bgTop: 0x040814, bgBottom: 0x0b162d, accent: 0x38bdf8, accent2: 0x22d3ee },
      zinc:  { bgTop: 0x070709, bgBottom: 0x131318, accent: 0xe4e4e7, accent2: 0x38bdf8 },
      stone: { bgTop: 0x0c0907, bgBottom: 0x1c140e, accent: 0xf59e0b, accent2: 0x2dd4bf },
      sage:  { bgTop: 0x050d0a, bgBottom: 0x0c1f19, accent: 0x10b981, accent2: 0x38bdf8 },
    };
    const base = darkBaseByStyle[styleId] || darkBaseByStyle.slate;
    const tierOverrides = [
      base,
      { bgTop: 0x041317, bgBottom: 0x0a252c, accent: 0x34d399, accent2: 0x22d3ee },
      { bgTop: 0x04111f, bgBottom: 0x0c243d, accent: 0x22d3ee, accent2: 0x60a5fa },
      { bgTop: 0x170d06, bgBottom: 0x2a180a, accent: 0xfbbf24, accent2: 0xfb923c },
      { bgTop: 0x051319, bgBottom: 0x0f2533, accent: hslToHex(apexHue, 90, 62), accent2: hslToHex(apexHue2, 90, 64) },
    ][t];

    return {
      isLight: false,
      tier: t,
      bgTop: tierOverrides.bgTop,
      bgBottom: tierOverrides.bgBottom,
      grid: tierOverrides.accent,
      gridAlpha: 0.17 + t * 0.025,
      sweep: tierOverrides.accent,
      tierAccent: tierOverrides.accent,
      tierAccent2: tierOverrides.accent2,
      tierAccentCss: hexToCss(tierOverrides.accent),
      tierAccent2Css: hexToCss(tierOverrides.accent2),
      star: t >= 3 ? tierOverrides.accent : 0xe2e8f0,
      defenseLine: tierOverrides.accent,
      defenseWarn: 0xf59e0b,
      defenseDanger: 0xef4444,
      standardFill: 0x0d1526,
      standardStroke: tierOverrides.accent,
      scoutFill: 0x241708,
      scoutStroke: 0xf59e0b,
      carrierFill: 0x08202c,
      carrierStroke: 0x22d3ee,
      bossFill: 0x2a0a10,
      bossStroke: 0xef4444,
      enemyTextCss: '#f8fafc',
      enemyClearedCss: '#64748b',
      hintCss: hexToCss(tierOverrides.accent2),
      reticleExact: 0x10b981,
      reticleLock: tierOverrides.accent,
      beamCore: 0xffffff,
      empColor: 0x22d3ee,
      fxColors: {
        supernova: 0xfb923c,
        lightning: 0x38bdf8,
        shatter: 0x22d3ee,
        morse_burst: 0x34d399,
        cross_flare: 0xfbbf24,
        vortex: 0x2dd4bf,
      },
      bannerBg: 0x0a101d,
      bannerTextCss: '#f8fafc',
    };
  }

  private _createTextures(): void {
    // 1. Soft radial glow (additive fake-bloom without FBO post-processing)
    this.glowTex = createProceduralTexture(64, (ctx, s) => {
      const c = s / 2;
      const g = ctx.createRadialGradient(c, c, 0, c, c, c);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.28, 'rgba(255,255,255,0.65)');
      g.addColorStop(0.62, 'rgba(255,255,255,0.18)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    });

    // 2. Elongated diamond spark for velocity trails & warp streaks
    this.sparkTex = createProceduralTexture(64, (ctx, s) => {
      const cy = s / 2;
      const g = ctx.createRadialGradient(s / 2, cy, 1, s / 2, cy, s / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.45, 'rgba(255,255,255,0.7)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.save();
      ctx.translate(s / 2, cy);
      ctx.scale(1, 0.28);
      ctx.translate(-s / 2, -cy);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(s / 2, cy, s / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // 3. Crisp glowing shockwave ring
    this.ringTex = createProceduralTexture(128, (ctx, s) => {
      const c = s / 2;
      const r = c - 8;
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.stroke();
    });

    // 4. 4-point star flare
    this.flareTex = createProceduralTexture(64, (ctx, s) => {
      const c = s / 2;
      const g = ctx.createRadialGradient(c, c, 0, c, c, c * 0.45);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(c, 2);
      ctx.quadraticCurveTo(c + 3, c - 3, s - 2, c);
      ctx.quadraticCurveTo(c + 3, c + 3, c, s - 2);
      ctx.quadraticCurveTo(c - 3, c + 3, 2, c);
      ctx.quadraticCurveTo(c - 3, c - 3, c, 2);
      ctx.closePath();
      ctx.fill();
    });
  }

  private _buildSceneGraph(): void {
    if (!this.app) return;

    this.nebulaA = new Sprite(this.glowTex);
    this.nebulaA.anchor.set(0.5);
    this.nebulaB = new Sprite(this.glowTex);
    this.nebulaB.anchor.set(0.5);
    this.bgLayer.addChild(this.bgBackdrop, this.nebulaA, this.nebulaB, this.gridGraphics);

    // Multi-depth parallax starfield
    const starCount = this.reducedMotion ? 18 : this.isCoarsePointer ? 38 : 68;
    for (let i = 0; i < starCount; i++) {
      const depth = 0.28 + Math.random() * 0.72;
      const sprite = new Sprite(depth > 0.72 ? this.sparkTex : this.glowTex);
      sprite.anchor.set(0.5);
      const baseScale = (0.09 + depth * 0.16) * (0.75 + Math.random() * 0.5);
      this.starLayer.addChild(sprite);
      this.stars.push({
        sprite,
        nx: Math.random(),
        ny: Math.random(),
        depth,
        baseScale,
        phase: Math.random() * Math.PI * 2,
      });
    }

    // Bastion sprites
    this.bastionGlow = new Sprite(this.glowTex);
    this.bastionGlow.anchor.set(0.5);
    this.bastionThrusterL = new Sprite(this.sparkTex);
    this.bastionThrusterL.anchor.set(0.5);
    this.bastionThrusterL.rotation = Math.PI / 2;
    this.bastionThrusterR = new Sprite(this.sparkTex);
    this.bastionThrusterR.anchor.set(0.5);
    this.bastionThrusterR.rotation = Math.PI / 2;
    this.muzzleFlash = new Sprite(this.flareTex);
    this.muzzleFlash.anchor.set(0.5);
    this.muzzleFlash.visible = false;

    this.bastionContainer.addChild(
      this.bastionGlow,
      this.bastionThrusterL,
      this.bastionThrusterR,
      this.bastionGraphics,
      this.muzzleFlash
    );
    this.defenseLayer.addChild(this.shieldGraphics, this.bastionContainer);

    this.beamLayer.addChild(this.beamGraphics);
    this.fxLayer.addChild(this.fxGraphics);
    this.screenFxLayer.addChild(this.screenFxGraphics);

    // Banner container
    this.bannerTitleText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: '"JetBrains Mono", "Inter", monospace',
        fontSize: 16,
        fontWeight: '800',
        letterSpacing: 1.5,
        fill: '#ffffff',
      }),
    });
    this.bannerTitleText.anchor.set(0.5);
    this.bannerSubText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: '"JetBrains Mono", "Inter", monospace',
        fontSize: 11,
        fontWeight: '700',
        letterSpacing: 1,
        fill: '#cbd5e1',
      }),
    });
    this.bannerSubText.anchor.set(0.5);
    this.bannerContainer.addChild(this.bannerBg, this.bannerTitleText, this.bannerSubText);
    this.bannerContainer.visible = false;

    this.worldRoot.addChild(
      this.bgLayer,
      this.starLayer,
      this.defenseLayer,
      this.enemyLayer,
      this.beamLayer,
      this.fxLayer,
      this.popupLayer
    );

    this.app.stage.addChild(this.worldRoot, this.screenFxLayer, this.bannerContainer);
  }

  // --- Triggerable Combat FX ---

  private _pickEffectType(forced?: HitEffectType): HitEffectType {
    if (forced && HIT_EFFECT_TYPES.includes(forced)) {
      this.lastEffectType = forced;
      return forced;
    }
    const candidates = HIT_EFFECT_TYPES.filter((t) => t !== this.lastEffectType);
    const picked = candidates[Math.floor(Math.random() * candidates.length)] || 'supernova';
    this.lastEffectType = picked;
    return picked;
  }

  private _spawnSpark(
    x: number,
    y: number,
    vx: number,
    vy: number,
    color: number,
    scale: number,
    life: number,
    stretch = true,
    swirl?: { rate: number; cx: number; cy: number }
  ): void {
    if (!this.initialized) return;
    if (this.sparks.length >= this.maxSparks) {
      const oldest = this.sparks.shift();
      oldest?.sprite.destroy();
    }
    const sprite = new Sprite(stretch ? this.sparkTex : this.glowTex);
    sprite.anchor.set(0.5);
    sprite.x = x;
    sprite.y = y;
    sprite.tint = color;
    sprite.blendMode = this._getPalette().isLight ? 'normal' : 'add';
    this.fxLayer.addChild(sprite);
    this.sparks.push({
      sprite,
      x,
      y,
      vx,
      vy,
      drag: 0.94,
      life,
      maxLife: life,
      scale,
      stretch,
      swirl: swirl?.rate,
      cx: swirl?.cx,
      cy: swirl?.cy,
    });
  }

  private _spawnRing(x: number, y: number, startR: number, endR: number, color: number, life: number, alpha = 0.85): void {
    if (!this.initialized) return;
    const sprite = new Sprite(this.ringTex);
    sprite.anchor.set(0.5);
    sprite.x = x;
    sprite.y = y;
    sprite.tint = color;
    sprite.blendMode = this._getPalette().isLight ? 'normal' : 'add';
    this.fxLayer.addChild(sprite);
    this.rings.push({ sprite, x, y, startR, endR, life, maxLife: life, alpha });
  }

  private _buildLightningPoints(x1: number, y1: number, x2: number, y2: number, segments: number, jitter: number) {
    const pts = [{ x: x1, y: y1 }];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const offset = (Math.random() - 0.5) * 2 * jitter;
      pts.push({ x: x1 + dx * t + nx * offset, y: y1 + dy * t + ny * offset });
    }
    pts.push({ x: x2, y: y2 });
    return pts;
  }

  addHitEffect(enemy: DefenseEnemySnapshot, opts: HitEffectOptions = {}): void {
    if (!this.initialized || !enemy) return;
    const tier = Math.max(0, Math.min(4, opts.comboTier || 0));
    const palette = this._getPalette(tier);
    const pos = this._toStageCoords(enemy.x, enemy.y);
    const tower = this._getTowerPos();
    const effectType = this._pickEffectType(opts.forcedType);
    const fxColor = palette.fxColors[effectType] || palette.tierAccent;
    const destroyed = Boolean(opts.destroyed);

    // Aim turret & recoil
    this.turretAim = Math.max(-1.05, Math.min(1.05, Math.atan2(pos.x - tower.x, tower.y - pos.y)));
    this.turretRecoil = 7 + tier * 1.4;
    this.muzzleLife = 0.14;

    if (opts.includeBeam !== false) {
      this.beams.push({
        x1: tower.x,
        y1: tower.y - 14,
        x2: pos.x,
        y2: pos.y,
        life: 0.2 + tier * 0.025,
        maxLife: 0.2 + tier * 0.025,
        color: effectType === 'lightning' ? palette.fxColors.lightning : palette.tierAccent,
        color2: palette.tierAccent2,
        tier,
        style: effectType === 'lightning' ? 'lightning' : 'laser',
        points:
          effectType === 'lightning'
            ? this._buildLightningPoints(tower.x, tower.y - 14, pos.x, pos.y, 9, 14)
            : undefined,
      });
    }

    if (this.reducedMotion) {
      this._spawnRing(pos.x, pos.y, 8, destroyed ? 56 : 36, fxColor, 0.28, 0.7);
      return;
    }

    const scaleMul = (destroyed ? 1.25 : 0.85) * (1 + tier * 0.12);
    // Impact flash
    this._spawnSpark(pos.x, pos.y, 0, 0, 0xffffff, 0.75 * scaleMul, 0.18, false);
    this._spawnSpark(pos.x, pos.y, 0, 0, fxColor, 1.3 * scaleMul, 0.26, false);

    if (effectType === 'supernova') {
      this._spawnRing(pos.x, pos.y, 8, 72 * scaleMul, fxColor, 0.38, 0.9);
      this._spawnRing(pos.x, pos.y, 4, 48 * scaleMul, 0xffffff, 0.26, 0.7);
      const count = Math.round((destroyed ? 18 : 11) * (this.isCoarsePointer ? 0.7 : 1));
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
        const spd = (110 + Math.random() * 190) * scaleMul;
        this._spawnSpark(pos.x, pos.y, Math.cos(a) * spd, Math.sin(a) * spd, i % 3 === 0 ? 0xffffff : fxColor, 0.35 + Math.random() * 0.28, 0.38 + Math.random() * 0.22, true);
      }
    } else if (effectType === 'lightning') {
      this._spawnRing(pos.x, pos.y, 6, 54 * scaleMul, fxColor, 0.28, 0.8);
      const branches = destroyed ? 5 : 3;
      for (let b = 0; b < branches; b++) {
        const ang = Math.random() * Math.PI * 2;
        const reach = (44 + Math.random() * 52) * scaleMul;
        this.lightningArcs.push({
          points: this._buildLightningPoints(pos.x, pos.y, pos.x + Math.cos(ang) * reach, pos.y + Math.sin(ang) * reach, 6, 12),
          color: fxColor,
          life: 0.24,
          maxLife: 0.24,
        });
      }
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 90 + Math.random() * 160;
        this._spawnSpark(pos.x, pos.y, Math.cos(a) * spd, Math.sin(a) * spd, fxColor, 0.28, 0.32, true);
      }
    } else if (effectType === 'shatter') {
      this._spawnRing(pos.x, pos.y, 8, 52 * scaleMul, fxColor, 0.32, 0.75);
      const shards = destroyed ? 11 : 6;
      for (let i = 0; i < shards; i++) {
        const a = (Math.PI * 2 * i) / shards + Math.random() * 0.3;
        const spd = 90 + Math.random() * 150;
        this.shards.push({
          x: pos.x,
          y: pos.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          angle: Math.random() * Math.PI * 2,
          vAngle: (Math.random() - 0.5) * 14,
          size: (5 + Math.random() * 6) * (destroyed ? 1.15 : 0.85),
          sides: Math.random() > 0.45 ? 3 : 4,
          color: i % 2 === 0 ? fxColor : palette.tierAccent2,
          life: 0.48 + Math.random() * 0.2,
          maxLife: 0.68,
        });
      }
    } else if (effectType === 'morse_burst') {
      this._spawnRing(pos.x, pos.y, 8, 60 * scaleMul, fxColor, 0.36, 0.8);
      const glyphs = ['·', '—', '·', '—', opts.char || '·'];
      const count = destroyed ? 7 : 4;
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.3;
        const spd = 75 + Math.random() * 110;
        const txt = new Text({
          text: glyphs[i % glyphs.length],
          style: new TextStyle({
            fontFamily: '"JetBrains Mono", monospace',
            fontSize: i === count - 1 && opts.char ? 18 : 16,
            fontWeight: '800',
            fill: hexToCss(fxColor),
          }),
        });
        txt.anchor.set(0.5);
        txt.x = pos.x;
        txt.y = pos.y;
        this.fxLayer.addChild(txt);
        this.glyphs.push({
          text: txt,
          x: pos.x,
          y: pos.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          vAngle: (Math.random() - 0.5) * 5,
          life: 0.52,
          maxLife: 0.52,
        });
      }
    } else if (effectType === 'cross_flare') {
      this._spawnRing(pos.x, pos.y, 6, 58 * scaleMul, fxColor, 0.32, 0.85);
      // Horizontal + vertical high-energy flare streaks
      for (let dir = 0; dir < 4; dir++) {
        const a = (Math.PI / 2) * dir + Math.PI / 4;
        for (let k = 1; k <= 3; k++) {
          this._spawnSpark(pos.x, pos.y, Math.cos(a) * (80 * k), Math.sin(a) * (80 * k), k === 1 ? 0xffffff : fxColor, 0.45, 0.34, true);
        }
      }
    } else {
      // vortex
      this._spawnRing(pos.x, pos.y, 12, 66 * scaleMul, fxColor, 0.42, 0.85);
      const count = destroyed ? 14 : 9;
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count;
        const spd = 85 + Math.random() * 90;
        this._spawnSpark(pos.x, pos.y, Math.cos(a) * spd, Math.sin(a) * spd, i % 2 === 0 ? fxColor : palette.tierAccent2, 0.34, 0.46, true, {
          rate: 7.5,
          cx: pos.x,
          cy: pos.y,
        });
      }
    }

    if (destroyed) {
      this.triggerShake(enemy.kind === 'boss' ? 0.32 : 0.11, enemy.kind === 'boss' ? 10 : 3.2);
    }
  }

  addExplosion(enemy: DefenseEnemySnapshot, destroyed = true, tier = 0): void {
    this.addHitEffect(enemy, { destroyed, includeBeam: false, comboTier: tier });
  }

  addTierUpBurst(tier: number): void {
    if (!this.initialized) return;
    const palette = this._getPalette(tier);
    const tower = this._getTowerPos();
    this.tierPulse = 0.7;
    this.tierPulseColor = palette.tierAccent;
    this._spawnRing(tower.x, tower.y, 16, Math.min(this.width, this.height) * 0.45, palette.tierAccent, 0.55, 0.9);
    if (!this.reducedMotion) {
      for (let i = 0; i < 16; i++) {
        const a = (Math.PI * 2 * i) / 16;
        const spd = 120 + Math.random() * 140;
        this._spawnSpark(tower.x, tower.y, Math.cos(a) * spd, Math.sin(a) * spd, i % 2 === 0 ? palette.tierAccent : palette.tierAccent2, 0.42, 0.52, true);
      }
    }
  }

  addEMPShockwave(): void {
    if (!this.initialized) return;
    const palette = this._getPalette();
    const tower = this._getTowerPos();
    const maxR = Math.hypot(this.width, this.height) * 0.95;
    this.empFlash = 0.65;
    this.triggerShake(0.32, 9);
    this._spawnRing(tower.x, tower.y, 18, maxR, palette.empColor, 0.68, 0.95);
    this._spawnRing(tower.x, tower.y, 12, maxR * 0.82, 0xffffff, 0.52, 0.75);
    this._spawnRing(tower.x, tower.y, 24, maxR * 0.6, palette.tierAccent, 0.44, 0.7);
  }

  triggerSonarPulse(enemy: DefenseEnemySnapshot): void {
    if (!this.initialized || !enemy) return;
    const pos = this._toStageCoords(enemy.x, enemy.y);
    const palette = this._getPalette();
    this._spawnRing(pos.x, pos.y, 16, 62, palette.reticleLock, 0.5, 0.75);
  }

  addPopup(nx: number, ny: number, label: string, colorCss = '#38bdf8'): void {
    if (!this.initialized) return;
    const pos = this._toStageCoords(nx, ny);
    const txt = new Text({
      text: label,
      style: new TextStyle({
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 14,
        fontWeight: '800',
        fill: colorCss,
        stroke: { color: '#020617', width: 3 },
      }),
    });
    txt.anchor.set(0.5);
    txt.x = pos.x;
    txt.y = pos.y - 12;
    this.popupLayer.addChild(txt);
    this.popups.push({
      text: txt,
      x: pos.x,
      y: pos.y - 12,
      vy: -46,
      life: 0.78,
      maxLife: 0.78,
    });
  }

  showBanner(title: string, subtitle = '', kind: 'normal' | 'boss' | 'tier' | 'emp' = 'normal'): void {
    this.banner = {
      title,
      subtitle,
      kind,
      life: kind === 'boss' ? 2.2 : 1.55,
      maxLife: kind === 'boss' ? 2.2 : 1.55,
    };
  }

  triggerShake(duration = 0.24, magnitude = 7): void {
    if (this.reducedMotion) return;
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeMagnitude = Math.max(this.shakeMagnitude, magnitude);
  }

  triggerMisfireFlash(): void {
    this.misfireFlash = 0.42;
    this.triggerShake(0.1, 3);
  }

  triggerBreachFlash(): void {
    this.breachFlash = 0.75;
    this.triggerShake(0.32, 10);
  }

  // --- Main Render Tick ---

  render(snapshot: DefenseSnapshot, rawDt: number): void {
    if (!this.initialized || !this.app) return;
    const dt = Math.min(0.05, Math.max(0.001, rawDt || 0.016));
    const tier = snapshot.comboTier || 0;
    const palette = this._getPalette(tier);

    // Advance background motion gently in idle, vigorously during combat
    const animScale = snapshot.state === 'playing' ? 1 : snapshot.state === 'idle' ? 0.48 : 0.08;
    if (!this.reducedMotion) {
      this.time += dt * animScale;
      this.radarAngle = (this.radarAngle + dt * (0.55 + tier * 0.18) * animScale) % (Math.PI * 2);
      const waveFactor = snapshot.state === 'playing' ? 1 + Math.min(1.2, (snapshot.wave - 1) * 0.12) : 0.45;
      this.gridScroll = (this.gridScroll + dt * (0.28 + tier * 0.09) * waveFactor) % 1;
    } else {
      this.time += dt * 0.2;
    }

    // Background clear color sync
    const bgKey = `${palette.isLight}-${palette.bgTop}-${palette.bgBottom}-${this.width}x${this.height}`;
    if (this.bgDirty || bgKey !== this.lastBgKey) {
      this.app.renderer.background.color = palette.bgTop;
      this.lastBgKey = bgKey;
      this.bgDirty = false;
    }

    // Camera shake decay
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const mag = this.shakeMagnitude * (this.shakeTime / 0.32);
      this.worldRoot.x = (Math.random() - 0.5) * 2 * mag;
      this.worldRoot.y = (Math.random() - 0.5) * 2 * mag;
      if (this.shakeTime <= 0) {
        this.worldRoot.x = 0;
        this.worldRoot.y = 0;
        this.shakeMagnitude = 0;
      }
    }

    this.turretRecoil = Math.max(0, this.turretRecoil - dt * 36);
    this.muzzleLife = Math.max(0, this.muzzleLife - dt);
    this.misfireFlash = Math.max(0, this.misfireFlash - dt * 2.2);
    this.breachFlash = Math.max(0, this.breachFlash - dt * 1.8);
    this.tierPulse = Math.max(0, this.tierPulse - dt * 1.5);
    this.empFlash = Math.max(0, this.empFlash - dt * 1.9);

    this._renderBackgroundAndGrid(palette, tier);
    this._renderStars(dt, animScale, palette, tier);
    this._renderDefenseAndBastion(snapshot, palette, tier);
    this.beamGraphics.clear();
    this._renderEnemies(snapshot, palette, dt);
    this._renderBeams(dt, palette);
    this._renderFx(dt, palette);
    this._renderPopups(dt);
    this._renderScreenFx(palette);
    this._renderBanner(dt, palette);

    this.app.renderer.render(this.app.stage);
  }

  private _renderBackgroundAndGrid(palette: Palette, tier: number): void {
    const w = this.width;
    const h = this.height;
    const { topY, defenseY } = this._getPlayBounds();

    // Seamless cached vertical sky gradient (zero horizontal seam, zero per-frame allocation)
    const gradKey = `${w}x${h}-${palette.bgTop}-${palette.bgBottom}`;
    if (this.bgGradientKey !== gradKey) {
      this.bgGradientKey = gradKey;
      const grad = new FillGradient({
        type: 'linear',
        start: { x: 0, y: 0 },
        end: { x: 0, y: h },
        colorStops: [
          { offset: 0, color: hexToCss(palette.bgTop) },
          { offset: 1, color: hexToCss(palette.bgBottom) },
        ],
        textureSpace: 'global',
      });
      this.bgGradient = grad;
      this.bgBackdrop.clear();
      this.bgBackdrop.rect(0, 0, w, h).fill(grad);
    }

    const g = this.gridGraphics;
    g.clear();

    // Ambient nebula glows (zero blur filters — just pre-baked radial textures)
    this.nebulaA.x = w * (0.2 + Math.sin(this.time * 0.25) * 0.05);
    this.nebulaA.y = topY + (defenseY - topY) * 0.34;
    this.nebulaA.tint = palette.tierAccent;
    this.nebulaA.width = Math.max(w, h) * 0.72;
    this.nebulaA.height = Math.max(w, h) * 0.72;
    this.nebulaA.alpha = palette.isLight ? 0.14 : 0.18 + tier * 0.035;
    this.nebulaA.blendMode = palette.isLight ? 'normal' : 'add';

    this.nebulaB.x = w * (0.8 + Math.cos(this.time * 0.21) * 0.05);
    this.nebulaB.y = topY + (defenseY - topY) * 0.62;
    this.nebulaB.tint = palette.tierAccent2;
    this.nebulaB.width = Math.max(w, h) * 0.64;
    this.nebulaB.height = Math.max(w, h) * 0.64;
    this.nebulaB.alpha = palette.isLight ? 0.11 : 0.14 + tier * 0.03;
    this.nebulaB.blendMode = palette.isLight ? 'normal' : 'add';

    // 3D Perspective Scrolling Cyber-Tactical Grid
    const horizonY = topY - 40;
    const floorSpan = Math.max(160, defenseY - horizonY);
    const vanishX = w * 0.5;
    const vanishY = horizonY - floorSpan * 0.38;

    // Perspective vertical lanes radiating from vanishing point
    const lanes = w < 520 ? 7 : 11;
    for (let i = -Math.floor(lanes / 2); i <= Math.floor(lanes / 2); i++) {
      const ratio = i / (lanes / 2);
      const bottomX = vanishX + ratio * (w * 0.85);
      const topX = vanishX + ratio * (w * 0.22);
      const alpha = palette.gridAlpha * (1 - Math.abs(ratio) * 0.45);
      g.moveTo(topX, Math.max(0, horizonY)).lineTo(bottomX, h).stroke({
        color: palette.grid,
        width: i === 0 ? 1.3 : 1,
        alpha,
      });
    }

    // Perspective scrolling horizontal grid rings
    const hLines = 9;
    for (let i = 0; i < hLines; i++) {
      const u = (i + this.gridScroll) / hLines;
      const depthY = horizonY + Math.pow(u, 1.85) * (h - horizonY);
      if (depthY < 0 || depthY > h) continue;
      const alpha = palette.gridAlpha * (0.25 + u * 0.85);
      g.moveTo(0, depthY).lineTo(w, depthY).stroke({
        color: palette.grid,
        width: 0.9 + u * 0.7,
        alpha,
      });
    }

    // Concentric radar arcs & sweep anchored at the defense bastion
    const tower = this._getTowerPos();
    const maxArcR = Math.hypot(w * 0.52, defenseY - topY);
    const arcCount = 3;
    for (let i = 1; i <= arcCount; i++) {
      const r = (maxArcR * i) / (arcCount + 0.3);
      g.arc(tower.x, tower.y, r, Math.PI * 1.08, Math.PI * 1.92).stroke({
        color: palette.grid,
        width: 1,
        alpha: palette.gridAlpha * 0.75,
      });
    }

    // Rotating radar sweep wedge (subtle, classy)
    if (!this.reducedMotion) {
      const sweepAng = Math.PI + ((this.radarAngle % Math.PI) * 0.92 + Math.PI * 0.04);
      const sweepR = maxArcR * 0.88;
      g.moveTo(tower.x, tower.y)
        .arc(tower.x, tower.y, sweepR, sweepAng - 0.14, sweepAng)
        .lineTo(tower.x, tower.y)
        .fill({ color: palette.sweep, alpha: palette.isLight ? 0.05 : 0.075 });
      g.moveTo(tower.x, tower.y)
        .lineTo(tower.x + Math.cos(sweepAng) * sweepR, tower.y + Math.sin(sweepAng) * sweepR)
        .stroke({ color: palette.sweep, width: 1.4, alpha: palette.isLight ? 0.2 : 0.28 });
    }
    void vanishY;
  }

  private _renderStars(dt: number, animScale: number, palette: Palette, tier: number): void {
    const warp = 1 + tier * 0.65;
    for (const st of this.stars) {
      if (!this.reducedMotion) {
        st.ny += dt * (0.025 + st.depth * 0.09) * warp * animScale;
        if (st.ny > 1.04) {
          st.ny = -0.04;
          st.nx = Math.random();
        }
      }
      const sp = st.sprite;
      sp.x = st.nx * this.width;
      sp.y = st.ny * this.height;
      sp.tint = palette.star;
      const twinkle = 0.55 + 0.45 * Math.sin(this.time * 3.2 + st.phase);
      sp.alpha = (palette.isLight ? 0.24 : 0.35 + st.depth * 0.55) * twinkle;
      sp.blendMode = palette.isLight ? 'normal' : 'add';

      if (st.depth > 0.72) {
        sp.rotation = Math.PI / 2;
        sp.scale.set(st.baseScale * (0.8 + tier * 0.42), st.baseScale * 0.65);
      } else {
        sp.scale.set(st.baseScale);
      }
    }
  }

  private _renderDefenseAndBastion(snapshot: DefenseSnapshot, palette: Palette, tier: number): void {
    const { defenseY } = this._getPlayBounds();
    const tower = this._getTowerPos();
    const w = this.width;
    const sg = this.shieldGraphics;
    sg.clear();

    // Determine threat level
    let maxEnemyY = 0;
    let aimTarget: DefenseEnemySnapshot | null = null;
    for (const e of snapshot.enemies || []) {
      if (e.y > maxEnemyY) {
        maxEnemyY = e.y;
        aimTarget = e;
      }
      if (snapshot.mode === 'listen' && e.id === snapshot.lockedEnemyId) {
        aimTarget = e;
      }
    }

    if (aimTarget && snapshot.state === 'playing') {
      const tp = this._toStageCoords(aimTarget.x, aimTarget.y);
      const desired = Math.max(-1.05, Math.min(1.05, Math.atan2(tp.x - tower.x, tower.y - tp.y)));
      this.turretAim += (desired - this.turretAim) * 0.14;
    } else {
      this.turretAim *= 0.92;
    }

    const isDanger = snapshot.shields <= 1 || maxEnemyY > 0.78;
    const isWarn = !isDanger && maxEnemyY > 0.58;
    const lineColor = isDanger ? palette.defenseDanger : isWarn ? palette.defenseWarn : palette.defenseLine;
    const pulse = 0.65 + 0.35 * Math.sin(this.time * (isDanger ? 12 : 4));

    // Gently arched glowing energy shield barrier across the defense line
    const archLift = Math.min(16, w * 0.018);
    // Outer soft aura stroke
    sg.moveTo(0, defenseY + 4)
      .quadraticCurveTo(w * 0.5, defenseY - archLift, w, defenseY + 4)
      .stroke({ color: lineColor, width: 10, alpha: (palette.isLight ? 0.16 : 0.24) * pulse });
    // Core shield line
    sg.moveTo(0, defenseY + 4)
      .quadraticCurveTo(w * 0.5, defenseY - archLift, w, defenseY + 4)
      .stroke({ color: lineColor, width: 2.2, alpha: 0.9 });
    // Inner white highlight
    sg.moveTo(w * 0.12, defenseY + 1)
      .quadraticCurveTo(w * 0.5, defenseY - archLift + 0.5, w * 0.88, defenseY + 1)
      .stroke({ color: 0xffffff, width: 1, alpha: 0.5 * pulse });

    // Energy nodes sliding along the defense line
    if (!this.reducedMotion) {
      const nodeCount = 4;
      for (let i = 0; i < nodeCount; i++) {
        const u = ((this.time * 0.18 + i / nodeCount) % 1);
        const nx = u * w;
        const ny = (1 - u) * (1 - u) * (defenseY + 4) + 2 * (1 - u) * u * (defenseY - archLift) + u * u * (defenseY + 4);
        sg.circle(nx, ny, 2.5).fill({ color: 0xffffff, alpha: 0.75 });
      }
    }

    // --- Player Defense Starfighter / Bastion ---
    this.bastionContainer.x = tower.x;
    this.bastionContainer.y = tower.y;

    this.bastionGlow.tint = palette.tierAccent;
    this.bastionGlow.width = 96 + tier * 20;
    this.bastionGlow.height = 96 + tier * 20;
    this.bastionGlow.alpha = (palette.isLight ? 0.2 : 0.34 + tier * 0.06) * pulse;
    this.bastionGlow.blendMode = palette.isLight ? 'normal' : 'add';

    // Flickering twin ion thrusters
    const flicker = 0.78 + Math.random() * 0.44;
    this.bastionThrusterL.x = -9;
    this.bastionThrusterL.y = 16;
    this.bastionThrusterL.tint = palette.tierAccent2;
    this.bastionThrusterL.scale.set(0.32 * flicker, 0.22);
    this.bastionThrusterL.alpha = 0.85;
    this.bastionThrusterL.blendMode = palette.isLight ? 'normal' : 'add';

    this.bastionThrusterR.x = 9;
    this.bastionThrusterR.y = 16;
    this.bastionThrusterR.tint = palette.tierAccent2;
    this.bastionThrusterR.scale.set(0.32 * flicker, 0.22);
    this.bastionThrusterR.alpha = 0.85;
    this.bastionThrusterR.blendMode = palette.isLight ? 'normal' : 'add';

    const bg = this.bastionGraphics;
    bg.clear();
    bg.rotation = this.turretAim;
    bg.y = this.turretRecoil;

    // Tier 3+ flanking wingman drones
    if (tier >= 3) {
      const hover = Math.sin(this.time * 5) * 2.5;
      for (const side of [-1, 1]) {
        const wx = side * (36 + (tier === 4 ? 5 : 0));
        const wy = 4 + hover * side;
        bg.poly([wx, wy - 10, wx + side * 8, wy + 5, wx, wy + 2, wx - side * 5, wy + 5])
          .fill({ color: palette.tierAccent2, alpha: 0.9 })
          .stroke({ color: 0xffffff, width: 1, alpha: 0.7 });
      }
    }

    // Tier 2+ swept overdrive wings
    if (tier >= 2) {
      bg.poly([-24, 12, -11, -3, -8, 10])
        .fill({ color: palette.tierAccent2, alpha: 0.85 });
      bg.poly([24, 12, 11, -3, 8, 10])
        .fill({ color: palette.tierAccent2, alpha: 0.85 });
    }

    // Main starfighter chassis
    bg.poly([0, -24, 16, 9, 8, 13, 0, 8, -8, 13, -16, 9])
      .fill({ color: palette.isLight ? 0xffffff : 0x0f172a, alpha: 0.96 })
      .stroke({ color: palette.tierAccent, width: 2.2 });

    // Glowing cockpit & twin rail barrels
    bg.poly([0, -14, 5, 2, 0, 5, -5, 2]).fill({ color: palette.tierAccent, alpha: 0.95 });
    if (tier >= 1) {
      bg.rect(-6.5, -26, 2.5, 11).fill({ color: palette.tierAccent2 });
      bg.rect(4, -26, 2.5, 11).fill({ color: palette.tierAccent2 });
    } else {
      bg.rect(-1.8, -28, 3.6, 12).fill({ color: palette.tierAccent });
    }

    // Tier 4 Cosmic Apex rotating energy ring
    if (tier >= 4) {
      const r = 28;
      bg.arc(0, 0, r, this.time * 3, this.time * 3 + Math.PI * 0.7)
        .stroke({ color: palette.tierAccent, width: 2, alpha: 0.85 });
      bg.arc(0, 0, r, this.time * 3 + Math.PI, this.time * 3 + Math.PI * 1.7)
        .stroke({ color: palette.tierAccent2, width: 2, alpha: 0.85 });
    }

    // Muzzle flash sprite
    if (this.muzzleLife > 0) {
      const sin = Math.sin(this.turretAim);
      const cos = Math.cos(this.turretAim);
      this.muzzleFlash.visible = true;
      this.muzzleFlash.x = sin * 28;
      this.muzzleFlash.y = -cos * 28 + this.turretRecoil;
      this.muzzleFlash.tint = palette.tierAccent;
      const s = (this.muzzleLife / 0.14) * (0.65 + tier * 0.12);
      this.muzzleFlash.scale.set(s);
      this.muzzleFlash.alpha = this.muzzleLife / 0.14;
      this.muzzleFlash.blendMode = palette.isLight ? 'normal' : 'add';
    } else {
      this.muzzleFlash.visible = false;
    }
  }

  private _getOrCreateEnemyNode(enemy: DefenseEnemySnapshot): EnemyNode {
    const existing = this.enemyNodes.get(enemy.id);
    if (existing) return existing;

    const container = new Container();
    const glow = new Sprite(this.glowTex);
    glow.anchor.set(0.5);
    const thruster = new Sprite(this.sparkTex);
    thruster.anchor.set(0.5);
    thruster.rotation = Math.PI / 2;

    const hull = new Graphics();
    const reticle = new Graphics();
    const plate = new Graphics();

    const clearedText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 16,
        fontWeight: '700',
        fill: '#64748b',
      }),
    });
    clearedText.anchor.set(0, 0.5);

    const activeText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 20,
        fontWeight: '800',
        fill: '#f8fafc',
      }),
    });
    activeText.anchor.set(0, 0.5);

    const remText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 16,
        fontWeight: '700',
        fill: '#cbd5e1',
      }),
    });
    remText.anchor.set(0, 0.5);

    const hintText = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 12,
        fontWeight: '700',
        fill: '#38bdf8',
      }),
    });
    hintText.anchor.set(0.5, 0);

    container.addChild(glow, thruster, hull, reticle, plate, clearedText, activeText, remText, hintText);
    this.enemyLayer.addChild(container);

    const node: EnemyNode = {
      container,
      glow,
      thruster,
      hull,
      reticle,
      plate,
      clearedText,
      activeText,
      remText,
      hintText,
      lastKey: '',
      spawnAge: 0,
    };
    this.enemyNodes.set(enemy.id, node);
    return node;
  }

  private _renderEnemies(snapshot: DefenseSnapshot, palette: Palette, dt: number): void {
    const activeIds = new Set<number>();
    const prefixSet = new Set(snapshot.prefixMatchIds || []);
    const tower = this._getTowerPos();

    for (const enemy of snapshot.enemies || []) {
      activeIds.add(enemy.id);
      const node = this._getOrCreateEnemyNode(enemy);
      node.spawnAge = Math.min(1, node.spawnAge + dt * 5.2);

      const pos = this._toStageCoords(enemy.x, enemy.y);
      const wobble = Math.sin(this.time * 4 + enemy.id * 1.7) * (enemy.kind === 'scout' ? 3.5 : 1.5);
      node.container.x = pos.x + wobble;
      node.container.y = pos.y;

      // Warp-in scale pop
      const introScale = node.spawnAge < 1 ? 0.55 + 0.45 * Math.sin(node.spawnAge * Math.PI * 0.5) : 1;
      node.container.scale.set(introScale);

      const isBoss = enemy.kind === 'boss';
      const isCarrier = enemy.kind === 'carrier';
      const isScout = enemy.kind === 'scout';
      const strokeColor = isBoss
        ? palette.bossStroke
        : isCarrier
          ? palette.carrierStroke
          : isScout
            ? palette.scoutStroke
            : palette.standardStroke;
      const fillColor = isBoss
        ? palette.bossFill
        : isCarrier
          ? palette.carrierFill
          : isScout
            ? palette.scoutFill
            : palette.standardFill;

      const isLocked = snapshot.mode === 'listen' && enemy.id === snapshot.lockedEnemyId;
      const isPrefix = snapshot.mode === 'send' && Boolean(snapshot.buffer) && prefixSet.has(enemy.id);
      const isExact = isPrefix && enemy.activeMorse === snapshot.buffer;
      const isDanger = enemy.y > 0.72;

      // Ambient ship aura
      const auraSize = isBoss ? 128 : isCarrier ? 96 : isScout ? 68 : 74;
      node.glow.tint = isExact ? palette.reticleExact : isDanger ? palette.defenseDanger : strokeColor;
      node.glow.width = auraSize;
      node.glow.height = auraSize;
      node.glow.alpha = palette.isLight ? 0.16 : isExact || isLocked ? 0.42 : 0.25;
      node.glow.blendMode = palette.isLight ? 'normal' : 'add';

      // Engine exhaust plume behind (above) the descending ship
      const flicker = 0.75 + Math.random() * 0.5;
      node.thruster.tint = isBoss ? 0xfb7185 : isScout ? 0xfbbf24 : strokeColor;
      node.thruster.x = 0;
      node.thruster.y = isBoss ? -34 : isCarrier ? -26 : -22;
      node.thruster.scale.set((isBoss ? 0.55 : isScout ? 0.46 : 0.34) * flicker, isBoss ? 0.45 : 0.24);
      node.thruster.alpha = 0.85;
      node.thruster.blendMode = palette.isLight ? 'normal' : 'add';

      // Draw distinct spacecraft hull
      const h = node.hull;
      h.clear();
      if (isBoss) {
        // Boss CW Cruiser: heavy multi-wing dreadnought + rotating core ring
        h.poly([0, 30, 18, 16, 48, 8, 54, -10, 34, -22, 16, -26, -16, -26, -34, -22, -54, -10, -48, 8, -18, 16])
          .fill({ color: fillColor, alpha: 0.96 })
          .stroke({ color: strokeColor, width: 2.6 });
        // Side turret pods
        h.rect(-46, -6, 10, 16).fill({ color: strokeColor, alpha: 0.45 });
        h.rect(36, -6, 10, 16).fill({ color: strokeColor, alpha: 0.45 });
        // Armor bar at bottom of Boss
        const total = Math.max(1, enemy.payload.length);
        const remRatio = Math.max(0, (total - enemy.progress) / total);
        h.roundRect(-34, 24, 68, 5, 2.5).fill({ color: 0x1e293b, alpha: 0.9 });
        h.roundRect(-34, 24, 68 * remRatio, 5, 2.5).fill({ color: strokeColor });
      } else if (isCarrier) {
        // HAM Carrier: armored twin-hull frigate with progress pips
        h.poly([0, 24, 34, 10, 40, -8, 24, -20, -24, -20, -40, -8, -34, 10])
          .fill({ color: fillColor, alpha: 0.95 })
          .stroke({ color: strokeColor, width: 2.2 });
        const total = Math.max(1, enemy.payload.length);
        const pipGap = 10;
        const startX = -((total - 1) * pipGap) / 2;
        for (let i = 0; i < total; i++) {
          h.circle(startX + i * pipGap, 18, 2.6).fill({
            color: i < enemy.progress ? 0x475569 : strokeColor,
            alpha: i < enemy.progress ? 0.5 : 1,
          });
        }
      } else if (isScout) {
        // Scout Interceptor: sharp swept-wing chevron
        h.poly([0, 23, 24, -12, 8, -6, 0, -18, -8, -6, -24, -12])
          .fill({ color: fillColor, alpha: 0.95 })
          .stroke({ color: strokeColor, width: 2.1 });
      } else {
        // Standard Drone: sleek angular interceptor hex-dart
        h.poly([0, 22, 22, 4, 18, -15, 0, -20, -18, -15, -22, 4])
          .fill({ color: fillColor, alpha: 0.95 })
          .stroke({ color: strokeColor, width: 2 });
      }

      // Targeting reticle & danger pulse
      const ret = node.reticle;
      ret.clear();
      if (isExact || isPrefix || isLocked || isDanger) {
        const rx = isBoss ? 58 : isCarrier ? 46 : 30;
        const ry = isBoss ? 34 : isCarrier ? 28 : 26;
        const rc = isExact ? palette.reticleExact : isLocked ? palette.reticleLock : isDanger ? palette.defenseDanger : palette.tierAccent;
        const br = 9;
        const expand = isExact || isLocked ? Math.sin(this.time * 10) * 2.5 : 0;
        const bx = rx + expand;
        const by = ry + expand;
        // 4 tactical corner brackets
        ret
          .moveTo(-bx, -by + br).lineTo(-bx, -by).lineTo(-bx + br, -by)
          .moveTo(bx - br, -by).lineTo(bx, -by).lineTo(bx, -by + br)
          .moveTo(-bx, by - br).lineTo(-bx, by).lineTo(-bx + br, by)
          .moveTo(bx - br, by).lineTo(bx, by).lineTo(bx, by - br)
          .stroke({ color: rc, width: isExact || isLocked ? 2.4 : 1.6, alpha: 0.95 });

        // Sightline from bastion to exact-ready target
        if (isExact && snapshot.state === 'playing') {
          this.beamGraphics
            .moveTo(tower.x, tower.y - 20)
            .lineTo(node.container.x, node.container.y + ry)
            .stroke({ color: palette.reticleExact, width: 1.2, alpha: 0.35 });
        }
      }

      // Update label text only when state/theme changes (avoids expensive text re-rasterization!)
      const isListen = snapshot.mode === 'listen';
      const showHint = !isListen && Boolean(snapshot.hintsEnabled) && Boolean(enemy.activeMorse);
      const textKey = `${isListen}|${enemy.payload}|${enemy.progress}|${showHint}|${enemy.activeMorse || ''}|${palette.enemyTextCss}|${palette.hintCss}|${isBoss ? 'b' : isCarrier ? 'c' : 's'}`;
      if (node.lastKey !== textKey) {
        node.lastKey = textKey;
        const cleared = isListen ? '' : enemy.payload.slice(0, enemy.progress);
        const active = isListen ? '?' : enemy.payload[enemy.progress] || '';
        const rem = isListen ? '' : enemy.payload.slice(enemy.progress + 1);

        node.clearedText.text = cleared;
        node.clearedText.style.fill = palette.enemyClearedCss;
        node.clearedText.style.fontSize = isBoss ? 18 : 15;

        node.activeText.text = active;
        node.activeText.style.fill = isBoss ? '#fef08a' : palette.enemyTextCss;
        node.activeText.style.fontSize = isBoss ? 22 : isCarrier ? 19 : 20;

        node.remText.text = rem;
        node.remText.style.fill = palette.enemyTextCss;
        node.remText.style.fontSize = isBoss ? 18 : 15;

        const wCleared = cleared ? node.clearedText.width : 0;
        const wActive = active ? node.activeText.width : 0;
        const wRem = rem ? node.remText.width : 0;
        const totalW = wCleared + wActive + wRem;
        const startX = -totalW / 2;

        node.clearedText.x = startX;
        node.clearedText.y = -1;
        node.activeText.x = startX + wCleared;
        node.activeText.y = -1;
        node.remText.x = startX + wCleared + wActive;
        node.remText.y = -1;

        // Crisp high-contrast readability badge behind characters
        const plateW = Math.max(26, totalW + 14);
        const plateH = isBoss ? 28 : 24;
        node.plate.clear();
        node.plate
          .roundRect(-plateW / 2, -plateH / 2 - 1, plateW, plateH, 6)
          .fill({ color: palette.isLight ? 0xffffff : 0x020617, alpha: palette.isLight ? 0.92 : 0.72 });

        if (showHint && enemy.activeMorse) {
          node.hintText.visible = true;
          node.hintText.text = enemy.activeMorse.replace(/\./g, '·').replace(/-/g, '—');
          node.hintText.style.fill = palette.hintCss;
          node.hintText.y = isBoss ? 30 : 21;
        } else {
          node.hintText.visible = false;
        }
      }
    }

    // Remove destroyed/breached enemy nodes cleanly
    for (const [id, node] of this.enemyNodes.entries()) {
      if (!activeIds.has(id)) {
        node.container.destroy({ children: true });
        this.enemyNodes.delete(id);
      }
    }
  }

  private _renderBeams(dt: number, palette: Palette): void {
    const g = this.beamGraphics;

    this.beams = this.beams.filter((b) => {
      b.life -= dt;
      if (b.life <= 0) return false;
      const alpha = Math.max(0, b.life / b.maxLife);

      if (b.style === 'lightning' && b.points && b.points.length > 1) {
        g.moveTo(b.points[0].x, b.points[0].y);
        for (let i = 1; i < b.points.length; i++) g.lineTo(b.points[i].x, b.points[i].y);
        g.stroke({ color: b.color, width: (7 + b.tier) * alpha, alpha: alpha * 0.5 });

        g.moveTo(b.points[0].x, b.points[0].y);
        for (let i = 1; i < b.points.length; i++) g.lineTo(b.points[i].x, b.points[i].y);
        g.stroke({ color: palette.beamCore, width: 2.2 * alpha, alpha });
        return true;
      }

      const outerW = (8 + b.tier * 2.2) * alpha;
      const coreW = (2.2 + b.tier * 0.5) * alpha;

      // Outer luminous glow rail
      g.moveTo(b.x1, b.y1).lineTo(b.x2, b.y2).stroke({ color: b.color, width: outerW * 1.6, alpha: alpha * 0.28 });
      g.moveTo(b.x1, b.y1).lineTo(b.x2, b.y2).stroke({ color: b.color, width: outerW, alpha: alpha * 0.85 });
      g.moveTo(b.x1, b.y1).lineTo(b.x2, b.y2).stroke({ color: palette.beamCore, width: coreW, alpha });

      // Tier 1+: flanking twin bolts
      if (b.tier >= 1) {
        const spread = b.tier >= 3 ? 32 : b.tier >= 2 ? 18 : 10;
        for (const offset of [-spread, spread]) {
          g.moveTo(b.x1 + offset, b.y1 + 8).lineTo(b.x2, b.y2).stroke({
            color: b.color2,
            width: (2.6 + b.tier * 0.4) * alpha,
            alpha: alpha * 0.8,
          });
        }
      }

      // Tier 4: braided plasma helix wave
      if (b.tier >= 4) {
        const dx = b.x2 - b.x1;
        const dy = b.y2 - b.y1;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const steps = 16;
        for (const sign of [-1, 1]) {
          for (let i = 0; i <= steps; i++) {
            const u = i / steps;
            const wave = Math.sin(u * Math.PI * 5 + this.time * 26) * 9 * sign * (1 - u * 0.35);
            const px = b.x1 + dx * u + nx * wave;
            const py = b.y1 + dy * u + ny * wave;
            if (i === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
          }
          g.stroke({ color: sign > 0 ? b.color2 : b.color, width: 2.4 * alpha, alpha: alpha * 0.9 });
        }
      }

      return true;
    });
  }

  private _renderFx(dt: number, palette: Palette): void {
    const g = this.fxGraphics;
    g.clear();

    // Update GPU sparks
    this.sparks = this.sparks.filter((s) => {
      s.life -= dt;
      if (s.life <= 0) {
        s.sprite.destroy();
        return false;
      }
      if (s.swirl && s.cx !== undefined && s.cy !== undefined) {
        const dx = s.x - s.cx;
        const dy = s.y - s.cy;
        const ang = s.swirl * dt;
        const c = Math.cos(ang);
        const sn = Math.sin(ang);
        s.x = s.cx + dx * c - dy * sn + s.vx * dt * 0.5;
        s.y = s.cy + dx * sn + dy * c + s.vy * dt * 0.5;
      } else {
        s.x += s.vx * dt;
        s.y += s.vy * dt;
      }
      s.vx *= Math.pow(s.drag, dt * 60);
      s.vy *= Math.pow(s.drag, dt * 60);

      const alpha = Math.max(0, s.life / s.maxLife);
      s.sprite.x = s.x;
      s.sprite.y = s.y;
      s.sprite.alpha = alpha;
      if (s.stretch) {
        s.sprite.rotation = Math.atan2(s.vy, s.vx);
        s.sprite.scale.set(s.scale * (0.45 + alpha * 0.75), s.scale * 0.55);
      } else {
        s.sprite.scale.set(s.scale * (1.2 - alpha * 0.35));
      }
      return true;
    });

    // Update shockwave rings
    this.rings = this.rings.filter((r) => {
      r.life -= dt;
      if (r.life <= 0) {
        r.sprite.destroy();
        return false;
      }
      const t = 1 - r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - t, 2.4);
      const rad = r.startR + (r.endR - r.startR) * eased;
      r.sprite.width = rad * 2;
      r.sprite.height = rad * 2;
      r.sprite.alpha = (1 - t) * r.alpha;
      return true;
    });

    // Update spinning polygonal shards
    this.shards = this.shards.filter((s) => {
      s.life -= dt;
      if (s.life <= 0) return false;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 0.96;
      s.vy *= 0.96;
      s.angle += s.vAngle * dt;
      const alpha = Math.max(0, s.life / s.maxLife);
      const pts: number[] = [];
      for (let i = 0; i < s.sides; i++) {
        const a = s.angle + (Math.PI * 2 * i) / s.sides;
        const rad = i % 2 === 0 ? s.size : s.size * 0.65;
        pts.push(s.x + Math.cos(a) * rad, s.y + Math.sin(a) * rad);
      }
      g.poly(pts).fill({ color: s.color, alpha }).stroke({ color: 0xffffff, width: 1, alpha: alpha * 0.8 });
      return true;
    });

    // Update secondary lightning arcs
    this.lightningArcs = this.lightningArcs.filter((a) => {
      a.life -= dt;
      if (a.life <= 0 || a.points.length < 2) return false;
      const alpha = Math.max(0, a.life / a.maxLife);
      g.moveTo(a.points[0].x, a.points[0].y);
      for (let i = 1; i < a.points.length; i++) g.lineTo(a.points[i].x, a.points[i].y);
      g.stroke({ color: a.color, width: 3.4 * alpha, alpha });
      g.moveTo(a.points[0].x, a.points[0].y);
      for (let i = 1; i < a.points.length; i++) g.lineTo(a.points[i].x, a.points[i].y);
      g.stroke({ color: palette.beamCore, width: 1.2 * alpha, alpha });
      return true;
    });

    // Update floating Morse glyphs
    this.glyphs = this.glyphs.filter((gl) => {
      gl.life -= dt;
      if (gl.life <= 0) {
        gl.text.destroy();
        return false;
      }
      gl.x += gl.vx * dt;
      gl.y += gl.vy * dt;
      gl.vx *= 0.95;
      gl.vy *= 0.95;
      gl.text.x = gl.x;
      gl.text.y = gl.y;
      gl.text.rotation += gl.vAngle * dt;
      gl.text.alpha = Math.max(0, gl.life / gl.maxLife);
      return true;
    });
  }

  private _renderPopups(dt: number): void {
    this.popups = this.popups.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) {
        p.text.destroy();
        return false;
      }
      p.y += p.vy * dt;
      p.vy *= 0.94;
      const alpha = Math.max(0, p.life / p.maxLife);
      const popScale = p.life > p.maxLife * 0.8 ? 1.25 : 1;
      p.text.x = p.x;
      p.text.y = p.y;
      p.text.scale.set(popScale);
      p.text.alpha = alpha;
      return true;
    });
  }

  private _renderScreenFx(palette: Palette): void {
    const g = this.screenFxGraphics;
    g.clear();
    const w = this.width;
    const h = this.height;
    const edge = Math.min(24, w * 0.05);

    if (this.breachFlash > 0.01) {
      const a = this.breachFlash * 0.55;
      g.rect(0, 0, w, edge).fill({ color: palette.defenseDanger, alpha: a });
      g.rect(0, h - edge, w, edge).fill({ color: palette.defenseDanger, alpha: a });
      g.rect(0, 0, edge, h).fill({ color: palette.defenseDanger, alpha: a });
      g.rect(w - edge, 0, edge, h).fill({ color: palette.defenseDanger, alpha: a });
      g.rect(0, 0, w, h).fill({ color: palette.defenseDanger, alpha: this.breachFlash * 0.14 });
    }

    if (this.misfireFlash > 0.01) {
      g.rect(0, 0, w, h).stroke({ color: 0xef4444, width: 6, alpha: this.misfireFlash * 0.65 });
    }

    if (this.tierPulse > 0.01) {
      g.rect(2, 2, w - 4, h - 4).stroke({ color: this.tierPulseColor, width: 8, alpha: this.tierPulse * 0.7 });
    }

    if (this.empFlash > 0.01) {
      g.rect(0, 0, w, h).fill({ color: palette.empColor, alpha: this.empFlash * 0.22 });
    }
  }

  private _renderBanner(dt: number, palette: Palette): void {
    if (!this.banner) {
      this.bannerContainer.visible = false;
      return;
    }
    this.banner.life -= dt;
    if (this.banner.life <= 0) {
      this.banner = null;
      this.bannerContainer.visible = false;
      return;
    }

    const t = this.banner.life / this.banner.maxLife;
    const alpha = t < 0.2 ? t / 0.2 : t > 0.85 ? (1 - t) / 0.15 : 1;
    const bw = Math.min(this.width - 32, 280);
    const bh = this.banner.subtitle ? 58 : 40;
    const bx = this.width / 2;
    const by = this.topInset + 34;

    const accent =
      this.banner.kind === 'boss'
        ? palette.bossStroke
        : this.banner.kind === 'emp'
          ? palette.empColor
          : palette.tierAccent;

    this.bannerContainer.visible = true;
    this.bannerContainer.x = bx;
    this.bannerContainer.y = by;
    this.bannerContainer.alpha = Math.max(0, Math.min(1, alpha));

    const bg = this.bannerBg;
    bg.clear();
    bg.roundRect(-bw / 2, -bh / 2, bw, bh, 10)
      .fill({ color: palette.bannerBg, alpha: 0.9 })
      .stroke({ color: accent, width: this.banner.kind === 'boss' ? 2.4 : 1.8 });

    this.bannerTitleText.text = this.banner.title;
    this.bannerTitleText.style.fill = hexToCss(accent);
    this.bannerTitleText.y = this.banner.subtitle ? -9 : 0;

    if (this.banner.subtitle) {
      this.bannerSubText.visible = true;
      this.bannerSubText.text = this.banner.subtitle;
      this.bannerSubText.style.fill = palette.bannerTextCss;
      this.bannerSubText.y = 12;
    } else {
      this.bannerSubText.visible = false;
    }
  }
}
