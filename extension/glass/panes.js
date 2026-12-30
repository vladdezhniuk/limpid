// SPDX-License-Identifier: GPL-2.0-or-later

import {getRectInParent} from './actors.js';
import {getScreenBehind} from './layers.js';
import {tune} from './look.js';
import {Pane} from './pane.js';

/** Every pane there is, by the widget it lies under. */
export class Panes {
    /** @param {Gio.Settings} settings */
    constructor(settings) {
        this._settings = settings;
        this._panes = new Map();
    }

    destroy() {
        for (const pane of [...this._panes.values()])
            pane.destroy();
    }

    /**
     * @param {Clutter.Actor} widget
     * @returns {Pane|undefined}
     */
    get(widget) {
        return this._panes.get(widget);
    }

    /**
     * Makes the pane for a widget, once.
     *
     * @param {Clutter.Actor} widget - the pane goes away together with it
     * @param {object} params - see Pane
     * @param {function(Pane)} insert - puts the new pane in its place
     */
    add(widget, params, insert) {
        if (this._panes.has(widget))
            return;

        const getMaterial = () => tune(params.material, this._settings);
        const pane = new Pane({...params, material: getMaterial()});
        const update = () => pane.setMaterial(getMaterial());
        this._settings.connectObject(
            'changed::transparency', update,
            'changed::refraction', update, pane);

        this._panes.set(widget, pane);
        pane.connect('destroy', () => this._panes.delete(widget));
        widget.connectObject('destroy', () => pane.destroy(), pane);
        insert(pane);
    }

    /**
     * The usual case: a pane exactly as large as the widget and right below it.
     *
     * @param {St.Widget} widget
     * @param {Material} material
     * @param {object} options
     * @param {Layer[]} options.behind
     * @param {function(Pane)} options.insert - for when the parent of the widget lays
     *   out nothing but the widget
     */
    addBelow(widget, material, {
        behind = getScreenBehind(),
        insert = pane => widget.get_parent().insert_child_below(pane, widget),
    } = {}) {
        this.add(widget, {
            material,
            behind,
            shape: widget,
            contents: widget,
            follow: [widget],
            getRect: () => getRectInParent(widget),
        }, insert);
    }

    /**
     * For a widget whose parent lays out nothing but the widget, or that moves
     * within it: the pane goes into the widget, under its contents.
     *
     * @param {St.Widget} widget
     * @param {Material} material
     * @param {Layer[]} behind
     * @param {St.Widget} contents - what lies on the pane, if it is not in the widget
     */
    addInside(widget, material, behind, contents = widget) {
        this.add(widget, {
            material,
            behind,
            shape: widget,
            contents,
            follow: [widget],
            getRect: () => ({...getRectInParent(widget), x: 0, y: 0}),
        }, pane => widget.insert_child_at_index(pane, 0));
    }
}
