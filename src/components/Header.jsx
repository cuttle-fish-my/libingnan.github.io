import {useEffect, useState} from "react";
import {Download} from "lucide-react";
import {profile} from "../data.js";
import {toggleTheme, useTheme} from "../lib/theme.js";

const NAV = [
    {id: "news", num: "01", label: "News"},
    {id: "publications", num: "02", label: "Publications"},
    {id: "experience", num: "03", label: "Experience"},
];

function ThemeToggle() {
    const dark = useTheme() === "dark";
    const label = dark ? "Switch to light theme" : "Switch to dark theme";
    return (
        <button
            type="button"
            className="theme-toggle"
            aria-label={label}
            title={label}
            onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                toggleTheme({x: rect.left + rect.width / 2, y: rect.top + rect.height / 2});
            }}
        >
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.5"/>
                <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>
            </svg>
        </button>
    );
}

export default function Header() {
    const [scrolled, setScrolled] = useState(false);
    const [active, setActive] = useState("");

    useEffect(() => {
        const onScroll = () => setScrolled(window.scrollY > 4);
        onScroll();
        window.addEventListener("scroll", onScroll, {passive: true});

        const io = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    if (entry.isIntersecting) setActive(entry.target.id);
                    else setActive((current) => (current === entry.target.id ? "" : current));
                }
            },
            {rootMargin: "-40% 0px -55% 0px"},
        );
        NAV.forEach(({id}) => {
            const el = document.getElementById(id);
            if (el) io.observe(el);
        });

        return () => {
            window.removeEventListener("scroll", onScroll);
            io.disconnect();
        };
    }, []);

    return (
        <header className="topbar" data-scrolled={scrolled}>
            <div className="wrap topbar__inner">
                <a className="wordmark" href="#top" aria-label={`${profile.name}, back to top`}>
                    {profile.name}
                    <span className="wordmark__dot" aria-hidden="true"/>
                </a>
                <nav className="topnav" aria-label="Sections">
                    {NAV.map((item) => (
                        <a key={item.id} href={`#${item.id}`} aria-current={active === item.id ? "true" : undefined}>
                            <span className="topnav__num">{item.num}</span>
                            {item.label}
                        </a>
                    ))}
                </nav>
                <div className="topbar__actions">
                    <a className="cv-link" href={profile.cvUrl} target="_blank" rel="noreferrer">
                        <Download aria-hidden="true"/>
                        CV
                    </a>
                    <ThemeToggle/>
                </div>
            </div>
        </header>
    );
}
