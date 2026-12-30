// SPDX-License-Identifier: GPL-2.0-or-later

import GObject from 'gi://GObject';

import {ShapeEffect} from './shape.js';

// Larger than any pane: the shader limits it to half of the shorter side.
export const ROUND = 9999;

/** How many drops a pane can have at a time. */
export const MAX_DROPS = 32;

// Clutter has no uniforms that are arrays.
const forEachDrop = write => Array.from({length: MAX_DROPS}, (_, i) => write(i)).join('\n');

// The blur of a material is made in two steps. The first softens the whole picture just
// enough for the second, here, to have no gaps; that one leaves out the rim.
const SOFT_SHARE = 0.65;
export const EVEN_SHARE = 0.22;

const DECLARATIONS = `
uniform float bezel;
uniform float depth;
uniform float fringe;
uniform float soft;
uniform vec4 tint;
uniform float ceiling;
uniform float saturation;
uniform float glare;
uniform float shadow;
uniform float light;
uniform float lift;
uniform float corner;

// The drops, counted from the corner of the glass: the box of each, its colour, and its
// radius, how much it is lit and how much it is there.
uniform float drops;
uniform vec2 cursor;
${forEachDrop(i => `uniform vec4 box${i}; uniform vec4 paint${i}; uniform vec3 state${i};`)}

const vec3 GREY = vec3(0.2126, 0.7152, 0.0722);

// The picture around a place, softened by so many pixels.
vec3 glass_soft(vec2 at, vec2 pixel, float spread) {
    vec3 sum = texture2D(tex, at).rgb;
    if (spread <= 0.5)
        return sum;
    for (int i = 0; i < 20; i++) {
        float k = float(i) + 0.5;
        float turn = k * 2.39996;
        sum += texture2D(tex, at + vec2(cos(turn), sin(turn)) * sqrt(k / 20.0) * spread * pixel).rgb;
    }
    return sum / 21.0;
}

// The uppermost drop here, and the shadow of those around it.
vec2 drop_bend = vec2(0.0);
vec2 drop_normal = vec2(0.0, 1.0);
vec4 drop_paint = vec4(0.0);
float drop_glow = 0.0;
float drop_cover = 0.0;
float drop_shadow = 0.0;
float drop_edge = 0.0;
float drop_height = 0.0;

void glass_drop(vec2 at, vec4 box, vec4 paint, vec3 state) {
    vec2 h = (box.zw - box.xy) * 0.5;
    vec2 q = at - (box.xy + box.zw) * 0.5;
    if (abs(q.x) > h.x + 14.0 || abs(q.y) > h.y + 16.0)
        return;
    float room = min(h.x, h.y);
    float r = min(state.x, room);
    float d = glass_box(q, h, r, 2.0);
    float cover = clamp(0.5 - d, 0.0, 1.0) * state.z;
    float below = max(glass_box(q - vec2(0.0, 2.0), h, r, 2.0), 0.0);
    float dark = (0.15 + 0.12 * state.y) * state.z * exp(-below * below / 28.0);
    drop_shadow = max(drop_shadow, dark) * (1.0 - cover);
    if (cover <= 0.0)
        return;
    vec2 n = glass_slope(q, h, r, 2.0);
    n /= max(length(n), 0.0001);
    float t = clamp(1.0 + d / min(14.0, room), 0.0, 1.0);
    drop_bend = n * depth * 0.32 * (1.0 - sqrt(1.0 - 0.98 * t * t));
    drop_normal = n;
    drop_paint = paint;
    drop_glow = state.y;
    drop_cover = cover;
    drop_edge = d;
    drop_height = q.y / h.y;
}

vec3 glass_drop_colour(vec3 c, vec2 at) {
    // Tinted glass takes over the brightness of what is behind it. White words lie on a
    // strong colour, so over something bright that gets deeper.
    float behind = dot(c, GREY);
    vec3 tone = drop_paint.rgb * mix(0.82, 1.28, smoothstep(0.05, 0.45, behind));
    float deep = smoothstep(0.55, 0.95, behind) * smoothstep(0.35, 0.6, drop_paint.a);
    tone = mix(tone, drop_paint.rgb * 0.95, deep);
    vec3 body = mix(c, clamp(tone, 0.0, 1.0), mix(drop_paint.a, 0.88, deep));

    // A little brighter above than below, and lit from within where the pointer is.
    body += (0.035 - 0.045 * drop_height) * (1.0 - light * 0.5);
    float away = length(at - cursor);
    body += (1.0 - body) * drop_glow * (0.05 + 0.20 * exp(-away * away / 5200.0));

    float facing = dot(drop_normal, normalize(vec2(-0.45, -0.9)));
    float caught = 0.22 + 0.78 * facing * facing * (facing > 0.0 ? 1.0 : 0.55);
    float across = (drop_edge + 0.9) / 0.65;
    float line = exp(-across * across) * (0.48 + 0.25 * drop_glow);
    float bloom = exp(-drop_edge * drop_edge / 14.0) * 0.09;
    body += (1.0 - body * 0.6) * caught * (line + bloom);
    return clamp(body, 0.0, 1.0);
}
`;

// The surface is flat in the middle and rounds off like a quarter circle
// over the last "bezel" pixels. The steeper it gets, the further inside the
// picture is taken from; red and blue bend by slightly different amounts.
const FRAGMENT = `
// The gentler a corner, the more room it needs; round ends stay round.
float r = min(rounding * (1.0 + 0.6 * (corner - 2.0)), room);
float e = mix(corner, 2.0, smoothstep(0.7, 1.0, r / room));
float rim = min(bezel, room);

vec2 slope = glass_slope(p, half_size, r, e);
float steepness = max(length(slope), 0.0001);
vec2 n = slope / steepness;
float d = glass_box(p, half_size, r, e) / max(steepness, 0.5);
float cover = clamp(0.5 - d, 0.0, 1.0);

float t = clamp(1.0 + d / rim, 0.0, 1.0);
// A small pane must not look past its far side: there may be no picture there.
float farthest = max(room * 1.6, 1.0);
float deepest = depth / pow(1.0 + pow(depth / farthest, 3.0), 1.0 / 3.0);
float bend = deepest * (1.0 - sqrt(1.0 - 0.98 * t * t));

vec2 at = p + half_size;
${forEachDrop(i => `if (drops > ${i}.5) glass_drop(at, box${i}, paint${i}, state${i});`)}

// The rim is a lens and stays sharp; the further inside, the softer the picture.
float inside = clamp(-d / (rim * 2.0), 0.0, 1.0);
float spread = soft * inside * inside * (3.0 - 2.0 * inside);
// Without any softness a bent picture jumps from one pixel of the texture to the next.
spread = max(spread, 1.5 * smoothstep(0.0, 2.0, bend));
vec2 mid = (p - n * bend + origin) / whole;
vec3 c = drop_cover < 1.0 ? glass_soft(mid, 1.0 / whole, spread) : vec3(0.0);
if (drop_cover > 0.0) {
    // Where a drop bends the most its picture is squeezed, and would sparkle.
    mid -= drop_bend / whole;
    c = mix(c, glass_soft(mid, 1.0 / whole, max(spread * 0.55, 3.0)), drop_cover);
}
// Red and blue part at the rim. Where that is less than a pixel nobody would see it, but
// the texture would jump from one pixel to the next.
vec2 apart = n * bend * fringe / whole;
float parted = smoothstep(0.3, 1.0, bend * fringe);
c.r += parted * (texture2D(tex, mid + apart).r - texture2D(tex, mid).r);
c.b += parted * (texture2D(tex, mid - apart).b - texture2D(tex, mid).b);

float grey = dot(c, GREY);
c = clamp(mix(vec3(grey), c, saturation), 0.0, 1.0);

// Under dark text the same limit works upside down: nothing gets too dark.
c = mix(c, 1.0 - c, light);
grey = dot(c, GREY);
float knee = ceiling * 0.5;
float limited = knee + (ceiling - knee) * (1.0 - exp(-(grey - knee) / (ceiling - knee)));
float kept = grey > knee ? limited / grey : 1.0;
c *= kept;
// Glass over black would be black: give it some body of its own.
c += lift * (1.0 - smoothstep(0.0, ceiling, grey));
c = mix(c, 1.0 - c, light);
// Where the limit made light glass brighter it took colour away, and what is left
// looks like milk. So most of the colour comes back, with less white on top of it.
grey = dot(c, GREY);
c = mix(c, clamp(mix(vec3(grey), c, 1.0 / kept), 0.0, 1.0), light * 0.65);
c = mix(c, mix(tint.rgb, vec3(1.0), light), tint.a * mix(1.0, 0.5, light));

c *= 1.0 - drop_shadow;
if (drop_cover > 0.0)
    c = mix(c, glass_drop_colour(c, at), drop_cover);

// Light falls from the top left; part of it leaves through the far corner. The
// line it draws never breaks off, and lies far enough inside to stay smooth where
// the edge is at an angle to the pixels. It takes on some of the colour below it.
vec2 sun = normalize(vec2(-0.55, -0.85));
float facing = dot(n, sun);
float caught = 0.32 + 0.68 * facing * facing * (facing > 0.0 ? 1.0 : 0.65);
float across = (d + 0.85) / 0.7;
float line = exp(-across * across);
// Behind the line the light fades into the glass.
float bloom = exp(-d * d / 24.0);
float glow = pow(t, 3.0) * (0.12 * max(facing, 0.0) + 0.07 * max(-facing, 0.0));
vec3 shine = mix(vec3(1.0), c / max(max(c.r, max(c.g, c.b)), 0.001), 0.25);
c += glare * (caught * (line * 0.8 + bloom * 0.14) + glow) * shine;
c = clamp(c, 0.0, 1.0);

float below = glass_box(p - vec2(0.0, bleed * 0.22), half_size, r, e);
float dark = shadow * pow(clamp(1.0 - max(below, 0.0) / max(bleed * 0.75, 1.0), 0.0, 1.0), 2.2);
// A hairline around it all keeps the edge crisp over bright windows.
dark = max(dark, shadow * 0.8 * clamp(1.5 - d, 0.0, 1.0));
dark *= 1.0 - cover;

cogl_color_out = vec4(c * cover, cover + dark) * cogl_color_in.a;
`;

/** Turns the picture an actor paints into a pane of glass with rounded corners. */
export const LensEffect = GObject.registerClass(
class LimpidLensEffect extends ShapeEffect {
    /** @param {Material} material - the actor reaches beyond the glass by its bleed */
    setMaterial(material) {
        this._set('bleed', material.bleed);
        this._set('bezel', material.bezel);
        this._set('depth', material.depth);
        this._set('fringe', material.fringe);
        this._set('soft', material.blur * SOFT_SHARE);
        this._set('corner', material.corner);
        this._set('tint', ...material.tint);
        this._set('ceiling', material.ceiling);
        this._set('saturation', material.saturation);
        this._set('lift', material.lift);
        this._set('glare', material.glare);
        this._set('shadow', material.shadow);
    }

    vfunc_get_static_snippet() {
        return this._makeSnippet(DECLARATIONS, FRAGMENT);
    }

    /**
     * @param {object[]} drops - see Drop.draw()
     * @param {number[]} cursor - from the corner of the glass, as are the boxes
     */
    setDrops(drops, cursor) {
        this._set('drops', drops.length);
        this._set('cursor', ...cursor);
        drops.forEach(({box, paint, radius, glow, presence}, i) => {
            this._set(`box${i}`, ...box);
            this._set(`paint${i}`, ...paint);
            this._set(`state${i}`, radius, glow, presence);
        });
    }

    /** @param {boolean} isLight - white glass for dark text */
    setLight(isLight) {
        this._set('light', isLight ? 1 : 0);
    }
});

/** Pixels below the pane with a piece of the window on it, for SidebarLensEffect. */
export const PROBE_HEIGHT = 2;

// Nobody tells the shell how wide the sidebar of an application is. But the sidebar is
// see-through and the rest of the window is not, so the edge between them can be found.
const SIDEBAR_DECLARATIONS = `
uniform float direction;

// Counted from the side of the window where the sidebar starts. The first pixels are
// left out, as there are round corners; no sidebar is that narrow.
float sidebar_end() {
    float low = 40.0;
    float high = area.x;
    float y = (area.y + 2.0 + ${PROBE_HEIGHT / 2}.0) / (painted.y + 3.0);
    for (int i = 0; i < 10; i++) {
        float at = floor((low + high) * 0.5);
        float x = direction > 0.0 ? at : area.x - 1.0 - at;
        if (texture2D(tex, vec2((x + 2.5) / (painted.x + 3.0), y)).a < 0.95)
            low = at;
        else
            high = at;
    }
    // Without a sidebar there is nothing to draw, and one that goes on beyond the pane
    // has no edge in it.
    return high < 42.0 ? 0.0 : (low > area.x - 2.0 ? area.x * 2.0 : high);
}
`;

const SIDEBAR_PLACE = `
size.x = sidebar_end();
start.x = direction > 0.0 ? 0.0 : area.x - size.x;
if (size.x == 0.0)
    start.x = -9999.0;
// The corners in the middle of the window are square.
float across_sidebar = cogl_tex_coord_in[0].x * (painted.x + 3.0) - 2.0 - start.x;
if ((across_sidebar - size.x * 0.5) * direction > 0.0)
    rounding = 0.0;
`;

/** Glass under a window that is only as wide as the sidebar in it. */
export const SidebarLensEffect = GObject.registerClass(
class LimpidSidebarLensEffect extends LensEffect {
    vfunc_get_static_snippet() {
        return this._makeSnippet(DECLARATIONS + SIDEBAR_DECLARATIONS, FRAGMENT, SIDEBAR_PLACE);
    }

    /** @param {boolean} isRtl - the sidebar is on the right */
    setDirection(isRtl) {
        this._set('direction', isRtl ? -1 : 1);
    }
});
