# PlanScan
Scan the inside of a house with an Android phone (Chrome, ARCore) and get an editable floor plan, corrected with a few tape measures.

Deploy: push these files to the root of a GitHub repository, then Settings > Pages > Deploy from a branch > main. Open the https address in Chrome on the phone. Augmented reality needs https.

Code: `scan.js` guided scan of a room, `ar.js` WebXR session, `model.js` data and least squares adjustment, `plan2d.js` drawing, `export.js` Thermaison export, `app.js` interface. Tests: `node tests/model.mjs`.
