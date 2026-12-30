// SPDX-License-Identifier: GPL-2.0-or-later

import * as AppDisplay from 'resource:///org/gnome/shell/ui/appDisplay.js';
import {Dash} from 'resource:///org/gnome/shell/ui/dash.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import * as Materials from '../glass/materials.js';

/** The dash, and the folders in the grid of applications. */
export class Overview {
    constructor({hooks, panes, wallpaper}) {
        this._hooks = hooks;
        this._panes = panes;
        this._wallpaper = wallpaper;
    }

    enable() {
        const {_overview: contents} = Main.overview;
        const background = {source: this._wallpaper.overview};

        // Extensions that bring a dock of their own, such as Dash to Dock, put
        // something else in the place of Main.overview.dash.
        const dash = contents.controls.get_children().find(child => child instanceof Dash);
        if (dash)
            this._panes.addInside(dash._background, Materials.DASH, [background], dash);

        this._hooks.after(AppDisplay.AppFolderDialog.prototype, 'popup', ({_viewBox}) => {
            this._panes.addInside(_viewBox, Materials.FOLDER, [background, {source: contents}]);
        });
    }
}
