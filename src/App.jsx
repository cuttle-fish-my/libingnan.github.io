import Header from "./components/Header.jsx";
import Hero from "./components/Hero.jsx";
import Footer from "./components/Footer.jsx";
import {Experience, News, Publications, Section} from "./components/Sections.jsx";

export default function App() {
    return (
        <>
            <a className="skip-link" href="#main">
                Skip to content
            </a>
            <Header/>
            <main id="main">
                <Hero/>
                <Section id="news" num="01" title="News">
                    <News/>
                </Section>
                <Section
                    id="publications"
                    num="02"
                    title="Publications"
                    aside="Generative models, controllability, and robust visual understanding."
                >
                    <Publications/>
                </Section>
                <Section id="experience" num="03" title="Experience">
                    <Experience/>
                </Section>
            </main>
            <Footer/>
        </>
    );
}
