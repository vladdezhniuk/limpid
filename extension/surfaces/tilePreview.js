// SPDX-License-Identifier: GPL-2.0-or-later

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {getRectInParent} from '../glass/actors.js';
import * as Materials from '../glass/materials.js';
import {getWindowsBehind} from '../glass/layers.js';

// Space between the glass and the area that the window is going to fill.
const INSET = 8;

/** Shows where a window will go when it is dragged to an edge of the screen. */
export class TilePreview {
    constructor({panes, wallpaper}) {
        this._panes = panes;
        this._wallpaper = wallpaper;
    }

    enable() {
        // The shell connected to this signal first, so its preview is there already.
        global.window_manager.connectObject(
            'show-tile-preview', () => this._addPane(Main.wm._tilePreview), this);
    }

    disable() {
        global.window_manager.disconnectObject(this);
        Main.wm._tilePreview?.disconnectObject(this);
    }

    _addPane(preview) {
        // The preview moves on every motion of the pointer, but opens only once.
        if (this._panes.get(preview))
            return;

        // The shell keeps the preview for the next time, when other windows may be
        // below it. So every time gets a pane of its own.
        preview.connectObject('hide', () => {
            preview.disconnectObject(this);
            this._panes.get(preview)?.destroy();
        }, this);

        this._panes.add(preview, {
            material: Materials.TILE_PREVIEW,
            behind: getWindowsBehind(preview, this._wallpaper),
            shape: preview,
            follow: [preview],
            getRect: () => {
                const {width, height} = getRectInParent(preview);
                return {
                    x: INSET,
                    y: INSET,
                    width: Math.max(width - 2 * INSET, 0),
                    height: Math.max(height - 2 * INSET, 0),
                };
            },
        }, pane => preview.add_child(pane));
    }
}
