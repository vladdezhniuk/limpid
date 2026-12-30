// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {getRectInParent, PANE_NAME} from './actors.js';
import {Drops} from './drops.js';
import {EVEN_SHARE, LensEffect, PROBE_HEIGHT, ROUND, SidebarLensEffect} from './lens.js';

// Text whose red, green and blue add up to less than this is dark: half of white.
const DARK_TEXT = 384;

// How far below the top of a window the edge of its sidebar is looked for: under the
// outline of the window, and above its buttons.
const PROBE_TOP = 2;

/**
 * A copy of what is behind a pane, shifted so that it lines up with the
 * original.
 *
 * A plain clone claims the whole area of its source. With the window group as
 * the source, a cursor blinking in some window would then redraw every monitor
 * from corner to corner. This one claims only the part that shows in the pane.
 */
const Backdrop = GObject.registerClass(
class LimpidBackdrop extends Clutter.Clone {
    /**
     * @param {number} stageX - where the pane is on the stage
     * @param {number} stageY
     * @param {Rect} visible - the part of the pane to claim, as large as on the stage
     * @param {number} scale - of the pane: the copy stays as large as the original
     */
    showArea(stageX, stageY, visible, scale) {
        // A window can close while a menu still shows it.
        if (!this.source)
            return;

        const origin = getRectInParent(this.source);
        const x = stageX - origin.x;
        const y = stageY - origin.y;
        this._area = {...visible, x: x + visible.x, y: y + visible.y};
        this.set({
            translation_x: -x / scale,
            translation_y: -y / scale,
            scale_x: 1 / scale,
            scale_y: 1 / scale,
        });
        // Clutter remembers the claimed area until it is told otherwise.
        this.invalidate_paint_volume();
        this.queue_redraw();
    }

    vfunc_get_paint_volume(volume) {
        if (!this._area)
            return false;

        const {x, y, width, height} = this._area;
        volume.set_origin(new Graphene.Point3D({x, y, z: 0}));
        volume.set_width(width);
        volume.set_height(height);
        return true;
    }
});

/** Keeps a pane where its getRect() says. */
const FollowConstraint = GObject.registerClass(
class LimpidFollowConstraint extends Clutter.Constraint {
    vfunc_update_allocation(pane, box) {
        const {x, y, width, height} = pane.getRect();
        const {bleed} = pane;
        box.set_origin(x - bleed, y - bleed);
        box.set_size(width + 2 * bleed, height + 2 * bleed);
    }
});

/**
 * A pane of glass. It is an ordinary actor put behind the contents of some
 * widget; it shows a live copy of whatever is behind it, bent by the lens.
 */
export const Pane = GObject.registerClass(
class LimpidPane extends Clutter.Actor {
    /**
     * @param {object} params
     * @param {Material} params.material
     * @param {function(): Rect} params.getRect - where the pane is in its parent
     * @param {Clutter.Actor[]} params.follow - actors that rectangle depends on
     * @param {Layer[]} params.behind - what is behind the pane, bottom first
     * @param {St.Widget} params.shape - widget that gives the pane its CSS
     *   border-radius; when its text is dark the glass is light
     * @param {St.Widget} params.contents - what lies on the pane and can have drops of
     *   glass in it
     * @param {number} params.radius - corner radius when there is no such
     *   widget; round ends by default
     * @param {Clutter.Actor} params.window - contents of a window with a sidebar, at the
     *   start of the parent of the pane: the glass is then only as wide as the sidebar
     * @param {function(): number[]} params.getOrigin - where the parent is on the
     *   stage, for a pane that is not animated; other panes look it up on every frame
     */
    constructor({
        material, getRect, follow = [], behind,
        shape = null, contents = null, radius = ROUND, window = null, getOrigin = null,
    }) {
        super({name: PANE_NAME});

        this.getRect = getRect;
        this.bleed = material.bleed;
        this._getOrigin = getOrigin;
        this._width = 0;
        this._height = 0;
        this._laterId = 0;
        this._paintId = 0;

        this._view = new Clutter.Actor();
        this._view.add_constraint(new Clutter.BindConstraint({
            source: this,
            coordinate: Clutter.BindCoordinate.SIZE,
        }));
        if (material.blur > 0) {
            this._blur = new Shell.BlurEffect({
                mode: Shell.BlurMode.ACTOR,
                brightness: 1,
                enabled: false,
            });
            this._view.add_effect(this._blur);
            // Nothing can be blurred without a size.
            this._view.connect('notify::allocation', ({width, height}) =>
                (this._blur.enabled = width > 0 && height > 0));
        }
        this.add_child(this._view);

        for (const {source, shownWith = source} of behind) {
            const backdrop = new Backdrop({source});
            // A clone paints its source even while the source is hidden.
            shownWith.bind_property('visible', backdrop, 'visible',
                GObject.BindingFlags.SYNC_CREATE);
            this._view.add_child(backdrop);
        }

        this._lens = window ? new SidebarLensEffect() : new LensEffect();
        if (window) {
            this._probe = new Backdrop({source: window});
            this._lens.setDirection(
                Clutter.get_default_text_direction() === Clutter.TextDirection.RTL);
            const strip = new Clutter.Actor({height: PROBE_HEIGHT, clip_to_allocation: true});
            strip.add_constraint(new Clutter.BindConstraint({
                source: this,
                coordinate: Clutter.BindCoordinate.WIDTH,
            }));
            strip.add_constraint(new Clutter.AlignConstraint({
                source: this,
                align_axis: Clutter.AlignAxis.Y_AXIS,
                pivot_point: new Graphene.Point({x: 0, y: 0}),
                factor: 1,
            }));
            strip.add_child(this._probe);
            this.add_child(strip);
        }
        this.add_effect(this._lens);
        this.setMaterial(material);
        this.add_constraint(new FollowConstraint());

        for (const actor of follow) {
            actor.connectObject(
                'notify::allocation', () => this.queueFollow(), this);
        }

        if (shape) {
            shape.connectObject('style-changed', () => this._takeShape(shape), this);
            this._takeShape(shape);
        } else {
            this.setLook(radius);
        }

        if (contents)
            this._drops = new Drops({contents, pane: this, lens: this._lens});

        if (!getOrigin || contents)
            this.connect('notify::mapped', () => this._updatePositionWatch());
        this.connect('destroy', () => this._onDestroy());
    }

    vfunc_get_preferred_width() {
        return [0, 0];
    }

    vfunc_get_preferred_height() {
        return [0, 0];
    }

    vfunc_allocate(box) {
        super.vfunc_allocate(box);
        // Before the first layout there is nothing to clip to.
        this._view.clip_to_allocation = true;
        this._width = box.get_width();
        this._height = box.get_height();
        // A window has no size until its application has drawn something.
        this._lens.enabled = this._width > 0 && this._height > 0;
        this._lens.setArea(this._width, this._height, [
            this._width, this._height + (this._probe ? PROBE_HEIGHT : 0),
        ]);
        this._probe?.showArea(box.x1, box.y1 + PROBE_TOP,
            {x: 0, y: 0, width: this._width, height: PROBE_HEIGHT}, 1);
        if (this._getOrigin) {
            const [x, y] = this._getOrigin();
            this._showArea(x + box.x1, y + box.y1);
        }
    }

    /**
     * Changes how the glass looks. Its size and whether it blurs at all are given
     * once and for all.
     *
     * @param {Material} material
     */
    setMaterial(material) {
        this._blur?.set({radius: Math.round(material.blur * EVEN_SHARE)});
        this._lens.setMaterial(material);
    }

    /**
     * @param {number} radius - of the corners
     * @param {boolean} isLight - white glass for dark text
     */
    setLook(radius, isLight = false) {
        this.isLight = isLight;
        this._lens.setRadius(radius);
        this._lens.setLight(isLight);
    }

    _takeShape(shape) {
        const node = shape.get_theme_node();
        const {red, green, blue} = node.get_foreground_color();
        this.setLook(node.get_border_radius(St.Corner.TOPLEFT), red + green + blue < DARK_TEXT);
    }

    /** Lays the pane out again soon: actors call this from within a layout. */
    queueFollow() {
        this._laterId ||= global.compositor.get_laters().add(
            Meta.LaterType.BEFORE_REDRAW, () => {
                this._laterId = 0;
                this.queue_relayout();
                return GLib.SOURCE_REMOVE;
            });
    }

    // Menus and banners slide in, and nothing tells their children about it.
    _updatePositionWatch() {
        if (this.mapped) {
            this._paintId ||= global.stage.connect('before-paint', () => {
                if (!this.has_allocation())
                    return;
                const [x, y] = this.get_transformed_position();
                if (!this._getOrigin)
                    this._showArea(x, y);
                this._showDrops(x, y);
            });
            this._drops?.appear();
        } else {
            this._drops?.disappear();
            this._unwatchPosition();
        }
    }

    _unwatchPosition() {
        if (this._paintId)
            global.stage.disconnect(this._paintId);
        this._paintId = 0;
    }

    _showDrops(x, y) {
        if (!this._drops || this._width === 0)
            return;
        const scale = this._getOrigin ? 1 : this.get_transformed_size()[0] / this._width;
        this._drops.show(x + this.bleed * scale, y + this.bleed * scale, scale);
    }

    // This runs on every frame, and what it leaves behind has to be collected as
    // garbage, which stops the shell for some frames. So it stops right here unless
    // the pane has moved.
    _showArea(x, y) {
        const {_width: width, _height: height} = this;
        if (!Number.isFinite(x) || !Number.isFinite(y) || width === 0)
            return;
        if (x === this._shownX && y === this._shownY &&
            width === this._shownWidth && height === this._shownHeight)
            return;
        this._shownX = x;
        this._shownY = y;
        this._shownWidth = width;
        this._shownHeight = height;

        // Menus grow when they open, and that moves the pane too.
        const scale = this._getOrigin ? 1 : this.get_transformed_size()[0] / width;
        const visible = this._withinMonitor(x, y, width * scale, height * scale, scale);
        for (const backdrop of this._view)
            backdrop.showArea(x, y, visible, scale);
    }

    // The room around the glass can reach over to the next monitor, which would
    // then be redrawn along with this one: so that part is not claimed. The pane
    // itself must not be clipped any smaller, or so would be the texture of the lens.
    _withinMonitor(x, y, width, height, scale) {
        const [centreX, centreY] = [x + width / 2, y + height / 2];
        const monitor = Main.layoutManager.monitors.find(m =>
            centreX >= m.x && centreX < m.x + m.width &&
            centreY >= m.y && centreY < m.y + m.height);
        if (!monitor)
            return {x: 0, y: 0, width, height};

        // Clutter rounds what it redraws up by a pixel or two.
        const cut = distance => Math.clamp(distance + 2, 0, this.bleed * scale);
        const left = cut(monitor.x - x);
        const top = cut(monitor.y - y);
        const right = cut(x + width - monitor.x - monitor.width);
        const bottom = cut(y + height - monitor.y - monitor.height);
        return {x: left, y: top, width: width - left - right, height: height - top - bottom};
    }

    _onDestroy() {
        this._drops?.destroy();
        this._unwatchPosition();
        if (this._laterId)
            global.compositor.get_laters().remove(this._laterId);
        this._laterId = 0;
    }
});
