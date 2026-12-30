// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Mtk from 'gi://Mtk';

import * as AltTab from 'resource:///org/gnome/shell/ui/altTab.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as WorkspaceSwitcherPopup from 'resource:///org/gnome/shell/ui/workspaceSwitcherPopup.js';

import {shoot, wait} from './capture.js';

const firstWindow = () => global.get_window_actors()[0].meta_window;

let mouse = null;

/**
 * @param {number} x
 * @param {number} y
 */
export function movePointer(x, y) {
    mouse ??= global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    mouse.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
}

async function point(x, y) {
    // The application learns that there is a mouse from the first motion, and
    // where it is from the next ones.
    for (const step of [40, 20, 0]) {
        movePointer(x - step, y);
        await wait(200);
    }
}

async function click(x, y, button) {
    await point(x, y);
    mouse.notify_button(GLib.get_monotonic_time(), button, Clutter.ButtonState.PRESSED);
    await wait(60);
    mouse.notify_button(GLib.get_monotonic_time(), button, Clutter.ButtonState.RELEASED);
    await wait(900);
}

/**
 * Opens quick settings without the name of the network, which nobody else has to see.
 *
 * @param {object} params - those of open() of a menu
 * @returns {object} the menu
 */
export function openQuickSettings(params) {
    const {quickSettings} = Main.panel.statusArea;
    for (const toggle of quickSettings._network?.quickSettingsItems ?? [])
        toggle.connectObject('notify::subtitle', () => (toggle.subtitle = null), quickSettings);
    quickSettings._network?.quickSettingsItems.forEach(toggle => (toggle.subtitle = null));
    quickSettings.menu.open(params);
    return quickSettings.menu;
}

// No key is held here, so the popup is kept from finishing at once.
function openSwitcher() {
    const popup = new AltTab.AppSwitcherPopup();
    popup._finish = () => {};
    popup._resetNoModsTimeout = () => {};
    popup.show(false, 'switch-applications', 0);
    popup._showImmediately();
    return popup;
}

/** Every surface with glass, opened, pictured and closed again. */
export const pictures = {
    async panel() {
        await shoot('panel');
    },

    // The pointer over every button of the panel.
    async 'panel-hover'() {
        const {keyboard, dateMenu, quickSettings} = Main.panel.statusArea;
        const settings = new Gio.Settings({schema_id: 'org.gnome.desktop.input-sources'});
        const setLayouts = async (...names) => {
            const sources = names.map(name => ['xkb', name]);
            settings.set_value('sources', new GLib.Variant('a(ss)', sources));
            await wait(800);
        };
        await setLayouts('us', 'ua');
        for (const [name, button] of Object.entries({keyboard, dateMenu, quickSettings})) {
            const [x, y] = button.get_transformed_position();
            await point(x + button.width / 2, y + button.height / 2);
            await wait(400);
            await shoot(`panel-hover-${name}`);
        }
        // With a single layout its button goes away, and its glass with it.
        await setLayouts('us');
        await shoot('panel-hover-hidden');
    },

    // The pointer over a button in quick settings, a day and an item of a menu.
    async hover() {
        const {quickSettings, dateMenu} = Main.panel.statusArea;
        const pointAt = async (actor, name) => {
            const [x, y] = actor.get_transformed_position();
            await point(x + actor.width / 2, y + actor.height / 2);
            await wait(500);
            await shoot(`hover-${name}`);
        };
        const settings = openQuickSettings({animate: false});
        await wait(300);
        const toggle = quickSettings.menu._grid.get_children().find(item => item.menu && item.visible);
        await pointAt(toggle, 'button');
        settings.close({animate: false});
        dateMenu.menu.open({animate: false});
        await wait(300);
        await pointAt(dateMenu._calendar._buttons[10], 'day');
        dateMenu.menu.close({animate: false});
        const {_backgroundMenu: menu} = Main.layoutManager._bgManagers[0].backgroundActor;
        Main.layoutManager.setDummyCursorGeometry(700, 400, 0, 0);
        menu.open({animate: false});
        await wait(300);
        await pointAt(menu._getMenuItems()[0], 'item');
        menu.close({animate: false});
    },

    async 'quick-settings'() {
        const menu = openQuickSettings();
        await wait(700);
        await shoot('quick-settings');
        menu.close();
    },

    // Quick settings in every accent colour there is.
    async accents() {
        const settings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        const {_volumeOutput: volume} = Main.panel.statusArea.quickSettings;
        // Without a sound card there would be no slider.
        const [slider] = volume.quickSettingsItems;
        slider.show();
        slider.slider.value = 0.6;
        const menu = openQuickSettings({animate: false});
        const accents = [
            'blue', 'teal', 'green', 'yellow', 'orange', 'red', 'pink', 'slate', 'purple',
        ];
        for (const accent of accents) {
            settings.set_string('accent-color', accent);
            await wait(500);
            await shoot(`accents-${accent}`);
        }
        menu.close();
    },

    async submenu() {
        const menu = openQuickSettings({animate: false});
        await wait(300);
        Main.panel.statusArea.quickSettings._powerProfiles.quickSettingsItems[0].menu.open(true);
        await wait(700);
        await shoot('submenu');
        menu.close();
    },

    async calendar() {
        const {menu} = Main.panel.statusArea.dateMenu;
        menu.open();
        await wait(700);
        await shoot('calendar');
        menu.close();
    },

    async 'desktop-menu'() {
        const manager = Main.layoutManager._bgManagers[0];
        const menu = manager.backgroundActor._backgroundMenu;
        Main.layoutManager.setDummyCursorGeometry(900, 420, 0, 0);
        menu.open();
        await wait(700);
        await shoot('desktop-menu');
        menu.close();
    },

    async banner() {
        const source = new MessageTray.Source({title: 'Mail', iconName: 'mail-unread-symbolic'});
        Main.messageTray.add(source);
        source.addNotification(new MessageTray.Notification({
            source,
            title: 'New message',
            body: 'The glass bends whatever is behind it.',
            urgency: MessageTray.Urgency.HIGH,
        }));
        await wait(1000);
        await shoot('banner');
        source.destroy();
    },

    // Several notifications of one source, first collapsed and then expanded.
    async stack() {
        const source = new MessageTray.Source({
            title: 'Screen Capture',
            iconName: 'screenshooter-symbolic',
        });
        Main.messageTray.add(source);
        Main.messageTray.bannerBlocked = true;
        for (const title of ['First', 'Second', 'Third']) {
            source.addNotification(new MessageTray.Notification({
                source,
                title: `${title} screenshot`,
                body: 'You can paste the image from the clipboard.',
            }));
        }
        const {menu, _messageList} = Main.panel.statusArea.dateMenu;
        menu.open({animate: false});
        await wait(900);
        await shoot('stack');
        const [group] = _messageList._messageView._notificationSourceToGroup.values();
        group.emit('expand-toggle-requested');
        await wait(700);
        await shoot('stack-expanded');
        menu.close();
        source.destroy();
        Main.messageTray.bannerBlocked = false;
    },

    async osd() {
        Main.osdWindowManager.showAll(
            Gio.ThemedIcon.new('audio-volume-high-symbolic'), 'Speakers', 0.65, 1);
        await wait(500);
        await shoot('osd');
        await wait(1600);
    },

    async switcher() {
        const popup = openSwitcher();
        await wait(700);
        await shoot('switcher');
        popup.destroy();
    },

    async dialog() {
        const dialog = new ModalDialog.ModalDialog({destroyOnClose: true});
        const {MessageDialogContent} = await import('resource:///org/gnome/shell/ui/dialog.js');
        dialog.contentLayout.add_child(new MessageDialogContent({
            title: 'Restart the computer?',
            description: 'Open applications will be closed.',
        }));
        dialog.setButtons([
            {label: 'Cancel', action: () => dialog.close(), key: Clutter.KEY_Escape},
            {label: 'Restart', action: () => dialog.close(), default: true},
        ]);
        dialog.open();
        await wait(700);
        await shoot('dialog');
        dialog.close();
    },

    async overview() {
        Main.overview.show();
        await wait(1500);
        await shoot('overview');
        Main.overview.hide();
        await wait(800);
    },

    // The windows of one application, below the application switcher. There have to
    // be some: see LIMPID_WINDOW.
    async thumbnails() {
        if (!global.get_window_actors().length)
            return;
        const popup = openSwitcher();
        popup._select(0, 0);
        await wait(700);
        await shoot('thumbnails');
        popup.destroy();
    },

    // The menu of a text field, over a dialog.
    async 'entry-menu'() {
        Main.openRunDialog();
        await wait(600);
        const entry = Main.runDialog._entryText.get_parent();
        entry.menu.open({animate: false});
        await wait(400);
        await shoot('entry-menu');
        entry.menu.close();
        Main.runDialog.close();
        await wait(400);
    },

    async workspaces() {
        const popup = new WorkspaceSwitcherPopup.WorkspaceSwitcherPopup();
        popup.display(0);
        await wait(400);
        await shoot('workspaces');
        await wait(600);
    },

    async 'monitor-labels'() {
        const params = {};
        ['Meta-0', 'Meta-1'].forEach((connector, i) => {
            params[connector] = new GLib.Variant('i', i + 1);
        });
        Main.osdMonitorLabeler.show('org.gnome.Shell', params);
        await wait(500);
        await shoot('monitor-labels');
        Main.osdMonitorLabeler.hide('org.gnome.Shell');
    },

    async 'screenshot-ui'() {
        await Main.screenshotUI.open();
        await wait(700);
        await shoot('screenshot-ui');
        Main.screenshotUI.close();
        await wait(500);
    },

    async 'dash-menu'() {
        Main.overview.show();
        await wait(1200);
        const [item] = Main.overview.dash._box.get_children();
        item.showLabel();
        await wait(400);
        await shoot('dash-label');
        item.hideLabel();
        item.child._delegate.popupMenu();
        await wait(600);
        await shoot('dash-menu');
        item.child._delegate._menu.close();
        Main.overview.hide();
        await wait(800);
    },

    // The pointer over an icon of the dash.
    async 'dash-hover'() {
        Main.overview.show();
        await wait(1200);
        const icon = Main.overview.dash._box.get_child_at_index(1).child;
        const [x, y] = icon.get_transformed_position();
        await point(x + icon.width / 2, y + icon.height / 2);
        await wait(700);
        await shoot('dash-hover');
        Main.overview.hide();
        await wait(800);
    },

    async search() {
        Main.overview.show();
        await wait(1200);
        Main.overview.searchEntry.set_text('se');
        await wait(1500);
        await shoot('search');
        Main.overview.searchEntry.set_text('');
        Main.overview.hide();
        await wait(800);
    },

    async folder() {
        const {appDisplay} = Main.overview._overview.controls;
        const settings = new Gio.Settings({schema_id: 'org.gnome.desktop.app-folders'});
        const path = `${settings.path}folders/Test/`;
        const folder = new Gio.Settings({schema_id: 'org.gnome.desktop.app-folders.folder', path});
        folder.set_string('name', 'Test');
        folder.set_strv('apps', ['org.gnome.Calculator.desktop', 'org.gnome.TextEditor.desktop',
            'org.gnome.Settings.desktop', 'org.gnome.Software.desktop']);
        settings.set_strv('folder-children', ['Test']);
        Main.overview.showApps();
        await wait(1800);
        await shoot('apps');
        appDisplay._folderIcons[0].open();
        await wait(900);
        await shoot('folder');
        appDisplay._folderIcons[0]._dialog.popdown();
        await wait(500);
        Main.overview.hide();
        await wait(800);
    },
};

/** These need LIMPID_APP. */
export const applicationPictures = {
    // LIMPID_APP, first as it opens and then maximized.
    async app() {
        const window = firstWindow();
        await shoot('app');
        window.maximize();
        await wait(900);
        await shoot('app-maximized');
        window.unmaximize();
        await wait(700);
    },

    // Dragged to the left half, then to the top, then away from the edge.
    async 'tile-preview'() {
        const {meta_window: window} = global.get_window_actors().at(-1);
        const {x, y, width, height} = Main.layoutManager.getWorkAreaForMonitor(0);
        const left = new Mtk.Rectangle({x, y, width: width / 2, height});
        const all = new Mtk.Rectangle({x, y, width, height});
        global.window_manager.emit('show-tile-preview', window, left, 0);
        await wait(600);
        await shoot('tile-preview-half');
        global.window_manager.emit('show-tile-preview', window, all, 0);
        await wait(600);
        await shoot('tile-preview-full');
        global.window_manager.emit('hide-tile-preview');
        await wait(600);
        await shoot('tile-preview-gone');
    },

    // The same with a real pointer that holds the window by its header.
    async drag() {
        const {x, y, width} = firstWindow().get_frame_rect();
        await point(x + width - 120, y + 8);
        const press = state => mouse.notify_button(
            GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, state);
        press(Clutter.ButtonState.PRESSED);
        await wait(100);
        for (let i = 1; i <= 20; i++) {
            mouse.notify_absolute_motion(GLib.get_monotonic_time(),
                (x + width - 120) * (1 - i / 20), y + 8 + i * 10);
            await wait(30);
        }
        await wait(500);
        await shoot('drag');
        press(Clutter.ButtonState.RELEASED);
        await wait(700);
        await shoot('drag-dropped');
    },

    // The menus of the application itself: under the pointer, and of a button at
    // the end of the sidebar.
    async 'app-menu'() {
        const {x, y, width, height} = firstWindow().get_frame_rect();
        await click(x + width - 130, y + height * 0.42, Clutter.BUTTON_SECONDARY);
        await shoot('app-menu');
        await click(x + width / 2, y + height - 6, Clutter.BUTTON_PRIMARY);
        await click(x + 158, y + 22, Clutter.BUTTON_PRIMARY);
        await shoot('app-menu-button');
    },

    // To the shell the tooltip of a button is a menu too.
    async tooltip() {
        const {x, y} = firstWindow().get_frame_rect();
        await point(x + 158, y + 22);
        await wait(1200);
        await shoot('tooltip');
    },

    async 'window-menu'() {
        const window = firstWindow();
        const {x, y} = window.get_frame_rect();
        Main.wm._windowMenuManager.showWindowMenuForWindow(window, Meta.WindowMenuType.WM,
            new Mtk.Rectangle({x: x + 200, y: y + 20, width: 1, height: 1}));
        await wait(700);
        await shoot('window-menu');
        Main.wm._windowMenuManager._manager.activeMenu.close();
        await wait(400);
    },

    // The application does not hang, but the shell is told that it does.
    async frozen() {
        const dialog = Main.wm._createCloseDialog(global.window_manager, firstWindow());
        dialog.vfunc_show();
        await wait(700);
        await shoot('frozen');
        dialog.vfunc_hide();
        await wait(500);
        await shoot('unfrozen');
    },
};
