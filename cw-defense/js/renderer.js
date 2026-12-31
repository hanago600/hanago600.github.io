// Theme-aware HiDPI Canvas 2D renderer with 5-tier Combo Visual Evolution & 6 Randomized Hit FX
class CWDefenseRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.width = 640;
        this.height = 420;
        this.dpr = 1;

        this.radarAngle = 0;
        this.time = 0;
        this.shakeTime = 0;
        this.shakeMagnitude = 0;
        this.misfireFlash = 0;
        this.turretAim = 0;
        this.comboPop = 0;
        this.renderedTier = 0;

        this.beams = [];
        this.particles = [];
        this.shards = [];
        this.glyphParticles = [];
        this.flares = [];
        this.lightningArcs = [];
        this.popups = [];
        this.shockwaves = [];
        this.banner = null;

        this.lastEffectType = null;
        this.effectHistory = [];

        this.stars = this._createStars(48);
        this.reducedMotion = typeof window !== 'undefined' && window.matchMedia
            ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
            : false;
    }

    static get HIT_EFFECT_TYPES() {
        return ['supernova', 'lightning', 'shatter', 'morse_burst', 'cross_flare', 'vortex'];
    }

    _createStars(count) {
        const list = [];
        for (let i = 0; i < count; i++) {
            list.push({
                x: Math.random(),
                y: Math.random() * 0.88,
                r: 0.7 + Math.random() * 1.5,
                phase: Math.random() * Math.PI * 2,
                speed: 0.04 + Math.random() * 0.14
            });
        }
        return list;
    }

    resize() {
        if (!this.canvas) return;
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        this.width = Math.round(rect.width);
        this.height = Math.round(rect.height);
        this.dpr = Math.min(window.devicePixelRatio || 1, 2);

        const targetW = Math.round(this.width * this.dpr);
        const targetH = Math.round(this.height * this.dpr);
        if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
            this.canvas.width = targetW;
            this.canvas.height = targetH;
        }
    }

    _getPalette(tier = 0) {
        const isLight = typeof document !== 'undefined' && document.body.classList.contains('light-theme');
        const styleId = (typeof document !== 'undefined' && (document.documentElement.dataset.style || document.body.dataset.style)) || 'instrument';
        const t = Math.max(0, Math.min(4, tier || 0));
        const apexHue = Math.round((this.time * 75) % 360);
        const apexHue2 = (apexHue + 70) % 360;

        if (isLight) {
            const baseByStyle = {
                instrument: { bgTop: '#f5f2ec', bgBottom: '#e8e3d8', grid: 'rgba(194, 65, 12, 0.11)', sweep: 'rgba(194, 65, 12, 0.14)', accent: '#c2410c', accent2: '#047857', aura: 'rgba(194, 65, 12, 0.16)' },
                avionics:   { bgTop: '#eef6ff', bgBottom: '#ddeafd', grid: 'rgba(2, 132, 199, 0.12)', sweep: 'rgba(2, 132, 199, 0.14)', accent: '#0284c7', accent2: '#0891b2', aura: 'rgba(2, 132, 199, 0.14)' },
                editorial:  { bgTop: '#faf7f2', bgBottom: '#efe8db', grid: 'rgba(180, 83, 9, 0.11)',  sweep: 'rgba(180, 83, 9, 0.14)',  accent: '#b45309', accent2: '#0f766e', aura: 'rgba(180, 83, 9, 0.15)' },
                phosphor:   { bgTop: '#eef4f0', bgBottom: '#dce7e0', grid: 'rgba(13, 148, 136, 0.12)', sweep: 'rgba(13, 148, 136, 0.15)', accent: '#0d9488', accent2: '#d97706', aura: 'rgba(13, 148, 136, 0.16)' }
            };
            const tierThemes = [
                baseByStyle[styleId] || baseByStyle.instrument,
                { bgTop: '#ecfdf5', bgBottom: '#d1fae5', grid: 'rgba(5, 150, 105, 0.14)', sweep: 'rgba(16, 185, 129, 0.16)', accent: '#059669', accent2: '#0891b2', aura: 'rgba(16, 185, 129, 0.18)' },
                { bgTop: '#ecfeff', bgBottom: '#cffafe', grid: 'rgba(8, 145, 178, 0.15)', sweep: 'rgba(6, 182, 212, 0.18)', accent: '#0891b2', accent2: '#0284c7', aura: 'rgba(8, 145, 178, 0.2)' },
                { bgTop: '#fffbeb', bgBottom: '#ffedd5', grid: 'rgba(217, 119, 6, 0.16)', sweep: 'rgba(245, 158, 11, 0.18)', accent: '#d97706', accent2: '#ea580c', aura: 'rgba(245, 158, 11, 0.22)' },
                { bgTop: '#f0fdfa', bgBottom: '#ecfeff', grid: `hsla(${apexHue}, 75%, 42%, 0.18)`, sweep: `hsla(${apexHue}, 82%, 48%, 0.18)`, accent: `hsl(${apexHue}, 80%, 42%)`, accent2: `hsl(${apexHue2}, 82%, 44%)`, aura: `hsla(${apexHue}, 85%, 52%, 0.22)` }
            ];
            const tt = tierThemes[t];
            return {
                isLight: true,
                tier: t,
                bgTop: tt.bgTop,
                bgBottom: tt.bgBottom,
                grid: tt.grid,
                sweep: tt.sweep,
                tierAccent: tt.accent,
                tierAccent2: tt.accent2,
                tierAura: tt.aura,
                star: tt.accent,
                defenseLine: tt.accent,
                defenseWarn: '#d97706',
                defenseDanger: '#dc2626',
                towerFill: tt.accent,
                towerAccent: tt.accent2,
                towerGlow: tt.aura,
                standardFill: '#ffffff',
                standardStroke: tt.accent,
                scoutFill: '#fffbeb',
                scoutStroke: '#d97706',
                carrierFill: '#ecfeff',
                carrierStroke: '#0891b2',
                bossFill: '#fef2f2',
                bossStroke: '#dc2626',
                enemyText: '#0f172a',
                enemyTextCleared: '#94a3b8',
                hintText: tt.accent,
                reticle: '#059669',
                lockReticle: tt.accent,
                beam: tt.accent,
                beam2: tt.accent2,
                beamCore: '#ffffff',
                empColor: '#0891b2',
                fxSupernova: '#ea580c',
                fxLightning: '#0284c7',
                fxShatter: '#0891b2',
                fxMorse: '#059669',
                fxFlare: '#d97706',
                fxVortex: '#0d9488',
                bannerBg: 'rgba(255, 255, 255, 0.92)',
                bannerText: '#0f172a',
                bannerAccent: tt.accent,
                comboBg: 'rgba(255, 255, 255, 0.86)'
            };
        }

        const darkBaseByStyle = {
            instrument: { bgTop: '#0a0d12', bgBottom: '#131822', grid: 'rgba(245, 158, 11, 0.12)', sweep: 'rgba(245, 158, 11, 0.14)', accent: '#f59e0b', accent2: '#10b981', aura: 'rgba(245, 158, 11, 0.25)' },
            avionics:   { bgTop: '#060a14', bgBottom: '#0c1528', grid: 'rgba(34, 211, 238, 0.12)', sweep: 'rgba(34, 211, 238, 0.14)', accent: '#22d3ee', accent2: '#38bdf8', aura: 'rgba(34, 211, 238, 0.25)' },
            editorial:  { bgTop: '#11100e', bgBottom: '#1a1815', grid: 'rgba(224, 145, 36, 0.12)', sweep: 'rgba(224, 145, 36, 0.14)', accent: '#e09124', accent2: '#2dd4bf', aura: 'rgba(224, 145, 36, 0.25)' },
            phosphor:   { bgTop: '#080d0b', bgBottom: '#0f1916', grid: 'rgba(45, 212, 191, 0.13)', sweep: 'rgba(45, 212, 191, 0.15)', accent: '#2dd4bf', accent2: '#fbbf24', aura: 'rgba(45, 212, 191, 0.28)' }
        };

        const tierThemes = [
            darkBaseByStyle[styleId] || darkBaseByStyle.instrument,
            { bgTop: '#05151a', bgBottom: '#0b262d', grid: 'rgba(52, 211, 153, 0.14)', sweep: 'rgba(16, 185, 129, 0.16)', accent: '#34d399', accent2: '#22d3ee', aura: 'rgba(16, 185, 129, 0.3)' },
            { bgTop: '#061522', bgBottom: '#0d2840', grid: 'rgba(34, 211, 238, 0.16)', sweep: 'rgba(34, 211, 238, 0.18)', accent: '#22d3ee', accent2: '#38bdf8', aura: 'rgba(34, 211, 238, 0.34)' },
            { bgTop: '#1a1008', bgBottom: '#2b1a0c', grid: 'rgba(251, 191, 36, 0.18)', sweep: 'rgba(245, 158, 11, 0.2)', accent: '#fbbf24', accent2: '#fb923c', aura: 'rgba(251, 191, 36, 0.38)' },
            { bgTop: '#07151a', bgBottom: '#102630', grid: `hsla(${apexHue}, 85%, 64%, 0.2)`, sweep: `hsla(${apexHue}, 90%, 62%, 0.2)`, accent: `hsl(${apexHue}, 90%, 66%)`, accent2: `hsl(${apexHue2}, 90%, 66%)`, aura: `hsla(${apexHue}, 90%, 60%, 0.42)` }
        ];
        const tt = tierThemes[t];

        return {
            isLight: false,
            tier: t,
            bgTop: tt.bgTop,
            bgBottom: tt.bgBottom,
            grid: tt.grid,
            sweep: tt.sweep,
            tierAccent: tt.accent,
            tierAccent2: tt.accent2,
            tierAura: tt.aura,
            star: t >= 3 ? tt.accent : 'rgba(226, 232, 240, 0.55)',
            defenseLine: tt.accent,
            defenseWarn: '#f59e0b',
            defenseDanger: '#ef4444',
            towerFill: tt.accent,
            towerAccent: tt.accent2,
            towerGlow: tt.aura,
            standardFill: 'rgba(15, 20, 30, 0.92)',
            standardStroke: tt.accent,
            scoutFill: 'rgba(30, 22, 10, 0.92)',
            scoutStroke: '#f59e0b',
            carrierFill: 'rgba(10, 28, 38, 0.92)',
            carrierStroke: '#22d3ee',
            bossFill: 'rgba(42, 12, 16, 0.95)',
            bossStroke: '#ef4444',
            enemyText: '#f8fafc',
            enemyTextCleared: '#64748b',
            hintText: tt.accent2,
            reticle: '#10b981',
            lockReticle: tt.accent,
            beam: tt.accent,
            beam2: tt.accent2,
            beamCore: '#ffffff',
            empColor: '#22d3ee',
            fxSupernova: '#fb923c',
            fxLightning: '#38bdf8',
            fxShatter: '#22d3ee',
            fxMorse: '#34d399',
            fxFlare: '#fbbf24',
            fxVortex: '#2dd4bf',
            bannerBg: 'rgba(12, 16, 24, 0.9)',
            bannerText: '#f8fafc',
            bannerAccent: tt.accent,
            comboBg: 'rgba(10, 14, 22, 0.82)'
        };
    }

    _toCanvasCoords(nx, ny) {
        const defenseY = this.height * 0.88;
        const topPad = 28;
        return {
            x: nx * this.width,
            y: topPad + ny * (defenseY - topPad)
        };
    }

    _getTowerPos() {
        return {
            x: this.width * 0.5,
            y: this.height * 0.935
        };
    }

    _getEnemyColor(enemy, palette) {
        if (enemy.kind === 'boss') return palette.bossStroke;
        if (enemy.kind === 'carrier') return palette.carrierStroke;
        if (enemy.kind === 'scout') return palette.scoutStroke;
        return palette.standardStroke;
    }

    _pickHitEffectType(forcedType, excludeType = null) {
        const types = CWDefenseRenderer.HIT_EFFECT_TYPES;
        if (forcedType && types.includes(forcedType)) {
            this.lastEffectType = forcedType;
            return forcedType;
        }
        const candidates = types.filter(t => t !== this.lastEffectType && t !== excludeType);
        const picked = candidates[Math.floor(Math.random() * candidates.length)] || types[0];
        this.lastEffectType = picked;
        return picked;
    }

    _buildLightningPoints(x1, y1, x2, y2, segments, jitter) {
        const pts = [{ x: x1, y: y1 }];
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        for (let i = 1; i < segments; i++) {
            const t = i / segments;
            const offset = (Math.random() - 0.5) * 2 * jitter;
            pts.push({
                x: x1 + dx * t + nx * offset,
                y: y1 + dy * t + ny * offset
            });
        }
        pts.push({ x: x2, y: y2 });
        return pts;
    }

    addBeam(enemy, options = {}) {
        const tier = Math.max(0, Math.min(4, options.comboTier || 0));
        const target = this._toCanvasCoords(enemy.x, enemy.y);
        const tower = this._getTowerPos();
        const palette = this._getPalette(tier);
        const color = tier >= 2 ? palette.beam : (options.color || palette.beam);
        const color2 = palette.beam2 || color;
        const isLightning = options.style === 'lightning';

        // Aim player ship smoothly toward target
        const dx = target.x - tower.x;
        const dy = target.y - tower.y;
        this.turretAim = Math.max(-0.55, Math.min(0.55, Math.atan2(dx, -dy) * 0.55));

        const dur = isLightning ? 0.28 : (0.22 + tier * 0.025);
        this.beams.push({
            x1: tower.x,
            y1: tower.y - 18,
            x2: target.x,
            y2: target.y,
            color,
            color2,
            tier,
            style: isLightning ? 'lightning' : 'laser',
            points: isLightning ? this._buildLightningPoints(tower.x, tower.y - 18, target.x, target.y, 7 + tier, 14 + tier * 2) : null,
            points2: (isLightning && tier >= 2) ? this._buildLightningPoints(tower.x, tower.y - 18, target.x, target.y, 8, 18) : null,
            life: dur,
            maxLife: dur
        });

        // Muzzle flash ring at ship nose
        this.shockwaves.push({
            x: tower.x,
            y: tower.y - 20,
            r: 3,
            maxR: 20 + tier * 7,
            color,
            life: 0.18 + tier * 0.02,
            maxLife: 0.18 + tier * 0.02,
            lineWidth: 2 + tier * 0.35,
            dashed: tier >= 3,
            rotation: 0
        });
    }

    addTierUpBurst(tier) {
        const t = Math.max(1, Math.min(4, tier || 1));
        const tower = this._getTowerPos();
        const palette = this._getPalette(t);

        this.shockwaves.push({
            x: tower.x,
            y: tower.y - 10,
            r: 12,
            maxR: Math.max(this.width * 0.45, 160) + t * 35,
            color: palette.tierAccent,
            life: 0.55,
            maxLife: 0.55,
            lineWidth: 3.5,
            dashed: t >= 3,
            rotation: 0,
            vRotation: 3.2
        });

        const count = this.reducedMotion ? 6 : (12 + t * 5);
        for (let i = 0; i < count; i++) {
            const angle = Math.PI + (Math.PI * i) / Math.max(1, count - 1) + (Math.random() - 0.5) * 0.18;
            const speed = 90 + Math.random() * (95 + t * 22);
            this.particles.push({
                x: tower.x,
                y: tower.y - 12,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                r: 2.5 + Math.random() * 2,
                color: i % 2 === 0 ? palette.tierAccent : palette.tierAccent2,
                drag: 0.95,
                spin: 0,
                streak: true,
                life: 0.55,
                maxLife: 0.55
            });
        }
        this.triggerShake(0.18, 3 + t);
    }

    // Trigger randomized visual hit effects scaled by comboTier (0-4)
    addHitEffect(enemy, { destroyed = true, char = '', effectType = null, includeBeam = true, comboTier = 0 } = {}) {
        const tier = Math.max(0, Math.min(4, comboTier || 0));
        this.comboPop = 1.0;

        const type = this._pickHitEffectType(effectType);
        this.effectHistory.push(type);
        if (this.effectHistory.length > 40) {
            this.effectHistory.shift();
        }

        const pos = this._toCanvasCoords(enemy.x, enemy.y);
        const palette = this._getPalette(tier);
        const isBoss = enemy.kind === 'boss';
        const tierBoost = 1 + tier * 0.15;
        const scale = (isBoss ? 1.45 : (destroyed ? 1.0 : 0.72)) * tierBoost;
        const baseColor = tier >= 3 ? palette.tierAccent : this._getEnemyColor(enemy, palette);
        const hitChar = char || enemy.activeChar || enemy.payload[Math.max(0, enemy.progress - 1)] || '';

        const accent = this._resolveEffectAccent(type, palette, baseColor, tier);

        if (includeBeam) {
            this.addBeam(enemy, {
                color: accent,
                comboTier: tier,
                style: type === 'lightning' ? 'lightning' : 'laser'
            });
        }

        this._dispatchEffectByType(type, pos, accent, baseColor, hitChar, scale, destroyed);

        // Tier 2+ subtle arcade impact punch; Tier 4 layers a second complementary effect!
        if (destroyed && tier >= 2) {
            this.triggerShake(0.1 + tier * 0.025, 2 + tier * 0.9);
        }
        if (destroyed && tier >= 4 && !effectType) {
            const bonusTypes = ['cross_flare', 'supernova', 'vortex', 'morse_burst'].filter(t => t !== type);
            const bonus = bonusTypes[Math.floor(Math.random() * bonusTypes.length)];
            const bonusAccent = palette.tierAccent2;
            this._dispatchEffectByType(bonus, pos, bonusAccent, palette.tierAccent, hitChar, scale * 0.72, false);
        }

        return type;
    }

    _resolveEffectAccent(type, palette, baseColor, tier) {
        if (tier >= 4) return palette.tierAccent;
        if (type === 'supernova') return palette.fxSupernova;
        if (type === 'lightning') return palette.fxLightning;
        if (type === 'shatter') return palette.fxShatter;
        if (type === 'morse_burst') return palette.fxMorse;
        if (type === 'cross_flare') return palette.fxFlare;
        if (type === 'vortex') return palette.fxVortex;
        return baseColor;
    }

    _dispatchEffectByType(type, pos, accent, baseColor, hitChar, scale, destroyed) {
        if (type === 'supernova') {
            this._spawnSupernovaFX(pos, accent, baseColor, hitChar, scale, destroyed);
        } else if (type === 'lightning') {
            this._spawnLightningFX(pos, accent, scale, destroyed);
        } else if (type === 'shatter') {
            this._spawnShatterFX(pos, accent, baseColor, scale, destroyed);
        } else if (type === 'morse_burst') {
            this._spawnMorseBurstFX(pos, accent, baseColor, hitChar, scale, destroyed);
        } else if (type === 'cross_flare') {
            this._spawnCrossFlareFX(pos, accent, scale, destroyed);
        } else if (type === 'vortex') {
            this._spawnVortexFX(pos, accent, baseColor, scale, destroyed);
        }
    }

    _spawnSupernovaFX(pos, accent, baseColor, hitChar, scale, destroyed) {
        this.flares.push({
            kind: 'halo',
            x: pos.x,
            y: pos.y,
            radius: 30 * scale,
            color: accent,
            char: hitChar,
            angle: 0,
            life: 0.36,
            maxLife: 0.36
        });

        this.shockwaves.push({
            x: pos.x,
            y: pos.y,
            r: 6,
            maxR: 54 * scale,
            color: accent,
            life: 0.38,
            maxLife: 0.38,
            lineWidth: 2.8,
            dashed: false,
            rotation: 0
        });
        if (destroyed) {
            this.shockwaves.push({
                x: pos.x,
                y: pos.y,
                r: 2,
                maxR: 34 * scale,
                color: baseColor,
                life: 0.28,
                maxLife: 0.28,
                lineWidth: 2,
                dashed: false,
                rotation: 0
            });
        }

        const count = this.reducedMotion ? 6 : Math.min(34, Math.round(20 * scale));
        for (let i = 0; i < count; i++) {
            const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.28;
            const speed = (65 + Math.random() * 115) * scale;
            this.particles.push({
                x: pos.x,
                y: pos.y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                r: (2.2 + Math.random() * 2.8) * Math.min(1.35, scale),
                color: i % 2 === 0 ? accent : baseColor,
                drag: 0.94,
                spin: 0,
                streak: false,
                life: 0.48,
                maxLife: 0.48
            });
        }
    }

    _spawnLightningFX(pos, accent, scale, destroyed) {
        const branches = this.reducedMotion ? 2 : Math.min(8, Math.round((destroyed ? 5 : 3) * Math.min(1.4, scale)));
        for (let i = 0; i < branches; i++) {
            const angle = (Math.PI * 2 * i) / branches + (Math.random() - 0.5) * 0.6;
            const len = (36 + Math.random() * 34) * scale;
            const ex = pos.x + Math.cos(angle) * len;
            const ey = pos.y + Math.sin(angle) * len;
            this.lightningArcs.push({
                points: this._buildLightningPoints(pos.x, pos.y, ex, ey, 4, 9 * scale),
                color: accent,
                life: 0.3,
                maxLife: 0.3
            });
        }

        const sparks = this.reducedMotion ? 5 : Math.min(26, Math.round(14 * scale));
        for (let i = 0; i < sparks; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = (90 + Math.random() * 120) * scale;
            this.particles.push({
                x: pos.x,
                y: pos.y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                r: 2,
                color: i % 3 === 0 ? '#ffffff' : accent,
                drag: 0.91,
                spin: 0,
                streak: true,
                life: 0.34,
                maxLife: 0.34
            });
        }

        this.shockwaves.push({
            x: pos.x,
            y: pos.y,
            r: 4,
            maxR: 40 * scale,
            color: accent,
            life: 0.25,
            maxLife: 0.25,
            lineWidth: 2.2,
            dashed: true,
            rotation: Math.random() * Math.PI
        });
    }

    _spawnShatterFX(pos, accent, baseColor, scale, destroyed) {
        const count = this.reducedMotion ? 4 : Math.min(22, Math.round((destroyed ? 12 : 7) * scale));
        for (let i = 0; i < count; i++) {
            const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
            const speed = (65 + Math.random() * 115) * scale;
            this.shards.push({
                x: pos.x + (Math.random() - 0.5) * 10,
                y: pos.y + (Math.random() - 0.5) * 10,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 22,
                gravity: 165,
                size: (6 + Math.random() * 6) * Math.min(1.35, scale),
                sides: i % 2 === 0 ? 3 : 4,
                angle: Math.random() * Math.PI * 2,
                vAngle: (Math.random() - 0.5) * 12,
                color: i % 2 === 0 ? accent : baseColor,
                life: 0.58,
                maxLife: 0.58
            });
        }

        this.shockwaves.push({
            x: pos.x,
            y: pos.y,
            r: 6,
            maxR: 44 * scale,
            color: accent,
            life: 0.3,
            maxLife: 0.3,
            lineWidth: 2.2,
            dashed: false,
            rotation: 0
        });
    }

    _spawnMorseBurstFX(pos, accent, baseColor, hitChar, scale, destroyed) {
        const glyphs = ['•', '−', '•', '−'];
        if (hitChar) glyphs.push(hitChar, hitChar);
        const count = this.reducedMotion ? 4 : Math.min(18, Math.round((destroyed ? 10 : 6) * scale));

        for (let i = 0; i < count; i++) {
            const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
            const speed = (55 + Math.random() * 85) * scale;
            const glyph = glyphs[i % glyphs.length];
            this.glyphParticles.push({
                x: pos.x,
                y: pos.y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 12,
                text: glyph,
                size: glyph === hitChar ? 16 : 18,
                color: glyph === hitChar ? accent : baseColor,
                angle: (Math.random() - 0.5) * 0.6,
                vAngle: (Math.random() - 0.5) * 3.2,
                life: 0.62,
                maxLife: 0.62
            });
        }

        this.shockwaves.push({
            x: pos.x,
            y: pos.y,
            r: 5,
            maxR: 48 * scale,
            color: accent,
            life: 0.34,
            maxLife: 0.34,
            lineWidth: 2,
            dashed: true,
            rotation: 0
        });
    }

    _spawnCrossFlareFX(pos, accent, scale, destroyed) {
        this.flares.push({
            kind: 'cross',
            x: pos.x,
            y: pos.y,
            radius: (destroyed ? 54 : 38) * scale,
            color: accent,
            char: '',
            angle: Math.PI / 4 + (Math.random() - 0.5) * 0.4,
            life: 0.34,
            maxLife: 0.34
        });

        const count = this.reducedMotion ? 4 : Math.min(24, Math.round(14 * scale));
        for (let i = 0; i < count; i++) {
            const angle = (Math.PI * 2 * i) / count;
            const speed = (105 + Math.random() * 95) * scale;
            this.particles.push({
                x: pos.x,
                y: pos.y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                r: 2.2,
                color: i % 2 === 0 ? accent : '#ffffff',
                drag: 0.92,
                spin: 0,
                streak: true,
                life: 0.38,
                maxLife: 0.38
            });
        }
    }

    _spawnVortexFX(pos, accent, baseColor, scale, destroyed) {
        this.shockwaves.push({
            x: pos.x,
            y: pos.y,
            r: 8,
            maxR: 58 * scale,
            color: accent,
            life: 0.45,
            maxLife: 0.45,
            lineWidth: 2.6,
            dashed: true,
            rotation: Math.random() * Math.PI * 2,
            vRotation: 5.5
        });

        const count = this.reducedMotion ? 6 : Math.min(28, Math.round((destroyed ? 18 : 10) * scale));
        for (let i = 0; i < count; i++) {
            const angle = (Math.PI * 2 * i) / count;
            const speed = (68 + (i % 3) * 28) * scale;
            this.particles.push({
                x: pos.x,
                y: pos.y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                r: 2.4,
                color: i % 2 === 0 ? accent : baseColor,
                drag: 0.965,
                spin: 4.8,
                streak: true,
                life: 0.54,
                maxLife: 0.54
            });
        }
    }

    addExplosion(enemy, destroyed = true, comboTier = 0) {
        this.addHitEffect(enemy, { destroyed, includeBeam: false, comboTier });
    }

    addEMPShockwave() {
        const tower = this._getTowerPos();
        const palette = this._getPalette(this.renderedTier);
        this.shockwaves.push({
            x: tower.x,
            y: tower.y,
            r: 18,
            maxR: Math.hypot(this.width, this.height) * 1.05,
            color: palette.empColor,
            life: 0.65,
            maxLife: 0.65,
            lineWidth: 5,
            dashed: false,
            rotation: 0
        });
        this.triggerShake(0.25, 6);
    }

    addPopup(nx, ny, text, color) {
        const pos = this._toCanvasCoords(nx, ny);
        this.popups.push({
            x: pos.x,
            y: pos.y - 16,
            text,
            color,
            life: 0.85,
            maxLife: 0.85
        });
    }

    showBanner(title, subtitle = '') {
        this.banner = {
            title,
            subtitle,
            life: 1.5,
            maxLife: 1.5
        };
    }

    triggerShake(duration = 0.22, magnitude = 7) {
        if (this.reducedMotion) return;
        this.shakeTime = Math.max(this.shakeTime, duration);
        this.shakeMagnitude = Math.max(this.shakeMagnitude, magnitude);
    }

    triggerMisfireFlash() {
        this.misfireFlash = 0.22;
    }

    clearEffects() {
        this.beams = [];
        this.particles = [];
        this.shards = [];
        this.glyphParticles = [];
        this.flares = [];
        this.lightningArcs = [];
        this.popups = [];
        this.shockwaves = [];
        this.banner = null;
        this.shakeTime = 0;
        this.misfireFlash = 0;
        this.turretAim = 0;
        this.comboPop = 0;
    }

    getActiveEffectCount() {
        return (
            this.beams.length +
            this.particles.length +
            this.shards.length +
            this.glyphParticles.length +
            this.flares.length +
            this.lightningArcs.length +
            this.shockwaves.length
        );
    }

    findEnemyAtPoint(cssX, cssY, enemies) {
        if (!enemies || enemies.length === 0) return null;
        let closest = null;
        let bestDist = 44;
        for (const enemy of enemies) {
            const pos = this._toCanvasCoords(enemy.x, enemy.y);
            const dist = Math.hypot(cssX - pos.x, cssY - pos.y);
            if (dist < bestDist) {
                bestDist = dist;
                closest = enemy;
            }
        }
        return closest;
    }

    updateEffects(dt, tier = 0) {
        this.time += dt;
        this.renderedTier = tier;
        this.turretAim *= Math.pow(0.08, dt);
        if (this.comboPop > 0) {
            this.comboPop = Math.max(0, this.comboPop - dt * 4.5);
        }

        if (!this.reducedMotion) {
            const sweepSpeed = 0.65 + tier * 0.28;
            this.radarAngle = (this.radarAngle + dt * sweepSpeed) % (Math.PI * 2);

            // Drift stars downward faster at higher combo tiers for warp feel
            if (tier >= 1) {
                const warpMul = tier === 1 ? 0.45 : (tier === 2 ? 1.15 : (tier === 3 ? 2.1 : 3.2));
                for (const s of this.stars) {
                    s.y += s.speed * warpMul * dt;
                    if (s.y > 0.88) {
                        s.y = 0;
                        s.x = Math.random();
                    }
                }
            }
        }

        if (this.shakeTime > 0) {
            this.shakeTime = Math.max(0, this.shakeTime - dt);
        }
        if (this.misfireFlash > 0) {
            this.misfireFlash = Math.max(0, this.misfireFlash - dt);
        }

        this.beams = this.beams.filter(b => {
            b.life -= dt;
            return b.life > 0;
        });

        this.particles = this.particles.filter(p => {
            if (p.spin) {
                const cos = Math.cos(p.spin * dt);
                const sin = Math.sin(p.spin * dt);
                const nvx = p.vx * cos - p.vy * sin;
                const nvy = p.vx * sin + p.vy * cos;
                p.vx = nvx;
                p.vy = nvy;
            }
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            const drag = p.drag || 0.96;
            p.vx *= drag;
            p.vy *= drag;
            p.life -= dt;
            return p.life > 0;
        });

        this.shards = this.shards.filter(s => {
            s.vy += (s.gravity || 0) * dt;
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.angle += s.vAngle * dt;
            s.vx *= 0.97;
            s.life -= dt;
            return s.life > 0;
        });

        this.glyphParticles = this.glyphParticles.filter(g => {
            g.x += g.vx * dt;
            g.y += g.vy * dt;
            g.vx *= 0.95;
            g.vy *= 0.95;
            g.angle += g.vAngle * dt;
            g.life -= dt;
            return g.life > 0;
        });

        this.flares = this.flares.filter(f => {
            f.life -= dt;
            return f.life > 0;
        });

        this.lightningArcs = this.lightningArcs.filter(a => {
            a.life -= dt;
            return a.life > 0;
        });

        this.shockwaves = this.shockwaves.filter(s => {
            s.life -= dt;
            const progress = 1 - Math.max(0, s.life) / s.maxLife;
            s.r = progress * s.maxR;
            if (s.vRotation) {
                s.rotation = (s.rotation || 0) + s.vRotation * dt;
            }
            return s.life > 0;
        });

        this.popups = this.popups.filter(p => {
            p.y -= 36 * dt;
            p.life -= dt;
            return p.life > 0;
        });

        if (this.banner) {
            this.banner.life -= dt;
            if (this.banner.life <= 0) this.banner = null;
        }
    }

    render(snapshot, dt = 0.016) {
        if (!this.ctx) return;
        const tier = Math.max(0, Math.min(4, snapshot.comboTier || 0));
        this.updateEffects(dt, tier);

        const ctx = this.ctx;
        const w = this.width;
        const h = this.height;
        const palette = this._getPalette(tier);

        ctx.save();
        ctx.scale(this.dpr, this.dpr);

        if (this.shakeTime > 0) {
            const intensity = this.shakeMagnitude * (this.shakeTime / 0.25);
            ctx.translate((Math.random() - 0.5) * intensity, (Math.random() - 0.5) * intensity);
        }

        // 1. Evolving tier background & nebula aurora
        this._drawTierBackground(ctx, w, h, tier, palette);

        // 2. Stars/warp streaks & tactical radar arcs
        this._drawRadarBackground(ctx, w, h, tier, palette);

        // 3. Defense shield line & evolving player starfighter/tower
        this._drawDefenseBase(ctx, w, h, snapshot, tier, palette);

        // 4. Targeting sightlines
        const prefixSet = new Set(snapshot.prefixMatchIds || []);
        this._drawTargetingLines(ctx, snapshot, prefixSet, palette);

        // 5. Evolving weapon beams (lasers, twin plasma, hyper-rail, braided apex cannon, lightning)
        this._drawBeams(ctx, palette);

        // 6. Enemies
        for (const enemy of snapshot.enemies || []) {
            const isPrefixMatch = snapshot.mode === 'send' && prefixSet.has(enemy.id);
            const isLocked = snapshot.mode === 'listen' && snapshot.lockedEnemyId === enemy.id;
            this._drawEnemy(ctx, enemy, snapshot, isPrefixMatch, isLocked, palette);
        }

        // 7. Hit & Destroy FX layers
        this._drawShockwaves(ctx);
        this._drawFlares(ctx, palette);
        this._drawLightningArcs(ctx, palette);
        this._drawShards(ctx);
        this._drawParticles(ctx);
        this._drawGlyphParticles(ctx);

        // 8. Floating score popups, on-canvas combo counter & wave/tier banner
        this._drawPopups(ctx);
        this._drawComboOverlay(ctx, w, snapshot, palette);
        this._drawBanner(ctx, w, h, palette);

        // 9. Misfire subtle border flash
        if (this.misfireFlash > 0) {
            const alpha = (this.misfireFlash / 0.22) * 0.28;
            ctx.strokeStyle = `rgba(239, 68, 68, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 6;
            ctx.strokeRect(3, 3, w - 6, h - 6);
        }

        ctx.restore();
    }

    _drawTierBackground(ctx, w, h, tier, palette) {
        const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
        bgGrad.addColorStop(0, palette.bgTop);
        bgGrad.addColorStop(1, palette.bgBottom);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, w, h);

        if (tier >= 1) {
            // Soft ambient nebula clouds that intensify with tier
            const pulse = this.reducedMotion ? 1 : (0.85 + 0.15 * Math.sin(this.time * (1.2 + tier * 0.4)));
            const neb1 = ctx.createRadialGradient(w * 0.22, h * 0.28, 12, w * 0.22, h * 0.28, Math.max(w, h) * 0.46);
            neb1.addColorStop(0, palette.tierAura);
            neb1.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.save();
            ctx.globalAlpha = (0.35 + tier * 0.12) * pulse;
            ctx.fillStyle = neb1;
            ctx.fillRect(0, 0, w, h);

            if (tier >= 2) {
                const neb2 = ctx.createRadialGradient(w * 0.8, h * 0.36, 12, w * 0.8, h * 0.36, Math.max(w, h) * 0.44);
                neb2.addColorStop(0, palette.tierAccent2);
                neb2.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.globalAlpha = (palette.isLight ? 0.14 : 0.22) * pulse;
                ctx.fillStyle = neb2;
                ctx.fillRect(0, 0, w, h);
            }

            // Tier 4 Cosmic Apex: flowing prismatic aurora ribbons
            if (tier >= 4) {
                ctx.globalAlpha = palette.isLight ? 0.16 : 0.24;
                const ribbonY = h * 0.24;
                const grad = ctx.createLinearGradient(0, 0, w, 0);
                const h1 = Math.round((this.time * 75) % 360);
                grad.addColorStop(0, `hsl(${h1}, 95%, 60%)`);
                grad.addColorStop(0.5, `hsl(${(h1 + 95) % 360}, 95%, 60%)`);
                grad.addColorStop(1, `hsl(${(h1 + 190) % 360}, 95%, 60%)`);
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.moveTo(0, ribbonY);
                for (let x = 0; x <= w; x += Math.max(24, w / 16)) {
                    const wave = Math.sin(x * 0.012 + this.time * 2.2) * 24;
                    ctx.lineTo(x, ribbonY + wave);
                }
                ctx.lineTo(w, ribbonY + 62);
                for (let x = w; x >= 0; x -= Math.max(24, w / 16)) {
                    const wave = Math.sin(x * 0.012 + this.time * 2.2 + 1.1) * 20;
                    ctx.lineTo(x, ribbonY + 54 + wave);
                }
                ctx.closePath();
                ctx.fill();
            }
            ctx.restore();
        }
    }

    _drawRadarBackground(ctx, w, h, tier, palette) {
        const tower = this._getTowerPos();

        // Starfield -> warp starlines at Tier 2+
        ctx.save();
        for (const s of this.stars) {
            const sx = s.x * w;
            const sy = s.y * h;
            const twinkle = 0.5 + 0.5 * Math.sin(this.time * 2.2 + s.phase);
            ctx.globalAlpha = (palette.isLight ? 0.28 : 0.38) + twinkle * 0.5;
            if (tier >= 2 && !this.reducedMotion) {
                const streakLen = (tier === 2 ? 7 : (tier === 3 ? 15 : 24)) * (0.6 + s.speed * 4);
                ctx.strokeStyle = palette.star;
                ctx.lineWidth = Math.max(1, s.r * 0.9);
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(sx, sy);
                ctx.lineTo(sx, Math.max(0, sy - streakLen));
                ctx.stroke();
            } else {
                ctx.fillStyle = palette.star;
                ctx.beginPath();
                ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        ctx.restore();

        // Radar range arcs centered on ship/tower
        ctx.strokeStyle = palette.grid;
        ctx.lineWidth = tier >= 3 ? 1.25 : 1;
        const maxR = Math.hypot(w * 0.55, h);
        for (let i = 1; i <= 4; i++) {
            ctx.beginPath();
            ctx.arc(tower.x, tower.y, (maxR * i) / 4, Math.PI, Math.PI * 2);
            ctx.stroke();
        }

        // Radial spokes
        for (let deg = -60; deg <= 60; deg += 30) {
            const rad = (-90 + deg) * (Math.PI / 180);
            ctx.beginPath();
            ctx.moveTo(tower.x, tower.y);
            ctx.lineTo(tower.x + Math.cos(rad) * maxR, tower.y + Math.sin(rad) * maxR);
            ctx.stroke();
        }

        // Rotating radar sweep wedge (dual sweep at Tier 2+)
        if (!this.reducedMotion) {
            const drawSweep = (offset, color) => {
                const sweepAngle = Math.PI + ((this.radarAngle + offset) % Math.PI);
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(tower.x, tower.y);
                ctx.arc(tower.x, tower.y, maxR, sweepAngle - 0.18, sweepAngle);
                ctx.closePath();
                ctx.fillStyle = color;
                ctx.fill();
                ctx.restore();
            };
            drawSweep(0, palette.sweep);
            if (tier >= 2) {
                drawSweep(Math.PI * 0.5, palette.sweep);
            }
        }
    }

    _drawDefenseBase(ctx, w, h, snapshot, tier, palette) {
        const defenseY = h * 0.88;
        const tower = this._getTowerPos();

        const ratio = snapshot.maxShields > 0 ? snapshot.shields / snapshot.maxShields : 1;
        const lineColor = ratio <= 0.34
            ? palette.defenseDanger
            : (ratio <= 0.67 ? palette.defenseWarn : palette.defenseLine);

        // Shield perimeter line (glows stronger at high combo tiers)
        ctx.save();
        ctx.strokeStyle = lineColor;
        ctx.lineWidth = tier >= 3 ? 2.6 : 2;
        ctx.globalAlpha = tier >= 2 ? 0.85 : 0.72;
        ctx.setLineDash(tier >= 4 ? [12, 4] : [8, 6]);
        ctx.beginPath();
        ctx.moveTo(12, defenseY);
        ctx.lineTo(w - 12, defenseY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // Player Defense Craft (evolves across Tiers 0-4)
        ctx.save();
        ctx.translate(tower.x, tower.y - 6);

        // Ambient craft aura glow
        const auraR = 34 + tier * 10;
        const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, auraR);
        glow.addColorStop(0, palette.towerGlow);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, auraR, 0, Math.PI * 2);
        ctx.fill();

        // Tier 4 rotating prismatic energy halo ring behind ship
        if (tier >= 4) {
            ctx.save();
            ctx.rotate(this.time * 2.4);
            ctx.strokeStyle = palette.towerAccent;
            ctx.lineWidth = 2;
            ctx.setLineDash([8, 6]);
            ctx.globalAlpha = 0.85;
            ctx.beginPath();
            ctx.arc(0, -2, 26, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }

        // Tier 3+ flanking orbital wingmen pods
        if (tier >= 3) {
            const bob = this.reducedMotion ? 0 : Math.sin(this.time * 5) * 2.5;
            const wingSpread = tier >= 4 ? 38 : 32;
            [-1, 1].forEach(side => {
                ctx.save();
                ctx.translate(side * wingSpread, 2 + bob * side);
                ctx.fillStyle = palette.towerAccent;
                ctx.strokeStyle = palette.beamCore;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(0, -8);
                ctx.lineTo(side * 7, 5);
                ctx.lineTo(-side * 4, 3);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
                ctx.restore();
            });
        }

        // Rotate main ship slightly toward last fired target
        ctx.rotate(this.turretAim);

        // Thruster flame plume at Tier 2+
        if (tier >= 2) {
            const flameH = (10 + tier * 3.5) * (this.reducedMotion ? 1 : (0.82 + 0.36 * Math.sin(this.time * 26)));
            ctx.fillStyle = palette.towerAccent;
            ctx.globalAlpha = 0.85;
            ctx.beginPath();
            ctx.moveTo(-6, 8);
            ctx.lineTo(0, 8 + flameH);
            ctx.lineTo(6, 8);
            ctx.closePath();
            ctx.fill();
            ctx.globalAlpha = 1;
        }

        if (tier === 0) {
            // Tier 0: Classic Radio Defense Tower
            ctx.fillStyle = palette.towerFill;
            ctx.beginPath();
            ctx.moveTo(0, -16);
            ctx.lineTo(-13, 10);
            ctx.lineTo(13, 10);
            ctx.closePath();
            ctx.fill();

            ctx.beginPath();
            ctx.arc(0, -17, 3.5, 0, Math.PI * 2);
            ctx.fill();
        } else if (tier === 1) {
            // Tier 1 (Charged): Twin swept energy wings + core
            ctx.fillStyle = palette.towerFill;
            ctx.beginPath();
            ctx.moveTo(0, -19);
            ctx.lineTo(-19, 10);
            ctx.lineTo(-7, 6);
            ctx.lineTo(0, 10);
            ctx.lineTo(7, 6);
            ctx.lineTo(19, 10);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = palette.beamCore;
            ctx.beginPath();
            ctx.arc(0, -3, 3.5, 0, Math.PI * 2);
            ctx.fill();
        } else if (tier === 2) {
            // Tier 2 (Overdrive): Delta Interceptor Starfighter + nose energy arc
            ctx.strokeStyle = palette.towerAccent;
            ctx.lineWidth = 1.6;
            ctx.globalAlpha = 0.7;
            ctx.beginPath();
            ctx.arc(0, -4, 22, Math.PI * 1.15, Math.PI * 1.85);
            ctx.stroke();
            ctx.globalAlpha = 1;

            ctx.fillStyle = palette.towerFill;
            ctx.strokeStyle = palette.beamCore;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(0, -22);
            ctx.lineTo(-8, -4);
            ctx.lineTo(-24, 11);
            ctx.lineTo(-9, 7);
            ctx.lineTo(0, 11);
            ctx.lineTo(9, 7);
            ctx.lineTo(24, 11);
            ctx.lineTo(8, -4);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = palette.towerAccent;
            ctx.beginPath();
            ctx.moveTo(0, -14);
            ctx.lineTo(-4, 2);
            ctx.lineTo(4, 2);
            ctx.closePath();
            ctx.fill();
        } else {
            // Tier 3 (Nova) & Tier 4 (Cosmic Apex): Forward-swept Blade Starfighter / Phoenix Dreadnought
            ctx.fillStyle = palette.towerFill;
            ctx.strokeStyle = palette.beamCore;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(0, -25);
            ctx.lineTo(-7, -8);
            ctx.lineTo(-22, -11);
            ctx.lineTo(-27, 10);
            ctx.lineTo(-10, 5);
            ctx.lineTo(0, 12);
            ctx.lineTo(10, 5);
            ctx.lineTo(27, 10);
            ctx.lineTo(22, -11);
            ctx.lineTo(7, -8);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // Inner glowing cockpit diamond
            ctx.fillStyle = palette.towerAccent;
            ctx.beginPath();
            ctx.moveTo(0, -16);
            ctx.lineTo(-5, -2);
            ctx.lineTo(0, 5);
            ctx.lineTo(5, -2);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = palette.beamCore;
            ctx.beginPath();
            ctx.arc(0, -4, 3, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.restore();
    }

    _drawTargetingLines(ctx, snapshot, prefixSet, palette) {
        const tower = this._getTowerPos();
        for (const enemy of snapshot.enemies || []) {
            const isHighlighted = (snapshot.mode === 'send' && prefixSet.has(enemy.id)) ||
                (snapshot.mode === 'listen' && snapshot.lockedEnemyId === enemy.id);
            if (!isHighlighted) continue;
            const pos = this._toCanvasCoords(enemy.x, enemy.y);
            ctx.save();
            ctx.strokeStyle = snapshot.mode === 'send' ? palette.reticle : palette.lockReticle;
            ctx.globalAlpha = 0.32;
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 5]);
            ctx.beginPath();
            ctx.moveTo(tower.x, tower.y - 22);
            ctx.lineTo(pos.x, pos.y);
            ctx.stroke();
            ctx.restore();
        }
    }

    _drawEnemy(ctx, enemy, snapshot, isPrefixMatch, isLocked, palette) {
        const pos = this._toCanvasCoords(enemy.x, enemy.y);
        const isBoss = enemy.kind === 'boss';
        const isCarrier = enemy.kind === 'carrier';
        const isScout = enemy.kind === 'scout';

        let fill = palette.standardFill;
        let stroke = palette.standardStroke;
        if (isBoss) {
            fill = palette.bossFill;
            stroke = palette.bossStroke;
        } else if (isCarrier) {
            fill = palette.carrierFill;
            stroke = palette.carrierStroke;
        } else if (isScout) {
            fill = palette.scoutFill;
            stroke = palette.scoutStroke;
        }

        if (enemy.hitFlash > 0) {
            stroke = '#ffffff';
        }

        const charCount = snapshot.mode === 'listen' ? 1 : enemy.payload.length;
        const boxW = isBoss
            ? Math.max(94, charCount * 22 + 24)
            : (isCarrier ? Math.max(66, charCount * 20 + 20) : 44);
        const boxH = isBoss ? 44 : 36;

        ctx.save();
        ctx.translate(pos.x, pos.y);

        if (isLocked && snapshot.mode === 'listen') {
            const pulse = (this.time * 1.6) % 1;
            ctx.strokeStyle = palette.lockReticle;
            ctx.lineWidth = 2;
            ctx.globalAlpha = (1 - pulse) * 0.65;
            ctx.beginPath();
            ctx.arc(0, 0, 24 + pulse * 26, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 1;
        }

        if (isPrefixMatch || isLocked) {
            const rColor = isPrefixMatch ? palette.reticle : palette.lockReticle;
            const rw = boxW * 0.5 + 8;
            const rh = boxH * 0.5 + 8;
            const arm = 8;
            ctx.strokeStyle = rColor;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(-rw, -rh + arm); ctx.lineTo(-rw, -rh); ctx.lineTo(-rw + arm, -rh);
            ctx.moveTo(rw - arm, -rh); ctx.lineTo(rw, -rh); ctx.lineTo(rw, -rh + arm);
            ctx.moveTo(-rw, rh - arm); ctx.lineTo(-rw, rh); ctx.lineTo(-rw + arm, rh);
            ctx.moveTo(rw - arm, rh); ctx.lineTo(rw, rh); ctx.lineTo(rw, rh - arm);
            ctx.stroke();
        }

        ctx.fillStyle = fill;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = isBoss ? 2.6 : 2;
        ctx.beginPath();
        const hw = boxW / 2;
        const hh = boxH / 2;
        const cut = isScout ? 10 : 7;
        ctx.moveTo(-hw + cut, -hh);
        ctx.lineTo(hw - cut, -hh);
        ctx.lineTo(hw, -hh + cut);
        ctx.lineTo(hw, hh - cut);
        ctx.lineTo(hw - cut, hh);
        ctx.lineTo(-hw + cut, hh);
        ctx.lineTo(-hw, hh - cut);
        ctx.lineTo(-hw, -hh + cut);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        if (isBoss) {
            const remainRatio = Math.max(0, (enemy.payload.length - enemy.progress) / enemy.payload.length);
            ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
            ctx.fillRect(-hw + 8, -hh - 8, boxW - 16, 4);
            ctx.fillStyle = palette.bossStroke;
            ctx.fillRect(-hw + 8, -hh - 8, (boxW - 16) * remainRatio, 4);
        }

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (snapshot.mode === 'listen') {
            ctx.font = '700 18px "JetBrains Mono", monospace';
            ctx.fillStyle = isLocked ? palette.lockReticle : palette.enemyText;
            const remaining = enemy.payload.length - enemy.progress;
            ctx.fillText(remaining > 1 ? `?×${remaining}` : '?', 0, 1);
        } else if (enemy.payload.length === 1) {
            ctx.font = '700 19px "JetBrains Mono", monospace';
            ctx.fillStyle = isPrefixMatch ? palette.reticle : palette.enemyText;
            ctx.fillText(enemy.payload, 0, 1);
        } else {
            const spacing = 17;
            const startX = -((enemy.payload.length - 1) * spacing) / 2;
            ctx.font = isBoss ? '700 17px "JetBrains Mono", monospace' : '700 16px "JetBrains Mono", monospace';
            for (let i = 0; i < enemy.payload.length; i++) {
                const cx = startX + i * spacing;
                if (i < enemy.progress) {
                    ctx.fillStyle = palette.enemyTextCleared;
                } else if (i === enemy.progress) {
                    ctx.fillStyle = isPrefixMatch ? palette.reticle : stroke;
                } else {
                    ctx.fillStyle = palette.enemyText;
                }
                ctx.fillText(enemy.payload[i], cx, 1);
            }
        }

        if (snapshot.mode === 'send' && snapshot.hintsEnabled && enemy.activeMorse) {
            const visualHint = enemy.activeMorse.replace(/\./g, '•').replace(/-/g, '−');
            ctx.font = '700 13px "JetBrains Mono", monospace';
            ctx.fillStyle = isPrefixMatch ? palette.reticle : palette.hintText;
            ctx.fillText(visualHint, 0, hh + 14);
        }

        ctx.restore();
    }

    _drawBeams(ctx, palette) {
        for (const b of this.beams) {
            const alpha = Math.max(0, b.life / b.maxLife);
            const tier = b.tier || 0;
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';

            if (b.style === 'lightning' && b.points && b.points.length > 1) {
                const drawBolt = (pts, color, width) => {
                    ctx.strokeStyle = color;
                    ctx.lineWidth = width * alpha;
                    ctx.beginPath();
                    ctx.moveTo(pts[0].x, pts[0].y);
                    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
                    ctx.stroke();
                };
                drawBolt(b.points, b.color || palette.beam, 5.5 + tier * 1.1);
                drawBolt(b.points, palette.beamCore, 2.1);
                if (b.points2 && b.points2.length > 1) {
                    drawBolt(b.points2, b.color2 || palette.beam2, 3.2);
                }
            } else if (tier === 0) {
                // Tier 0: Single laser
                ctx.strokeStyle = b.color || palette.beam;
                ctx.lineWidth = 5.5 * alpha;
                ctx.beginPath();
                ctx.moveTo(b.x1, b.y1);
                ctx.lineTo(b.x2, b.y2);
                ctx.stroke();

                ctx.strokeStyle = palette.beamCore;
                ctx.lineWidth = 2 * alpha;
                ctx.stroke();
            } else if (tier === 1) {
                // Tier 1: Twin parallel charged plasma bolts
                [-10, 10].forEach(offset => {
                    ctx.strokeStyle = b.color;
                    ctx.lineWidth = 4.5 * alpha;
                    ctx.beginPath();
                    ctx.moveTo(b.x1 + offset, b.y1 + 6);
                    ctx.lineTo(b.x2, b.y2);
                    ctx.stroke();

                    ctx.strokeStyle = palette.beamCore;
                    ctx.lineWidth = 1.6 * alpha;
                    ctx.stroke();
                });
            } else if (tier === 2) {
                // Tier 2: Overdrive central hyperbeam + twin flanking wing bolts
                ctx.strokeStyle = b.color;
                ctx.lineWidth = 8 * alpha;
                ctx.beginPath();
                ctx.moveTo(b.x1, b.y1);
                ctx.lineTo(b.x2, b.y2);
                ctx.stroke();

                ctx.strokeStyle = palette.beamCore;
                ctx.lineWidth = 2.8 * alpha;
                ctx.stroke();

                [-16, 16].forEach(offset => {
                    ctx.strokeStyle = b.color2;
                    ctx.lineWidth = 2.6 * alpha;
                    ctx.beginPath();
                    ctx.moveTo(b.x1 + offset, b.y1 + 10);
                    ctx.lineTo(b.x2, b.y2);
                    ctx.stroke();
                });
            } else if (tier === 3) {
                // Tier 3 (Nova): Heavy twin converging wingman rails + pulsing energy rings along central beam
                ctx.strokeStyle = b.color;
                ctx.lineWidth = 10 * alpha;
                ctx.beginPath();
                ctx.moveTo(b.x1, b.y1);
                ctx.lineTo(b.x2, b.y2);
                ctx.stroke();

                ctx.strokeStyle = palette.beamCore;
                ctx.lineWidth = 3.4 * alpha;
                ctx.stroke();

                [-32, 32].forEach(offset => {
                    ctx.strokeStyle = b.color2;
                    ctx.lineWidth = 3.2 * alpha;
                    ctx.beginPath();
                    ctx.moveTo(b.x1 + offset, b.y1 + 12);
                    ctx.lineTo(b.x2, b.y2);
                    ctx.stroke();
                });

                // Energy rings along the beam axis
                for (let k = 1; k <= 3; k++) {
                    const t = k / 4;
                    const rx = b.x1 + (b.x2 - b.x1) * t;
                    const ry = b.y1 + (b.y2 - b.y1) * t;
                    ctx.strokeStyle = b.color2;
                    ctx.lineWidth = 2 * alpha;
                    ctx.beginPath();
                    ctx.arc(rx, ry, (7 + k * 2) * alpha, 0, Math.PI * 2);
                    ctx.stroke();
                }
            } else {
                // Tier 4 (Cosmic Apex): Prismatic braided dual-helix hyper-cannon + wingman beams
                const dx = b.x2 - b.x1;
                const dy = b.y2 - b.y1;
                const len = Math.hypot(dx, dy) || 1;
                const nx = -dy / len;
                const ny = dx / len;

                // Wide luminous outer rail
                ctx.strokeStyle = b.color;
                ctx.lineWidth = 12 * alpha;
                ctx.beginPath();
                ctx.moveTo(b.x1, b.y1);
                ctx.lineTo(b.x2, b.y2);
                ctx.stroke();

                ctx.strokeStyle = palette.beamCore;
                ctx.lineWidth = 4 * alpha;
                ctx.stroke();

                // Dual sinusoidal braided plasma helices
                [-1, 1].forEach(sign => {
                    ctx.strokeStyle = sign === 1 ? b.color2 : b.color;
                    ctx.lineWidth = 2.6 * alpha;
                    ctx.beginPath();
                    const steps = 18;
                    for (let i = 0; i <= steps; i++) {
                        const t = i / steps;
                        const wave = Math.sin(t * Math.PI * 5 + this.time * 24) * 9 * sign * (1 - t * 0.35);
                        const px = b.x1 + dx * t + nx * wave;
                        const py = b.y1 + dy * t + ny * wave;
                        if (i === 0) ctx.moveTo(px, py);
                        else ctx.lineTo(px, py);
                    }
                    ctx.stroke();
                });

                // Twin wingman beams
                [-38, 38].forEach(offset => {
                    ctx.strokeStyle = b.color2;
                    ctx.lineWidth = 3.2 * alpha;
                    ctx.beginPath();
                    ctx.moveTo(b.x1 + offset, b.y1 + 12);
                    ctx.lineTo(b.x2, b.y2);
                    ctx.stroke();
                });
            }

            ctx.restore();
        }
    }

    _drawComboOverlay(ctx, w, snapshot, palette) {
        if (snapshot.state !== 'playing' || (snapshot.combo || 0) < 2) return;
        const tier = snapshot.comboTier || 0;
        const scale = 1 + this.comboPop * 0.16;

        ctx.save();
        ctx.translate(w - 14, 16);
        ctx.scale(scale, scale);

        const label = `${snapshot.combo} COMBO`;
        const sub = `x${snapshot.comboMultiplier}` + (tier >= 1 ? ` · T${tier}` : '');
        const pillW = 112;
        const pillH = 38;

        ctx.fillStyle = palette.comboBg;
        ctx.strokeStyle = palette.tierAccent;
        ctx.lineWidth = tier >= 2 ? 2 : 1.3;
        ctx.beginPath();
        ctx.roundRect(-pillW, 0, pillW, pillH, 10);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = palette.tierAccent;
        ctx.font = '800 13px "JetBrains Mono", monospace';
        ctx.fillText(label, -10, 14);

        ctx.fillStyle = palette.bannerText;
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.fillText(sub, -10, 28);
        ctx.restore();
    }

    _drawShockwaves(ctx) {
        for (const s of this.shockwaves) {
            const alpha = Math.max(0, s.life / s.maxLife);
            ctx.save();
            ctx.translate(s.x, s.y);
            if (s.rotation) ctx.rotate(s.rotation);
            ctx.globalAlpha = alpha * 0.85;
            ctx.strokeStyle = s.color;
            ctx.lineWidth = s.lineWidth;
            if (s.dashed) {
                ctx.setLineDash([7, 5]);
            }
            ctx.beginPath();
            ctx.arc(0, 0, Math.max(1, s.r), 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }
    }

    _drawFlares(ctx, palette) {
        for (const f of this.flares) {
            const t = 1 - Math.max(0, f.life) / f.maxLife;
            const alpha = Math.max(0, f.life / f.maxLife);
            ctx.save();
            ctx.translate(f.x, f.y);

            if (f.kind === 'halo') {
                const rad = f.radius * (0.45 + t * 0.9);
                const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, rad);
                grad.addColorStop(0, palette.isLight ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.9)');
                grad.addColorStop(0.4, f.color);
                grad.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.globalAlpha = alpha * 0.85;
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.arc(0, 0, rad, 0, Math.PI * 2);
                ctx.fill();

                if (f.char) {
                    const scale = 1 + t * 1.15;
                    ctx.scale(scale, scale);
                    ctx.globalAlpha = alpha * 0.9;
                    ctx.font = '800 22px "JetBrains Mono", monospace';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillStyle = f.color;
                    ctx.fillText(f.char, 0, 0);
                }
            } else if (f.kind === 'cross') {
                ctx.rotate(f.angle + t * 0.35);
                const reach = f.radius * (0.4 + t * 0.85);
                const thick = Math.max(1.5, 6 * alpha);
                ctx.globalAlpha = alpha;
                ctx.strokeStyle = f.color;
                ctx.lineWidth = thick;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(-reach, 0); ctx.lineTo(reach, 0);
                ctx.moveTo(0, -reach); ctx.lineTo(0, reach);
                ctx.stroke();

                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = Math.max(1, thick * 0.42);
                ctx.beginPath();
                ctx.moveTo(-reach * 0.72, 0); ctx.lineTo(reach * 0.72, 0);
                ctx.moveTo(0, -reach * 0.72); ctx.lineTo(0, reach * 0.72);
                ctx.stroke();
            }

            ctx.restore();
        }
    }

    _drawLightningArcs(ctx, palette) {
        for (const arc of this.lightningArcs) {
            if (!arc.points || arc.points.length < 2) continue;
            const alpha = Math.max(0, arc.life / arc.maxLife);
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.strokeStyle = arc.color;
            ctx.lineWidth = 3.2 * alpha;
            ctx.beginPath();
            ctx.moveTo(arc.points[0].x, arc.points[0].y);
            for (let i = 1; i < arc.points.length; i++) {
                ctx.lineTo(arc.points[i].x, arc.points[i].y);
            }
            ctx.stroke();

            ctx.strokeStyle = palette.beamCore;
            ctx.lineWidth = 1.2 * alpha;
            ctx.stroke();
            ctx.restore();
        }
    }

    _drawShards(ctx) {
        for (const s of this.shards) {
            const alpha = Math.max(0, s.life / s.maxLife);
            ctx.save();
            ctx.translate(s.x, s.y);
            ctx.rotate(s.angle);
            ctx.globalAlpha = alpha;
            ctx.fillStyle = s.color;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1;

            ctx.beginPath();
            const sides = s.sides || 3;
            for (let i = 0; i < sides; i++) {
                const a = (Math.PI * 2 * i) / sides;
                const rad = i % 2 === 0 ? s.size : s.size * 0.68;
                const px = Math.cos(a) * rad;
                const py = Math.sin(a) * rad;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }
    }

    _drawParticles(ctx) {
        for (const p of this.particles) {
            const alpha = Math.max(0, p.life / p.maxLife);
            ctx.save();
            ctx.globalAlpha = alpha;
            if (p.streak) {
                ctx.strokeStyle = p.color;
                ctx.lineWidth = Math.max(1.4, p.r);
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(p.x, p.y);
                ctx.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);
                ctx.stroke();
            } else {
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }
    }

    _drawGlyphParticles(ctx) {
        for (const g of this.glyphParticles) {
            const alpha = Math.max(0, g.life / g.maxLife);
            ctx.save();
            ctx.translate(g.x, g.y);
            ctx.rotate(g.angle);
            ctx.globalAlpha = alpha;
            ctx.font = `700 ${g.size}px "JetBrains Mono", monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = g.color;
            ctx.fillText(g.text, 0, 0);
            ctx.restore();
        }
    }

    _drawPopups(ctx) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '700 14px "JetBrains Mono", monospace';
        for (const p of this.popups) {
            const alpha = Math.max(0, p.life / p.maxLife);
            ctx.globalAlpha = alpha;
            ctx.fillStyle = p.color;
            ctx.fillText(p.text, p.x, p.y);
        }
        ctx.restore();
    }

    _drawBanner(ctx, w, h, palette) {
        if (!this.banner) return;
        const t = this.banner.life / this.banner.maxLife;
        const alpha = t < 0.2 ? t / 0.2 : (t > 0.85 ? (1 - t) / 0.15 : 1);
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        const bw = Math.min(w - 32, 240);
        const bh = this.banner.subtitle ? 52 : 36;
        const bx = (w - bw) / 2;
        const by = 12;

        ctx.fillStyle = palette.bannerBg;
        ctx.strokeStyle = palette.bannerAccent;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 10);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = palette.bannerAccent;
        ctx.font = '800 15px "Inter", sans-serif';
        ctx.fillText(this.banner.title, w / 2, this.banner.subtitle ? by + 18 : by + bh / 2);

        if (this.banner.subtitle) {
            ctx.fillStyle = palette.bannerText;
            ctx.font = '600 11px "Inter", sans-serif';
            ctx.fillText(this.banner.subtitle, w / 2, by + 37);
        }
        ctx.restore();
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { CWDefenseRenderer };
}

