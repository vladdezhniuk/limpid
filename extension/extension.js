// SPDX-License-Identifier: GPL-2.0-or-later

import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Corners} from './corners.js';
import {Panes} from './glass/panes.js';
import {Wallpaper} from './glass/wallpaper.js';
import {Hooks} from './hooks.js';
import {AppStyle} from './surfaces/appStyle.js';
import {AppWindows} from './surfaces/appWindows.js';
import {Menus} from './surfaces/menus.js';
import {MessageStacks} from './surfaces/messageStacks.js';
import {Notifications} from './surfaces/notifications.js';
import {Overview} from './surfaces/overview.js';
import {Popups} from './surfaces/popups.js';
import {TilePreview} from './surfaces/tilePreview.js';
import {TopBar} from './surfaces/topBar.js';
import {WindowPreviews} from './surfaces/windowPreviews.js';
import {Tempo} from './tempo.js';

// What can be of glass or not. The name is that of the setting, and with
// "limpid-" before it, of the class that all its rules in the stylesheets hang on.
const PLACES = {
    'glass-panel': [TopBar],
    'glass-overview': [Overview, WindowPreviews],
    'glass-menus': [Menus, MessageStacks],
    'glass-notifications': [Notifications],
    'glass-popups': [Popups, TilePreview],
    'glass-applications': [AppWindows, AppStyle],
};

/**
 * What a surface gets to work with. Its constructor only keeps them: all that it
 * does to the shell it does in enable(), which may fail halfway. The hooks and the
 * panes are undone for it. Anything else it undoes in a disable() of its own, as far
 * as it was done.
 *
 * @typedef {object} Tools
 * @property {Gio.File} dir - the folder of the extension
 * @property {Hooks} hooks
 * @property {Panes} panes
 * @property {Wallpaper} wallpaper
 */

/** Switches the glass on and off; the surfaces do the rest. */
export default class Limpid extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._systemSettings = St.Settings.get();

        const replace = () => {
            this._takeAway();
            this._putUp();
        };
        for (const place of Object.keys(PLACES))
            this._settings.connectObject(`changed::${place}`, replace, this);
        this._systemSettings.connectObject('notify::high-contrast', replace, this);

        try {
            this._putUp();
        } catch (e) {
            // The shell does not call disable() after this, and would keep the half
            // that worked until the user logs out.
            this.disable();
            throw e;
        }
    }

    disable() {
        this._settings.disconnectObject(this);
        this._systemSettings.disconnectObject(this);
        this._takeAway();
        this._settings = null;
        this._systemSettings = null;
    }

    _putUp() {
        const places = this._getPlaces();

        this._classes = places.map(place => `limpid-${place}`);
        this._classes.forEach(name => Main.uiGroup.add_style_class_name(name));

        // All of these are here before the first one starts, so _takeAway() can undo a
        // start that failed halfway.
        this._hooks = new Hooks();
        this._panes = new Panes(this._settings);
        this._corners = new Corners(this._settings);
        this._wallpaper = new Wallpaper({isInOverview: places.includes('glass-overview')});
        this._tempo = new Tempo(this._settings);
        this._surfaces = [];

        this._corners.enable();
        this._wallpaper.enable();
        this._tempo.enable();

        /** @type {Tools} */
        const tools = {
            dir: this.dir,
            hooks: this._hooks,
            panes: this._panes,
            wallpaper: this._wallpaper,
        };
        for (const Surface of places.flatMap(place => PLACES[place])) {
            const surface = new Surface(tools);
            this._surfaces.push(surface);
            surface.enable();
        }
    }

    _takeAway() {
        // From here on the shell runs its own methods only.
        this._hooks.destroy();
        // Not every surface has something of its own to undo.
        this._surfaces.forEach(surface => surface.disable?.());
        this._panes.destroy();
        this._tempo.disable();
        this._wallpaper.disable();
        this._corners.disable();

        this._hooks = null;
        this._surfaces = null;
        this._panes = null;
        this._tempo = null;
        this._wallpaper = null;
        this._corners = null;

        this._classes.forEach(name => Main.uiGroup.remove_style_class_name(name));
        this._classes = null;
    }

    // Who asks for high contrast wants to see no window through a menu.
    _getPlaces() {
        if (this._systemSettings.high_contrast)
            return [];
        return Object.keys(PLACES).filter(place => this._settings.get_boolean(place));
    }
}
