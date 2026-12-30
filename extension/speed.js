// SPDX-License-Identifier: GPL-2.0-or-later

// How many times slower or faster than usual the ends of a slider are.
const FARTHEST = 5;

/**
 * The settings window shows what the shell does, so both of them ask here.
 *
 * @param {number} value - of popup-speed or hover-speed
 * @returns {number} how many times longer than usual it takes
 */
export function getSlowdown(value) {
    return FARTHEST ** (1 - value / 50);
}
