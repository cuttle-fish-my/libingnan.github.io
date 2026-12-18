import {ArrowUp} from "lucide-react";
import {links, profile} from "../data.js";
import Cuttlefish from "./Cuttlefish.jsx";
import Email from "./Email.jsx";
import {LinkIcon} from "./Icons.jsx";
import {external} from "../lib/links.js";

const BUILT = new Date(import.meta.env.VITE_BUILD_DATE ?? Date.now()).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
});

export default function Footer() {
    return (
        <footer className="footer" id="contact">
            <div className="wrap">
                <div className="footer__cta">
                    <p className="eyebrow">Get in touch</p>
                    <p className="footer__email">
                        <Email/>
                    </p>
                    <p className="footer__note">Spelled out to keep the spam bots guessing.</p>
                    <ul className="footer__links">
                        {links.map((link) => (
                            <li key={link.label}>
                                <a href={link.href} {...external(link.href)}>
                                    <LinkIcon name={link.icon}/>
                                    {link.label}
                                </a>
                            </li>
                        ))}
                        <li>
                            <a href={profile.cvUrl} target="_blank" rel="noreferrer">
                                <LinkIcon name="cv"/>
                                CV
                            </a>
                        </li>
                    </ul>
                </div>

                <Cuttlefish/>

                <div className="footer__bottom">
                    <span>© {new Date().getFullYear()} {profile.name}</span>
                    <span>Last updated {BUILT}</span>
                    <a href="#top">
                        Back to top
                        <ArrowUp aria-hidden="true"/>
                    </a>
                </div>
            </div>
        </footer>
    );
}
