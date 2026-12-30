// SPDX-License-Identifier: GPL-2.0-or-later

import GLib from 'gi://GLib';

import {wait} from './capture.js';

// The kernel counts in clock ticks, a hundred of which make a second.
const MS_PER_TICK = 10;

// Late is a frame that came this many times later than the usual one.
const LATE_FACTOR = 1.6;

/** @returns {number} milliseconds this process has kept a processor busy so far */
function cpuTime() {
    const [, bytes] = GLib.file_get_contents('/proc/self/stat');
    // The name of the process comes first, in brackets, and may contain spaces.
    const fields = new TextDecoder().decode(bytes).split(') ')[1].split(' ');
    const [user, system] = fields.slice(11, 13).map(Number);
    return (user + system) * MS_PER_TICK;
}

/** Frames painted during some actions, and what they cost. */
export class Frames {
    /** @param {GraphicsUsage} graphics */
    constructor(graphics) {
        this._graphics = graphics;
        this._gaps = [];
        this._count = 0;
        this._paint = 0;
        this._cpu = 0;
        this._gpu = 0;
    }

    /**
     * @param {Function} action - starts the animation
     * @param {number} ms - how long to watch it
     */
    async record(action, ms) {
        const last = new Map();
        let start = 0;
        const before = global.stage.connect('before-paint', () => {
            start = GLib.get_monotonic_time();
        });
        const after = global.stage.connect('after-paint', (_stage, view) => {
            const now = GLib.get_monotonic_time();
            this._paint += (now - start) / 1000;
            this._count++;
            if (last.has(view))
                this._gaps.push((now - last.get(view)) / 1000);
            last.set(view, now);
        });
        const [cpu, gpu] = [cpuTime(), this._graphics.getTime()];
        action();
        await wait(ms);
        this._cpu += cpuTime() - cpu;
        this._gpu += this._graphics.getTime() - gpu;
        global.stage.disconnect(before);
        global.stage.disconnect(after);
    }

    toString() {
        if (this._gaps.length === 0)
            return 'no frames';

        const gaps = this._gaps.sort((a, b) => a - b);
        const usual = gaps[Math.floor(gaps.length / 2)];
        const late = gaps.filter(gap => gap > LATE_FACTOR * usual).length;
        const [gpu, cpu, paint] = [this._gpu, this._cpu, this._paint].map(
            total => (total / this._count).toFixed(2));
        return `${this._count} frames, ${late} late, longest ${gaps.at(-1).toFixed(1)} ms; ` +
            `a frame takes gpu ${gpu}, cpu ${cpu}, paint ${paint} ms`;
    }
}
