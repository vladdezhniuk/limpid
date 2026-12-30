// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {PANE_NAME} from './actors.js';
import {MAX_DROPS} from './lens.js';
import {Platter} from './platter.js';
import {Spring} from './spring.js';

// Properties in the stylesheets that say what is made of glass on the glass: a button
// that is a drop of its own, or an item on which the platter lies for now.
const DROP = '-limpid-drop';
const PLATTER = '-limpid-platter';

// Their values, and how much white a drop of that grade takes on. On light glass a little
// white would not show.
const PLAIN = 1;
const STRONG = 2;
const ACCENT = 3;
const WHITE_ON_DARK = {[PLAIN]: 0.07, [STRONG]: 0.12};
const WHITE_ON_LIGHT = {[PLAIN]: 0.22, [STRONG]: 0.28};

// How much of the accent colour is in a drop of that grade.
const ACCENT_SHARE = 0.62;

const HASTE = {glow: 26, growth: 26, presence: 26, cursor: 30};

// How much larger a drop gets under the pointer, and how much smaller when pressed.
const LARGER = 3;
const SMALLER = 1.5;

/**
 * @param {number} grade
 * @param {boolean} isLight - whether the glass below is
 * @returns {number[]} red, green, blue and how much there is of it, up to 1
 */
function getPaint(grade, isLight) {
    if (grade !== ACCENT)
        return [1, 1, 1, (isLight ? WHITE_ON_LIGHT : WHITE_ON_DARK)[grade]];
    const [{red, green, blue}] = St.ThemeContext.get_for_stage(global.stage).get_accent_color();
    return [red / 255, green / 255, blue / 255, ACCENT_SHARE];
}

/**
 * @param {St.Widget} widget
 * @param {string} name - of the property
 * @param {boolean} isLight - whether the glass below is
 * @returns {object|null} how the stylesheets want the drop, if they want one
 */
function getLook(widget, name, isLight) {
    const node = widget.get_theme_node();
    const [isFound, grade] = node.lookup_double(name, false);
    if (!isFound || grade === 0)
        return null;
    return {
        paint: getPaint(grade, isLight),
        radius: node.get_border_radius(St.Corner.TOPLEFT),
        // The shell keeps the highlight of a panel button off its edges with a border.
        across: node.get_border_width(St.Side.LEFT),
        down: node.get_border_width(St.Side.TOP),
    };
}

/** A button of glass, which swells and lights up under the pointer. */
class Drop {
    /**
     * @param {St.Widget} widget
     * @param {St.Widget[]} hovered - it lights up when one of these is hovered
     */
    constructor(widget, hovered) {
        this.widget = widget;
        this._hovered = hovered;
        this._glow = new Spring();
        this._growth = new Spring();
        this._presence = new Spring();
        this._paint = [0, 0, 0, 0].map(part => new Spring(part));
    }

    /** @param {object|null} look - null for one that is to go away */
    setLook(look) {
        this._presence.goal = look ? 1 : 0;
        if (!look)
            return;
        this.look = look;
        this._paint.forEach((part, i) => {
            if (this._presence.value === 0)
                part.jump(look.paint[i]);
            part.goal = look.paint[i];
        });
    }

    /** @returns {boolean} whether the pointer is on it */
    update() {
        const isHovered = this._presence.goal > 0 && this._hovered.some(widget => widget.hover);
        const isPressed = this._hovered.some(widget => widget.has_style_pseudo_class('active'));
        this._glow.goal = isHovered ? 1 : 0;
        if (isHovered)
            this._growth.goal = isPressed ? -SMALLER : Math.min(LARGER, this.widget.height / 14);
        else
            this._growth.goal = 0;
        return isHovered;
    }

    get _springs() {
        return [this._glow, this._growth, this._presence, ...this._paint];
    }

    finish() {
        this._springs.forEach(spring => spring.jump(spring.goal));
    }

    step(seconds) {
        this._glow.step(seconds, HASTE.glow);
        this._growth.step(seconds, HASTE.growth, 0.45);
        this._presence.step(seconds, HASTE.presence);
        this._paint.forEach(part => part.step(seconds, HASTE.presence));
    }

    get isStill() {
        return this._springs.every(spring => spring.isStill);
    }

    get isThere() {
        return this._presence.value > 0.004;
    }

    /**
     * @param {number[]} box
     * @param {number} opacity
     * @returns {object} what the lens needs to draw it
     */
    draw([x1, y1, x2, y2], opacity) {
        const more = this._growth.value;
        return {
            box: [x1 - more, y1 - more, x2 + more, y2 + more],
            radius: Math.max(Math.min(this.look.radius, (y2 - y1) / 2) + more, 0),
            paint: this._paint.map(part => part.value),
            glow: Math.clamp(this._glow.value, 0, 1),
            presence: Math.clamp(this._presence.value, 0, 1) * opacity,
        };
    }
}

/**
 * The glass on the glass: buttons, cards and what is under the pointer in a list. The
 * lens of the pane draws them all, so they cost no copies of the screen of their own.
 *
 * What is a drop is up to the stylesheets. This keeps an eye on the contents of the
 * pane, and measures them again only when something in there has changed.
 */
export class Drops {
    /**
     * @param {object} params
     * @param {St.Widget} params.contents - what lies on the pane
     * @param {Pane} params.pane
     * @param {LensEffect} params.lens
     */
    constructor({contents, pane, lens}) {
        this._contents = contents;
        this._pane = pane;
        this._lens = lens;
        this._systemSettings = St.Settings.get();
        this._cursorTracker = global.backend.get_cursor_tracker();

        // Every widget in the contents, a parent before its children, and the drop that
        // it is or once was.
        this._items = new Map();
        this._restyled = new Set();
        this._platter = new Platter(contents);
        this._cursor = [new Spring(), new Spring()];
        this._isLit = false;
        this._isChanged = true;

        this._timeline = new Clutter.Timeline({actor: contents, duration: 1000, repeat_count: -1});
        this._timeline.connect('new-frame', () => this._onFrame());
        contents.connectObject('queue-relayout', () => (this._isChanged = true), this);
        this._watch(contents, {});
    }

    destroy() {
        this._timeline.stop();
        this._setLit(false);
        this._platter.remove();
        this._contents.disconnectObject(this);
        this._forget(this._contents);
    }

    /** The pane has come on the screen: nothing moves into place now. */
    appear() {
        this._isNew = true;
        this._isChanged = true;
    }

    /** The pane has left the screen. */
    disappear() {
        this._timeline.stop();
        this._setLit(false);
        this._platter.remove();
    }

    /**
     * Tells the lens where the drops are. Most frames need nothing of this.
     *
     * @param {number} x - where the glass is on the stage
     * @param {number} y
     * @param {number} scale - of the pane
     */
    show(x, y, scale) {
        if (!this._isChanged || !this._contents.has_allocation())
            return;
        this._isChanged = false;

        this._restyled.forEach(item => this._restyle(item));
        this._restyled.clear();
        this._update(scale);
        if (this._isNew) {
            this._finish();
            this._isNew = false;
        }

        // The drops are measured from the contents, and the lens starts at the glass.
        const [left, top] = this._contents.get_transformed_position();
        const across = (left - x) / scale;
        const down = (top - y) / scale;
        const drops = [];
        for (const item of this._items.values()) {
            const box = item.drop?.isThere && this._measure(item, item.drop.look, scale);
            if (box)
                drops.push(item.drop.draw(box, this._getOpacity(item.widget)));
        }
        const {drop: platter} = this._platter;
        if (platter)
            drops.push(platter);
        for (const drop of drops) {
            const [x1, y1, x2, y2] = drop.box;
            drop.box = [x1 + across, y1 + down, x2 + across, y2 + down];
        }
        const [cursorX, cursorY] = this._cursor.map(spring => spring.value);
        this._lens.setDrops(drops.slice(0, MAX_DROPS), [cursorX + across, cursorY + down]);
    }

    /**
     * @param {Clutter.Actor} actor
     * @param {object} around
     * @param {St.ScrollView} around.scroll - that cuts it off
     * @param {object} around.whole - the item it is only a part of
     */
    _watch(actor, {scroll = null, whole = null}) {
        if (actor.name === PANE_NAME)
            return;

        const inside = {scroll, whole};
        if (actor instanceof St.ScrollView) {
            inside.scroll = actor;
            actor.vadjustment.connectObject('notify::value', () => this._wake(), this);
        }
        if (actor instanceof St.Widget) {
            const item = {widget: actor, scroll, whole, styled: actor};
            this._items.set(actor, item);
            this._restyled.add(item);
            // The two halves of such a toggle are one drop, in the colour of the first.
            if (actor.has_style_class_name('quick-toggle-has-menu')) {
                inside.whole = item;
                item.parts = [];
            }
            if (whole && actor instanceof St.Button)
                whole.parts.push(actor);
            if (whole && actor.has_style_class_name('quick-toggle'))
                whole.styled = actor;
            actor.connectObject(
                'style-changed', () => {
                    this._restyled.add(whole ?? item);
                    this._wake();
                },
                'notify::hover', () => this._wake(), this);
        }
        actor.connectObject(
            'child-added', (_actor, child) => {
                this._watch(child, inside);
                this._isChanged = true;
            },
            'child-removed', (_actor, child) => this._forget(child),
            // The children go together with it, and nobody tells then.
            'destroy', () => this._forget(actor), this);
        actor.get_children().forEach(child => this._watch(child, inside));
    }

    _forget(actor) {
        actor.disconnectObject(this);
        if (actor instanceof St.ScrollView)
            actor.vadjustment?.disconnectObject(this);
        const item = this._items.get(actor);
        this._items.delete(actor);
        this._restyled.delete(item);
        this._isChanged = true;
        actor.get_children().forEach(child => this._forget(child));
    }

    _restyle(item) {
        const {widget, styled, whole} = item;
        if (whole || !widget.get_stage() || !this._items.has(styled))
            return;
        item.platterLook = getLook(styled, PLATTER, this._pane.isLight);
        const look = getLook(styled, DROP, this._pane.isLight);
        if (look && !item.drop) {
            item.drop = new Drop(widget, item.parts ?? [this._findHovered(widget)]);
            // These move without a new layout.
            widget.connectObject(
                'notify::opacity', () => (this._isChanged = true),
                'notify::scale-x', () => (this._isChanged = true),
                'notify::translation-x', () => (this._isChanged = true), this);
        }
        if (look && styled !== widget)
            look.radius = widget.get_theme_node().get_border_radius(St.Corner.TOPLEFT);
        item.drop?.setLook(look);
    }

    // An icon in the dash is a drop, and what is hovered is the button around it.
    _findHovered(widget) {
        for (let actor = widget; actor && actor !== this._contents; actor = actor.get_parent()) {
            if (actor instanceof St.Widget && actor.track_hover)
                return actor;
        }
        return widget;
    }

    _update(scale) {
        let isLit = false;
        let target = null;
        for (const item of this._items.values()) {
            if (item.drop?.update())
                isLit = true;
            if (item.platterLook && item.widget.mapped)
                target = item;
        }
        const box = target && this._measure(target, target.platterLook, scale);
        if (box) {
            const {radius, paint} = target.platterLook;
            this._platter.aim(box, Math.min(radius, (box[3] - box[1]) / 2), paint);
        } else {
            this._platter.leave();
        }
        this._setLit(isLit || !!box);
        if (this._isLit)
            this._followCursor(scale);
    }

    // Left, top, right and bottom in the contents, or null when nothing of it shows.
    _measure({widget, scroll}, {across, down}, scale) {
        if (!widget.mapped)
            return null;
        const [left, top] = this._contents.get_transformed_position();
        const [x, y] = widget.get_transformed_position();
        const [width, height] = widget.get_transformed_size();
        const x1 = (x - left) / scale + across;
        const x2 = (x - left + width) / scale - across;
        let y1 = (y - top) / scale + down;
        let y2 = (y - top + height) / scale - down;
        if (scroll) {
            const [, scrollY] = scroll.get_transformed_position();
            const [, scrollHeight] = scroll.get_transformed_size();
            y1 = Math.max(y1, (scrollY - top) / scale);
            y2 = Math.min(y2, (scrollY - top + scrollHeight) / scale);
        }
        return x2 - x1 > 4 && y2 - y1 > 4 ? [x1, y1, x2, y2] : null;
    }

    // The pane fades together with its contents, so only what is on top of that counts.
    _getOpacity(widget) {
        let opacity = 1;
        for (let actor = widget; actor && actor !== this._contents; actor = actor.get_parent())
            opacity *= actor.opacity / 255;
        return opacity;
    }

    // An open menu keeps the motion of the pointer from everybody else, so this asks the
    // one who draws the cursor; and only while there is light to move.
    _setLit(isLit) {
        if (this._isLit === isLit)
            return;
        this._isLit = isLit;
        if (isLit) {
            this._isCursorNew = true;
            this._cursorTracker.connectObject(
                'position-invalidated', () => this._wake(), this);
        } else {
            this._cursorTracker.disconnectObject(this);
        }
    }

    _followCursor(scale) {
        const [left, top] = this._contents.get_transformed_position();
        const [x, y] = global.get_pointer();
        [(x - left) / scale, (y - top) / scale].forEach((goal, i) => {
            if (this._isCursorNew)
                this._cursor[i].jump(goal);
            this._cursor[i].goal = goal;
        });
        this._isCursorNew = false;
    }

    _wake() {
        this._isChanged = true;
        if (!this._pane.mapped)
            return;
        if (!this._timeline.is_playing())
            this._timeline.start();
        this._pane.queue_redraw();
    }

    _onFrame() {
        const springs = this._getMoving();
        if (this._systemSettings.enable_animations) {
            const seconds = this._timeline.get_delta() / 1000 / this._systemSettings.slow_down_factor;
            springs.forEach(moving => moving.step(seconds));
            this._cursor.forEach(spring => spring.step(seconds, HASTE.cursor));
        } else {
            this._finish();
        }
        // Whatever has woken this up is measured before the paint that follows.
        if (!this._isChanged && [...springs, ...this._cursor].every(moving => moving.isStill))
            this._timeline.stop();
        this._isChanged = true;
        this._pane.queue_redraw();
    }

    _finish() {
        this._getMoving().forEach(moving => moving.finish());
        this._cursor.forEach(spring => spring.jump(spring.goal));
    }

    _getMoving() {
        const drops = [...this._items.values()].map(item => item.drop).filter(drop => drop);
        return [this._platter, ...drops];
    }
}
