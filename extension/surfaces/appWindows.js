// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import St from 'gi://St';

import * as CloseDialog from 'resource:///org/gnome/shell/ui/closeDialog.js';

import {getRectInParent} from '../glass/actors.js';
import * as Materials from '../glass/materials.js';
import {getWindowsBehind} from '../glass/layers.js';

// The corners libadwaita gives its windows and its menus.
const WINDOW_RADIUS = 15;
const MENU_RADIUS = 15;

// No sidebar is wider than this. The rest of the window hides the glass, and
// drawing it there as well is expensive in the overview, which draws it anew for
// every frame of the window.
const SIDEBAR_REACH = 640;

// Room GTK keeps for the arrow on one side of a menu, inside its frame.
const ARROW_ROOM = 12;

// A menu is laid out within a few frames. What takes no clicks after this many is a
// tooltip, and never will.
const LAYOUT_FRAMES = 60;

// The name the shell gives to the effect that darkens a window that hangs.
const FROZEN_EFFECT = 'gnome-shell-frozen-window';

/**
 * Glass behind GTK applications. The style that appStyle.js gives them makes their
 * sidebars and menus see-through; everything else is opaque and hides the pane.
 */
export class AppWindows {
    constructor({hooks, panes, wallpaper}) {
        this._panes = panes;
        this._wallpaper = wallpaper;

        this._settings = St.Settings.get();
        this._hooks = hooks;
    }

    enable() {
        this._settings.connectObject('notify::color-scheme', () => this._updateLooks(), this);

        global.window_group.connectObject(
            'child-added', (_group, actor) => this._watch(actor), this);
        global.window_group.get_children().forEach(actor => this._watch(actor));

        this._hookFrozenWindows();
    }

    disable() {
        this._settings.disconnectObject(this);
        global.window_group.disconnectObject(this);
        for (const actor of global.window_group)
            actor.meta_window?.disconnectObject(this);
    }

    _watch(actor) {
        const window = actor instanceof Meta.WindowActor && actor.meta_window;
        if (!window || window.get_client_type() !== Meta.WindowClientType.WAYLAND)
            return;

        if (window.get_window_type() === Meta.WindowType.DROPDOWN_MENU) {
            if (window.find_root_ancestor().gtk_application_id)
                this._addMenuPane(actor, window);
        } else if (window.gtk_application_id) {
            this._addWindowPane(actor, window);
        } else {
            // GTK may set it after the window has been created.
            window.connectObject('notify::gtk-application-id',
                () => this._addWindowPane(actor, window), this);
        }
    }

    // Like the sidebars of macOS these show the wallpaper and not the windows in
    // between, which would only make them hard to read.
    _addWindowPane(actor, window) {
        this._addPane(actor, window, {
            material: Materials.SIDEBAR,
            window: actor.get_first_child(),
            behind: [{source: this._wallpaper.sharp, shownWith: actor}],
            getRect: () => {
                const {x, y, width, height} = this._getFrame(window);
                const reach = Math.min(width, SIDEBAR_REACH);
                const isRtl = Clutter.get_default_text_direction() === Clutter.TextDirection.RTL;
                return {x: isRtl ? x + width - reach : x, y, width: reach, height};
            },
        });
    }

    _addMenuPane(actor, window) {
        let arrowSide = null;
        this._addPane(actor, window, {
            material: Materials.APP_MENU,
            behind: getWindowsBehind(actor, this._wallpaper),
            getRect: () => this._cutArrow(this._getFrame(window), arrowSide),
        });

        // The menu can be asked where it takes clicks only once it is laid out.
        const pane = this._panes.get(actor);
        let framesLeft = LAYOUT_FRAMES;
        global.stage.connectObject('before-paint', () => {
            const {x, y, width, height} = window.get_frame_rect();
            const isLaidOut = this._takesClicks(actor, x + width / 2, y + height / 2);
            if (isLaidOut || --framesLeft === 0)
                global.stage.disconnectObject(pane);
            if (!isLaidOut)
                return;
            arrowSide = this._findArrowSide(actor, window.get_frame_rect());
            pane.queueFollow();
        }, pane);
    }

    // GTK tells nobody about the arrow, but beside it the menu takes no clicks.
    _findArrowSide(actor, {x, y, width, height}) {
        const inset = ARROW_ROOM / 2;
        // Two points on every side, since the arrow itself does take clicks.
        const xs = [x + MENU_RADIUS + inset, x + width - MENU_RADIUS - inset];
        const ys = [y + MENU_RADIUS + inset, y + height - MENU_RADIUS - inset];
        const sides = {
            top: xs.map(px => [px, y + inset]),
            bottom: xs.map(px => [px, y + height - inset]),
            left: ys.map(py => [x + inset, py]),
            right: ys.map(py => [x + width - inset, py]),
        };
        return Object.keys(sides).find(
            side => sides[side].some(([px, py]) => !this._takesClicks(actor, px, py))) ?? null;
    }

    _takesClicks(actor, x, y) {
        return actor.contains(global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y));
    }

    _cutArrow({x, y, width, height}, side) {
        const isAcross = side === 'left' || side === 'right';
        const isAlong = side === 'top' || side === 'bottom';
        return {
            x: side === 'left' ? x + ARROW_ROOM : x,
            y: side === 'top' ? y + ARROW_ROOM : y,
            width: isAcross ? width - ARROW_ROOM : width,
            height: isAlong ? height - ARROW_ROOM : height,
        };
    }

    // The window in its actor, which is larger: it has room for the shadow.
    _getFrame(window) {
        const buffer = window.get_buffer_rect();
        const {x, y, width, height} = window.get_frame_rect();
        return {x: x - buffer.x, y: y - buffer.y, width, height};
    }

    _addPane(actor, window, params) {
        this._panes.add(actor, {
            ...params,
            follow: [actor],
            getOrigin: () => [getRectInParent(actor).x, getRectInParent(actor).y],
        }, pane => {
            actor.insert_child_at_index(pane, 0);
            window.connectObject('size-changed', () => this._updateLook(window, pane), pane);
            this._updateLook(window, pane);
        });
    }

    _updateLook(window, pane) {
        // Without a preference the shell is dark, but applications are light.
        const isLight = this._settings.color_scheme !== St.SystemColorScheme.PREFER_DARK;
        pane.setLook(this._getRadius(window), isLight);
        pane.queueFollow();
    }

    _getRadius(window) {
        if (window.get_window_type() === Meta.WindowType.DROPDOWN_MENU)
            return MENU_RADIUS;
        // Tiled to one half of the screen counts too.
        const isSquare = window.maximized_vertically || window.is_fullscreen();
        return isSquare ? 0 : WINDOW_RADIUS;
    }

    _updateLooks() {
        for (const actor of global.window_group) {
            const pane = this._panes.get(actor);
            if (pane)
                this._updateLook(actor.meta_window, pane);
        }
    }

    // The shell darkens the first child of a window that hangs, which is the pane
    // now. The contents of the window are right above it, and get the same.
    _hookFrozenWindows() {
        const {prototype} = CloseDialog.CloseDialog;
        const paneOf = dialog => this._panes.get(dialog._window.get_compositor_private());

        this._hooks.after(prototype, '_addWindowEffect', dialog => {
            const pane = paneOf(dialog);
            if (!pane)
                return;
            const {brightness} = pane.get_effect(FROZEN_EFFECT);
            pane.get_next_sibling().add_effect_with_name(FROZEN_EFFECT,
                new Clutter.BrightnessContrastEffect({brightness}));
        });
        this._hooks.after(prototype, '_removeWindowEffect', dialog => {
            paneOf(dialog)?.get_next_sibling().remove_effect_by_name(FROZEN_EFFECT);
        });
    }
}
