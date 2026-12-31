# Add a street to Ride Around Glasgow

You don't need to be a programmer. You can build a street by hand, or with your own AI coding assistant. If you use one, point it at this file. General rules are in [CONTRIBUTING.md](../CONTRIBUTING.md).

## Before you start
1. Look at the [open issues](https://github.com/drcraigrdonaldson-ux/Ride-Around-Glasgow/issues). If nobody has claimed your street, open an issue called "Street: NAME (from X to Y)". About 100 metres is a good size.
2. Fork the repository and make a branch from the main one.
3. `npm install && npm run build`, then `python3 -m http.server 8123` and open `http://localhost:8123`.

The map already covers roughly Argyle Street to Cowcaddens and Hope Street to the High Street side of George Square. Every building there has a real position, outline and height, with a generic front. Your job is to replace the generic fronts with the real ones. For streets outside the map, open an issue first, because the map data has to be rebuilt.

## The rules
- **Do not use Google Maps, Street View or Google Earth**, not even to trace or measure.
- Use your own photographs, openly licensed ones (Wikimedia Commons, Panoramax, Mapillary) or official records (Historic Environment Scotland listings). Follow each site's rules on automated access.
- **No logos or brand artwork.** Real names in plain lettering are fine. Only copy a shop's real sign if the shop has agreed, and say so in the pull request.
- No recognisable people or number plates.
- Record every source and its licence in `CREDITS.md`.
- **Never present a guess as fact.** List anything you estimated in `ESTIMATES.md`.

## How a street is built
Coordinates are metres: x is east, z is south, starting from 55.86125 N, 4.2525 W.

1. Find your buildings' outlines in `data/city.json`, and real business names in `data/shops.json`.
2. Gather photos. Note storeys, number of windows across, stone colour, roofline and the order of the shops.
3. Add the fronts in `src/facades.js`. Copy the nearest existing example (73-87 Queen Street is a good one):
   - `rep(a, b)` removes the generic front along that edge
   - `K.at(a, b, height)` starts a new front. `a` is the left end as seen from the street
   - `K.wall`, `K.window`, `K.pilaster`, `K.cornice`, `K.roof` and `K.shop` build it up
   - add the shop names you place to `NAMED`, so they don't appear twice
4. For a one-off landmark, give it its own file, as `src/kebab.js` does for Best Kebab.
5. Add a line to `src/content.js` if there is something true and interesting to say about the place.

## Before you send it
- Add `?shot` to the address to stop the game running by itself. In the browser console, `game.drone(x, y, z, angle, pitch)` then `game.frame(0, .05)` places the camera for a screenshot.
- Check clear, rain, dusk and night.
- Ride the whole street: no gaps, floating objects or flicker, and you can't ride through walls.
- Keep it light. Aim for under 60,000 triangles per 100 m, reuse existing materials, and keep every file under 25 MB. The game must still run on Low.

## Send it
Open a pull request with three or four screenshots at bike height, the photos or records you worked from, and what you had to guess. The owner reviews it before it goes in.

Your code is shared under the MIT licence of this project. Map data stays under OpenStreetMap's ODbL.
