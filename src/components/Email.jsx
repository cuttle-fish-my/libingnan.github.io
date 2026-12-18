import {profile} from "../data.js";

// Plain text on purpose: no mailto: link, no "@", nothing for scrapers to harvest.
export default function Email({className = ""}) {
    const {user, domain, tld} = profile.email;
    return (
        <span className={`email ${className}`.trim()}>
            {user}
            <span className="email__sep"> [at] </span>
            {domain}
            <span className="email__sep"> [dot] </span>
            {tld}
        </span>
    );
}
