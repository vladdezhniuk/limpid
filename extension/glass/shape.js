// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';

// The shape itself, and where in it the pixel is.
//
// Clutter draws an actor with an effect into a texture that is 3 pixels larger
// than the actor: 2 on the left and top, 1 on the right and bottom.
const DECLARATIONS = `
uniform sampler2D tex;
uniform vec2 area;
uniform vec2 painted;
uniform float bleed;
uniform float radius;

// Distance to the edge, negative inside. With an exponent of 2 the corners are
// circles; above it they start to bend sooner and more gently, as Apple's do.
float glass_box(vec2 p, vec2 half_size, float r, float e) {
    vec2 q = abs(p) - half_size + r;
    vec2 o = max(q, 0.0);
    return min(max(q.x, q.y), 0.0) + pow(pow(o.x, e) + pow(o.y, e), 1.0 / e) - r;
}

// Which way that distance grows, about 1 long.
vec2 glass_slope(vec2 p, vec2 half_size, float r, float e) {
    vec2 s = vec2(0.5, 0.0);
    return vec2(
        glass_box(p + s.xy, half_size, r, e) - glass_box(p - s.xy, half_size, r, e),
        glass_box(p + s.yx, half_size, r, e) - glass_box(p - s.yx, half_size, r, e));
}
`;

const makePosition = place => `
vec2 size = area;
vec2 start = vec2(0.0);
float rounding = radius;
${place}
vec2 centre = start + size * 0.5;
vec2 origin = centre + 2.0;
vec2 whole = painted + 3.0;
vec2 p = cogl_tex_coord_in[0].xy * whole - origin;
vec2 half_size = size * 0.5 - bleed;
float room = min(half_size.x, half_size.y);
`;

/**
 * An effect that knows the rectangle with round corners its actor is to have. The
 * area is larger than that by the bleed on every side. The actor has to be clipped
 * to what it paints, or its texture would not have the size the shader counts on.
 */
export const ShapeEffect = GObject.registerClass({
    GTypeFlags: GObject.TypeFlags.ABSTRACT,
}, class LimpidShapeEffect extends Clutter.ShaderEffect {
    constructor() {
        super();
        this._uniforms = {};
        this.setArea(1, 1);
    }

    /**
     * For subclasses to build their snippet with.
     *
     * @param {string} declarations - uniforms and functions
     * @param {string} fragment - what sets cogl_color_out. It has the variables of
     *   makePosition() to work with
     * @param {string} place - changes the size of the shape, where in the area it starts
     *   and the rounding of its corners, for a shape that finds these out by itself
     * @returns {Cogl.Snippet}
     */
    _makeSnippet(declarations, fragment, place = '') {
        const snippet = Cogl.Snippet.new(
            Cogl.SnippetHook.FRAGMENT, DECLARATIONS + declarations, null);
        snippet.set_replace(makePosition(place) + fragment);
        return snippet;
    }

    /**
     * The size of the shape with the room around it.
     *
     * @param {number} width
     * @param {number} height
     * @param {number[]} painted - the size the actor is clipped to, if it is larger
     *   and goes on to the right and to the bottom
     */
    setArea(width, height, painted = [width, height]) {
        this._set('area', width, height);
        this._set('painted', ...painted);
    }

    setRadius(radius) {
        this._set('radius', radius);
    }

    // Layouts repeat far more often than anything in them changes, and every
    // repaint of the effect costs, so equal values are dropped here.
    _set(name, ...values) {
        const key = values.join();
        if (this._uniforms[name] === key)
            return;
        this._uniforms[name] = key;
        this.set_uniform_float(name, values.length, values);
        this.queue_repaint();
    }
});
