# Brief for Codex: the stone tank

Read `DESIGN.md` first. You own `art/` only. Do not touch any other folder, do not commit, do not install anything.
Use your image generation tool. Save finished pictures as PNG in `art/out/`. The page draws the water, the waves, the flames and
the numbers itself, live, on top of your pictures. So your pictures must be clean and still.

1. `tank.png`, square, the largest size you can. An old Indian step-tank photographed exactly straight down from a drone, blue hour,
   soft even skylight, no sun, no hard shadows. Follow `art/briefs/layout.png` as the exact plan: rings of steps, each ring a little
   darker and wetter towards the water, and the upright rectangle of water in the middle (in the 1536 x 1536 plan it runs from
   (461, 384) to (1075, 1152)). Keep that rectangle in exactly that place and keep its sides straight and parallel to the picture.
   Hand-cut dark basalt and grey-brown stone blocks, worn pale edges, thin moss in joints, a few small dry leaves and a few marigold
   petals near the corners, not many. True top view: no perspective, no walls seen from the side, no horizon.
   The water area itself: flat, plain, dark teal, no reflections, no ripples. Nobody in the picture, no lamps, no text, no carvings
   of gods, no boats.
2. `floor.png`, square, seamless when tiled. Straight-down close photo of a dried tank floor: fine pale clay and silt over sandstone,
   warm light brown, subtle grain and hair cracks. Even light, no shadows of large forms, no stones, no footprints. The page shapes
   the hills itself.
3. `lamp.png`, square, transparent background. One small handmade terracotta diya seen exactly from straight above: round clay bowl
   with one pinched lip pointing straight up in the picture, a little golden oil, a short cotton wick lying in the lip, NOT lit. Soft
   blue-hour light. If you cannot make transparency directly, use a flat pure #00FF00 background and cut it out cleanly afterwards,
   without a green rim. It must read well at 40 x 40 pixels.
4. `stone.png`, square, seamless when tiled. Straight-down close photo of dry worn basalt, mid grey-brown, fine grain only, no joints.
   It is laid softly over the steps so they stay sharp on large screens.

What good looks like: a real photo from a good travel magazine. Real wear, uneven blocks, nothing plastic, nothing symmetrical by copy
and paste. After making each picture, open it and look at it critically. For `tank.png` measure where the water rectangle really
is (Pillow and numpy are there with `python`) and write its corners in pixels to `art/out/tank.json` as
{"size": [w, h], "water": [left, top, right, bottom]}. If a side is more than 1% of the picture off the plan or not straight, make it
again (up to four tries each) and keep the best. For the two seamless ones, tile them 2 x 2 and look at the joints.
End with a short honest list of what is still weak in each picture.
