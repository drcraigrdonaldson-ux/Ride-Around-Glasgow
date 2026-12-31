# Ride Around Glasgow

A free 3D bike ride around Glasgow city centre, in your browser. Unofficial fan project.

**Status:** work in progress. Queen Street, in front of the Gallery of Modern Art, is the first stretch built to final quality. The rest is a first draft. See [ESTIMATES.md](ESTIMATES.md) for what is measured and what is guessed, and [CREDITS.md](CREDITS.md) for sources.

You start outside Best Kebab on Dundas Street, which appears with the shop's permission.

**Want to add a street?** See [CONTRIBUTING.md](CONTRIBUTING.md).

## Controls
W/A/S/D or arrows to ride, Space for a wheelie, B bell, C camera (first person, or behind the bike), F drone, M map, T time of day, R weather. On a phone: left thumb to ride, drag the right side to look.

## Weather and time
The Weather button (or R) offers clear, sun and cloud, overcast, smirr, rain, downpour, thunder, mist, snow, after rain, and Four seasons, which keeps changing as you ride. Any of them can be morning, afternoon, dusk or night. Lightning is a single soft flash, and is much dimmer if your device is set to reduce motion.

## Build
```
npm install && npm run build      # writes app.js; index.html, app.js and assets/ are the whole game
```
Rebuilding the data needs Python with numpy, scipy, shapely, pillow, laspy, pyproj, scikit-image, fast-simplification and opencv:
`tools/build_map.py map.osm`, `tools/build_lidar.py LAZ_DIR map.osm`, then `build_map.py` again, plus `build_textures.py`, `build_people.py`, `build_people_lod.py`, `build_shops.py`, `build_kebab_signs.py` and `build_vehicles.py GLB_DIR`.
