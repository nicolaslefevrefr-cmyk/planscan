# PlanScan 6
Scan the inside of a house with an Android phone (Chrome, ARCore) and get an editable floor plan, corrected with a few measures, saved as a neutral JSON file for other tools (see FORMAT.md).

Deploy: push these files to the root of a GitHub repository, then Settings > Pages > Deploy from a branch > main. Open the https address in Chrome on the phone. Augmented reality needs https.

- Corners seen directly (floor, ceiling or both). A corner hidden by furniture is found from two points on each of its two walls.
- During the scan, tap a corner, an opening or an element on the camera image to redefine it.
- Every mark is tied to an ARCore anchor: when ARCore corrects its map, the marks follow. A line under the instructions shows the tracking quality.
- Twelve hit-test rays find the walls around the aimed point (and the planes ARCore detects, when Chrome offers them). Where two walls meet, a corner is suggested and the aim snaps onto it (`corners.js`).
- The ? button plays short animations, drawn by `help.js`.
- Simulation in augmented reality (`view.js`, `field.js`): aim at two or three corners to lay the plan on the room, then see a coloured temperature slice, a vertical slice, hot and cold zones and moving air over the camera image. Results come in the format of `RESULTS.md`; a demo simulation made from the plan lets you try it now.
- Whole-house least squares: wall shapes, right angles where the scan agrees, doors, loops of rooms, tape or camera measures, also across rooms.
- Elements drawn on the walls, the ceiling or the floor: radiators, air vents, fans, appliances, stairs. Geometry only, no physical settings.

Code: `scan.js` guided scan and precise measure, `ar.js` WebXR session, `model.js` data and adjustment, `plan2d.js` drawing, `export.js` plan file, `icons.js` choice of elements, `app.js` interface. Tests: `node tests/model.mjs`, `node tests/v2.mjs`, `node tests/file.mjs`, `node tests/corners.mjs`.
