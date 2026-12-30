// SPDX-License-Identifier: GPL-2.0-or-later

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

// The corners with the setting at 0, compared with the design.
const SQUAREST = 0.25;

// No corner is sharper than this.
const MIN_RADIUS = 3;

// While a slider moves, the whole shell need not be styled anew on every step.
const RELOAD_DELAY_MS = 60;

/**
 * Every corner of the shell that lies on the glass or is cut from it. The panes
 * take theirs from here too: they look up the radius of their widget.
 *
 * @param {number} scale - 1 for the corners as designed
 * @returns {string} a stylesheet
 */
function makeStylesheet(scale) {
    const px = radius => `${Math.max(radius, MIN_RADIUS)}px`;
    const outer = radius => px(radius * scale);
    // A corner inside another one has the same centre: its radius is that of the
    // outer corner less the space between them.
    const inner = (radius, space) => px(radius * scale - space);
    // Round ends stay round at any size of text until they are made squarer.
    // From there on they start at half the height the widget usually has.
    const end = half => scale === 1 ? '999px' : outer(half);

    const toggle = end(26);

    return `
.limpid-glass-panel #panel .panel-button { border-radius: ${end(17)}; }

.limpid-glass-menus .popup-menu-content,
.limpid-glass-menus .candidate-popup-content { border-radius: ${outer(24)}; }
.limpid-glass-menus .popup-menu-item { border-radius: ${inner(24, 5)}; }
.limpid-glass-menus .popup-menu-item:checked { border-radius: ${inner(24, 12)} ${inner(24, 12)} 0 0 !important; }
.limpid-glass-menus .popup-sub-menu { border-radius: 0 0 ${inner(24, 11)} ${inner(24, 11)}; }

.limpid-glass-menus .popup-menu-content.quick-settings { border-radius: ${outer(38)}; }
.limpid-glass-menus .quick-settings .icon-button { border-radius: ${end(20)}; }
.limpid-glass-menus .quick-toggle-menu { border-radius: ${outer(24)}; }
.limpid-glass-menus .quick-toggle,
.limpid-glass-menus .quick-toggle-has-menu,
.limpid-glass-menus .quick-toggle-has-menu .quick-toggle:last-child { border-radius: ${toggle}; }
.limpid-glass-menus .quick-toggle-has-menu .quick-toggle:ltr,
.limpid-glass-menus .quick-toggle-has-menu .quick-toggle-menu-button:rtl { border-radius: ${toggle} 0 0 ${toggle}; }
.limpid-glass-menus .quick-toggle-has-menu .quick-toggle:rtl,
.limpid-glass-menus .quick-toggle-has-menu .quick-toggle-menu-button:ltr { border-radius: 0 ${toggle} ${toggle} 0; }
.limpid-glass-menus .quick-toggle-has-menu .quick-toggle:ltr:last-child,
.limpid-glass-menus .quick-toggle-has-menu .quick-toggle:rtl:last-child { border-radius: ${toggle}; }

.limpid-glass-menus .popup-menu-content.datemenu-popover { border-radius: ${outer(34)}; }
.limpid-glass-menus .datemenu-popover .message { border-radius: ${inner(34, 9)}; }
/* Smaller downwards, or the ends of a lower lip would show through the card above. */
.limpid-glass-menus .datemenu-popover .message:second-in-stack { border-radius: ${outer(14)}; }
.limpid-glass-menus .datemenu-popover .message:lower-in-stack { border-radius: ${outer(9)}; }
.limpid-glass-menus .calendar .calendar-day,
.limpid-glass-menus .calendar .calendar-month-header .pager-button { border-radius: ${end(16)}; }
.limpid-glass-menus .datemenu-today-button,
.limpid-glass-menus .events-button,
.limpid-glass-menus .world-clocks-button,
.limpid-glass-menus .weather-button { border-radius: ${inner(34, 12)}; }

.limpid-glass-notifications .notification-banner { border-radius: ${outer(24)}; }

.limpid-glass-popups .osd-window,
.limpid-glass-popups .workspace-switcher { border-radius: ${end(30)}; }
.limpid-glass-popups .osd-monitor-label { border-radius: ${outer(24)}; }
.limpid-glass-popups .tile-preview { border-radius: ${outer(24)}; }
.limpid-glass-popups .screenshot-ui-panel { border-radius: ${outer(32)}; }
.limpid-glass-popups .screenshot-ui-type-button { border-radius: ${inner(32, 18)}; }
.limpid-glass-popups .switcher-list { border-radius: ${outer(36)}; }
.limpid-glass-popups .switcher-list .item-box { border-radius: ${inner(36, 11)}; }
.limpid-glass-popups .modal-dialog { border-radius: ${outer(32)}; }
.limpid-glass-popups .modal-dialog .modal-dialog-button-box .modal-dialog-button { border-radius: ${inner(32, 20)}; }

.limpid-glass-overview #overviewGroup #dash .dash-background { border-radius: ${outer(32)}; }
.limpid-glass-overview #overviewGroup #dash .dash-item-container .overview-icon { border-radius: ${inner(32, 10)}; }
.limpid-glass-overview .workspace-background { border-radius: ${outer(32)}; }
.limpid-glass-overview .limpid-window { border-radius: ${outer(16)}; }
.limpid-glass-overview .search-entry { border-radius: ${end(20)}; }
.limpid-glass-overview .search-section-content { border-radius: ${outer(24)}; }
.limpid-glass-overview .app-folder-dialog { border-radius: ${outer(64)}; }
`;
}

/**
 * Keeps the corners as round as the user wants them. The stylesheets of the
 * shell have no variables, so this one is written anew for every change.
 */
export class Corners {
    /** @param {Gio.Settings} settings */
    constructor(settings) {
        this._settings = settings;
        this._timeoutId = 0;
        this._file = Gio.File.new_build_filenamev(
            [GLib.get_user_runtime_dir(), 'limpid-corners.css']);
    }

    enable() {
        this._settings.connectObject('changed::roundness', () => this._queueLoad(), this);
        this._load();
    }

    disable() {
        this._settings.disconnectObject(this);
        if (this._timeoutId)
            GLib.source_remove(this._timeoutId);
        this._timeoutId = 0;
        this._theme.unload_stylesheet(this._file);
        GLib.unlink(this._file.get_path());
    }

    // The shell makes a new theme when the style changes, and moves the
    // stylesheets of extensions over to it.
    get _theme() {
        return St.ThemeContext.get_for_stage(global.stage).get_theme();
    }

    _queueLoad() {
        this._timeoutId ||= GLib.timeout_add(GLib.PRIORITY_DEFAULT, RELOAD_DELAY_MS, () => {
            this._timeoutId = 0;
            this._theme.unload_stylesheet(this._file);
            this._load();
            return GLib.SOURCE_REMOVE;
        });
    }

    _load() {
        const roundness = this._settings.get_int('roundness') / 100;
        const scale = SQUAREST + (1 - SQUAREST) * roundness;
        this._file.replace_contents(makeStylesheet(scale), null, false,
            Gio.FileCreateFlags.REPLACE_DESTINATION, null);
        this._theme.load_stylesheet(this._file);
    }
}
