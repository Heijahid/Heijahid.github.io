# Monsoon City Lab

An interactive, browser-only stormwater sandbox. Paint a small city with roofs, roads, parks, wetlands, drains, canals, and green roofs; reshape individual terrain cells; then simulate a rainfall scenario and compare it with a hypothetical green-roof retrofit.

## What it models

- A 12 × 10 grid of 40 m square cells.
- User-selected rainfall intensity, storm duration, and per-inlet drain capacity.
- Simplified land-cover runoff fractions, infiltration rates, terrain elevations, and neighbor-to-neighbor surface-water movement in 5-minute steps.
- A basic water balance, illustrative ponding map and hydrograph, and a hypothetical retrofit that changes one quarter of rooftop cells to green roofs.

The model is deliberately small and illustrative. It does not represent actual Bangladesh rainfall, soil, buildings, pipes, tides, river levels, catchments, or calibrated drainage networks. It is not a forecast, flood map, engineering design tool, or source of safety advice.

Layouts can be exported to or imported from JSON. All calculations run locally in the browser; no data is sent to a service.
