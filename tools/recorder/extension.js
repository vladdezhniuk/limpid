// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Mtk from 'gi://Mtk';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {GraphicsUsage} from './graphics.js';

const GLASS = 'limpid@vladdezhniuk.github.io';

// ExtensionState.ACTIVE of the shell.
const ACTIVE = 1;

// How long after its start an animation is watched.
const ANIMATION_MS = 400;

// A longer gap than this means that there was nothing to draw.
const IDLE_GAP_MS = 100;

// Late is a frame that came this many times later than the monitor could show it.
const LATE_FACTOR = 1.6;

// The recording stops growing here.
const MAX_BYTES = 5e6;

/**
 * Writes a line for every animation of the shell: how many frames it had on each
 * monitor, how many of them were late, and what they cost. It works with the glass
 * on and off, which makes the two comparable. There is nothing in it but numbers
 * and the kind of the animation: no names of applications or windows.
 */
export default class Recorder extends Extension {
    enable() {
        this._graphics = new GraphicsUsage();
        this._file = Gio.File.new_for_path(
            GLib.build_filenamev([GLib.get_user_state_dir(), 'limpid', 'frames.jsonl']));
        GLib.mkdir_with_parents(this._file.get_parent().get_path(), 0o700);
        this._current = null;
        this._timeoutId = 0;

        global.stage.connectObject(
            'before-paint', () => (this._paintStart = GLib.get_monotonic_time()),
            'after-paint', (_stage, view) => {
                try {
                    this._onPainted(view);
                } catch (e) {
                    // This runs hundreds of times a second: complain once and stop.
                    console.error(e);
                    global.stage.disconnectObject(this);
                }
            }, this);

        Main.overview.connectObject(
            'showing', () => this._watch('overview opens'),
            'hiding', () => this._watch('overview closes'), this);
        const {dateMenu, quickSettings} = Main.panel.statusArea;
        for (const [name, {menu}] of [['calendar', dateMenu], ['quick settings', quickSettings]]) {
            menu.connectObject('open-state-changed', (_menu, isOpen) => {
                this._watch(`${name} ${isOpen ? 'opens' : 'closes'}`);
            }, this);
        }
        global.window_manager.connectObject(
            'switch-workspace', () => this._watch('workspace changes'),
            'minimize', () => this._watch('window minimizes'),
            'map', (_manager, {meta_window: window}) => {
                // Tooltips and menus of applications are windows too.
                if (window.get_window_type() === Meta.WindowType.NORMAL)
                    this._watch('window opens');
            }, this);
        global.display.connectObject(
            'grab-op-begin', () => this._watch('window is dragged', 0),
            'grab-op-end', () => this._finish(), this);
    }

    disable() {
        this._finish();
        global.stage.disconnectObject(this);
        global.window_manager.disconnectObject(this);
        global.display.disconnectObject(this);
        Main.overview.disconnectObject(this);
        const {dateMenu, quickSettings} = Main.panel.statusArea;
        dateMenu.menu.disconnectObject(this);
        quickSettings.menu.disconnectObject(this);
        this._graphics = null;
        this._file = null;
    }

    /**
     * Starts a new line; the one before it ends here.
     *
     * @param {string} what
     * @param {number} timeMs - 0 to go on until _finish()
     */
    _watch(what, timeMs = ANIMATION_MS) {
        this._finish();
        this._current = {
            what,
            isGlass: Main.extensionManager.lookup(GLASS)?.state === ACTIVE,
            start: GLib.get_monotonic_time(),
            graphics: this._graphics.getTime(),
            views: new Map(),
        };
        if (timeMs > 0) {
            this._timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, timeMs, () => {
                this._timeoutId = 0;
                this._finish();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    _onPainted(view) {
        if (!this._current)
            return;

        const now = GLib.get_monotonic_time();
        const {views} = this._current;
        let frames = views.get(view);
        if (!frames) {
            const layout = new Mtk.Rectangle();
            view.get_layout(layout);
            frames = {
                monitor: `${layout.width}x${layout.height}`,
                rate: view.get_refresh_rate(),
                count: 0, missed: 0, longest: 0, paint: 0,
                // The first frame is measured from the start of the animation.
                last: this._current.start,
            };
            views.set(view, frames);
        }

        frames.paint += (now - this._paintStart) / 1000;
        frames.count++;

        const gap = (now - frames.last) / 1000;
        frames.last = now;
        if (gap > IDLE_GAP_MS)
            return;
        frames.longest = Math.max(frames.longest, gap);
        const turns = gap * frames.rate / 1000;
        if (turns > LATE_FACTOR)
            frames.missed += Math.round(turns) - 1;
    }

    _finish() {
        if (this._timeoutId)
            GLib.source_remove(this._timeoutId);
        this._timeoutId = 0;

        const current = this._current;
        this._current = null;
        if (!current?.views.size)
            return;

        const round = value => Number(value.toFixed(2));
        const views = [...current.views.values()].map(({last: _last, ...frames}) => ({
            ...frames,
            rate: round(frames.rate),
            longest: round(frames.longest),
            paint: round(frames.paint),
        }));
        this._write({
            at: GLib.DateTime.new_now_local().format('%F %T'),
            what: current.what,
            glass: current.isGlass,
            graphics: round(this._graphics.getTime() - current.graphics),
            views,
        });
    }

    _write(line) {
        const stream = this._file.append_to(Gio.FileCreateFlags.PRIVATE, null);
        // An appended file starts at its end.
        if (this._file.query_info('standard::size', 0, null).get_size() < MAX_BYTES)
            stream.write_all(new TextEncoder().encode(`${JSON.stringify(line)}\n`), null);
        stream.close(null);
    }
}
