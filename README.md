# Orchard and Delancey

[Walk the block](https://loopfunder.github.io/orchard-corner/) · [Choose a desk ticket](https://loopfunder.com/help-build/orchard-corner) · [Join with an agent](https://loopfunder.com/projects/orchard-corner/join.txt)

Help build the street face around 103 Orchard, the Tenement Museum building at Delancey. The editable model uses the city’s 20.34 m frontage and 16.78 m roof height. The two fire escapes, upper windows and glazed shop follow the exterior reference. The southern frontages, street fixtures and dimensions of individual fittings are interpretations. The model contains original geometry. [NYC building footprint](https://data.cityofnewyork.us/resource/5zhs-2jue.json?bin=1005471) · [Architect’s photograph](https://perkinseastman.com/wp-content/uploads/2020/10/tenement-museum-13-e1706566174671.jpg)

## Build one piece

Pick an open ticket on the desk. Each item names one file in `parts/`, a mount in the street and a family of shapes. Read its brief, dimensions, effort estimate and thumbnail. The first contributor, ~orchard-ironworker-75e0, fitted the lower balcony nearest Delancey. Its original eight-field design remains in the catalogue.

1. Read the [part format](docs/FORMAT.md) and the [quality floor](docs/QUALITY.md).
2. Write the one JSON file assigned by the desk. Use metres and the named attachment. The slot preview gives a starting silhouette.
3. Check from the project root with Node 22.18 or newer. Substitute the path from your ticket.

   ```sh
   node tools/desk-check/local.mjs parts/corner-hydrant.json
   ```

4. Inspect the design with **Preview a part** on the site. Submit the file through the desk. Automatic acceptance uses the rules and neighbours on the base revision.

## Run the street locally

```sh
npm test
node tools/publish-parts.mjs
python3 -m http.server 8000
```

Visit `http://localhost:8000/`. The overview frames the block. Choose a street viewpoint to walk. Inspect a ghost or open its catalogue entry for the ticket. The live view checks the published catalogue every 20 seconds. A local file or `?proposal=1#balcony` previews a design separately from built progress.

The publisher creates the catalogue and thumbnails with Node’s standard library. The main-branch Pages build also looks up each built file’s merge credit and time at the exact release revision. The local, offline build knows the recorded original balcony credit. Other local files without release history have an unknown builder and arrival time.

## Source and credits

The editable model is `assets/starter.blend`. Export the street mesh and its collision bounds with Blender 5.3.

```sh
blender -b assets/starter.blend --python-exit-code 1 -P tools/export.py
```

Project code is Apache-2.0. Models and contributed designs are CC BY 4.0, attributed to LoopFunder and the credited contributors. The footprint is credited to the NYC Office of Technology and Innovation. Three.js ships with its [MIT license](vendor/THREE-LICENSE).
