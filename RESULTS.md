# Simulation results file

PlanScan's AR view reads simulation results in this JSON format, to show them over the camera image.
Thermhouse (or any tool) writes one for a plan saved by PlanScan. `Save the demo results` in the menu gives an example.

```json
{
  "kind": "results",
  "format": 1,
  "name": "Winter evening, heating on",
  "units": { "length": "m", "T": "°C", "velocity": "m/s" },
  "grid": {
    "origin": [0.075, -7.5, 0.075],
    "step": [0.15, 0.15, 0.15],
    "size": [57, 51, 17],
    "order": "x fastest, then y, then z"
  },
  "T": [19.4, 19.5, null, ...],
  "u": [0.01, ...], "v": [0.0, ...], "w": [0.12, ...]
}
```

- **Axes**: those of the plan file (`FORMAT.md`): x to the right and y upwards on the plan, z up, in metres.
  z is the altitude above the lowest floor of the plan, like `levels[].z`.
- **grid**: `origin` is the centre of the first cell, `step` the cell size along x, y, z, `size` the number of cells.
  Cell (i, j, k) is at `origin + (i, j, k) * step` and its value at index `(k * ny + j) * nx + i`.
- **T**: temperature of each cell, `null` outside the rooms (walls, outside).
- **u, v, w**: air velocity along x, y, z. Optional: without them the AR view shows temperatures only.
- **name**: shown in the AR view. `demo: true` marks made-up values.

The AR view lays the plan on the real rooms by aiming at two or three corners, so the results must use the
coordinates of the plan file they were computed from.
