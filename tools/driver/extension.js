// SPDX-License-Identifier: GPL-2.0-or-later

import GLib from 'gi://GLib';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {wait} from './capture.js';
import {checks} from './checks.js';
import {applicationPictures, pictures} from './pictures.js';

const scenes = {...pictures, ...applicationPictures, ...checks};

export default class Driver extends Extension {
    enable() {
        if (this._started)
            return;
        this._started = true;
        this._run().catch(e => console.error(`LIMPID driver: ${e}\n${e.stack}`));
    }

    disable() {}

    async _run() {
        await wait(2500);
        Main.overview.hide();
        await wait(Number(GLib.getenv('LIMPID_SETTLE') ?? 3500));
        const chosen = GLib.getenv('LIMPID_SCENES')?.split(' ').filter(name => name);
        for (const name of chosen?.length ? chosen : Object.keys(pictures)) {
            try {
                await scenes[name]();
            } catch (e) {
                console.error(`LIMPID scene ${name}: ${e}\n${e.stack}`);
            }
            await wait(400);
        }
        console.log('LIMPID done');
        global.context.terminate();
    }
}
