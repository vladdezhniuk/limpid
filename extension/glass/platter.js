// SPDX-License-Identifier: GPL-2.0-or-later

import GObject from 'gi://GObject';

import {ShapeEffect} from './shape.js';
import {Spring} from './spring.js';

// The edge in front is quicker than the one behind, so the platter stretches.
const HASTE = {front: 34, behind: 22, presence: 24};

// How far its rim bends the words below it, in pixels: at rest, and what comes on top
// of that at a speed of so many pixels a second.
const BEND = {still: 4, moving: 12, speed: 700};

// The size from which a platter grows when there was none before.
const SMALL = 0.8;

const DECLARATIONS = `
uniform vec4 box;
uniform float bend;

// The picture of the words is shifted by parts of a pixel here. The filter of the
// texture would blur them also where the shift is nothing.
vec4 platter_pixel(vec2 at, vec2 whole) {
    vec2 q = at + 1.5;
    vec2 i = floor(q + 0.001);
    vec2 f = clamp(q - i, 0.0, 1.0);
    vec4 top = mix(texture2D(tex, (i + vec2(0.5, 0.5)) / whole),
        texture2D(tex, (i + vec2(1.5, 0.5)) / whole), f.x);
    vec4 low = mix(texture2D(tex, (i + vec2(0.5, 1.5)) / whole),
        texture2D(tex, (i + vec2(1.5, 1.5)) / whole), f.x);
    return mix(top, low, f.y);
}
`;

// Only the rim bends: words in the middle keep their pixels.
const FRAGMENT = `
vec2 at = p + centre;
vec2 h = (box.zw - box.xy) * 0.5;
vec2 q = at - (box.xy + box.zw) * 0.5;
float r = min(radius, min(h.x, h.y));
float d = glass_box(q, h, r, 2.0);
vec2 n = glass_slope(q, h, r, 2.0);
n /= max(length(n), 0.001);
float t = clamp(1.0 + d / min(12.0, min(h.x, h.y)), 0.0, 1.0);
vec4 plain = platter_pixel(at, whole);
vec4 bent = platter_pixel(at - n * bend * (1.0 - sqrt(1.0 - 0.98 * t * t)), whole);
cogl_color_out = mix(plain, bent, clamp(0.5 - d, 0.0, 1.0)) * cogl_color_in.a;
`;

/** Bends the words that the rim of a platter is over. */
const PlatterEffect = GObject.registerClass(
class LimpidPlatterEffect extends ShapeEffect {
    constructor() {
        super();
        this._set('bleed', 0);
    }

    vfunc_get_static_snippet() {
        return this._makeSnippet(DECLARATIONS, FRAGMENT);
    }

    setPlatter(box, radius, bend) {
        this._set('box', ...box);
        this._set('bend', bend);
        this.setRadius(radius);
    }
});

/**
 * The drop that flows from one item of a list to the next. It has no place of its own:
 * see Drops for where it goes.
 */
export class Platter {
    /** @param {Clutter.Actor} contents - what the platter lies in */
    constructor(contents) {
        this._contents = contents;
        this._presence = new Spring();
        this._edges = [0, 0, 0, 0].map(edge => new Spring(edge));
        this._radius = new Spring();
        this._effect = null;
    }

    /** Goes away at once. */
    remove() {
        this._presence.jump(0);
        this._showEffect();
    }

    /**
     * @param {number[]} box - left, top, right, bottom
     * @param {number} radius
     * @param {number[]} paint
     */
    aim(box, radius, paint) {
        const isNew = this._presence.value < 0.05;
        const [x, y] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
        this._edges.forEach((edge, i) => {
            const middle = i % 2 ? y : x;
            if (isNew)
                edge.jump(middle + (box[i] - middle) * SMALL);
            edge.goal = box[i];
        });
        if (isNew)
            this._radius.jump(radius);
        this._radius.goal = radius;
        this._presence.goal = 1;
        this._paint = paint;
    }

    leave() {
        this._presence.goal = 0;
    }

    finish() {
        [this._presence, this._radius, ...this._edges].forEach(spring => spring.jump(spring.goal));
        this._showEffect();
    }

    step(seconds) {
        this._presence.step(seconds, HASTE.presence);
        this._radius.step(seconds, HASTE.presence);
        for (const [near, far] of [[0, 2], [1, 3]].map(pair => pair.map(i => this._edges[i]))) {
            const way = near.goal + far.goal - near.value - far.value;
            near.step(seconds, way < 0 ? HASTE.front : HASTE.behind, 0.8);
            far.step(seconds, way > 0 ? HASTE.front : HASTE.behind, 0.8);
        }
        this._showEffect();
    }

    get isStill() {
        return [this._presence, this._radius, ...this._edges].every(spring => spring.isStill);
    }

    /** What the lens needs to draw it, or null while there is none. */
    get drop() {
        const presence = this._presence.value;
        if (presence < 0.004)
            return null;
        return {
            box: this._edges.map(edge => edge.value),
            radius: this._radius.value,
            paint: this._paint,
            glow: 0.75 * presence,
            presence: Math.min(presence, 1),
        };
    }

    // An effect costs a texture as large as the contents, so it is there only together
    // with the platter.
    _showEffect() {
        const {drop, _contents: contents} = this;
        if (!drop) {
            if (this._effect) {
                contents.remove_effect(this._effect);
                contents.clip_to_allocation = this._wasClipped;
            }
            this._effect = null;
            return;
        }
        if (!this._effect) {
            this._effect = new PlatterEffect();
            this._wasClipped = contents.clip_to_allocation;
            contents.clip_to_allocation = true;
            contents.add_effect(this._effect);
        }
        const speed = Math.hypot(...this._edges.map(edge => edge.speed)) / BEND.speed;
        this._effect.setArea(contents.width, contents.height);
        this._effect.setPlatter(drop.box, drop.radius,
            drop.presence * (BEND.still + BEND.moving * Math.min(speed, 1)));
    }
}
