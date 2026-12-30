// SPDX-License-Identifier: GPL-2.0-or-later

import St from 'gi://St';

import {WindowPreview} from 'resource:///org/gnome/shell/ui/windowPreview.js';
import {WorkspaceBackground} from 'resource:///org/gnome/shell/ui/workspace.js';

import {RoundingEffect} from '../glass/rounding.js';

const STYLE_CLASS = 'limpid-window';

// Room around a window for its shadow.
const BLEED = 32;

// Below an effect the compositor does not see how far a window is scaled down. If it
// lies exactly on the pixels of the screen, it is taken for one of full size, and its
// pixels are left out instead of blended: text gets ragged. This shift is too small to
// be seen, but it is not nothing.
const NUDGE = 0.01;

const addBleed = ({width, height}) => [width + 2 * BLEED, height + 2 * BLEED];

/**
 * An effect paints into a texture of the size of its actor. Windows change their size
 * with every frame while the overview opens, and a new texture for each frame would
 * fill up the memory of the graphics card. So a texture has the full size of its
 * window, or a half of it, or a quarter.
 *
 * @param {number} length - what has to fit in
 * @param {number} full - the same at the full size of the window
 * @returns {number}
 */
function getTextureLength(length, full) {
    // Rounded, or a full length with an error in the last digit would take two.
    const halvings = Math.floor(Math.log2(full / Math.round(length)));
    return Math.ceil(full / 2 ** halvings);
}

/**
 * The windows in the overview, and the desktop behind them. Many applications draw
 * square windows, and maximized ones always are. Here all get the same corners,
 * which grow as the overview opens: outside it, windows are as they were.
 */
export class WindowPreviews {
    constructor({hooks}) {
        this._previews = new Map();
        this._hooks = hooks;
        // An effect keeps its last texture until the garbage collector finds it, which
        // knows nothing of the memory on the graphics card. The shell makes new previews
        // each time the overview opens, so they take over the effects of the last ones.
        this._spareEffects = [];
    }

    enable() {
        // The shell calls this while it makes a preview, and again for its dialogs. It
        // makes all of them anew each time the overview opens.
        this._hooks.after(WindowPreview.prototype, '_addWindow', preview => this._round(preview));
        this._hooks.after(WorkspaceBackground.prototype, '_updateBorderRadius', background => {
            const {_bgManager, _stateAdjustment} = background;
            _bgManager.backgroundActor.content.rounded_clip_radius =
                this._getRadius(background) * _stateAdjustment.value;
        });
    }

    disable() {
        for (const preview of [...this._previews.keys()])
            this._restore(preview);
        this._spareEffects = [];
    }

    _round(preview) {
        if (this._previews.has(preview))
            return;

        const {windowContainer, _overviewAdjustment: state} = preview;
        const effect = this._spareEffects.pop() ?? new RoundingEffect(BLEED);
        this._previews.set(preview, {effect, windowContainer, state});
        preview.connectObject('destroy', () => this._restore(preview), effect);

        const updateArea = () => {
            effect.enabled = windowContainer.width > 0 && windowContainer.height > 0;
            const area = addBleed(windowContainer);
            const full = addBleed(preview.boundingBox);
            const painted = area.map((length, i) => getTextureLength(length, full[i]));
            windowContainer.set_clip(-BLEED, -BLEED, ...painted);
            effect.setArea(...area, painted);
        };
        // The state is 1 with the windows side by side and 2 in the grid of
        // applications.
        const updateRadius = () =>
            effect.setRadius(this._getRadius(preview) * Math.min(state.value, 1));

        windowContainer.connectObject('notify::allocation', updateArea, effect);
        state.connectObject('notify::value', updateRadius, effect);
        preview.connectObject('style-changed', updateRadius, effect);

        preview.add_style_class_name(STYLE_CLASS);
        windowContainer.translation_x = NUDGE;
        // Nothing can be painted into a texture without a size. The container gets its
        // own with the first layout, and the window of an application that has just
        // started may take even longer.
        effect.enabled = false;
        windowContainer.add_effect(effect);
    }

    _restore(preview) {
        // A preview that is being destroyed has already let go of its container.
        const {effect, windowContainer, state} = this._previews.get(preview);
        this._previews.delete(preview);

        [preview, windowContainer, state].forEach(object => object.disconnectObject(effect));
        windowContainer.remove_effect(effect);
        windowContainer.remove_clip();
        windowContainer.translation_x = 0;
        preview.remove_style_class_name(STYLE_CLASS);
        this._spareEffects.push(effect);
    }

    _getRadius(widget) {
        return widget.get_stage()
            ? widget.get_theme_node().get_border_radius(St.Corner.TOPLEFT) : 0;
    }
}
