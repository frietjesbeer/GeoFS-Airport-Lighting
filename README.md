# GeoFS-Airport-Lighting

This addon fixes the default runway and taxiway lights in GeoFS 4.0 Beta, and gives you a softly lit ground at night instead of pitch black.

You can fully adjust brightness, spacing, range and more in the UI, toggled with **ALT+L** (or the button in the bottom bar).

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

**Night ground**
- The ground no longer turns pitch black at night, but stays softly visible

**General**
- Lights fade in at dusk and out at dawn
- Lights are drawn in blocks, so only what's in view and close enough is rendered (much better FPS at big airports)

## Screenshots

New reference screenshots showing the latest version are coming soon. The images below show the earlier version: the upper one has the addon installed, the lower one is vanilla GeoFS.

<img width="1414" height="1461" alt="Ontwerp zonder titel-3" src="https://github.com/user-attachments/assets/3f1151b0-ecc1-4b64-b4ff-89ccef5d7a8d" />


<img width="1414" height="1448" alt="Ontwerp zonder titel-4" src="https://github.com/user-attachments/assets/9bb34672-26f7-4a14-b40d-2136cd38f6fe" />


<img width="1414" height="1464" alt="Ontwerp zonder titel-5" src="https://github.com/user-attachments/assets/c6d8da6a-6e06-4b44-a551-71459d3b72a4" />
