# PlanScan 3
Scan the inside of a house with an Android phone (Chrome, ARCore) and get an editable floor plan, corrected with a few measures, saved as a neutral JSON file for other tools (see FORMAT.md).

Deploy: push these files to the root of a GitHub repository, then Settings > Pages > Deploy from a branch > main. Open the https address in Chrome on the phone. Augmented reality needs https.

- Corners seen directly (floor, ceiling or both), or walls marked by two points when furniture hides the corner.
- Continue a scan from two corners of the plan. The plan is drawn over the camera image.
- Whole-house least squares: wall shapes, right angles where the scan agrees, doors, loops of rooms, tape or camera measures, also across rooms.
- Elements drawn on the walls, the ceiling or the floor: radiators, air vents, fans, appliances, stairs. Geometry only, no physical settings.

Code: `scan.js` guided scan and precise measure, `ar.js` WebXR session, `model.js` data and adjustment, `plan2d.js` drawing, `export.js` plan file, `icons.js` choice of elements, `app.js` interface. Tests: `node tests/model.mjs`, `node tests/v2.mjs`, `node tests/file.mjs`.
