import { useGSAP } from '@gsap/react';
import gsap from 'gsap';

gsap.registerPlugin(useGSAP);

/** Animations go inside gsap.matchMedia() with this, so people who asked their
    device for less motion get none. */
export const motionAllowed = '(prefers-reduced-motion: no-preference)';

export { gsap, useGSAP };
