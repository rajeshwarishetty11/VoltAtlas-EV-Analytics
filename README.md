# Volt Atlas | EV configurator and battery analytics

An AI-assisted educational full-stack project. Run locally using Python 3.10 or later with SQLite support. No external Python packages, API keys, accounts or network connection are required after installing Python.

## Windows quick start

1. Extract the entire ZIP into a writable folder, for example Documents. Open the VoltAtlas folder.
2. Double-click Start_Windows.bat or open a terminal in that folder and run `py -3 app.py`. On macOS/Linux run `python3 app.py`.
3. Keep the terminal open. The app opens your browser automatically. If needed, copy the URL printed in the terminal (usually http://127.0.0.1:8765). An available port is selected if 8765 is busy.
4. Stop the server with Ctrl+C. The SQLite file stays in this folder.

If Windows cannot find Python, install Python 3 from https://www.python.org/downloads/ with the launcher enabled. Open a fresh terminal and check `py -3 --version`. Opening index.html directly or running Live Server skips the Python API. Use a recent Chrome, Edge or Firefox browser.

## A 90-second demo

1. Select Coastal run. The 500 km route uses a 68 kWh battery. Show the 90% start, 10% safety margin and the single planned stop at Summit, km 260. Scrub the playback around the middle to watch the battery recharge. The entire virtual journey plays in 42 seconds.
2. Point to the coach. It ranks reducing the speed of each leg by 10 km/h. The physics model estimates 68.81 kWh before and 62.55 kWh after, with about 40 extra driving minutes. Apply the recommendation to recalculate charging as well.
3. Choose Winter pass, then Cargo shift. These presets change multiple variables. To isolate the effect of one feature, toggle the roof rack with everything else fixed. Save before and after.
4. Change just the grid from CAMX to MROE. Energy use remains constant while carbon changes. Explain why the same EV can have a different carbon break-even year in two places.
5. Add a custom grid or station and reload a saved trip. Reload recomputes the settings using the current station database. The original results stay in Trips.result. Export CSV to inspect telemetry in Excel.

## Walk through the code

- web/index.html and style.css define the responsive controls. web/app.js waits 180 ms after a change, sends JSON to Python and ignores outdated responses. web/road.js draws the animated side view and charts using HTML5 Canvas 2D. The animation interpolates between time-stamped states from the server. It does not independently estimate battery drain.
- app.py exposes GET /api/catalog and /api/history and POST /api/simulate, /api/save, /api/grid and /api/station. Use demo.json as a request body for simulation or saving. The grid endpoint takes name and factor. A station needs name, km and kw. Set Content-Type to application/json. This local development server binds to loopback only. It has no authentication or public deployment configuration.
- schema.sql creates EV_Models, Battery_Specs, Charging_Stations, Grid_Emissions and Trips. The database is created on the first run. The interface supports adding stations and grid factors. Add vehicle and battery records through SQL with new IDs. Additional models use the standard car silhouette. Back up studio.sqlite3 before editing it. Keep personal databases out of public repositories.
- physics.py implements steady-state forces, the charging curve and a dynamic program for a fixed corridor. coach.py trains the regression forest from scratch.

Example query for a SQLite editor after saving trips

    SELECT t.id, m.name, b.usable_kwh, g.name AS region,
           ROUND(json_extract(t.result, '$.wh'), 1) AS wh_per_km
    FROM Trips t
    JOIN EV_Models m ON m.id = t.model
    JOIN Battery_Specs b ON b.id = t.battery
    JOIN Grid_Emissions g ON g.id = t.grid
    ORDER BY t.id DESC;

## Interview explanation

**How is the battery drain calculated?** Air drag = 0.5 × air density × Cd × frontal area × speed². Rolling force = mass × gravity × rolling coefficient. Divide their sum in newtons by 3.6 and drivetrain efficiency to get Wh/km. Add HVAC and auxiliary watts divided by speed in km/h. A bigger pack adds useful energy and mass. Wheel and rack adjustments are illustrative engineering assumptions.

**Why dynamic programming?** A slow nearby station may be worse than a faster station further along. At each station and departure charge level we retain the least accumulated dwell time. Arriving at the same state later cannot improve a future trip on a static corridor. Edges skip intermediate stations if the 10% reserve holds. Targets are 12, 14, …, 94 and 95 percent. The solver minimises total charging plus a four-minute overhead per stop over this discrete set. It integrates the reciprocal of the lower of station output and pack acceptance. No charging is needed at the destination. Complexity is approximately O(stations² × charge levels²). If no plan exists, the animation shows an uncharged drive ending at reserve, not a partial optimum.

**What makes the coach AI?** Twelve bootstrapped regression trees learn from 2,400 generated records using drag area, mass times rolling coefficient, speed and temperature. At each split a random subset of features and thresholds is considered. The mean prediction ranks five speed policies (0 to 20 km/h slower in 5 km/h steps, floored at 40). Reject policies increasing driving time over 15% or consuming more simulated energy. The deterministic physics model validates reported savings. Mean absolute error is about 8.42 Wh/km on 400 independent synthetic examples from the same generator. This measures agreement with the simulator only. Physics alone would be sufficient for this small application. A next step is to learn prediction residuals from measured vehicle telemetry and hold out entire vehicles or routes.

**How is break-even calculated?** Compare the EV manufacturing premium in tonnes against annual operating savings in tonnes. EV manufacture includes pack capacity × assumed kg CO₂e/kWh. The grid factor multiplies Wh/km divided by 1,000 and by 90% charging efficiency. Petrol uses 8,887 g CO₂ per US gallon divided by 3.785411784 L/gal. The chart shows 15 years with flat annual mileage and fixed factors. An EV starting higher cannot catch up without positive annual savings. An EV starting lower but losing its advantage is labelled as starting lower.

## Sources and boundaries

- US EPA eGRID2023 subregion total output CO₂e, lb/MWh × 0.45359237 = g/kWh. https://www.epa.gov/egrid/summary-data
- US EPA gasoline tailpipe factor. https://www.epa.gov/greenvehicles/greenhouse-gas-emissions-typical-passenger-vehicle
- All vehicles, station data, battery attributes, climates, annual distance and manufacturing estimates are examples. To model India, enter a verified electricity factor with region and year in its name. The selected annual grid mix applies to all energy. Regional averages do not capture hourly renewable generation.
- This is a partial carbon comparison, not financial payback or an audited life-cycle assessment. Excludes upstream fuel production, transmission losses, recycling, battery replacement and maintenance. No live navigation, weather, queues, grades, traffic, temperature-dependent charging, regeneration or degradation. Do not rely on it to reach a real charger.

## Verification and personal contribution

Run `python -m unittest -v` in the project folder for 13 tests using isolated databases and a temporary HTTP server. Optional Node.js 18+ check while the app is running: `node test_ui.js http://127.0.0.1:8765` (use the actual printed port). DOM and drawing calls are simulated in that test.

Before presenting this project, implement and document one experiment yourself. For example, change the four-minute station overhead to eight, update the playback overhead and UI text, and compare stop counts for the Cargo shift preset. Describe the AI assistance, the code you changed, the result and the limits honestly.
