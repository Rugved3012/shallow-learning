# What Shallow Learning is made of

| Part | What it does | Licence | From |
| --- | --- | --- | --- |
| MNIST, 70,000 handwritten digits | Training and testing. Downloaded by `python -m pond.digits`, not part of this folder | See below | Yann LeCun, Corinna Cortes, Christopher J.C. Burges |
| 200 of those digits, in `web/public/pond/digits.bin` | "A stranger's number", and the check after every press | See below | the same |
| PyTorch | Trains the floor | BSD-3-Clause | PyTorch contributors |
| NumPy | Reads the digits, stores the floors | BSD-3-Clause | NumPy developers |
| Eczar | The title and the carved numbers | SIL Open Font License 1.1 | The Eczar Project Authors (Rosetta) |
| Mukta | All other lettering | SIL Open Font License 1.1 | Girish Dalvi, Ek Type |
| Vite, Vitest, TypeScript, pytest | Only used while building and testing | MIT, Apache-2.0 | their contributors |

**About MNIST.** The places that offer it do not agree on its licence: we found CC BY-SA 3.0, CC0 and MIT, and no statement by the
authors. We treat it as CC BY-SA 3.0, the strictest of the three: the 200 digits in `digits.bin` are unchanged copies, credited here,
and you may pass them on under the same terms.

## Made for this project

- The stone tank and the lamps are a 3D scene written for this project (`scene/tank.py`) and rendered with Blender 4.5. The page
  carries the pictures, not Blender.
- The stone, the rock, the leaf, the evening sky and the flames are pictures made with Codex's image generator from the briefs in
  `art/briefs`. They look like photographs but are not: they show no real place, no people and no brands.
- The water, the training, the drawing of the waves and the trained floors in `models/` are written and made for this project.
