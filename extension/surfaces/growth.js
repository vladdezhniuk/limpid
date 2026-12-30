// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import Graphene from 'gi://Graphene';

// The size a menu grows from and shrinks to.
const SMALL = 0.6;

// A soft spring: a menu gets a little larger than it is, and settles.
const SPRING = [{x: 0.25, y: 1.35}, {x: 0.5, y: 1}];

// The part of the time in which a menu that opens becomes opaque. The shell lets it
// take clicks from then on.
const FADE_IN = 0.25;

/**
 * Makes a menu grow out of what was clicked. The place of both is known only when the
 * menu is laid out.
 *
 * @param {BoxPointer} pointer
 */
export function aim(pointer) {
    const {_sourceExtents: source} = pointer;
    if (!source)
        return;
    const box = pointer.get_allocation_box();
    const [parentX, parentY] = pointer.get_parent().get_transformed_position();
    const {x, y} = source.get_center();
    pointer.set_pivot_point(
        Math.clamp((x - parentX - box.x1) / box.get_width(), 0, 1),
        Math.clamp((y - parentY - box.y1) / box.get_height(), 0, 1));
}

/**
 * Turns the animation of a menu that has just begun to open, from hardly more than a
 * fade, into growth. The shell keeps running it, and knows when it is over.
 *
 * @param {BoxPointer} pointer
 */
export function grow(pointer) {
    for (const transition of getScaling(pointer)) {
        transition.set_from(SMALL);
        transition.set_cubic_bezier_progress(...SPRING.map(point => new Graphene.Point(point)));
    }
    const fade = pointer.get_transition('opacity');
    fade?.set_duration(fade.duration * FADE_IN);
}

/**
 * The same for a menu that has just begun to close.
 *
 * @param {BoxPointer} pointer
 */
export function shrink(pointer) {
    aim(pointer);
    for (const transition of getScaling(pointer)) {
        transition.set_to(SMALL);
        transition.set_progress_mode(Clutter.AnimationMode.EASE_IN_OUT_CUBIC);
    }
    pointer.get_transition('opacity')?.set_progress_mode(Clutter.AnimationMode.EASE_IN_QUINT);
}

/**
 * @param {BoxPointer} pointer
 * @returns {Clutter.Transition[]} none if the menu is not animated, or if the user
 *   wants less motion
 */
function getScaling(pointer) {
    return ['scale-x', 'scale-y'].map(name => pointer.get_transition(name)).filter(t => t);
}
