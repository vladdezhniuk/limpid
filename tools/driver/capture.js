// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

Gio._promisify(Shell.Screenshot.prototype, 'screenshot');

export const wait = ms => new Promise(resolve => {
    GLib.timeout_add_once(GLib.PRIORITY_DEFAULT, ms, resolve);
});

/**
 * Saves a picture of the whole screen in the output folder.
 *
 * @param {string} name
 */
export async function shoot(name) {
    const file = Gio.File.new_for_path(`${GLib.getenv('LIMPID_OUT')}/${name}.png`);
    const stream = file.replace(null, false, Gio.FileCreateFlags.NONE, null);
    await new Shell.Screenshot().screenshot(false, stream);
    stream.close(null);
    console.log(`LIMPID shot ${name}`);
}
