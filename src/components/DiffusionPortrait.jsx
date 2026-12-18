import {useEffect, useRef, useState} from "react";
import {Image as ImageIcon, Pause, Play, Shuffle} from "lucide-react";
import fieldUrl from "../assets/portrait-field.png";
import photoUrl from "../assets/portrait-photo.jpg";
import {fillGaussian, mulberry32, randomSeed} from "../lib/random.js";
import {getTheme, onThemeChange, readColors} from "../lib/theme.js";
import {fitCanvas, prefersReducedMotion} from "../lib/hooks.js";

// Fig. 1 — the portrait as a diffusion sample.
//
// x_t = √ᾱ_t · x_0 + √(1 − ᾱ_t) · ε with the cosine schedule. The "denoiser" is
// an oracle that knows x_0, so the reverse DDIM path is exact — which is also
// why every seed ends up at the same picture.

const STEPS = 50;
// how strongly a cursor pass tints: >1 makes the middle of the trail fully coloured
const TINT_GAIN = 1.8;
const STEP_MS = 42;
const LUT = 1024;
const SQRT_AB = new Float32Array(LUT + 1);
const SQRT_1MAB = new Float32Array(LUT + 1);
{
    const s = 0.008;
    const f = (t) => Math.cos(((t + s) / (1 + s)) * (Math.PI / 2)) ** 2;
    for (let i = 0; i <= LUT; i++) {
        const ab = Math.min(1, Math.max(0, f(i / LUT) / f(0)));
        SQRT_AB[i] = Math.sqrt(ab);
        SQRT_1MAB[i] = Math.sqrt(1 - ab);
    }
}

const images = new Map();

function loadImage(url) {
    if (!images.has(url)) {
        images.set(
            url,
            new Promise((resolve, reject) => {
                const img = new Image();
                img.onload = () => resolve(img);
                img.onerror = reject;
                img.src = url;
            }),
        );
    }
    return images.get(url);
}

// The field PNG stores luminance in R, the subject mask in G and a band along the
// inside of the silhouette in B.
function sampleField(img, n) {
    const c = document.createElement("canvas");
    c.width = n;
    c.height = n;
    const ctx = c.getContext("2d", {willReadFrequently: true});
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, n, n);
    const data = ctx.getImageData(0, 0, n, n).data;
    const lum = new Float32Array(n * n);
    const mask = new Float32Array(n * n);
    const edge = new Float32Array(n * n);
    for (let k = 0; k < n * n; k++) {
        lum[k] = data[4 * k] / 255;
        mask[k] = data[4 * k + 1] / 255;
        edge[k] = data[4 * k + 2] / 255;
    }
    return {lum, mask, edge};
}

// Mean colour of the photo inside each of the n×n cells (4×4 samples per cell).
function cellColors(photo, n) {
    const k = 4;
    const c = document.createElement("canvas");
    c.width = n * k;
    c.height = n * k;
    const ctx = c.getContext("2d", {willReadFrequently: true});
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(photo, 0, 0, n * k, n * k);
    const data = ctx.getImageData(0, 0, n * k, n * k).data;
    const out = new Uint8ClampedArray(n * n * 3);
    for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
            let r = 0;
            let g = 0;
            let b = 0;
            for (let y = 0; y < k; y++) {
                for (let x = 0; x < k; x++) {
                    const p = 4 * ((j * k + y) * n * k + i * k + x);
                    r += data[p];
                    g += data[p + 1];
                    b += data[p + 2];
                }
            }
            const o = 3 * (j * n + i);
            out[o] = r / (k * k);
            out[o + 1] = g / (k * k);
            out[o + 2] = b / (k * k);
        }
    }
    return out;
}

// Tone curves tuned for the current portrait: v = clamp((lum − black) / (white − black)) ^ gamma.
// `floor` keeps a fine highlight dot everywhere inside the subject and `rim` darkens its
// outline, so a light-coloured subject still reads against the paper.
// Re-tune these whenever portrait-field.png is regenerated from a new photo.
const TONE = {
    light: {black: 0.12, white: 0.61, gamma: 1.0, floor: 0.08, rim: 0.3},
    dark: {black: 0.2, white: 1.0, gamma: 1.4, floor: 0, rim: 0},
};

// "Ink" is how much of the cell is covered: dark on paper, light on the night theme.
function inkFor(theme, {lum, mask, edge}) {
    const {black, white, gamma, floor, rim} = TONE[theme] ?? TONE.light;
    const out = new Float32Array(lum.length);
    for (let k = 0; k < lum.length; k++) {
        const v = Math.min(1, Math.max(0, (lum[k] - black) / (white - black))) ** gamma;
        const ink = (theme === "dark" ? v : 1 - v) * mask[k];
        out[k] = Math.max(ink, floor * mask[k], rim * edge[k]);
    }
    return out;
}

class PortraitEngine {
    constructor(canvas, fieldImage, photo, onTick) {
        this.canvas = canvas;
        this.fieldImage = fieldImage;
        this.photo = photo;
        this.onTick = onTick;
        this.n = 0;
        this.size = 0;
        this.t = 1;
        this.seed = 1729;
        this.playing = false;
        this.revealing = false;
        this.visible = true;
        this.raf = 0;
        // scratch canvases for tinting dots: an n×n grid of cell colours, and a full-size layer
        this.grid = document.createElement("canvas");
        this.gridCtx = this.grid.getContext("2d");
        this.comp = document.createElement("canvas");
        this.compCtx = this.comp.getContext("2d");
        this.frame = this.frame.bind(this);
    }

    resize(size) {
        if (!size) return;
        this.size = size;
        this.ctx = fitCanvas(this.canvas, size, size);
        this.comp.width = this.canvas.width;
        this.comp.height = this.canvas.height;
        const n = Math.max(56, Math.min(96, Math.round(size / 5.2)));
        if (n !== this.n) {
            this.n = n;
            this.field = sampleField(this.fieldImage, n);
            this.cellRGB = cellColors(this.photo, n);
            this.reveal = new Float32Array(n * n);
            this.grid.width = n;
            this.grid.height = n;
            this.gridData = this.gridCtx.createImageData(n, n);
            this.reseed(this.seed, false);
            this.retheme(false);
        }
        this.draw();
    }

    retheme(redraw = true) {
        this.colors = readColors(["ink"]);
        if (this.field) this.ink0 = inkFor(getTheme(), this.field);
        if (redraw) this.draw();
    }

    reseed(seed, redraw = true) {
        this.seed = seed;
        this.eps = fillGaussian(new Float32Array(this.n * this.n), mulberry32(seed * 7919 + this.n));
        if (redraw) this.draw();
    }

    setT(t) {
        this.t = t;
        this.playing = false;
        this.draw();
    }

    play() {
        if (this.t <= 0.001) this.t = 1;
        this.playing = true;
        this.fromStep = Math.round((1 - this.t) * STEPS);
        this.clock = 0;
        this.kick();
    }

    pause() {
        this.playing = false;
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

        if (this.playing) {
            this.clock += dt * 1000;
            const step = Math.min(STEPS, this.fromStep + Math.floor(this.clock / STEP_MS));
            const t = 1 - step / STEPS;
            if (step >= STEPS) this.playing = false;
            if (t !== this.t || !this.playing) {
                this.t = t;
                this.onTick(t, this.playing);
            }
        }

        // Tinted dots fade back to ink.
        let open = false;
        const reveal = this.reveal;
        const decay = Math.exp(-dt / 1.1);
        for (let k = 0; k < reveal.length; k++) {
            if (reveal[k] > 0.004) {
                reveal[k] *= decay;
                open = true;
            } else {
                reveal[k] = 0;
            }
        }
        this.revealing = open;

        this.draw();
        if (this.playing || open) this.kick();
    }

    // Tint the dots around (x, y), given in CSS pixels, with the photo's colours.
    peek(x, y, radius = 10) {
        const {n, size, reveal} = this;
        if (!reveal) return;
        const cell = size / n;
        const ci = x / cell - 0.5;
        const cj = y / cell - 0.5;
        const s2 = 2 * (radius * 0.5) ** 2;
        const j0 = Math.max(0, Math.floor(cj - radius));
        const j1 = Math.min(n - 1, Math.ceil(cj + radius));
        const i0 = Math.max(0, Math.floor(ci - radius));
        const i1 = Math.min(n - 1, Math.ceil(ci + radius));
        for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
                const d2 = (i - ci) ** 2 + (j - cj) ** 2;
                if (d2 > radius * radius) continue;
                const v = Math.exp(-d2 / s2);
                const k = j * n + i;
                if (v > reveal[k]) reveal[k] = v;
            }
        }
        this.revealing = true;
        this.kick();
    }

    stroke(x0, y0, x1, y1) {
        const spacing = (this.size / this.n) * 2;
        const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / spacing));
        for (let s = 1; s <= steps; s++) this.peek(x0 + ((x1 - x0) * s) / steps, y0 + ((y1 - y0) * s) / steps);
    }

    draw() {
        const {ctx, size, n, ink0, eps, t, reveal} = this;
        if (!ctx || !ink0 || !eps) return;
        ctx.clearRect(0, 0, size, size);
        const cell = size / n;
        const rMax = cell * 0.62;
        // tinted dots grow to at least this size so pale areas (and the background) show colour
        const rTint = cell * 0.42;
        const full = Math.PI * 2;
        const li = (t * LUT + 0.5) | 0;
        const a = SQRT_AB[li];
        const b = SQRT_1MAB[li];
        const tint = this.revealing ? new Path2D() : null;

        ctx.beginPath();
        for (let j = 0, k = 0; j < n; j++) {
            const cy = (j + 0.5) * cell;
            for (let i = 0; i < n; i++, k++) {
                let ink = (a * (2 * ink0[k] - 1) + b * eps[k] + 1) * 0.5;
                if (ink > 1) ink = 1;
                const r = ink < 0.015 ? 0 : rMax * Math.sqrt(ink);
                const cx = (i + 0.5) * cell;
                const p = tint ? Math.min(1, reveal[k] * TINT_GAIN) : 0;
                if (p > 0.01) {
                    const rt = r + (Math.max(r, rTint) - r) * p;
                    tint.moveTo(cx + rt, cy);
                    tint.arc(cx, cy, rt, 0, full);
                    if (p > 0.98) continue;
                }
                if (!r) continue;
                ctx.moveTo(cx + r, cy);
                ctx.arc(cx, cy, r, 0, full);
            }
        }
        ctx.fillStyle = this.colors.ink;
        ctx.fill();

        if (tint) this.drawTint(tint);
    }

    // Fill the tinted dots with their cell's mean photo colour, at opacity = reveal.
    // The dots are drawn white, then a nearest-neighbour upscale of the n×n colour grid
    // is composited "source-in", which keeps only the dots — two draws instead of one
    // fill per dot.
    drawTint(path) {
        const {reveal, cellRGB, gridData, comp, compCtx} = this;
        const px = gridData.data;
        for (let k = 0; k < reveal.length; k++) {
            px[4 * k] = cellRGB[3 * k];
            px[4 * k + 1] = cellRGB[3 * k + 1];
            px[4 * k + 2] = cellRGB[3 * k + 2];
            px[4 * k + 3] = Math.min(1, reveal[k] * TINT_GAIN) * 255;
        }
        this.gridCtx.putImageData(gridData, 0, 0);

        const scale = comp.width / this.size;
        compCtx.globalCompositeOperation = "source-over";
        compCtx.setTransform(1, 0, 0, 1, 0, 0);
        compCtx.clearRect(0, 0, comp.width, comp.height);
        compCtx.setTransform(scale, 0, 0, scale, 0, 0);
        compCtx.fillStyle = "#fff";
        compCtx.fill(path);
        compCtx.setTransform(1, 0, 0, 1, 0, 0);
        compCtx.globalCompositeOperation = "source-in";
        compCtx.imageSmoothingEnabled = false;
        compCtx.drawImage(this.grid, 0, 0, comp.width, comp.height);
        compCtx.globalCompositeOperation = "source-over";
        this.ctx.drawImage(comp, 0, 0, this.size, this.size);
    }

    destroy() {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
        this.visible = false;
    }
}

export default function DiffusionPortrait() {
    const frameRef = useRef(null);
    const canvasRef = useRef(null);
    const engineRef = useRef(null);
    const lastPoint = useRef(null);
    const [t, setT] = useState(() => (prefersReducedMotion() ? 0 : 1));
    const [playing, setPlaying] = useState(false);
    const [seed, setSeed] = useState(1729);
    const [photo, setPhoto] = useState(false);

    useEffect(() => {
        let engine;
        let ro;
        let io;
        let offTheme;
        let autoplay;
        let cancelled = false;

        Promise.all([loadImage(fieldUrl), loadImage(photoUrl)]).then(([field, picture]) => {
            if (cancelled) return;
            engine = new PortraitEngine(canvasRef.current, field, picture, (nextT, stillPlaying) => {
                setT(nextT);
                setPlaying(stillPlaying);
            });
            engine.t = prefersReducedMotion() ? 0 : 1;
            engineRef.current = engine;

            ro = new ResizeObserver(([entry]) => engine.resize(entry.contentRect.width));
            ro.observe(frameRef.current);
            offTheme = onThemeChange(() => engine.retheme());

            let started = false;
            io = new IntersectionObserver(([entry]) => {
                engine.visible = entry.isIntersecting;
                if (!entry.isIntersecting) return;
                engine.kick();
                if (!started && !prefersReducedMotion()) {
                    started = true;
                    autoplay = setTimeout(() => {
                        engine.play();
                        setPlaying(true);
                    }, 500);
                }
            });
            io.observe(frameRef.current);
        });

        return () => {
            cancelled = true;
            clearTimeout(autoplay);
            ro?.disconnect();
            io?.disconnect();
            offTheme?.();
            engine?.destroy();
            engineRef.current = null;
        };
    }, []);

    const local = (event) => {
        const rect = canvasRef.current.getBoundingClientRect();
        return [event.clientX - rect.left, event.clientY - rect.top];
    };

    const onPointerMove = (event) => {
        const engine = engineRef.current;
        if (!engine) return;
        const [x, y] = local(event);
        if (lastPoint.current) engine.stroke(lastPoint.current[0], lastPoint.current[1], x, y);
        else engine.peek(x, y);
        lastPoint.current = [x, y];
    };

    const onPointerDown = (event) => {
        const [x, y] = local(event);
        engineRef.current?.peek(x, y, 13);
        lastPoint.current = [x, y];
    };

    const onScrub = (event) => {
        const next = Number(event.target.value);
        engineRef.current?.setT(next);
        setT(next);
        setPlaying(false);
    };

    const onPlay = () => {
        const engine = engineRef.current;
        if (!engine) return;
        if (playing) {
            engine.pause();
            setPlaying(false);
        } else {
            setPhoto(false);
            engine.play();
            setT(engine.t);
            setPlaying(true);
        }
    };

    const onReseed = () => {
        const engine = engineRef.current;
        if (!engine) return;
        const next = randomSeed();
        setPhoto(false);
        engine.reseed(next);
        engine.t = 1;
        engine.play();
        setSeed(next);
        setT(1);
        setPlaying(true);
    };

    const step = Math.round((1 - t) * STEPS);

    return (
        <figure className="plate fig-portrait">
            <div className="plate__head">
                <span className="plate__label">Fig. 1</span>
                <span className="plate__meta">
                    <span className="readout">
                        step {String(step).padStart(2, "0")}/{STEPS} · seed {String(seed).padStart(4, "0")}
                    </span>
                    <span className="plate__math" aria-hidden="true">
                        <i>x</i>
                        <sub>{t.toFixed(2)}</sub>
                    </span>
                </span>
            </div>

            <div className="fig-portrait__frame" ref={frameRef}>
                <canvas
                    ref={canvasRef}
                    className="fig-portrait__canvas"
                    role="img"
                    aria-label={`Halftone portrait of Bingnan Li, shown as a diffusion sample at noise level t = ${t.toFixed(2)}`}
                    onPointerMove={onPointerMove}
                    onPointerDown={onPointerDown}
                    onPointerLeave={() => (lastPoint.current = null)}
                    onPointerCancel={() => (lastPoint.current = null)}
                />
                <img
                    className="fig-portrait__photo"
                    src={photoUrl}
                    alt={photo ? "Bingnan Li in sunglasses and a grey hoodie by a mountain lake" : ""}
                    data-visible={photo}
                    width="460"
                    height="460"
                    decoding="async"
                    loading="lazy"
                />
                <span className="crop crop--tl" aria-hidden="true"/>
                <span className="crop crop--tr" aria-hidden="true"/>
                <span className="crop crop--bl" aria-hidden="true"/>
                <span className="crop crop--br" aria-hidden="true"/>
            </div>

            <div className="fig-portrait__controls">
                <label className="scrub">
                    <span className="scrub__label"><i>t</i></span>
                    <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.01"
                        value={t}
                        onChange={onScrub}
                        aria-label="Diffusion timestep t (0 is clean, 1 is pure noise)"
                        style={{"--fill": `${t * 100}%`}}
                    />
                    <output className="scrub__value">{t.toFixed(2)}</output>
                </label>
                <div className="fig-portrait__buttons">
                    <button type="button" className="chip" onClick={onPlay} aria-pressed={playing}>
                        {playing ? <Pause aria-hidden="true"/> : <Play aria-hidden="true"/>}
                        {playing ? "Pause" : "Denoise"}
                    </button>
                    <button type="button" className="chip" onClick={onReseed}>
                        <Shuffle aria-hidden="true"/>
                        New seed
                    </button>
                    <button
                        type="button"
                        className="chip chip--quiet"
                        onClick={() => setPhoto((v) => !v)}
                        aria-pressed={photo}
                    >
                        <ImageIcon aria-hidden="true"/>
                        {photo ? "Dots" : "Photo"}
                    </button>
                </div>
            </div>

            <figcaption className="caption">
                <b>Fig. 1.</b> Me, as a sample from a diffusion model with an oracle denoiser. Drag <i>t</i> to
                add noise, or run your cursor over the portrait to colour the dots in from the original photo.
                Every seed converges to the same picture — a textbook case of mode collapse.
            </figcaption>
        </figure>
    );
}
