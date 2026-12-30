// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import System from 'system';

import * as AltTab from 'resource:///org/gnome/shell/ui/altTab.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {shoot, wait} from './capture.js';
import {Frames} from './frames.js';
import {GraphicsUsage} from './graphics.js';
import {movePointer, openQuickSettings} from './pictures.js';

const UUID = 'limpid@vladdezhniuk.github.io';

function countActors() {
    let count = 0;
    const walk = actor => {
        if (actor.name?.startsWith('limpid'))
            count++;
        actor.get_children().forEach(walk);
    };
    walk(global.stage);
    return count;
}

/** What a picture does not show. */
export const checks = {
    // Whether animations keep up with the monitors, stock against glass. Give the
    // monitors their real refresh rate, as in LIMPID_SIZE=3440x1440@240. Every
    // animation runs several times. A late frame is one that missed its turn.
    async smooth() {
        const {quickSettings, dateMenu} = Main.panel.statusArea;
        const window = global.get_window_actors().at(-1)?.meta_window;
        const graphics = new GraphicsUsage();
        const pause = () => {};
        let step = 0;
        const move = () => {
            const until = GLib.get_monotonic_time() + 300000;
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 4, () => {
                window?.move_frame(true, 200 + step++ % 400, 200);
                return GLib.get_monotonic_time() < until;
            });
        };
        // Over quick settings from corner to corner, and back.
        const hover = isBack => () => {
            const {box} = quickSettings.menu;
            const [x, y] = box.get_transformed_position();
            const start = GLib.get_monotonic_time();
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 4, () => {
                const way = Math.min((GLib.get_monotonic_time() - start) / 300000, 1);
                const part = isBack ? 1 - way : way;
                movePointer(x + box.width * part, y + box.height * part);
                return way < 1;
            });
        };
        const openAndClose = ({menu}) => [() => menu.open(), () => menu.close()];
        const actions = {
            idle: [pause, pause],
            calendar: openAndClose(dateMenu),
            settings: openAndClose(quickSettings),
            hover: [hover(false), hover(true)],
            overview: [() => Main.overview.show(), () => Main.overview.hide()],
            moving: [move, move],
        };
        for (const glass of [false, true]) {
            Main.extensionManager[glass ? 'enableExtension' : 'disableExtension'](UUID);
            await wait(1000);
            for (const [name, [start, stop]] of Object.entries(actions)) {
                if (name === 'moving')
                    window?.unmaximize();
                if (name === 'hover')
                    quickSettings.menu.open({animate: false});
                await wait(300);
                const total = new Frames(graphics);
                for (let i = 0; i < 6; i++) {
                    await total.record(start, 350);
                    await total.record(stop, 350);
                }
                if (name === 'hover')
                    quickSettings.menu.close({animate: false});
                console.log(`LIMPID smooth ${glass ? 'glass' : 'stock'} ` +
                    `${name.padEnd(9)} ${total}, ` +
                    `memory ${graphics.getMemory().toFixed(0)} MiB`);
            }
            window?.maximize();
            await wait(400);
        }
    },

    // Opens and closes things many times over: nothing may pile up.
    async leaks() {
        const {quickSettings, dateMenu} = Main.panel.statusArea;
        const graphics = new GraphicsUsage();
        const report = what => {
            System.gc();
            const [, bytes] = GLib.file_get_contents('/proc/self/status');
            const rss = new TextDecoder().decode(bytes).match(/VmRSS:\s+(\d+)/)[1] / 1024;
            console.log(`LIMPID leaks ${what}: ${countActors()} actors, ` +
                `rss ${rss.toFixed(0)} MiB, graphics ${graphics.getMemory().toFixed(0)} MiB`);
        };
        const round = async () => {
            for (const {menu} of [quickSettings, dateMenu]) {
                menu.open({animate: false});
                await wait(60);
                menu.close({animate: false});
                await wait(30);
            }
            const popup = new AltTab.AppSwitcherPopup();
            popup._finish = () => {};
            if (popup.show(false, 'switch-applications', 0))
                popup._showImmediately();
            await wait(60);
            popup.destroy();
            const dialog = new ModalDialog.ModalDialog({destroyOnClose: true});
            dialog.open();
            await wait(60);
            dialog.destroy();
            await wait(30);
        };
        for (let i = 0; i <= 105; i++) {
            await round();
            if (i % 5 === 0) {
                Main.overview.show();
                await wait(400);
                Main.overview.hide();
                await wait(400);
            }
            if (i % 15 === 0)
                report(`after ${String(i).padStart(3)}`);
        }
    },

    // Turned off while its glass is on screen, as happens when the screen locks.
    async 'off-while-open'() {
        for (let i = 0; i < 5; i++) {
            const menu = openQuickSettings();
            await wait(i * 50);
            Main.extensionManager.disableExtension(UUID);
            await wait(100);
            if (i === 4)
                await shoot('off-while-open');
            Main.extensionManager.enableExtension(UUID);
            await wait(100);
            if (i === 4)
                await shoot('on-while-open');
            menu.close();
            await wait(200);
        }
        Main.overview.show();
        await wait(800);
        Main.extensionManager.disableExtension(UUID);
        await wait(300);
        await shoot('off-in-overview');
        Main.extensionManager.enableExtension(UUID);
        await wait(300);
        await shoot('on-in-overview');
        Main.overview.hide();
        await wait(600);
        console.log(`LIMPID off-while-open: ${countActors()} actors`);
    },

    // Every slider at both ends, moved while its glass is on screen, and every place
    // without glass.
    async settings() {
        const settings = Main.extensionManager.lookup(UUID).stateObj.getSettings();
        const {menu: calendar} = Main.panel.statusArea.dateMenu;
        const openCalendar = () => {
            calendar.open({animate: false});
            return calendar;
        };

        for (const key of ['transparency', 'refraction', 'roundness']) {
            for (const open of [openCalendar, openQuickSettings]) {
                const menu = open({animate: false});
                for (const value of [0, 100]) {
                    settings.set_int(key, value);
                    await wait(400);
                    await shoot(`${key}-${value}-${menu === calendar ? 'calendar' : 'settings'}`);
                }
                settings.reset(key);
                menu.close({animate: false});
                await wait(200);
            }
        }

        const places = settings.list_keys().filter(key => key.startsWith('glass-'));
        for (const key of places) {
            settings.set_boolean(key, false);
            await wait(300);
            const menu = openQuickSettings({animate: false});
            await wait(300);
            await shoot(`no-${key}-settings`);
            console.log(`LIMPID settings without ${key}: ${countActors()} actors`);
            menu.close({animate: false});
            Main.overview.show();
            await wait(900);
            await shoot(`no-${key}-overview`);
            Main.overview.hide();
            await wait(600);
            settings.set_boolean(key, true);
        }
    },

    // The two sliders for speed, each at both ends, and what is left of them with the
    // extension off.
    async speed() {
        const settings = Main.extensionManager.lookup(UUID).stateObj.getSettings();
        const {quickSettings: {menu}, dateMenu} = Main.panel.statusArea;
        const {_stateAdjustment: state} = Main.overview._overview.controls;
        const report = async name => {
            menu.open();
            const opening = menu._boxPointer.get_transition('scale-x').duration;
            const hover = dateMenu.get_theme_node().get_transition_duration();
            menu.close({animate: false});
            await wait(300);
            Main.overview.show();
            await wait(100);
            const overview = state.get_transition('value').duration;
            await wait(1600);
            Main.overview.hide();
            await wait(1600);
            console.log(`LIMPID speed ${name}: menu ${opening} ms, overview ${overview} ms, ` +
                `hover ${hover} ms`);
        };

        for (const [popups, hover] of [[50, 50], [0, 50], [100, 50], [50, 0], [0, 100]]) {
            settings.set_int('popup-speed', popups);
            settings.set_int('hover-speed', hover);
            await report(`${popups}/${hover}`);
        }
        Main.extensionManager.disableExtension(UUID);
        await wait(600);
        await report('off');
        ['popup-speed', 'hover-speed'].forEach(key => settings.reset(key));
        Main.extensionManager.enableExtension(UUID);
        await wait(600);
    },

    // Menus that are closed while they still grow and opened again at once, and the
    // extension turned off halfway. In the end a menu has its full size.
    async growth() {
        const {extensionManager, panel: {statusArea}} = Main;
        const settings = extensionManager.lookup(UUID).stateObj.getSettings();
        const report = (name, {menu}) => {
            const {scale_x: scale, opacity, visible} = menu._boxPointer;
            console.log(`LIMPID growth ${name}: scale ${scale}, opacity ${opacity}, ` +
                `${visible ? 'open' : 'closed'}`);
        };
        for (const name of ['quickSettings', 'dateMenu']) {
            const button = statusArea[name];
            for (let i = 0; i < 5; i++) {
                button.menu.open();
                await wait(20 * i);
                button.menu.close();
                await wait(20 * i);
            }
            button.menu.open();
            await wait(600);
            report(`${name} after a hurry`, button);
            button.menu.close();
            await wait(600);
            report(`${name} after that`, button);
        }

        const {quickSettings} = statusArea;
        openQuickSettings();
        await wait(60);
        extensionManager.disableExtension(UUID);
        await wait(600);
        report('turned off halfway', quickSettings);
        await shoot('growth-off');
        quickSettings.menu.close({animate: false});
        extensionManager.enableExtension(UUID);
        await wait(600);

        settings.set_int('popup-speed', 0);
        openQuickSettings();
        await wait(100);
        await shoot('growth');
        await wait(900);
        quickSettings.menu.close({animate: false});
        settings.reset('popup-speed');
    },

    // The light style and back while the shell runs.
    async styles() {
        const settings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        const {menu} = Main.panel.statusArea.dateMenu;
        for (const style of ['prefer-light', 'default', 'prefer-dark']) {
            settings.set_string('color-scheme', style);
            await wait(1500);
            menu.open({animate: false});
            await wait(400);
            await shoot(`styles-${style}`);
            menu.close({animate: false});
            await wait(300);
        }
    },

    // With high contrast there is no glass at all.
    async 'high-contrast'() {
        const settings = new Gio.Settings({schema_id: 'org.gnome.desktop.a11y.interface'});
        for (const isHigh of [true, false]) {
            settings.set_boolean('high-contrast', isHigh);
            await wait(1000);
            const menu = openQuickSettings({animate: false});
            await wait(400);
            await shoot(`high-contrast-${isHigh ? 'on' : 'off'}`);
            menu.close({animate: false});
            await wait(300);
        }
    },

    // A shell in which something fails that the glass counts on, as it may in a new
    // version: first early, in the wallpaper, and then halfway through the panel. The
    // extension does not start, and may leave nothing behind.
    async 'failed-start'() {
        const {extensionManager, layoutManager} = Main;
        const {connectObject} = layoutManager;
        // The shell itself starts an extension that has failed no second time.
        const {stateObj: glass} = extensionManager.lookup(UUID);
        extensionManager.disableExtension(UUID);
        await wait(600);
        for (const failing of [1, 2]) {
            let calls = 0;
            layoutManager.connectObject = (...args) => {
                if (++calls === failing)
                    throw new Error('LIMPID fails on purpose');
                connectObject.apply(layoutManager, args);
            };
            try {
                glass.enable();
                console.error('LIMPID failed-start: it did not fail');
            } catch (e) {
                console.log(`LIMPID failed-start: ${e.message}, in ${e.stack.split('\n')[1]}`);
            }
            delete layoutManager.connectObject;

            // Whoever still listens to the panel puts glass behind a new button.
            const button = new PanelMenu.Button(0, 'Limpid test');
            Main.panel.addToStatusArea('limpid-test', button);
            await wait(600);
            console.log(`LIMPID failed-start: ${countActors()} actors, ` +
                `classes: ${Main.uiGroup.get_style_class_name() ?? 'none'}`);
            button.destroy();
        }
        await shoot('failed-start');
        extensionManager.enableExtension(UUID);
        await wait(600);
    },

    // Off and on again: nothing may be left behind, nothing may break.
    async toggle() {
        const {extensionManager} = Main;
        console.log(`LIMPID actors on: ${countActors()}`);
        extensionManager.disableExtension(UUID);
        await wait(600);
        console.log(`LIMPID actors off: ${countActors()}`);
        await shoot('off');
        extensionManager.enableExtension(UUID);
        await wait(600);
        console.log(`LIMPID actors on again: ${countActors()}`);
        await shoot('on-again');
    },
};
