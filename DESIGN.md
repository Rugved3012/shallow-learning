# Shallow Learning: how it looks and plays

You draw a number on the water of an old stone tank. The waves roll over the floor and rock ten small oil lamps at the far side.
The lamp that is shaken the most is the answer. Nothing was trained except the shape of the floor.

## The one thing people remember
Drain the tank, press one hill of the floor flat with your thumb, fill it again, and the pond has forgotten a number.

## Place
An old Indian step-tank, filmed by a camera that stands on the near steps and looks down at the water. A few minutes after sunset:
soft light from the sky, a last warm glow at the horizon, broken pink clouds and dark neem branches that you only see in the water.
Worn sandstone blocks, each one different, with chipped edges, rain marks, moss in the joints, a few leaves and marigold petals.

It has to pass as film. So:
- **One camera for everything.** The stone and the lamps are rendered in 3D (`scene/tank.py`). The floor, the water, the flames and
  their light are worked out live in the browser for exactly the same camera. Every layout shows another part of the same picture.
- **Water is seen by what it mirrors and what it hides.** Clouds, branches, the stone edge and the flames on top, the rock below,
  green-blue depth in between. Never paint waves with lines, and never tint water with a flat colour.
- **Light comes from things.** A larger flame lights its lamp, the water, the numbers and the steps behind it. No glow without a flame.
- **Nothing is clean.** No straight edges, no two equal stones or lamps, no smooth surface, no pure colour.

No glowing brains, no circuits, no neon, no glass panels, no floating cards.

## Truth on the screen
The water you see is the calculation, not a film of it. The picture is drawn from the same numbers that decide the answer.
The flames show who is ahead: the lamp that was shaken the most so far has the largest flame, and the others are drawn smaller than
their share, so that a narrow lead can be seen. If the pond is wrong, it is wrong on the screen. There is no wind: when the water is
still, it is because nothing moves in the calculation.

## Colours, all taken from things in the tank
| name | hex | from |
| --- | --- | --- |
| Shade | #13110F | the dark side of the steps, behind all writing |
| Lime | #E6DFCF | the lime wash in the numbers, all writing |
| Flame | #FFB648 | the lamps, only for the answer |

Everything else is the colour that light gives to stone, water, clay and leaves. The pictures are kept as light and turned into
colours last, the way a camera does it (`web/src/shader.ts`, at the end).

## Type
- Numbers and the title: Eczar, cut for stone and for ink by Rosetta. The numbers are cut into the stone behind the lamps and
  rubbed with lime. They glow when their lamp wins and go dark when they are forgotten.
- Everything else: Mukta, by Ek Type in Mumbai.
- Sentence case. No small label above every heading.

## Screen
The water is always completely visible, with the numbers behind it. You are at the near side (bottom), the lamps are at the far side
(top). On a wide screen the steps run on to the left, into the shade, and the words sit there. On a phone the words sit above and
below. The controls are a single row.

## A turn
1. Draw anywhere on the water. It rises where your finger has been and waits.
2. Lift your finger. The water lets go.
3. The waves cross the tank in about four seconds. The flames grow. One wins, and its number lights up.
4. Draw again, or drain the tank.
