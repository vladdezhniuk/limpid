// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import {BoxPointer} from 'resource:///org/gnome/shell/ui/boxpointer.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ModalDialog} from 'resource:///org/gnome/shell/ui/modalDialog.js';
import {OsdWindow} from 'resource:///org/gnome/shell/ui/osdWindow.js';
import {SwitcherPopup} from 'resource:///org/gnome/shell/ui/switcherPopup.js';

import {getSlowdown} from './speed.js';

// What opens over everything else, besides notifications. Menus are box pointers.
const POPUPS = [BoxPointer, ModalDialog, OsdWindow, SwitcherPopup];

/**
 * How long animations take. The shell has one factor for all of them. Here it is the
 * one for hovered and pressed buttons, which the stylesheets animate and nothing else
 * can reach. What moves is animated by a few methods. These leave everything at its
 * usual pace, but for the popups, which have their own.
 */
export class Tempo {
    constructor(settings) {
        this._settings = settings;
        this._systemSettings = St.Settings.get();
        this._usualFactor = this._systemSettings.slow_down_factor;
        this._injections = new InjectionManager();
    }

    enable() {
        this._settings.connectObject(
            'changed::popup-speed', () => this._update(),
            'changed::hover-speed', () => this._update(), this);
        this._update();

        // ease() of an actor goes through the first two.
        this._scaleTime(Clutter.Actor.prototype, 'set_easing_duration');
        this._scaleTime(Clutter.Actor.prototype, 'set_easing_delay');
        this._scaleParams(Clutter.Actor.prototype, 'ease_property');
        this._scaleParams(St.Adjustment.prototype, 'ease');
    }

    disable() {
        this._settings.disconnectObject(this);
        this._injections.clear();
        this._systemSettings.slow_down_factor = this._usualFactor;
    }

    _update() {
        this._popups = getSlowdown(this._settings.get_int('popup-speed'));
        this._hover = getSlowdown(this._settings.get_int('hover-speed'));
        this._systemSettings.slow_down_factor = this._usualFactor * this._hover;
    }

    /* eslint-disable no-invalid-this -- the overrides are called as methods */

    _scaleTime(prototype, method) {
        const scale = (actor, ms) => ms * (isPopup(actor) ? this._popups : 1) / this._hover;
        this._injections.overrideMethod(prototype, method, original => function (ms, ...args) {
            original.call(this, scale(this, ms), ...args);
        });
    }

    // Takes the duration and the delay among the parameters, which come last.
    _scaleParams(prototype, method) {
        const scale = ({duration = 0, delay = 0, ...params}) =>
            ({...params, duration: duration / this._hover, delay: delay / this._hover});
        this._injections.overrideMethod(prototype, method, original => function (...args) {
            const params = args.pop();
            original.call(this, ...args, scale(params));
        });
    }

    /* eslint-enable no-invalid-this */
}

/**
 * @param {Clutter.Actor} actor
 * @returns {boolean}
 */
function isPopup(actor) {
    return actor === Main.messageTray._bannerBin || POPUPS.some(Popup => actor instanceof Popup);
}
