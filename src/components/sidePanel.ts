import { createContext } from 'react';

// Nuova spesa beside the page on wide windows (31 December, chosen among six drawings): the page stays in view and in use while the form
// is filled in. Next to the drawer (244), the margins (28) and the panel at its narrowest (480), the page keeps about the room it has on
// the narrowest desktop window (1024), 40 less at most: from 1520 a 1920 screen at 125 % lost the panel to the window's borders (1502).
export const sideFrom = 1480;
export const sideWidth = 'clamp(480px, 30vw, 600px)';

// True inside the panel, also through the portals: its screens (date, category, AI) cover the panel and not the page.
export const InSidePanel = createContext(false);

export const pagePanel = '[data-app-panel]', sidePanel = '[data-side-panel]';
