// SPDX-License-Identifier: GPL-2.0-or-later

// A window with hard edges, bright colours and text, to look at through glass:
//
//   LIMPID_WINDOW=dark   dark and without colours
//   LIMPID_ANIMATE=1     a small part of it changes all the time
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

const COLOURS = [[0.95, 0.3, 0.3], [0.2, 0.55, 0.95], [0.2, 0.75, 0.45], [0.98, 0.7, 0.15]];
const SENTENCE = 'The quick brown fox jumps over the lazy dog and reads a very long line of text. ';

const isDark = GLib.getenv('LIMPID_WINDOW') === 'dark';
const isAnimated = GLib.getenv('LIMPID_ANIMATE') === '1';

function draw(_area, cr, width, height) {
    cr.setSourceRGB(...isDark ? [0.07, 0.07, 0.08] : [1, 1, 1]);
    cr.paint();

    for (let i = 0; !isDark && i * 230 < width; i++) {
        cr.setSourceRGB(...COLOURS[i % COLOURS.length]);
        cr.rectangle(i * 230 + 24, 40 + (i % 3) * 60, 120, height);
        cr.fill();
    }

    cr.setSourceRGB(...isDark ? [0.8, 0.8, 0.8] : [0.1, 0.1, 0.1]);
    cr.setFontSize(17);
    for (let y = 30; y < height; y += 27) {
        cr.moveTo(16, y);
        cr.showText(SENTENCE.repeat(4));
    }
    cr.$dispose();
}

// The shell puts glass behind the windows of applications, so be one.
const application = new Gtk.Application({application_id: 'local.limpid.Backdrop'});
application.connect('activate', () => {
    const area = new Gtk.DrawingArea();
    area.set_draw_func(draw);

    const overlay = new Gtk.Overlay({child: area});
    if (isAnimated) {
        // Like a blinking cursor: a small part changes all the time.
        overlay.add_overlay(new Gtk.Spinner({
            spinning: true,
            halign: Gtk.Align.START,
            valign: Gtk.Align.END,
            width_request: 48,
            height_request: 48,
        }));
    }

    const window = new Gtk.ApplicationWindow({
        application,
        title: 'Backdrop',
        default_width: 1920,
        default_height: 1200,
        child: overlay,
    });
    window.maximize();
    window.present();
});
application.run([]);
