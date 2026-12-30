// SPDX-License-Identifier: GPL-2.0-or-later

// What a material keeps of its blur, its tint, its limit on brightness and the coloured
// fringe of its rim at the ends of the transparency setting. Clear glass has to let the
// light through as well, or it is only dark instead of frosted; and with a sharp picture
// behind it a wide fringe turns into rainbows.
const FROSTED = {blur: 1.6, tint: 2.2, ceiling: 1, fringe: 1};
const CLEAR = {blur: 0.06, tint: 0.08, ceiling: 1.5, fringe: 0.25};

// Glass that hides everything behind it is not glass any more.
const MAX_TINT = 0.9;

// How wide the rim gets at most, and how far it bends the light, compared with the
// design.
const STRONGEST = {bezel: 1.6, depth: 2.4};

/**
 * Turns the value of a slider into a factor, which is 1 in the middle.
 *
 * @param {number} value - from 0 to 100
 * @param {number} lowest - the factor at 0
 * @param {number} highest - the factor at 100
 * @returns {number}
 */
function toFactor(value, lowest, highest) {
    const way = value / 50 - 1;
    return 1 + way * (way < 0 ? 1 - lowest : highest - 1);
}

/**
 * The last bit of blur makes the most difference, so the slider slows down towards the
 * clear end.
 *
 * @param {number} value - from 0 to 100
 * @returns {number} the same up to the middle, and at 100
 */
function easeOut(value) {
    return value <= 50 ? value : 100 - 50 * ((100 - value) / 50) ** 1.6;
}

/**
 * Changes a material to the taste of the user.
 *
 * @param {Material} material
 * @param {Gio.Settings} settings
 * @returns {Material}
 */
export function tune(material, settings) {
    const transparency = settings.get_int('transparency');
    const refraction = settings.get_int('refraction');
    const [red, green, blue, amount] = material.tint;
    const share = name => toFactor(easeOut(transparency), FROSTED[name], CLEAR[name]);

    return {
        ...material,
        blur: material.blur * share('blur'),
        tint: [red, green, blue, Math.min(amount * share('tint'), MAX_TINT)],
        ceiling: material.ceiling * share('ceiling'),
        fringe: material.fringe * share('fringe'),
        bezel: material.bezel * toFactor(refraction, 1, STRONGEST.bezel),
        depth: material.depth * toFactor(refraction, 0, STRONGEST.depth),
    };
}
