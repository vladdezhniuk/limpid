// SPDX-License-Identifier: GPL-2.0-or-later

import GObject from 'gi://GObject';

/** What every pane is called, to tell it from the widgets around it. */
export const PANE_NAME = 'limpid-pane';

/**
 * @typedef {object} Rect
 * @property {number} x
 * @property {number} y
 * @property {number} width
 * @property {number} height
 */

/**
 * @param {Clutter.Actor} actor
 * @returns {Rect} empty before the first layout
 */
export function getRectInParent(actor) {
    const box = actor.get_allocation_box();
    if (!Number.isFinite(box.x1) || !Number.isFinite(box.x2))
        return {x: 0, y: 0, width: 0, height: 0};
    return {x: box.x1, y: box.y1, width: box.get_width(), height: box.get_height()};
}

/**
 * Makes properties of one actor follow those of another.
 *
 * @param {Clutter.Actor} from
 * @param {Clutter.Actor} to
 * @param {string[]} properties
 */
export function bindProperties(from, to, ...properties) {
    for (const property of properties)
        from.bind_property(property, to, property, GObject.BindingFlags.SYNC_CREATE);
}
