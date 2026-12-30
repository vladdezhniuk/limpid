// SPDX-License-Identifier: GPL-2.0-or-later

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {getSlowdown} from './speed.js';

// Those with a duration set the speed of what usually takes so many milliseconds.
const SLIDERS = [
    {key: 'transparency', title: 'Transparency', subtitle: 'From frosted to clear'},
    {key: 'refraction', title: 'Refraction', subtitle: 'From flat to a strong lens'},
    {key: 'roundness', title: 'Corners', subtitle: 'From square to round'},
    {
        key: 'popup-speed',
        title: 'Menus and popups',
        describe: ms => `A menu opens in ${ms} ms`,
        duration: 150,
    },
    {
        key: 'hover-speed',
        title: 'Hover',
        describe: ms => `A button lights up in ${ms} ms`,
        duration: 150,
    },
];

const PLACES = [
    {key: 'glass-panel', title: 'Panel'},
    {key: 'glass-menus', title: 'Menus', subtitle: 'With quick settings and the calendar'},
    {key: 'glass-notifications', title: 'Notifications'},
    {
        key: 'glass-popups',
        title: 'Popups',
        subtitle: 'Volume, Alt+Tab, dialogs, screenshots and tiling',
    },
    {
        key: 'glass-overview',
        title: 'Overview',
        subtitle: 'The dash, search, app folders and the corners of windows',
    },
    {
        key: 'glass-applications',
        title: 'Applications',
        subtitle: 'Sidebars and menus of GTK 4 applications. Adds a style to ' +
            '~/.config/gtk-4.0. Applications change when they are started again.',
    },
];

/** The settings window. */
export default class LimpidPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage();
        page.add(this._makeLook(settings));
        page.add(this._makePlaces(settings));
        window.add(page);
        window.set_default_size(640, 856);
    }

    _makeLook(settings) {
        const reset = new Gtk.Button({
            label: 'Reset',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        reset.connect('clicked', () => SLIDERS.forEach(({key}) => settings.reset(key)));

        const group = new Adw.PreferencesGroup({title: 'Look', header_suffix: reset});
        SLIDERS.forEach(slider => group.add(this._makeSlider(settings, slider)));
        return group;
    }

    _makeSlider(settings, {key, title, subtitle, describe, duration}) {
        const schemaKey = settings.settings_schema.get_key(key);
        const [, range] = schemaKey.get_range().recursiveUnpack();
        const [lower, upper] = range;
        const scale = new Gtk.Scale({
            adjustment: new Gtk.Adjustment({lower, upper, step_increment: 1, page_increment: 10}),
            digits: 0,
            valign: Gtk.Align.CENTER,
            width_request: 260,
        });
        // The slider holds on to this mark a little, so the default is easy to find again.
        scale.add_mark(schemaKey.get_default_value().unpack(), Gtk.PositionType.BOTTOM, null);
        settings.bind(key, scale.adjustment, 'value', Gio.SettingsBindFlags.DEFAULT);

        const row = new Adw.ActionRow({title, subtitle: subtitle ?? '', activatable_widget: scale});
        row.add_suffix(scale);
        const number = new Gtk.Label({
            width_chars: 4,
            xalign: 1,
            css_classes: ['numeric', 'dim-label'],
        });
        row.add_suffix(number);

        const update = () => {
            const value = settings.get_int(key);
            if (duration) {
                const slowdown = getSlowdown(value);
                number.label = `${(1 / slowdown).toFixed(1)}×`;
                row.subtitle = describe(Math.round(duration * slowdown));
            } else {
                number.label = `${value}`;
            }
        };
        settings.connect(`changed::${key}`, update);
        update();
        return row;
    }

    _makePlaces(settings) {
        const group = new Adw.PreferencesGroup({title: 'Where'});
        for (const {key, title, subtitle = ''} of PLACES) {
            const row = new Adw.SwitchRow({title, subtitle});
            settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
            group.add(row);
        }
        return group;
    }
}
