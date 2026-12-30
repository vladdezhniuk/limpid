// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * What a kind of surface is made of, before look.js changes it to the taste of the
 * user. All lengths are logical pixels.
 *
 * @typedef {object} Material
 * @property {number} blur - radius of the blur; 0 when what is behind is blurred
 *   already
 * @property {number} bezel - width of the curved rim that bends the light
 * @property {number} depth - how far the rim pulls the picture in
 * @property {number} fringe - how far apart the rim bends red and blue, compared with
 *   how far it bends the light at all
 * @property {number[]} tint - colour laid over the picture, and how much of it;
 *   light glass takes white instead of this colour
 * @property {number} ceiling - the brightest the glass may get, so that white text
 *   stays readable over a white window
 * @property {number} saturation - of the picture; 1 leaves its colours as they are
 * @property {number} lift - how much lighter than black the glass is over a black
 *   window
 * @property {number} glare - strength of the light caught by the rim
 * @property {number} shadow - strength of the shadow under the glass
 * @property {number} bleed - room around the glass for the shadow, and for the rim to
 *   look past its edge
 * @property {number} corner - 2 for corners that are circles, up to 3 for ones that
 *   bend gently
 */

// How much of the picture a blur leaves, from the dash, which only shows, to what there
// is a lot to read on.
const FAINT = 6;
const LIGHT = 16;
const MEDIUM = 28;
const HEAVY = 40;
const DEEP = 64;

// The rims, from what is as low as a line of text to what is as large as a dialog.
const SMALL_RIM = {bezel: 15, depth: 24};
const NARROW_RIM = {bezel: 20, depth: 38};
const RIM = {bezel: 24, depth: 44};
const WIDE_RIM = {bezel: 28, depth: 50};

// Dark glass is tinted with ink, and glass that is to look bright with milk.
const ink = amount => [0.12, 0.12, 0.15, amount];
const milk = amount => [1, 1, 1, amount];

/** @type {Material} */
const BASE = {
    ...RIM,
    blur: LIGHT,
    fringe: 0.05,
    tint: ink(0.24),
    ceiling: 0.44,
    saturation: 1.5,
    lift: 0.07,
    glare: 0.65,
    shadow: 0.36,
    bleed: 28,
    corner: 2.5,
};

export const PILL = {...BASE, ...SMALL_RIM, blur: FAINT, glare: 0.5, shadow: 0.18};
export const DASH = {...BASE, ...WIDE_RIM, blur: FAINT, tint: milk(0.08), ceiling: 0.6};
export const OSD = {...BASE, ...WIDE_RIM};
export const TILE_PREVIEW = {...BASE, blur: MEDIUM, tint: milk(0.08), ceiling: 0.5};

// What there is more to read on is darker.
export const MENU = {...BASE, blur: HEAVY, tint: ink(0.34), ceiling: 0.40};
export const BANNER = {...MENU, ...NARROW_RIM, blur: MEDIUM};
export const DIALOG = {...MENU, ...WIDE_RIM, tint: ink(0.40), ceiling: 0.36};
export const FOLDER = {...DIALOG, blur: DEEP};

// In applications the corners are circles. They draw the shadow of a menu themselves, and
// their menus are often small.
const APPLICATION = {...MENU, shadow: 0, corner: 2};
export const APP_MENU = {...APPLICATION, ...SMALL_RIM};
export const SIDEBAR = {...APPLICATION, ...NARROW_RIM, blur: DEEP, bleed: 0};

// A flat sheet over the blurred wallpaper, with no rim to bend it.
export const BAR = {
    ...BASE,
    blur: 0,
    bezel: 1,
    depth: 0,
    glare: 0,
    shadow: 0,
    bleed: 0,
    lift: 0.03,
    corner: 2,
    tint: ink(0.62),
    ceiling: 0.26,
    saturation: 1.3,
};
