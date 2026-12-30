// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';

import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const BLUR_RADIUS = 88;

// The blurred wallpaper is this many times smaller than the screen. Nobody can
// tell, and the overview fills whole monitors with it on every frame.
const BLUR_SCALE = 4;

// How much of its brightness the wallpaper keeps in the overview.
const OVERVIEW_BRIGHTNESS = 0.62;

/**
 * The wallpaper for panes to copy:
 *
 *   sharp     as it is
 *   blurred   out of focus. It is blurred once and then only copied, however
 *             many panes and windows show it
 *   overview  what lies under everything in the overview: the blurred one, darker,
 *             so that the dash has something to refract. Without glass in the
 *             overview, the flat colour of the shell
 *
 * The shell's own wallpaper will not do: what windows cover of it is left
 * unpainted, and a copy would have the same holes.
 */
export class Wallpaper {
    /**
     * @param {object} params
     * @param {boolean} params.isInOverview - whether the overview shows the wallpaper
     */
    constructor({isInOverview}) {
        this._isInOverview = isInOverview;
        this._managers = [];

        // The first two are never on screen themselves, only their copies are.
        this.sharp = new Clutter.Actor({name: 'limpid-sharp', visible: false});
        this.blurred = new Clutter.Actor({name: 'limpid-blurred', visible: false});
        this.overview = new Clutter.Actor({name: 'limpid-glass-overview'});
    }

    enable() {
        const {overviewGroup} = Main.layoutManager;
        Main.uiGroup.insert_child_at_index(this.sharp, 0);
        Main.uiGroup.insert_child_at_index(this.blurred, 0);
        overviewGroup.insert_child_at_index(this.overview, 0);
        if (!this._isInOverview) {
            const update = () => this.overview.set_background_color(
                overviewGroup.get_theme_node().get_background_color());
            overviewGroup.connectObject('style-changed', update, this.overview);
            update();
        }

        Main.layoutManager.connectObject('monitors-changed', () => this._build(), this);
        this._build();
    }

    disable() {
        Main.layoutManager.disconnectObject(this);
        this._clear();
        this.overview.destroy();
        this.blurred.destroy();
        this.sharp.destroy();
    }

    _clear() {
        this._managers.forEach(manager => manager.destroy());
        this._managers = [];
        this.overview.destroy_all_children();
        this.blurred.destroy_all_children();
        this.sharp.destroy_all_children();
    }

    // One monitor at a time, so that neither a neighbour nor the empty space
    // beside a smaller monitor leaks into the blur at the edges.
    _build() {
        this._clear();
        for (const actor of [this.sharp, this.blurred, this.overview])
            actor.set_size(global.stage.width, global.stage.height);

        for (const {index, x, y, width, height} of Main.layoutManager.monitors) {
            const sharp = new Clutter.Actor({x, y, width, height});
            this.sharp.add_child(sharp);
            this._managers.push(new Background.BackgroundManager({
                container: sharp,
                monitorIndex: index,
                controlPosition: false,
            }));

            this.blurred.add_child(this._makeBlurredCopy(sharp));
            if (this._isInOverview)
                this.overview.add_child(this._makeBlurredCopy(sharp, OVERVIEW_BRIGHTNESS));
        }
    }

    _makeBlurredCopy(sharp, brightness = 1) {
        const {x, y, width, height} = sharp;
        const copy = new Clutter.Actor({
            x, y,
            width: width / BLUR_SCALE,
            height: height / BLUR_SCALE,
            scale_x: BLUR_SCALE,
            scale_y: BLUR_SCALE,
            clip_to_allocation: true,
        });
        copy.add_child(new Clutter.Clone({
            source: sharp,
            scale_x: 1 / BLUR_SCALE,
            scale_y: 1 / BLUR_SCALE,
        }));
        copy.add_effect(new Shell.BlurEffect({
            mode: Shell.BlurMode.ACTOR,
            radius: BLUR_RADIUS / BLUR_SCALE,
            brightness,
        }));
        return copy;
    }
}
