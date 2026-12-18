import {useEffect, useRef, useState} from "react";
import {mulberry32} from "../lib/random.js";
import {onThemeChange, readColors} from "../lib/theme.js";
import {fitCanvas, prefersReducedMotion} from "../lib/hooks.js";

// Fig. 2 — a small cuttlefish (Sepia officinalis) that lives in the footer.
// Drawn facing +x in local coordinates; the origin sits in the middle of the mantle.

const REAR = -60;
const FRONT = 40;
const TAU = Math.PI * 2;

function mantleHalf(s, top) {
    const rise = Math.sin((Math.PI / 2) * Math.min(1, s / 0.32)) ** 0.62;
    const taper = 1 - 0.22 * Math.max(0, (s - 0.72) / 0.28);
    return (top ? 21 : 18) * rise * taper;
}

const toS = (x) => (x - REAR) / (FRONT - REAR);

function hexToRgb(hex) {
    const h = hex.replace("#", "");
    const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
    const n = parseInt(full, 16);
    return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

function makeSpots() {
    const rand = mulberry32(31);
    const spots = [];
    while (spots.length < 64) {
        const x = REAR + 4 + rand() * (FRONT - REAR - 6);
        const s = toS(x);
        const top = mantleHalf(s, true) - 2.5;
        const bottom = mantleHalf(s, false) - 2.5;
        if (top <= 1 || bottom <= 1) continue;
        const y = -top + rand() * (top + bottom);
        spots.push({x, y, r: 0.8 + rand() * 1.6, phase: rand() * TAU, warm: rand() < 0.22});
    }
    return spots;
}

const SPOTS = makeSpots();

function taperedArm(ctx, x0, y0, cx, cy, x1, y1, w0) {
    const n = 10;
    const left = [];
    const right = [];
    for (let i = 0; i <= n; i++) {
        const u = i / n;
        const x = (1 - u) ** 2 * x0 + 2 * (1 - u) * u * cx + u * u * x1;
        const y = (1 - u) ** 2 * y0 + 2 * (1 - u) * u * cy + u * u * y1;
        const dx = 2 * (1 - u) * (cx - x0) + 2 * u * (x1 - cx);
        const dy = 2 * (1 - u) * (cy - y0) + 2 * u * (y1 - cy);
        const len = Math.hypot(dx, dy) || 1;
        const w = w0 * (1 - u) + 0.35;
        left.push([x - (dy / len) * w, y + (dx / len) * w]);
        right.push([x + (dy / len) * w, y - (dx / len) * w]);
    }
    ctx.moveTo(left[0][0], left[0][1]);
    for (const [x, y] of left) ctx.lineTo(x, y);
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.closePath();
}

class Sepia {
    constructor(canvas, onMood) {
        this.canvas = canvas;
        this.onMood = onMood;
        this.w = 0;
        this.h = 0;
        this.time = 0;
        this.pos = {x: 0, y: 0};
        this.vel = {x: 0, y: 0};
        this.dir = 1;
        this.flip = 1;
        this.angle = 0;
        this.excite = 0;
        this.jet = 0;
        this.hunt = 0;
        this.cooldown = 0;
        this.strike = null;
        this.pointer = null;
        this.ink = [];
        this.snow = [];
        this.mood = "";
        this.visible = true;
        this.raf = 0;
        this.frame = this.frame.bind(this);
        this.retheme();
    }

    retheme() {
        this.colors = readColors(["ink", "ink-3", "paper", "paper-2", "paper-3", "accent", "sepia"]);
        this.sepiaRgb = hexToRgb(this.colors.sepia || "#2a2118");
    }

    resize(w, h) {
        const first = !this.w;
        this.w = w;
        this.h = h;
        this.scale = w < 560 ? 0.85 : w < 900 ? 1.05 : 1.25;
        this.ctx = fitCanvas(this.canvas, w, h);
        if (first) {
            this.pos = {x: w * 0.5, y: h * 0.5};
            const rand = mulberry32(5);
            this.snow = Array.from({length: Math.round(w / 28)}, () => ({
                x: rand() * w,
                y: rand() * h,
                r: 0.6 + rand() * 1.1,
                v: 4 + rand() * 9,
                sway: rand() * TAU,
            }));
        }
        this.draw();
    }

    setMood(mood) {
        if (mood !== this.mood) {
            this.mood = mood;
            this.onMood(mood);
        }
    }

    toWorld(lx, ly) {
        const s = this.scale;
        const c = Math.cos(this.angle);
        const n = Math.sin(this.angle);
        const x = lx * this.flip * s;
        const y = ly * s;
        return {x: this.pos.x + x * c - y * n, y: this.pos.y + x * n + y * c};
    }

    point(x, y) {
        const prev = this.pointer;
        this.pointer = {x, y, lx: prev ? prev.lx : x, ly: prev ? prev.ly : y};
        this.kick();
    }

    leave() {
        this.pointer = null;
        this.hunt = 0;
    }

    poke(x, y) {
        const d = Math.hypot(x - this.pos.x, y - this.pos.y);
        if (d < 80 * this.scale) this.startle();
        else this.point(x, y);
    }

    startle() {
        this.excite = 1;
        this.jet = 0.9;
        this.hunt = 0;
        this.strike = null;
        this.vel.x = -this.dir * (380 + Math.random() * 140);
        this.vel.y = (Math.random() - 0.5) * 160;
        const siphon = this.toWorld(34, 13);
        for (let i = 0; i < 24; i++) {
            const a = (Math.random() - 0.5) * 1.6;
            const sp = 30 + Math.random() * 90;
            this.ink.push({
                x: siphon.x + (Math.random() - 0.5) * 8,
                y: siphon.y + (Math.random() - 0.5) * 8,
                vx: this.dir * Math.cos(a) * sp,
                vy: Math.sin(a) * sp - 10,
                r: 3 + Math.random() * 4,
                grow: 14 + Math.random() * 18,
                life: 0,
                span: 1.6 + Math.random() * 1.4,
            });
        }
        this.setMood("startled");
        this.kick();
    }

    kick() {
        if (this.raf || !this.visible) return;
        this.last = performance.now();
        this.raf = requestAnimationFrame(this.frame);
    }

    frame(now) {
        this.raf = 0;
        const dt = Math.min(0.05, (now - this.last) / 1000);
        this.last = now;
        this.update(dt);
        this.draw();
        this.kick();
    }

    update(dt) {
        this.time += dt;
        const {w, h, pos, vel} = this;
        const s = this.scale;

        let target;
        if (this.pointer) {
            target = {x: this.pointer.x - this.dir * 96 * s, y: this.pointer.y - 4 * s};
            if (this.jet <= 0) {
                if (this.pointer.x > pos.x + 40) this.dir = 1;
                else if (this.pointer.x < pos.x - 40) this.dir = -1;
            }
        } else {
            target = {
                x: w * (0.5 + 0.34 * Math.sin(this.time * 0.21)),
                y: h * (0.5 + 0.18 * Math.sin(this.time * 0.37 + 1)),
            };
            if (this.jet <= 0 && Math.abs(target.x - pos.x) > 60) this.dir = target.x > pos.x ? 1 : -1;
        }

        const pull = this.jet > 0 ? 0.4 : this.pointer ? 3.2 : 1.1;
        const damp = this.jet > 0 ? 1.1 : 3.0;
        vel.x += ((target.x - pos.x) * pull - vel.x * damp) * dt;
        vel.y += ((target.y - pos.y) * pull - vel.y * damp) * dt;
        const speed = Math.hypot(vel.x, vel.y);
        const max = this.jet > 0 ? 900 : 300;
        if (speed > max) {
            vel.x *= max / speed;
            vel.y *= max / speed;
        }
        pos.x += vel.x * dt;
        pos.y += vel.y * dt + Math.sin(this.time * 1.6) * 6 * dt;

        const mx = 70 * s;
        const my = 32 * s;
        if (pos.x < mx) vel.x += (mx - pos.x) * 12 * dt;
        if (pos.x > w - mx) vel.x -= (pos.x - (w - mx)) * 12 * dt;
        if (pos.y < my) vel.y += (my - pos.y) * 12 * dt;
        if (pos.y > h - my) vel.y -= (pos.y - (h - my)) * 12 * dt;

        this.flip += (this.dir - this.flip) * Math.min(1, dt * 7);
        const tilt = Math.max(-0.3, Math.min(0.3, vel.y / 520));
        this.angle += (tilt * this.dir - this.angle) * Math.min(1, dt * 5);
        this.jet = Math.max(0, this.jet - dt);
        this.excite = Math.max(0, this.excite - dt * 0.8);
        this.cooldown = Math.max(0, this.cooldown - dt);

        // Hold still in front of the arms and it will strike.
        if (this.pointer && this.jet <= 0 && !this.strike) {
            const tip = this.toWorld(100, 4);
            const near = Math.hypot(this.pointer.x - tip.x, this.pointer.y - tip.y) < 46 * s;
            const moved = Math.hypot(this.pointer.x - this.pointer.lx, this.pointer.y - this.pointer.ly) > 3;
            this.pointer.lx = this.pointer.x;
            this.pointer.ly = this.pointer.y;
            this.hunt = near && !moved ? this.hunt + dt : Math.max(0, this.hunt - dt * 2);
            if (this.hunt > 1.1 && this.cooldown <= 0) {
                this.strike = {t: 0, x: this.pointer.x, y: this.pointer.y};
                this.hunt = 0;
                this.cooldown = 2.2;
            }
        }
        if (this.strike) {
            this.strike.t += dt;
            if (this.strike.t > 0.7) {
                this.strike = null;
                this.excite = Math.max(this.excite, 0.6);
            }
        }

        let mood = "drifting";
        if (this.strike) mood = "strike!";
        else if (this.jet > 0 || this.excite > 0.5) mood = "startled";
        else if (this.hunt > 0.25) mood = "stalking…";
        else if (this.pointer) mood = "curious";
        this.setMood(mood);

        for (const p of this.ink) {
            p.life += dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vx *= 1 - 1.8 * dt;
            p.vy *= 1 - 1.8 * dt;
            p.vy -= 3 * dt;
        }
        this.ink = this.ink.filter((p) => p.life < p.span);

        for (const f of this.snow) {
            f.y += f.v * dt;
            f.x += Math.sin(this.time * 0.6 + f.sway) * 3 * dt;
            if (f.y > h + 2) {
                f.y = -2;
                f.x = Math.random() * w;
            }
        }
    }

    draw() {
        const {ctx, w, h, colors} = this;
        if (!ctx) return;
        ctx.clearRect(0, 0, w, h);

        ctx.fillStyle = colors["ink-3"];
        ctx.globalAlpha = 0.35;
        ctx.beginPath();
        for (const f of this.snow) {
            ctx.moveTo(f.x + f.r, f.y);
            ctx.arc(f.x, f.y, f.r, 0, TAU);
        }
        ctx.fill();
        ctx.globalAlpha = 1;

        for (const p of this.ink) {
            const k = p.life / p.span;
            const r = p.r + p.grow * Math.sqrt(k);
            const a = 0.5 * (1 - k) ** 1.4;
            const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
            g.addColorStop(0, `rgba(${this.sepiaRgb}, ${a})`);
            g.addColorStop(1, `rgba(${this.sepiaRgb}, 0)`);
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(p.x, p.y, r, 0, TAU);
            ctx.fill();
        }

        ctx.save();
        ctx.translate(this.pos.x, this.pos.y);
        ctx.rotate(this.angle);
        ctx.scale(this.flip * this.scale, this.scale);
        this.drawBody();
        ctx.restore();

        if (this.strike) this.drawStrike();
    }

    drawBody() {
        const {ctx, colors, time} = this;
        const speed = Math.hypot(this.vel.x, this.vel.y);
        const phase = time * (5 + speed / 40);
        const N = 36;
        const lw = 1.25 / this.scale;

        // fins: a thin undulating skirt along both edges of the mantle
        for (const top of [true, false]) {
            const sign = top ? -1 : 1;
            const edge = [];
            const outer = [];
            for (let i = 0; i <= N; i++) {
                const s = 0.03 + (0.94 * i) / N;
                const x = REAR + s * (FRONT - REAR);
                const y = sign * mantleHalf(s, top);
                const width = 6.5 * Math.sin(Math.PI * s) ** 0.5;
                const wave = 0.68 + 0.32 * Math.sin(s * 5 * TAU * 0.5 - phase + (top ? 0 : 1.1));
                edge.push([x, y]);
                outer.push([x, y + sign * width * wave]);
            }
            ctx.beginPath();
            ctx.moveTo(edge[0][0], edge[0][1]);
            for (const [x, y] of outer) ctx.lineTo(x, y);
            for (let i = edge.length - 1; i >= 0; i--) ctx.lineTo(edge[i][0], edge[i][1]);
            ctx.closePath();
            ctx.fillStyle = colors["paper-2"];
            ctx.fill();
            ctx.beginPath();
            for (let i = 1; i < N; i += 2) {
                ctx.moveTo(edge[i][0], edge[i][1]);
                ctx.lineTo(outer[i][0], outer[i][1]);
            }
            ctx.strokeStyle = colors["ink-3"];
            ctx.lineWidth = 0.6 / this.scale;
            ctx.stroke();
            ctx.beginPath();
            outer.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
            ctx.strokeStyle = colors.ink;
            ctx.lineWidth = lw * 0.8;
            ctx.stroke();
        }

        // arms, reaching toward whatever it is looking at
        const reach = this.hunt > 0 ? Math.min(1, this.hunt / 1.1) : 0;
        ctx.beginPath();
        for (let i = 0; i < 5; i++) {
            const y0 = -7 + i * 3.5;
            const wig = Math.sin(time * 2.2 + i * 1.3) * 2.2;
            taperedArm(ctx, 58, y0, 80, y0 * 0.55 + wig, 96 + i * 1.5 + reach * 6, 4 + wig * 0.6 + (i - 2) * 0.6, 2.4);
        }
        ctx.fillStyle = colors.ink;
        ctx.fill();

        // mantle
        const mantle = new Path2D();
        for (let i = 0; i <= N; i++) {
            const s = i / N;
            const x = REAR + s * (FRONT - REAR);
            if (i === 0) mantle.moveTo(x, -mantleHalf(s, true));
            else mantle.lineTo(x, -mantleHalf(s, true));
        }
        for (let i = N; i >= 0; i--) {
            const s = i / N;
            mantle.lineTo(REAR + s * (FRONT - REAR), mantleHalf(s, false));
        }
        mantle.closePath();
        ctx.fillStyle = colors["paper-3"];
        ctx.fill(mantle);
        ctx.save();
        ctx.clip(mantle);

        // chromatophores: pulsing spots plus a "passing cloud" band sweeping backwards
        const band = FRONT - ((time * 55) % 150);
        const ex = this.excite;
        const warm = [];
        ctx.beginPath();
        for (const sp of SPOTS) {
            const cloud = Math.exp(-((sp.x - band) ** 2) / (2 * 10 ** 2));
            const stripe = ex > 0 ? ex * (0.5 + 0.5 * Math.sin(sp.x / 4.2)) : 0;
            const r = sp.r * (0.55 + 0.45 * (0.5 + 0.5 * Math.sin(sp.phase + time * 1.3))) + cloud * 2.4 + stripe * 2.6;
            if (sp.warm) {
                warm.push(sp.x, sp.y, r);
                continue;
            }
            ctx.moveTo(sp.x + r, sp.y);
            ctx.arc(sp.x, sp.y, r, 0, TAU);
        }
        ctx.fillStyle = colors.ink;
        ctx.globalAlpha = 0.8;
        ctx.fill();
        ctx.beginPath();
        for (let i = 0; i < warm.length; i += 3) {
            ctx.moveTo(warm[i] + warm[i + 2], warm[i + 1]);
            ctx.arc(warm[i], warm[i + 1], warm[i + 2], 0, TAU);
        }
        ctx.fillStyle = colors.accent;
        ctx.globalAlpha = 0.9;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.restore();

        ctx.strokeStyle = colors.ink;
        ctx.lineWidth = lw;
        ctx.lineJoin = "round";
        ctx.stroke(mantle);

        // head
        ctx.beginPath();
        ctx.ellipse(47, 1, 15, 14, 0, 0, TAU);
        ctx.fillStyle = colors["paper-3"];
        ctx.fill();
        ctx.stroke();

        // eye with the W-shaped pupil
        ctx.beginPath();
        ctx.ellipse(49, -3, 7.2, 6.2, 0, 0, TAU);
        ctx.fillStyle = colors.paper;
        ctx.fill();
        ctx.stroke();
        const pupil = this.excite > 0.3 ? 0.7 : 1;
        ctx.beginPath();
        ctx.moveTo(44.6, -4.5 * pupil - 0.5);
        ctx.lineTo(46.8, -0.8);
        ctx.lineTo(49, -2.8);
        ctx.lineTo(51.2, -0.8);
        ctx.lineTo(53.4, -4.5 * pupil - 0.5);
        ctx.lineWidth = 2 / this.scale;
        ctx.lineCap = "round";
        ctx.stroke();
    }

    drawStrike() {
        const {ctx, colors, strike} = this;
        const t = strike.t;
        const out = t < 0.12 ? t / 0.12 : t < 0.22 ? 1 : Math.max(0, 1 - (t - 0.22) / 0.4);
        const base = this.toWorld(60, 2);
        const x = base.x + (strike.x - base.x) * out;
        const y = base.y + (strike.y - base.y) * out;
        ctx.strokeStyle = colors.ink;
        ctx.lineWidth = 1.4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(base.x, base.y - 2);
        ctx.quadraticCurveTo((base.x + x) / 2, (base.y + y) / 2 - 6, x, y);
        ctx.moveTo(base.x, base.y + 2);
        ctx.quadraticCurveTo((base.x + x) / 2, (base.y + y) / 2 + 6, x, y);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(x, y, 4.5, 3, 0, 0, TAU);
        ctx.fillStyle = colors.accent;
        ctx.fill();
    }

    destroy() {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
        this.visible = false;
    }
}

export default function Cuttlefish() {
    const wrapRef = useRef(null);
    const canvasRef = useRef(null);
    const sepiaRef = useRef(null);
    const [mood, setMood] = useState("drifting");

    useEffect(() => {
        const sepia = new Sepia(canvasRef.current, setMood);
        sepiaRef.current = sepia;
        const ro = new ResizeObserver(([entry]) => sepia.resize(entry.contentRect.width, entry.contentRect.height));
        ro.observe(wrapRef.current);
        const offTheme = onThemeChange(() => {
            sepia.retheme();
            sepia.draw();
        });
        const io = new IntersectionObserver(([entry]) => {
            sepia.visible = entry.isIntersecting && !prefersReducedMotion();
            if (sepia.visible) sepia.kick();
        });
        io.observe(wrapRef.current);
        return () => {
            ro.disconnect();
            io.disconnect();
            offTheme();
            sepia.destroy();
            sepiaRef.current = null;
        };
    }, []);

    const local = (event) => {
        const rect = canvasRef.current.getBoundingClientRect();
        return [event.clientX - rect.left, event.clientY - rect.top];
    };

    return (
        <figure className="plate fig-sepia">
            <div className="plate__head">
                <span className="plate__label">Fig. 2</span>
                <span className="plate__note">
                    status: <b>{mood}</b>
                </span>
            </div>
            <div className="fig-sepia__tank" ref={wrapRef}>
                <canvas
                    ref={canvasRef}
                    role="img"
                    aria-label="An animated line drawing of a cuttlefish that follows the pointer"
                    onPointerMove={(event) => {
                        if (event.pointerType !== "touch") sepiaRef.current?.point(...local(event));
                    }}
                    onPointerDown={(event) => sepiaRef.current?.poke(...local(event))}
                    onPointerLeave={(event) => {
                        if (event.pointerType !== "touch") sepiaRef.current?.leave();
                    }}
                />
            </div>
            <figcaption className="caption">
                <b>Fig. 2.</b> <i>Sepia officinalis</i>, the unofficial mascot (see my GitHub handle). Lead it
                with your cursor, click it to make it ink, or hold still in front of its arms. The colour
                sepia is named after its ink — hence the palette of this page.
            </figcaption>
        </figure>
    );
}
