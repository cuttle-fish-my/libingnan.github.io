import {StrictMode} from "react";
import {createRoot} from "react-dom/client";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./styles.css";
import App from "./App.jsx";

createRoot(document.getElementById("root")).render(
    <StrictMode>
        <App/>
    </StrictMode>,
);

console.log(
    "%c  ><(((º>  %c hi! the toys on this page live in src/components — a diffusion sampler and a cuttlefish.",
    "color:#e8541e;font-weight:bold",
    "color:inherit",
);
