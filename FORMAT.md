# PlanScan plan file

One JSON file, geometry only. Lengths in metres. On the plan, x goes to the right and y upwards; z goes up. Angles in degrees, counterclockwise.

| Field | Content |
|---|---|
| `app`, `format`, `units`, `axes` | `planscan`, `3`, `m`, reminder of the axes |
| `levels[]` | `id`, `name`, `z` (altitude of the floor, 0 for the lowest), `height` (floor to ceiling), `plan` |
| `plan.nodes[]` | `id`, `x`, `y`: ends of the wall axes |
| `plan.walls[]` | `id`, `a`, `b` (node ids), `t` (thickness, centred on the axis), `outside` |
| `plan.openings[]` | `id`, `type` (`door`, `window`, `opening` for a passage), `wall`, `s` (distance from node `a` to the middle of the opening), `w`, `h`, `sill` |
| `plan.rooms[]` | `id`, `name`, `x`, `y` (a point inside), `height`, `area`, `outline` (inside corners) |
| `objects[]` | Elements: `name`, `element` (`radiator`, `vent`, `ac`, `fan`, `heater`, `stove`, `appliance`, `furniture`, `stairs`, `other`), `surface` (`wall`, `ceiling`, `floor`), `level`, `room`, `pos` (centre, z above the floor of the level), `size` (along the local x, y, z), `rotZ`, `direction` (way it faces: an air outlet on the ceiling has `[0, 0, -1]`) |
| `planscan` | The editable scan, so that PlanScan can reopen the file. Other tools ignore it |

Elements have their back on local -y and face +y. Stairs climb along local +x.

A few more fields have fixed neutral values (`material`, `faces`, `kind`, `el`, `link`, `open`, `flip`, `floor`, `ceil`, `gain`, `slab`, `domain`, `groups`, `dims`). Thermhouse expects them to open the file. They describe nothing that was scanned: ignore them elsewhere.
