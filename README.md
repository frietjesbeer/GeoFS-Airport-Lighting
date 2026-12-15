# GeoFS-Airport-Lighting

This addon fixes the default runway and taxiway lights in GeoFS 4.0 Beta, and gives you a softly lit ground at night instead of pitch black.

You can fully adjust brightness, spacing, range and more in the UI, toggled with **ALT+L** (or the button in the bottom bar).

The settings are grouped in sections you can fold open and closed: **Taxiway lights**, **Runway lights**, **Approach lights, TDZ & PAPI** and **General**. At the top, **Changes on short final** has just two sliders, runway and taxiway brightness, so you can quickly adjust them while you're flying.

Pair this with my headlights addon https://github.com/frietjesbeer/GeoFS-headlights and GeoFS will look so much better.

## What it does

**Taxiway lights**
- Dense green centerline lights and blue edge lights, placed exactly on the taxiways using OpenStreetMap data
- Realistic spacing: 15 m on straight parts, 7.5 m in curves
- No blue edge lights on runways, aprons or junctions (optional)
- Crisp, bright points far away, so you can see the taxiway layout from the air

**Runway lights**
- Edge, centerline and touchdown zone lights
- Approach lights and a working PAPI
- Colour coding: red runway end, yellow caution zone in the last 600 m
- Displaced thresholds
- Approach lights, PAPI and colours only on the runway you line up with (optional)
- Visible from far away, while runways you're not lined up with stay calm instead of glaring

**Apron flood lights**
- Adds light masts at most major airports
- If you want to change the positioning of specific masts, you can download the dev variant
 (geofs-apron-floodlights-dev.user.js)

**Night ground**
- The ground no longer turns pitch black at night, but stays softly visible

**General**
- Lights fade in at dusk and out at dawn
- Lights are drawn in blocks, so only what's in view and close enough is rendered (much better FPS at big airports)

## Screenshots

<img width="1906" height="973" alt="Screenshot 2026-12-14 at 20 42 21" src="https://github.com/user-attachments/assets/707b1fcb-53f8-4d12-a55b-2e82cb28388e" />
<img width="1906" height="973" alt="Screenshot 2026-12-14 at 20 33 16" src="https://github.com/user-attachments/assets/f5f8077c-c309-4fd6-a5ad-ef7dd25434ec" />
<img width="3812" height="1946" alt="Image 14-12-2026 at 20 30" src="https://github.com/user-attachments/assets/a6e4319d-ef6b-4d53-afcc-238c1a96f183" />
