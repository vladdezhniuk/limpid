// SPDX-License-Identifier: GPL-2.0-or-later

import Meta from 'gi://Meta';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

/**
 * Something that lies behind a pane, for the pane to copy.
 *
 * A pane must never copy a group it is in: it would be copying itself.
 *
 * @typedef {object} Layer
 * @property {Clutter.Actor} source - its parent has to start where the stage does,
 *   since the copy is placed by where the source is in its parent
 * @property {Clutter.Actor} [shownWith] - the actor whose visibility decides
 *   whether the source is on screen; the source itself by default
 */

/**
 * What lies behind a surface that is not itself a part of the overview.
 *
 * @returns {Layer[]} bottom first
 */
export function getScreenBehind() {
    return [
        {source: global.window_group},
        {source: Main.layoutManager.overviewGroup},
    ];
}

/**
 * What lies behind a surface that is itself among the windows: the wallpaper and
 * the windows that are below it now. Never any above it: two surfaces that show
 * each other would be drawn without end.
 *
 * @param {Clutter.Actor} actor - a child of the window group
 * @param {Wallpaper} wallpaper
 * @returns {Layer[]} bottom first
 */
export function getWindowsBehind(actor, wallpaper) {
    const stack = global.window_group.get_children();
    const windows = stack.slice(0, stack.indexOf(actor)).filter(
        other => other instanceof Meta.WindowActor && other.visible);
    return [
        {source: wallpaper.sharp, shownWith: actor},
        ...windows.map(source => ({source})),
    ];
}
