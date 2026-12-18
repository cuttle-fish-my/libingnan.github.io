import {FileDown, Github, GraduationCap, Linkedin, Mail} from "lucide-react";

const ICONS = {
    mail: Mail,
    scholar: GraduationCap,
    github: Github,
    linkedin: Linkedin,
    cv: FileDown,
};

export function LinkIcon({name}) {
    const Icon = ICONS[name];
    return Icon ? <Icon aria-hidden="true"/> : null;
}
