import {Fragment, useEffect, useState} from "react";
import {ArrowUpRight, CornerDownRight} from "lucide-react";
import {experience, news, papers, SELF} from "../data.js";
import {external} from "../lib/links.js";

export function Section({id, num, title, aside, children}) {
    return (
        <section className="section" id={id} aria-labelledby={`${id}-title`}>
            <div className="wrap section__grid">
                <header className="section__head">
                    <span className="section__num">§ {num}</span>
                    <h2 className="section__title" id={`${id}-title`}>
                        {title}
                    </h2>
                    {aside && <p className="section__aside">{aside}</p>}
                </header>
                <div className="section__body">{children}</div>
            </div>
        </section>
    );
}

/* ---------- News ---------- */

const NEWS_PREVIEW = 5;
const slug = (s) => s.toLowerCase().replace(/\s+/g, "-");

export function News() {
    const [open, setOpen] = useState(false);
    const shown = open ? news : news.slice(0, NEWS_PREVIEW);

    return (
        <>
            <ol className="news">
                {shown.map((item) => {
                    const target = item.paper ? `#p-${item.paper}` : item.href;
                    return (
                        <li className="news__item" key={`${item.date}-${item.text}`}>
                            <time className="news__date">{item.date}</time>
                            <span className="news__type" data-type={slug(item.type)}>
                                {item.type}
                            </span>
                            <p className="news__text">
                                {target ? (
                                    <a href={target}>
                                        {item.text}
                                        <CornerDownRight className="news__jump" aria-hidden="true"/>
                                    </a>
                                ) : (
                                    item.text
                                )}
                            </p>
                        </li>
                    );
                })}
            </ol>
            {news.length > NEWS_PREVIEW && (
                <button type="button" className="more" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
                    {open ? "Show fewer" : `Show all ${news.length}`}
                    <span aria-hidden="true">{open ? "↑" : "↓"}</span>
                </button>
            )}
        </>
    );
}

/* ---------- Publications ---------- */

const isFirstAuthor = (paper) => paper.authors[0]?.label.replace("*", "") === SELF;
const hasEqualContribution = (paper) => paper.authors.some((a) => a.label.endsWith("*"));

function Author({author}) {
    const equal = author.label.endsWith("*");
    const name = author.label.replace(/\*$/, "");
    const inner = (
        <>
            {name}
            {equal && <sup>*</sup>}
        </>
    );
    if (name === SELF) return <strong className="self">{inner}</strong>;
    return author.href ? (
        <a href={author.href} target="_blank" rel="noreferrer">
            {inner}
        </a>
    ) : (
        <span>{inner}</span>
    );
}

function Paper({paper}) {
    const main = paper.links[0];
    return (
        <li className={`pub${paper.featured ? " pub--featured" : ""}`} id={`p-${paper.id}`}>
            <div className="pub__meta">
                <span className={`pub__venue${paper.peerReviewed ? " is-reviewed" : ""}`}>{paper.venue}</span>
                {paper.featured && <span className="pub__flag">Featured</span>}
            </div>
            <h4 className="pub__title">
                {main ? (
                    <a href={main.href} target="_blank" rel="noreferrer">
                        {paper.title}
                    </a>
                ) : (
                    paper.title
                )}
            </h4>
            <p className="pub__authors">
                {paper.authors.map((author, i) => (
                    <Fragment key={`${author.label}-${i}`}>
                        <Author author={author}/>
                        {i < paper.authors.length - 1 && ", "}
                    </Fragment>
                ))}
                {hasEqualContribution(paper) && <span className="pub__note"> (*equal contribution)</span>}
            </p>
            <div className="pub__foot">
                {paper.links.length > 0 && (
                    <ul className="pub__links">
                        {paper.links.map((link) => (
                            <li key={link.label}>
                                <a href={link.href} {...external(link.href)}>
                                    {link.label}
                                    <ArrowUpRight aria-hidden="true"/>
                                </a>
                            </li>
                        ))}
                    </ul>
                )}
                <p className="pub__tags">{paper.tags.join(" / ")}</p>
            </div>
        </li>
    );
}

export function Publications() {
    const [filter, setFilter] = useState("all");
    const firstCount = papers.filter(isFirstAuthor).length;

    // A news link may point at a paper hidden by the filter.
    useEffect(() => {
        const reveal = () => {
            const id = window.location.hash.replace(/^#p-/, "");
            const paper = papers.find((p) => p.id === id);
            if (paper && !isFirstAuthor(paper)) setFilter("all");
        };
        window.addEventListener("hashchange", reveal);
        return () => window.removeEventListener("hashchange", reveal);
    }, []);

    const visible = papers.filter((p) => filter === "all" || isFirstAuthor(p));
    const years = [...new Set(visible.map((p) => p.year))].sort((a, b) => b - a);

    return (
        <>
            <div className="pubs__bar">
                <div className="seg" role="radiogroup" aria-label="Filter publications">
                    {[
                        ["all", "All", papers.length],
                        ["first", "First author", firstCount],
                    ].map(([key, label, count]) => (
                        <button
                            key={key}
                            type="button"
                            role="radio"
                            aria-checked={filter === key}
                            className="seg__item"
                            onClick={() => setFilter(key)}
                        >
                            {label}
                            <span className="seg__count">{count}</span>
                        </button>
                    ))}
                </div>
                <p className="pubs__legend">
                    <span className="venue-key is-reviewed">peer-reviewed</span>
                    <span className="venue-key">preprint</span>
                </p>
            </div>

            {years.map((year) => {
                const items = visible
                    .filter((p) => p.year === year)
                    .sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
                return (
                    <div className="pubs__year" key={year}>
                        <h3 className="pubs__yearlabel">
                            <span>{year}</span>
                            <small>
                                {items.length} {items.length === 1 ? "paper" : "papers"}
                            </small>
                        </h3>
                        <ol className="pubs__list">
                            {items.map((paper) => (
                                <Paper key={paper.id} paper={paper}/>
                            ))}
                        </ol>
                    </div>
                );
            })}
        </>
    );
}

/* ---------- Experience ---------- */

export function Experience() {
    return (
        <ol className="exp">
            {experience.map((item) => (
                <li className="exp__item" key={`${item.org}-${item.date}`}>
                    <span className="exp__date">{item.date}</span>
                    <div className="exp__main">
                        <h3 className="exp__org">{item.org}</h3>
                        <p className="exp__role">
                            {item.role}
                            {item.location && <span className="exp__loc"> · {item.location}</span>}
                        </p>
                    </div>
                    {item.mentors?.length > 0 && (
                        <p className="exp__mentors">
                            <span className="exp__mentors-label">Mentored by</span>
                            {item.mentors.map((m, i) => (
                                <Fragment key={m.label}>
                                    <a href={m.href} target="_blank" rel="noreferrer">
                                        {m.label}
                                    </a>
                                    {i < item.mentors.length - 1 && ", "}
                                </Fragment>
                            ))}
                        </p>
                    )}
                </li>
            ))}
        </ol>
    );
}
