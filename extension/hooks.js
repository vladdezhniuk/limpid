// SPDX-License-Identifier: GPL-2.0-or-later

import {InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';

/** Callbacks after methods of the shell, all of them removed at once. */
export class Hooks {
    constructor() {
        this._injections = new InjectionManager();
    }

    destroy() {
        this._injections.clear();
    }

    /**
     * Calls back after every call of a method. The shell does its own work
     * first, so a mistake in here costs the glass and not the menu.
     *
     * @param {object} object - object or prototype that has the method
     * @param {string} method
     * @param {function(object)} callback - takes what `this` was in the call
     */
    after(object, method, callback) {
        /* eslint-disable no-invalid-this -- the override is called as a method */
        this._injections.overrideMethod(object, method, original => function (...args) {
            const result = original.apply(this, args);
            try {
                callback(this);
            } catch (e) {
                console.error(e);
            }
            return result;
        });
        /* eslint-enable no-invalid-this */
    }
}
