// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const FDINFO = '/proc/self/fdinfo';

function read(path) {
    try {
        return new TextDecoder().decode(GLib.file_get_contents(path)[1]);
    } catch {
        // The file was closed in the meantime.
        return '';
    }
}

/**
 * What this process takes of the graphics cards, as the kernel counts it. The
 * recorder and the driver both use it: each gets a copy of the file next to its own.
 */
export class GraphicsUsage {
    constructor() {
        // Looking through all open files takes a while, so it is done only once.
        // Several of them can belong to one client, which counts once too.
        const pathByClient = new Map();
        const files = Gio.File.new_for_path(FDINFO).enumerate_children('standard::name', 0, null);
        for (const info of files) {
            const path = `${FDINFO}/${info.get_name()}`;
            const client = read(path).match(/drm-client-id:\s+(\d+)/)?.[1];
            if (client)
                pathByClient.set(client, path);
        }
        this._paths = [...pathByClient.values()];
    }

    /** @returns {number} time spent drawing so far, in milliseconds */
    getTime() {
        return this._sum(/drm-engine-(?:gfx|compute|render):\s+(\d+) ns/g) / 1e6;
    }

    /** @returns {number} memory in use now, in MiB */
    getMemory() {
        return this._sum(/drm-memory-(?:vram|gtt):\s+(\d+) KiB/g) / 1024;
    }

    _sum(pattern) {
        let sum = 0;
        for (const path of this._paths) {
            for (const [, value] of read(path).matchAll(pattern))
                sum += Number(value);
        }
        return sum;
    }
}
