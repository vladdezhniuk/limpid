// SPDX-License-Identifier: GPL-2.0-or-later

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import * as Materials from '../glass/materials.js';

/** The banners of new notifications. */
export class Notifications {
    constructor({hooks, panes}) {
        this._hooks = hooks;
        this._panes = panes;
    }

    enable() {
        const addPane = ({_banner}) => this._panes.addBelow(_banner, Materials.BANNER);

        this._hooks.after(Main.messageTray, '_showNotification', addPane);
        if (Main.messageTray._banner)
            addPane(Main.messageTray);
    }
}
