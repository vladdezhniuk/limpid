# Contributing

The extension is plain JavaScript without dependencies or a build step. The tools for
development need Node.js (for ESLint only), `gdctl` and `dbus-run-session`.

## Code

These files are in `extension/` itself:

| File | Contents |
|---|---|
| `extension.js` | turns everything on and off, and has the list of places that can be of glass |
| `prefs.js` | the settings window, in a process of its own; it shares only the settings with the shell, see `schemas/` |
| `hooks.js` | runs our code after a method of the shell, and undoes it |
| `corners.js` | the radius of every corner, as a stylesheet written anew when the slider moves |
| `tempo.js` | how fast popups open and how fast buttons light up |
| `speed.js` | what the sliders for that mean, for the shell and for the settings window |
| `stylesheet.css` | removes the flat backgrounds of the stock theme |
| `stylesheet-light.css` | what differs in the light style |
| `stylesheet-dark.css` | only imports the first one: the shell needs a file for each style to change between them |

`extension/surfaces/` knows the shell. Each file finds one kind of surface and puts
glass behind it:

| File | Surface |
|---|---|
| `topBar.js` | the panel: a pill for every button, or one frosted bar when a window reaches the panel |
| `menus.js` | quick settings, the calendar and every menu of the shell |
| `growth.js` | how menus grow out of what was clicked |
| `messageStacks.js` | the stacks of notifications in the calendar |
| `notifications.js` | banners |
| `popups.js` | volume and workspace popups, the numbers of monitors, Alt+Tab, dialogs, the screenshot panel |
| `overview.js` | the dash and app folders |
| `windowPreviews.js` | the corners of the windows in the overview, and of the desktop behind them |
| `tilePreview.js` | where a window will go when it is dragged to an edge |
| `appWindows.js` | sidebars and menus of applications |
| `appStyle.js` | the GTK style that makes these see-through, from `extension/gtk/` |

`extension/glass/` makes the glass, and imports nothing from the rest:

| File | Contents |
|---|---|
| `materials.js` | how each kind of surface looks |
| `look.js` | changes a material as the user has set the sliders |
| `shape.js` | what both shaders below share: the rectangle with round corners, and where in it a pixel is |
| `lens.js` | the shader of the glass: the bent rim, the limit on brightness that keeps text readable, the highlight, the shadow, and the drops that lie on it |
| `drops.js` | finds the buttons and cards on a pane that are drops of glass, and tells its lens where they are and how lit |
| `platter.js` | the drop that flows from item to item in a list, and the shader that bends the words at its rim |
| `spring.js` | what moves both of these |
| `rounding.js` | the shader that only cuts off corners |
| `layers.js` | what lies behind a pane |
| `pane.js` | one pane: a live copy of these layers, with the lens on top |
| `panes.js` | all the panes, each of which goes away together with its widget |
| `wallpaper.js` | a copy of the wallpaper without the holes the shell leaves in its own under windows |
| `actors.js` | small functions for actors |

### Rules that are easy to break

- **A pane never copies a group it is in, nor a window above it.** Two surfaces that
  show each other are drawn without end, and the shell crashes.
- **A pane is never clipped to less than its size.** The lens would get a smaller
  texture and draw the rim in the wrong place.
- **A frame in which the pane has not moved does next to nothing.** What it leaves
  behind is garbage, and collecting that stops the shell for several frames.
- **The panel and the sidebars copy only the wallpaper.** So they are not blurred
  anew when a window changes.
- **The lens of a sidebar finds out by itself how wide it is.** No application tells the
  shell. The pane has a strip of the window below it, and the shader looks there for the
  place where the window stops being see-through.
- **Every rule in the stylesheets hangs on the class of its place**, such as
  `.limpid-glass-menus`. Without it, turning that place off would leave a widget
  see-through with no glass behind it.
- **A button of glass has no background of its own.** Its style says `-limpid-drop`
  instead, an item in a list says `-limpid-platter`, and the lens of the pane below draws
  them. So a panel full of buttons is still one pane.
- **A style names a grade and not a colour.** There are three: plain, strong and accent.
  What they look like on dark and on light glass is in `drops.js` alone. In the same way a
  material takes its blur, its rim and its tint from the few at the top of `materials.js`.
- **Nothing runs while nothing moves.** The springs and the watch on the pointer stop as
  soon as everything is still and nothing is lit. `smooth` has to report no frames for `idle`.
- **`disable()` undoes everything**, also after a start that failed halfway. So a
  constructor only keeps what it is given, `enable()` does the work, and `disable()`
  must not mind if only a part of that was done. The `toggle` and `failed-start` scenes
  below check it.

## See a change

GNOME Shell loads the code of an extension once per session. To see a change without
logging out, run a separate headless shell. The running desktop is not touched.

```sh
tools/shots.sh OUT_DIR                  # a picture of every surface
tools/shots.sh OUT_DIR calendar osd     # only these
LIMPID_WINDOW=1 LIMPID_SCHEME=prefer-light tools/shots.sh OUT_DIR calendar
LIMPID_APP="nautilus --new-window /usr/share" tools/shots.sh OUT_DIR app app-menu
LIMPID_SETTINGS="roundness=0 glass-panel=false" tools/shots.sh OUT_DIR quick-settings
```

The options are listed at the top of the script, and the scenes are in
`tools/driver/`. The output is in `OUT_DIR/shell.log`. The headless shell shows the
battery and the time of the real system, and applications show its files: look at a
picture before you share it.

Before you send a change, run:

```sh
make lint
tools/shots.sh OUT_DIR toggle off-while-open leaks failed-start
tools/shots.sh OUT_DIR settings styles high-contrast speed growth
```

`toggle` has to report no actors with the extension off, and `failed-start` none after
the error it provokes. `speed` has to report 150, 250 and 150 ms for
sliders in the middle and with the extension off. At the ends of its slider a menu takes
five times more or less, and so does hover, one without the other. The overview always
takes 250 ms. In `growth` an open menu has to end with scale 1 and opacity 255.
`leaks` opens and closes everything a hundred times: the number of
actors has to stay the same, and the memory must not grow steadily. The others take
pictures to look at: every slider at both ends, every place without glass, a change to
the light style and to high contrast, and back.

GitHub runs `make lint` and `shellcheck tools/shots.sh` on every pull request.

## Measure performance

In the headless shell, stock against glass, with the size and refresh rate of the real
monitors:

```sh
LIMPID_WINDOW=1 LIMPID_ANIMATE=1 LIMPID_SIZE="3440x1440@240 2560x1600@240" tools/shots.sh OUT_DIR smooth
```

In the running session, a small second extension writes a line of numbers for every
animation of the shell to `~/.local/state/limpid/frames.jsonl`. It writes no names
of applications or windows, and stops at 5 MB.

```sh
make record      # installs it; log out and in again, then enable it as printed
make disable     # for a while, to have something to compare with; then: make enable
make report      # sums it up
make no-record   # removes the extension; the file stays
```
