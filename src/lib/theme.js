import {useSyncExternalStore} from "react";

// The initial theme is set by the inline script in index.html (no flash).
// Everything else goes through here so canvases can repaint in the same frame.

const listeners = new Set();
const root = () => document.documentElement;

export function getTheme() {
    return root().dataset.theme === "dark" ? "dark" : "light";
}

function applyTheme(theme) {
    root().dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", getComputedStyle(root()).getPropertyValue("--paper").trim());
    listeners.forEach((listener) => listener(theme));
}

export function onThemeChange(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function useTheme() {
    return useSyncExternalStore(onThemeChange, getTheme, () => "light");
}

export function readColors(names) {
    const style = getComputedStyle(root());
    return Object.fromEntries(names.map((name) => [name, style.getPropertyValue(`--${name}`).trim()]));
}

// Ink spreading from the toggle: a circular view transition when supported.
export function toggleTheme(origin) {
    const next = getTheme() === "dark" ? "light" : "dark";
    try {
        localStorage.setItem("theme", next);
    } catch {
        // storage can be unavailable (private mode); the toggle still works
    }

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!document.startViewTransition || reduceMotion) {
        applyTheme(next);
        return;
    }

    const x = origin?.x ?? window.innerWidth - 40;
    const y = origin?.y ?? 28;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const transition = document.startViewTransition(() => applyTheme(next));
    transition.ready
        .then(() => {
            root().animate(
                {clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`]},
                {duration: 700, easing: "cubic-bezier(.65,0,.25,1)", pseudoElement: "::view-transition-new(root)"},
            );
        })
        .catch(() => {});
}

// Follow the OS setting until the visitor picks a theme explicitly.
if (typeof window !== "undefined" && window.matchMedia) {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", (event) => {
        let saved = null;
        try {
            saved = localStorage.getItem("theme");
        } catch {
            saved = null;
        }
        if (!saved) applyTheme(event.matches ? "dark" : "light");
    });
}
