import {useEffect, useState} from "react";
import {links, profile} from "../data.js";
import DiffusionPortrait from "./DiffusionPortrait.jsx";
import Email from "./Email.jsx";
import {LinkIcon} from "./Icons.jsx";
import {external} from "../lib/links.js";

function LocalTime({timeZone}) {
    const [now, setNow] = useState(() => new Date());

    useEffect(() => {
        const id = setInterval(() => setNow(new Date()), 20_000);
        return () => clearInterval(id);
    }, []);

    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZoneName: "short",
    }).formatToParts(now);
    const get = (type) => parts.find((p) => p.type === type)?.value ?? "";
    const hour = Number(get("hour"));
    const asleep = hour >= 1 && hour < 8;

    return (
        <span className="localtime" title={`Local time in ${profile.location}`}>
            <span className="localtime__dot" data-asleep={asleep} aria-hidden="true"/>
            {get("hour")}:{get("minute")} {get("timeZoneName")}
            {asleep && <span className="localtime__note"> · probably asleep</span>}
        </span>
    );
}

export default function Hero() {
    return (
        <section className="hero wrap" id="top" aria-labelledby="hero-name">
            <div className="hero__head">
                <p className="eyebrow">{profile.role}</p>
                <h1 className="hero__name" id="hero-name">
                    {profile.name}
                </h1>
                <p className="hero__tagline">{profile.tagline}.</p>
            </div>

            <div className="hero__figure">
                <DiffusionPortrait/>
            </div>

            <div className="hero__body">
                <p className="hero__intro">
                    Hi! I&apos;m a PhD student at UC San Diego, working with{" "}
                    <a href={profile.advisor.href} target="_blank" rel="noreferrer">
                        {profile.advisor.label}
                    </a>
                    . Previously, I completed my bachelor&apos;s in Computer Science at ShanghaiTech University. My
                    research focuses on generative models and controllable image and video generation. I&apos;m
                    passionate about turning ambitious research ideas into useful creative systems.
                </p>

                <ul className="contact">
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

                <p className="hero__meta">
                    <span>{profile.location}</span>
                    <LocalTime timeZone={profile.timeZone}/>
                    <span className="hero__email">
                        <LinkIcon name="mail"/>
                        <Email/>
                    </span>
                </p>
            </div>
        </section>
    );
}
