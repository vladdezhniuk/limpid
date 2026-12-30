// SPDX-License-Identifier: GPL-2.0-or-later

import * as AltTab from 'resource:///org/gnome/shell/ui/altTab.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as SwitcherPopup from 'resource:///org/gnome/shell/ui/switcherPopup.js';
import * as WorkspaceSwitcherPopup from 'resource:///org/gnome/shell/ui/workspaceSwitcherPopup.js';

import {bindProperties, getRectInParent} from '../glass/actors.js';
import * as Materials from '../glass/materials.js';
import {getScreenBehind} from '../glass/layers.js';

/** What appears in the middle of the screen: OSDs, switchers and dialogs. */
export class Popups {
    constructor({hooks, panes}) {
        this._hooks = hooks;
        this._panes = panes;
    }

    enable() {
        this._hookOsds();
        this._hookWorkspaceSwitcher();
        this._hookMonitorLabels();
        this._hookSwitchers();
        this._hookDialogs();
        this._hookScreenshot();
    }

    _hookOsds() {
        for (const method of ['showOne', 'showAll']) {
            this._hooks.after(Main.osdWindowManager, method, ({_osdWindows}) => {
                for (const {_hbox} of _osdWindows)
                    this._panes.addBelow(_hbox, Materials.OSD);
            });
        }
    }

    _hookWorkspaceSwitcher() {
        const {prototype} = WorkspaceSwitcherPopup.WorkspaceSwitcherPopup;
        this._hooks.after(prototype, 'display', popup => {
            for (const {_list} of popup)
                this._panes.addBelow(_list, Materials.OSD);
        });
    }

    // The numbers of the monitors, while their settings are open.
    _hookMonitorLabels() {
        this._hooks.after(Main.osdMonitorLabeler, 'show', ({_osdLabels}) => {
            for (const osd of _osdLabels) {
                const {_box: box, _label: label} = osd;
                this._panes.add(label, {
                    material: Materials.OSD,
                    behind: getScreenBehind(),
                    shape: label,
                    follow: [box, label],
                    getRect: () => {
                        const [outer, inner] = [box, label].map(getRectInParent);
                        return {...inner, x: outer.x + inner.x, y: outer.y + inner.y};
                    },
                }, pane => osd.insert_child_below(pane, box));
            }
        });
    }

    _hookSwitchers() {
        this._hooks.after(SwitcherPopup.SwitcherPopup.prototype, 'show', popup => {
            // When Alt was let go early the popup is gone by now. The cyclers, such as
            // Alt+Esc, have a list that is never shown.
            if (popup._haveModal && popup._switcherList instanceof SwitcherPopup.SwitcherList)
                this._addSwitcherPane(popup, popup._switcherList);
        });
        this._hooks.after(AltTab.AppSwitcherPopup.prototype, '_createThumbnails', popup => {
            this._addSwitcherPane(popup, popup._thumbnails);
        });
    }

    // A switcher lays out nothing but its lists, so a pane goes next to the
    // switcher itself. The switcher fills the stage: coordinates are the same.
    _addSwitcherPane(popup, list) {
        this._panes.addBelow(list, Materials.OSD, {
            insert: pane => {
                Main.uiGroup.insert_child_below(pane, popup);
                bindProperties(popup, pane, 'visible');
                // The popup appears as a whole, the thumbnails fade in on their own.
                bindProperties(list === popup._switcherList ? popup : list, pane, 'opacity');
            },
        });
    }

    _hookDialogs() {
        const {ModalDialog: Dialog, State} = ModalDialog;
        const addPane = ({dialogLayout}) =>
            this._panes.addBelow(dialogLayout._dialog, Materials.DIALOG);

        this._hooks.after(Dialog.prototype, 'open', addPane);
        Main.layoutManager.modalDialogGroup.get_children()
            .filter(child => child instanceof Dialog && child.state !== State.CLOSED)
            .forEach(addPane);
    }

    _hookScreenshot() {
        this._hooks.after(Main.screenshotUI, 'open', ({_panel}) => {
            this._panes.addBelow(_panel, Materials.MENU, {
                insert: pane => {
                    _panel.get_parent().insert_child_below(pane, _panel);
                    bindProperties(_panel, pane, 'opacity');
                },
            });
        });
    }
}
