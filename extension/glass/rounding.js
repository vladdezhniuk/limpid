// SPDX-License-Identifier: GPL-2.0-or-later

import GObject from 'gi://GObject';

import {ShapeEffect} from './shape.js';

// Where a corner goes, there has to be shadow. It goes on there from beyond the two
// sides, the more from the one that is nearer.
const FRAGMENT = `
float d = glass_box(p, half_size, min(radius, room), 2.0);
vec2 beyond = abs(p) - half_size;
float around = clamp(max(beyond.x, beyond.y) + 0.5, 0.0, 1.0);
float cover = clamp(0.5 - d, 0.0, 1.0);

vec2 outside = sign(p) * (half_size + 1.5);
vec4 shadow_x = texture2D(tex, (vec2(outside.x, p.y) + origin) / whole);
vec4 shadow_y = texture2D(tex, (vec2(p.x, outside.y) + origin) / whole);
vec2 inside = max(-beyond, 0.01);
vec4 shadow = mix(shadow_x, shadow_y, inside.x / (inside.x + inside.y));

vec4 c = texture2D(tex, cogl_tex_coord_in[0].xy);
cogl_color_out = mix(shadow, c, max(cover, around)) * cogl_color_in.a;
`;

/** Cuts the corners off whatever an actor paints. */
export const RoundingEffect = GObject.registerClass(
class LimpidRoundingEffect extends ShapeEffect {
    /** @param {number} bleed - how far the actor reaches beyond the shape */
    constructor(bleed) {
        super();
        this._set('bleed', bleed);
        this.setRadius(0);
    }

    vfunc_get_static_snippet() {
        return this._makeSnippet('', FRAGMENT);
    }
});
