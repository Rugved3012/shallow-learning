# Shallow Learning

**This pond can read your handwriting. The only thing it ever learned is the shape of its floor.**

**[Draw a number in your browser →](https://shallow-learning.vercel.app)** No download, no account.

Project 12/60 · Built by [Nikita Kaner](https://github.com/nikitaa679) and [Rugved Korhale](https://github.com/Rugved3012)

![A 7 is drawn on the water of a stone tank. Waves roll to ten lamps and the lamp of the 7 flares up. The tank is drained, one hill of the floor is pressed flat, and the pond has forgotten the 2, 3 and 7. The same drawing is now read as a 1.](docs/pond.webp)

Draw a number on the water of an old stone tank. When you lift your finger, the drawing falls apart into waves. They roll over the hills and channels of the floor and rock ten small oil lamps at the far side. The lamp that is shaken the most is the answer.

Then drain the tank, press one hill flat with your thumb, and fill it again. **The pond has forgotten a number.**

The name is a joke with a point: these are *shallow-water* waves, and there are no layers of a neural network in here, only a floor.

## The result

**The pond reads 95.7% of 10,000 handwritten digits it was not trained on** (95% range: 95.3 to 96.1). Two more ponds, trained from other random floors, get 95.6% and 95.4%.

![The trained pond against untrained ponds and ordinary programs](docs/result.svg)

| Who reads | Trained numbers | Right |
| --- | --- | --- |
| **The pond, floor trained** | 5,120 | **95.7%** |
| The same pond with its hills in random places | 0 | 12.2% (guessing is 10%) |
| ... and an ordinary program that learned to read its lamps from 8,000 digits | 110 | 60.2% |
| Ordinary program with one layer | 7,850 | 92.7% |
| Small neural network | 4,978 | 97.3% |

So a small neural network with about as many trained numbers still beats the pond. What is new here is not the score. It is that you can see the thing that learned, and put your thumb on it.

## One press

We pressed the floor in 252 places, one at a time, and let the pond read 1,000 practice digits after each press.

- In 160 places it hardly matters: the pond loses less than 3 points.
- In 37 places the pond forgets at least one number. We call a number forgotten when the pond gets less than half of the ones it used to get.
- The worst place is the one in the film. Before the press the pond reads 97% of the 2s, 94% of the 3s and 97% of the 7s. After it: 9%, 14% and 14%. It still reads 99% of the 1s.

After every press the page runs its own small test, on 200 digits, in front of you.

## How it works

1. **Your drawing becomes a bump on the water.** The page moves it to the middle, gives it the usual size, and corrects for the angle at which you see the water. Then it lets go.
2. **The water does the rest.** In this pond waves are faster where the water is deeper, so every hill and channel bends them. The page calculates the water cell by cell, 128 by 160 cells and 420 steps in time, and draws the picture from the same numbers. The stone and the lamps around it are a 3D scene, rendered once; the rock, the water and the light of the flames are worked out live.
3. **Ten lamps float at the far side.** How much a lamp is shaken is the height of the water under it, squared and added up over all steps. The largest sum wins.
4. **Training moves the floor.** We showed the pond 55,000 digits, eight times each. After every 96 digits we worked out which way each part of the floor had to move so that the right lamp was more likely to win, and moved it a tiny bit. This is how neural networks learn too, only here the thing that changes is a floor. One more number is trained along the way. It sets how strictly a narrow win is judged, cannot change which lamp wins, and is thrown away afterwards.

Training one floor takes about half an hour on a laptop with an RTX 4050.

## What this does not show

- **It is a simulation, not a real pond.** The water is ideal: long, low waves, without friction, wind or surface tension. A real tank would behave differently and would need its own floor.
- **The floor is partly fitted to our grid.** We ran the same floor on water cut twice as fine. On 2,000 of the exam digits it then reads 85.8% instead of 94.6%. Most of what it learned survives, but not all of it.
- **It needs a precise floor.** With random errors of 2% of the depth range it still reads 93%. With 5% it is 82%, and with 10% only 64%.
- **Your handwriting may do worse.** The digits come from a well-known American collection. We redrew 200 practice digits with the page's own pen, and the pond read 191 of them (193 of the originals). Then we drew 50 of them on the page itself, upright on the screen with a real mouse: 46 were read right. But we have not measured real visitors.
- **200 of the 10,000 exam digits were on an early version of the page.** We chose no setting by looking at them. Without them the result is the same, 95.7%.

## Try it

It runs at [shallow-learning.vercel.app](https://shallow-learning.vercel.app). To run it on your own computer you need [Node.js](https://nodejs.org). On Windows, run `start.bat`. Anywhere else:

```
cd web
npm ci
npm run build
npm run preview -- --open
```

No graphics card, account or connection is needed after that. Draw with a finger or the mouse. Keys: **0** to **9** let a stranger's number go, and on the drained floor the arrow keys move the thumb and **Enter** presses.

## Run the experiment yourself

You need Python 3.12 and an NVIDIA card.

```
pip install -r requirements.txt
python -m pond.digits                                             # downloads the digits once and checks them
python -m pond.train --seed 0 --lr 0.3 --out models/floor0.npz    # the floor on the page; also seeds 1 and 2
python -m pond.pack models/floor0.npz                             # puts it on the page
python -m pond.exam models/floor0.npz models/floor1.npz models/floor2.npz
python scripts/chart.py
```

`python -m pytest` checks the water, its gradient, and that the page carries exactly the floor that took the exam. In `web/`, `npm test` checks that the page's water gives the same answers as the Python water. With `npm run dev` running, `node tests/play.mjs` plays the page with a real mouse and keyboard in 14 window sizes, and `node tests/draw.mjs` draws digits and counts the right answers (Windows with Edge).

The pictures on the page are already there. To render them again you need Blender 4.5 and about five minutes on an RTX 4050:

```
node scene/numerals.mjs
python scene/prepare.py
blender -b --factory-startup -P scene/tank.py -- all
python scene/pack.py
```

| Folder | What is in it |
| --- | --- |
| `pond/` | The water, the training and the exam |
| `web/` | The page (TypeScript, WebGL 2, no libraries) |
| `models/` | The three trained floors and all results |
| `scene/` | The stone tank and the lamps as a 3D scene, and the scripts that turn it into the page's pictures (Blender 4.5) |
| `art/` | Pictures of stone, rock, sky and flames, with the briefs they were made from |
| `docs/` | The film and the chart |

## Others who computed with water and waves

- [Pattern Recognition in a Bucket](https://doi.org/10.1007/978-3-540-39432-7_63) (Fernando and Sojakka, 2003) used waves in a real tank of water to help a simple program tell words apart. There the program learned, not the water.
- [Wave physics as an analog recurrent neural network](https://arxiv.org/abs/1904.12831) (Hughes, Williamson, Minkov and Fan, 2019) trained a simulated material so that sound waves sort spoken vowels. The idea of training the place the waves travel through is theirs, not ours.

## Made with

The water, the training, the page and the tests were built with Claude. Codex made the pictures of stone, sky and fire, and attacked the first version: its review found fourteen problems, from a wrong before-and-after score to claims that were too big. [LICENSES.md](LICENSES.md) lists every part.
