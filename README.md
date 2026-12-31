# Ride Around Glasgow

A free 3D game about cycling around Glasgow. It runs in your web browser, with nothing to install.

![A cyclist on a wet Queen Street at dusk, riding towards the Duke of Wellington statue](docs/screenshot.jpg)

**Play it here:** https://drcraigrdonaldson-ux.github.io/Ride-Around-Glasgow/

It's an early version and works best on a laptop or desktop computer.

## What it is

Get on a bike and explore the city centre by day, dusk or night, in sun or rain. The streets and building outlines come from real map data, and the heights and slopes from laser scans. There are 40 golden cones to find.

## Where it's up to

- **Queen Street, by the Gallery of Modern Art:** the first stretch built in detail
- **The rest of the area, including George Square and Buchanan Street:** a rough first draft
- **Later ideas:** Merchant City, the Clyde and the West End

[ESTIMATES.md](ESTIMATES.md) lists what is measured and what is guessed. If you know these streets, corrections are very welcome.

## Controls

| Action | Key |
|---|---|
| Ride and steer | W/A/S/D or arrow keys |
| Wheelie | Space |
| Bell | B |
| Camera | C |
| Drone | F |
| Map | M |
| Time of day | T |
| Weather | R |

On a phone, ride with your left thumb and drag the right side of the screen to look around.

## Help build it

You don't need to code. Local knowledge, patter, sounds, art, your own photos and playtesting are all useful.

- Read [CONTRIBUTING.md](CONTRIBUTING.md) to get started
- Pick something from the [open issues](https://github.com/drcraigrdonaldson-ux/Ride-Around-Glasgow/issues)
- Spotted something wrong about a street you know? [Tell us](https://github.com/drcraigrdonaldson-ux/Ride-Around-Glasgow/issues/new/choose)

## Run it on your computer

You need [Node.js](https://nodejs.org/) and Git.

```bash
git clone https://github.com/drcraigrdonaldson-ux/Ride-Around-Glasgow.git
cd Ride-Around-Glasgow
npm install
npm run watch
```

Then open the local address shown in the terminal. Refresh the page to see your changes.

To make the finished version, run `npm run build`.

Rebuilding the map data is only needed if you change the area covered. It uses the Python scripts in `tools/`: `build_map.py map.osm`, then `build_lidar.py LAZ_DIR map.osm`, then `build_map.py map.osm` again. They need numpy, scipy, shapely, pillow, laspy, pyproj, scikit-image, fast-simplification and opencv. `build_textures.py` and `build_people.py` remake the textures and people.

The game is written in JavaScript with [three.js](https://threejs.org/) and bundled with [esbuild](https://esbuild.github.io/).

## Licence and credits

- **Code:** [MIT](LICENSE)
- **Map data:** © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the Open Database License. This is separate from the MIT licence on the code.
- **Everything else:** see [CREDITS.md](CREDITS.md) for the source and licence of the laser scans, textures, skies and models.

Shop names in the game are invented.

This is an unofficial fan project. It is not affiliated with Glasgow City Council or Glasgow Life.
