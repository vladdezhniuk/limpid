// SPDX-License-Identifier: GPL-2.0-or-later

import * as BoxPointer from 'resource:///org/gnome/shell/ui/boxpointer.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {bindProperties, getRectInParent} from '../glass/actors.js';
import * as Materials from '../glass/materials.js';
import {getScreenBehind} from '../glass/layers.js';
import {aim, grow, shrink} from './growth.js';

/**
 * Quick settings, the calendar, and the menus of applications, windows, text
 * fields and the desktop. To the shell all of them are box pointers.
 */
export class Menus {
    constructor({hooks, panes}) {
        this._hooks = hooks;
        this._panes = panes;
    }

    enable() {
        const {prototype} = BoxPointer.BoxPointer;

        this._hooks.after(prototype, 'open', pointer => {
            this._addPane(pointer);
            this._addToggleMenus(pointer);
            grow(pointer);
        });
        this._hooks.after(prototype, 'close', pointer => shrink(pointer));
        // A box pointer lays out its own children only, so the pane is placed
        // right after them, in the same pass.
        this._hooks.after(prototype, 'vfunc_allocate', pointer => {
            this._panes.get(pointer)?.allocate(pointer.bin.get_allocation_box());
            aim(pointer);
        });

        // Quick settings have theirs inside another widget.
        Main.uiGroup.get_children()
            .flatMap(child => [child, ...child.get_children()])
            .filter(child => child instanceof BoxPointer.BoxPointer && child.visible)
            .forEach(pointer => {
                this._addPane(pointer);
                this._addToggleMenus(pointer);
            });
    }

    // The menus of the toggles lie over quick settings, which are dimmed below them.
    _addToggleMenus(pointer) {
        const {menu} = Main.panel.statusArea.quickSettings;
        if (pointer !== menu._boxPointer)
            return;
        for (const actor of menu._overlay.get_children()) {
            const box = actor._delegate?.box;
            if (!box)
                continue;
            this._panes.addBelow(box, Materials.MENU, {
                insert: pane => {
                    actor.insert_child_below(pane, box);
                    bindProperties(box, pane, 'opacity');
                },
            });
        }
    }

    _addPane(pointer) {
        const {bin} = pointer;
        this._panes.add(pointer, {
            material: Materials.MENU,
            shape: bin.child ?? bin,
            contents: bin.child ?? bin,
            // The menu of a text field can open over a dialog.
            behind: [...getScreenBehind(), {source: Main.layoutManager.modalDialogGroup}],
            getRect: () => getRectInParent(bin),
        }, pane => pointer.insert_child_at_index(pane, 0));
    }
}
