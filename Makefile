UUID := limpid@vladdezhniuk.github.io
ZIP  := build/$(UUID).shell-extension.zip
RECORDER := limpid-recorder@vladdezhniuk.github.io

.PHONY: pack install settings enable disable uninstall record no-record report shots lint clean

pack:
	mkdir -p build
	gnome-extensions pack extension --out-dir=build --force \
		--extra-source=corners.js --extra-source=hooks.js --extra-source=speed.js \
		--extra-source=tempo.js \
		--extra-source=glass --extra-source=surfaces --extra-source=gtk \
		--extra-source=stylesheet-dark.css --extra-source=stylesheet-light.css --extra-source=../LICENSE

# A new extension is only seen after logging out and in again.
install: pack
	gnome-extensions install --force $(ZIP)
	@echo "Installed. Log out and in again, then: make enable"

settings:
	gnome-extensions prefs $(UUID)

enable:
	gnome-extensions enable $(UUID)

disable:
	gnome-extensions disable $(UUID)

uninstall:
	gnome-extensions uninstall $(UUID)

# Writes down how smooth the shell is in the running session: see CONTRIBUTING.md.
record:
	mkdir -p build
	gnome-extensions pack tools/recorder --extra-source=../graphics.js --out-dir=build --force
	gnome-extensions install --force build/$(RECORDER).shell-extension.zip
	@echo "Installed. Log out and in again, then: gnome-extensions enable $(RECORDER)"

no-record:
	gnome-extensions uninstall $(RECORDER)

report:
	@gjs -m tools/report.js

lint: node_modules
	npx eslint extension tools

node_modules: package-lock.json
	npm ci --ignore-scripts --no-audit --no-fund
	touch node_modules

shots:
	tools/shots.sh build/shots

clean:
	rm -rf build
