// Open off-site links in a new tab; keep in-page anchors as they are.
export function external(href) {
    return href.startsWith("http") ? {target: "_blank", rel: "noreferrer"} : {};
}
