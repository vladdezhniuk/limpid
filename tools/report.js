// SPDX-License-Identifier: GPL-2.0-or-later

// Sums up what tools/recorder has written, the glass on against the glass off:
//
//   gjs -m tools/report.js [FILE]
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const RECORDING = GLib.build_filenamev([GLib.get_user_state_dir(), 'limpid', 'frames.jsonl']);

// With fewer frames than this in one animation nothing moved on that monitor.
const FEW_FRAMES = 5;

const COLUMNS = [
    // Title, unit, width; the first three are aligned to the left.
    ['', '', 22],
    ['monitor', '', 15],
    ['', '', 6],
    ['times', '', 9],
    ['frames', '', 9],
    ['missed', '%', 9],
    ['typical', 'gap, ms', 9],
    ['worst', 'gap, ms', 9],
    ['paint', 'ms/frame', 9],
    ['gpu', 'ms/frame', 9],
];

function readLines(path) {
    return new TextDecoder().decode(GLib.file_get_contents(path)[1])
        .trim().split('\n').map(line => JSON.parse(line));
}

/**
 * Adds up all animations of one kind on one monitor.
 *
 * @param {object[]} lines
 * @returns {Map<string, object>} the sums by kind, monitor and glass
 */
function sumUp(lines) {
    const sums = new Map();
    for (const {what, glass, graphics, views} of lines) {
        const allFrames = views.reduce((sum, {count}) => sum + count, 0);
        for (const {monitor, rate, count, missed, longest, paint} of views) {
            const cells = [what, `${monitor}@${Math.round(rate)}`, glass ? 'glass' : 'stock'];
            const key = cells.join('|');
            if (!sums.has(key)) {
                sums.set(key, {
                    cells, times: 0, count: 0, missed: 0, longest: [], paint: 0, graphics: 0,
                });
            }
            const sum = sums.get(key);
            sum.times++;
            sum.count += count;
            sum.missed += missed;
            sum.longest.push(longest);
            sum.paint += paint;
            // The kernel does not say which monitor the time went to.
            sum.graphics += graphics * count / allFrames;
        }
    }
    return sums;
}

function printRow(cells) {
    print(cells.map((cell, i) => {
        const [, , width] = COLUMNS[i];
        return i < 3 ? String(cell).padEnd(width) : String(cell).padStart(width);
    }).join(' '));
}

function printReport(sums) {
    printRow(COLUMNS.map(([title]) => title));
    printRow(COLUMNS.map(([, unit]) => unit));
    for (const key of [...sums.keys()].sort()) {
        const {cells, times, count, missed, longest, paint, graphics} = sums.get(key);
        if (count / times < FEW_FRAMES)
            continue;
        longest.sort((a, b) => a - b);
        printRow([
            ...cells, times, count,
            (100 * missed / (count + missed)).toFixed(1),
            longest[Math.floor(longest.length / 2)].toFixed(1),
            longest.at(-1).toFixed(1),
            (paint / count).toFixed(2),
            (graphics / count).toFixed(2),
        ]);
    }
}

const path = ARGV[0] ?? RECORDING;
if (Gio.File.new_for_path(path).query_exists(null))
    printReport(sumUp(readLines(path)));
else
    print(`Nothing is recorded yet: there is no ${path}`);
