// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {bindProperties, getRectInParent} from '../glass/actors.js';
import * as Materials from '../glass/materials.js';

// A window this close to the panel counts as touching it.
const TOUCH_DISTANCE = 5;

const FADE_MS = 250;

/**
 * The border with which the shell keeps the highlight of a button off its edges.
 *
 * @param {Clutter.Actor} button
 * @returns {number[]} its width at the sides, and above and below
 */
function getHighlightInset(button) {
    if (!(button instanceof St.Widget) || !button.get_stage())
        return [0, 0];
    const node = button.get_theme_node();
    return [node.get_border_width(St.Side.LEFT), node.get_border_width(St.Side.TOP)];
}

/**
 * Tells when a window reaches the panel and when the last one leaves it. It
 * listens to the same signals as the shell did while its panel was translucent.
 */
class WindowContact {
    /** @param {function(boolean)} onChanged - takes whether a window touches the panel now */
    constructor(onChanged) {
        this._onChanged = onChanged;
        this._isTouched = false;
        this._laterId = 0;
    }

    enable() {
        const update = () => this._update();
        global.window_group.get_children().forEach(actor => this._watch(actor));
        global.window_group.connectObject(
            'child-added', (_group, actor) => {
                this._watch(actor);
                update();
            },
            'child-removed', (_group, actor) => {
                actor.disconnectObject(this);
                update();
            }, this);
        global.workspace_manager.connectObject('active-workspace-changed', update, this);
        Main.overview.connectObject('showing', update, 'hiding', update, this);
        Main.layoutManager.connectObject('monitors-changed', update, this);
        update();
    }

    disable() {
        for (const actor of global.window_group)
            actor.disconnectObject(this);
        global.window_group.disconnectObject(this);
        global.workspace_manager.disconnectObject(this);
        Main.overview.disconnectObject(this);
        Main.layoutManager.disconnectObject(this);
        if (this._laterId)
            global.compositor.get_laters().remove(this._laterId);
        this._laterId = 0;
    }

    _watch(actor) {
        if (!(actor instanceof Meta.WindowActor))
            return;
        actor.connectObject(
            'notify::allocation', () => this._queueUpdate(),
            'notify::visible', () => this._queueUpdate(), this);
    }

    // All windows can change in one frame, but looking at them once is enough.
    _queueUpdate() {
        this._laterId ||= global.compositor.get_laters().add(
            Meta.LaterType.BEFORE_REDRAW, () => {
                this._laterId = 0;
                this._update();
                return GLib.SOURCE_REMOVE;
            });
    }

    _update() {
        const isTouched = this._hasWindowNear();
        if (isTouched === this._isTouched)
            return;
        this._isTouched = isTouched;
        this._onChanged(isTouched);
    }

    _hasWindowNear() {
        const {y, height} = getRectInParent(Main.layoutManager.panelBox);
        if (Main.overview.visibleTarget || height === 0)
            return false;

        return global.window_group.get_children().some(actor => {
            const window = actor instanceof Meta.WindowActor && actor.meta_window;
            return window && actor.visible && !window.minimized &&
                window.get_monitor() === Main.layoutManager.primaryIndex &&
                window.showing_on_its_workspace() &&
                window.get_window_type() !== Meta.WindowType.DESKTOP &&
                window.get_frame_rect().y < y + height + TOUCH_DISTANCE;
        });
    }
}

/**
 * The glass of the panel. Over the bare desktop every button has a pill of its
 * own, exactly where the shell highlights the button under the pointer. When a
 * window reaches the panel, what is left of the wallpaper is just a busy strip,
 * so the pills give way to one calm frosted bar.
 *
 * No window ever goes under the panel, and in the overview there is only the
 * wallpaper there. So all this copies nothing but wallpaper and is not repainted
 * along with the windows.
 */
export class TopBar {
    constructor({panes, wallpaper}) {
        this._panes = panes;
        this._wallpaper = wallpaper;
        this._pills = new Map();
        this._isTouched = false;

        const {_leftBox, _centerBox, _rightBox} = Main.panel;
        this._boxes = [_leftBox, _centerBox, _rightBox];
        this._contact = new WindowContact(isTouched => this._setTouched(isTouched));
    }

    enable() {
        this._bar = this._addBar();
        this._bar.opacity = 0;
        // At logout the panes go before the windows do, and nobody calls disable().
        this._bar.connect('destroy', () => this._contact.disable());

        this._boxes.forEach(box => this._watchButtons(box));
        this._contact.enable();
    }

    disable() {
        this._contact.disable();
        this._boxes.forEach(box => box.disconnectObject(this));
    }

    _addBar() {
        const {panelBox} = Main.layoutManager;
        const bar = this._addPane(panelBox, {
            material: Materials.BAR,
            radius: 0,
            contents: Main.panel,
            behind: [{source: this._wallpaper.blurred, shownWith: panelBox}],
            follow: [panelBox],
            getRect: () => getRectInParent(panelBox),
        });
        bindProperties(panelBox, bar, 'visible');
        return bar;
    }

    // Buttons come and go: the language, screen recording, other extensions.
    _watchButtons(box) {
        const add = container => this._addPill(box, container);

        box.get_children().forEach(add);
        box.connectObject(
            'child-added', (_box, container) => add(container),
            'child-removed', (_box, container) => this._pills.get(container)?.destroy(),
            this);
    }

    /**
     * @param {St.BoxLayout} box - the part of the panel the button is in
     * @param {St.Bin} container - what the shell wraps the button in
     */
    _addPill(box, container) {
        const {sharp, overview} = this._wallpaper;
        const {panel} = Main;
        const {panelBox, overviewGroup} = Main.layoutManager;
        const button = container.child ?? container;

        const pill = this._addPane(container, {
            material: Materials.PILL,
            shape: button,
            contents: container,
            behind: [
                {source: sharp, shownWith: panelBox},
                {source: overview, shownWith: overviewGroup},
            ],
            follow: [container, box, panel, panelBox],
            getRect: () => {
                const rects = [panelBox, panel, box, container].map(getRectInParent);
                const {width, height} = rects.at(-1);
                const [across, down] = getHighlightInset(button);
                return {
                    x: rects.reduce((sum, rect) => sum + rect.x, across),
                    y: rects.reduce((sum, rect) => sum + rect.y, down),
                    width: Math.max(width - 2 * across, 0),
                    height: Math.max(height - 2 * down, 0),
                };
            },
        });
        pill.opacity = this._isTouched ? 0 : 255;
        this._pills.set(container, pill);
        pill.connect('destroy', () => this._pills.delete(container));

        const shownWith = [panelBox, container, button];
        const update = () => {
            pill.visible = shownWith.every(actor => actor.visible);
        };
        shownWith.forEach(actor => actor.connectObject('notify::visible', update, pill));
        update();
    }

    _addPane(widget, params) {
        const {panelBox} = Main.layoutManager;
        this._panes.add(widget, {...params, getOrigin: () => [0, 0]}, pane => {
            Main.uiGroup.insert_child_below(pane, panelBox);
            bindProperties(panelBox, pane, 'translation-y');
        });
        return this._panes.get(widget);
    }

    _setTouched(isTouched) {
        this._isTouched = isTouched;
        this._fade(this._bar, isTouched);
        this._pills.forEach(pill => this._fade(pill, !isTouched));
    }

    _fade(pane, isShown) {
        pane.ease({
            opacity: isShown ? 255 : 0,
            duration: FADE_MS,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    }
}
