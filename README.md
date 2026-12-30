# Limpid

Clear glass for GNOME Shell. The panel, menus and popups blur what is behind them, bend
it at the rim and catch the light on their edges.

![The calendar over a window, half in the dark style and half in the light one](docs/images/limpid.webp)

| Dark | Light |
|:---:|:---:|
| ![Quick settings, dark](docs/images/quick-settings-dark.webp) | ![Quick settings, light](docs/images/quick-settings-light.webp) |
| ![The calendar, dark](docs/images/calendar-dark.webp) | ![The calendar, light](docs/images/calendar-light.webp) |
| ![The menu and the sidebar of Files, dark](docs/images/application-dark.webp) | ![The menu and the sidebar of Files, light](docs/images/application-light.webp) |
| ![The overview, dark](docs/images/overview-dark.webp) | ![The overview, light](docs/images/overview-light.webp) |

## What turns into glass

- the panel, where every button gets a drop of its own
- quick settings, the calendar and every menu
- notifications, the volume popup, Alt+Tab, dialogs and the screenshot panel
- the dash and app folders; windows in the overview get round corners
- the buttons and cards on all of these: they light up from where the pointer is, and in
  a menu one drop of glass flows from item to item
- the sidebars and menus of GTK 4 applications such as Files and Settings, if you turn
  that on

It follows the light and dark styles and your accent colour.

## Install

You need GNOME Shell 51 on Wayland.

```sh
curl -LO https://github.com/vladdezhniuk/limpid/releases/latest/download/limpid.zip
gnome-extensions install limpid.zip
```

Log out and in again, then turn it on:

```sh
gnome-extensions enable limpid@vladdezhniuk.github.io
```

To install from the source instead, run `make install` in a clone of this repository.

## Settings

Open them with

```sh
gnome-extensions prefs limpid@vladdezhniuk.github.io
```

or from the Extensions application. Not every system comes with it: on Fedora it is
`sudo dnf install gnome-extensions-app`.

![The settings window](docs/images/settings.webp)

You choose how clear the glass is, how strongly it bends the light, how round the corners
are, how fast menus open, and where there is glass at all. A place that is turned
off looks as it does without the extension. Every slider shows its value and has a mark at
the default.

**Transparency** goes from nearly solid to fully clear. On a busy wallpaper text is easier
to read in the lower half.

**Menus and popups** is how fast these open and close. **Hover** is how fast a button lights
up under the pointer. The overview, workspaces and windows keep their own pace.

**Applications** is off at first, because it adds a style to `~/.config/gtk-4.0`. Your own
rules there are kept. Start an application again to see the change.

## Good to know

- The **Dark Style** switch of GNOME leaves the shell itself dark. For the light glass in
  the pictures run
  `gsettings set org.gnome.desktop.interface color-scheme prefer-light`.
- With **High Contrast** on, there is no glass.
- Chrome, Electron, Qt, GTK 3 and Flatpak applications keep their own menus and sidebars.
- Dash to Dock works beside Limpid, but its dock is not made of glass.
- Limpid is made for one version of GNOME at a time, so a new GNOME needs a new Limpid.

## Remove

```sh
gnome-extensions uninstall limpid@vladdezhniuk.github.io
```

If **Applications** was ever on, you can also delete `limpid.css` in `~/.config/gtk-4.0`
and the line in `gtk.css` that imports it.

If the shell ever misbehaves, press Ctrl+Alt+F3, log in and run `gnome-extensions disable
limpid@vladdezhniuk.github.io`.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) explains how the code is organised and how to see a
change without logging out.

## License

[GPL-2.0-or-later](LICENSE), the same as GNOME Shell. This project is not affiliated
with the GNOME Foundation.
