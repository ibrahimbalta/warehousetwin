# Digital Twin Studio — UI/UX Redesign Specification

## Spatial Studio Layout
- **Center (100% Viewport):** Full-screen interactive 3D architectural scene (`WarehouseScene`) with Dark & Light studio themes, Exterior building shell (roads, docks, trucks, streetlights, brand sign) and smooth animated Interior transition.
- **Top Floating Bar:** Sector Selector (8 sectors), Facility Selector, **3 Operating Modes (`EXPLORE` / `OPERATE` / `SIMULATE`)**, truthful Telemetry badge (`LIVE` vs `NO LIVE SENSORS` vs `SIMULATION`), Exterior/Interior switch, AI Copilot, Route, Fleet Sim, Safety, Layout Draft, 2D/3D, Dark/Light theme toggle.
- **Left Scene Hierarchy & Layers Drawer:** Object Search (smooth camera focus on match), Tabs for **Hierarchy** (Floors → Zones → Assets/Racks → Sensors), **Layers** (toggle Zones, Racks, Stations, Equipment), and **Stats** (real backend counts).
- **Right Context Inspector:** Opens on demand for selected Rack (`RackInspector`), Operational Zone (with direct WMS module link), AI Twin Copilot (3D rack highlighting + `+20% capacity` simulation trigger with `VERIFIED LIVE DATA` vs `SIMULATED SCENARIO` badges), or Layout Draft Editor.
- **Bottom Timeline:** Sector-adapted 7-stage flow, real Order selector, Time Range (`24h / 7d / 30d`), Play/Pause, Step Back/Forward, Speed (`0.5x / 1x / 2x`), `Follow` camera, Auto Orbit, Reset, Camera Presets (`ISO/Top/Front/Side`), Layer Mode (`Capacity/Heatmap/Traffic`), and GPU Quality Tier (`Low/Med/High`).

## Keyboard Shortcuts
`E` Exterior · `I` Interior · `F` Follow Package · `O` Auto Orbit · `R` Reset Camera · `Space` Play/Pause · `← / →` Previous/Next Stage.
