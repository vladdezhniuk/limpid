// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const NAME = 'limpid.css';
const IMPORT = `@import url("${NAME}");`;

/**
 * @param {Gio.File} file
 * @returns {string} what is in it; nothing if there is no such file
 */
function read(file) {
    try {
        const [, contents] = file.load_contents(null);
        // Anything but UTF-8 is an error, or it would be written back damaged.
        return new TextDecoder('utf-8', {fatal: true}).decode(contents);
    } catch (e) {
        if (e instanceof GLib.Error && e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
            return '';
        throw e;
    }
}

/**
 * Writes a file, unless it is like that already.
 *
 * @param {Gio.File} file
 * @param {string} contents
 */
function write(file, contents) {
    if (read(file) !== contents)
        file.replace_contents(contents, null, false, Gio.FileCreateFlags.NONE, null);
}

/**
 * The style that makes sidebars and menus of GTK 4 applications see-through. It
 * is there only while there is glass behind them: without it they are hard to
 * read. Applications look for it when they start.
 */
export class AppStyle {
    constructor({dir}) {
        this._folder = Gio.File.new_build_filenamev([GLib.get_user_config_dir(), 'gtk-4.0']);
        this._style = dir.resolve_relative_path(`gtk/${NAME}`);
    }

    enable() {
        // At logout nobody calls disable(), and the next session may be without glass.
        global.connectObject('shutdown', () => this._clear(), this);
        this._attempt(() => this._install());
    }

    disable() {
        global.disconnectObject(this);
        this._clear();
    }

    // The file stays, empty, because the import does.
    _clear() {
        this._attempt(() => write(this._folder.get_child(NAME), '/* Turned off. */\n'));
    }

    _install() {
        GLib.mkdir_with_parents(this._folder.get_path(), 0o755);
        write(this._folder.get_child(NAME), read(this._style));

        // GTK reads only this file, which may have rules of the user's own. An
        // import has to come before any of them.
        const main = this._folder.get_child('gtk.css');
        const rules = read(main);
        if (!rules.includes(IMPORT))
            write(main, `${IMPORT}\n${rules}`);
    }

    // Some people keep their settings where nothing can change them. That costs the
    // style and not the extension.
    _attempt(change) {
        try {
            change();
        } catch (e) {
            console.error('Limpid cannot change the style of applications:', e);
        }
    }
}
