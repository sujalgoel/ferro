# Ferro

A concept site for a notification assistant made of magnetic liquid. It reaches for what matters and lets the rest slide off.

Ferro is not a real product. It's a design and engineering piece by [Sujal Goel](https://hecodesforme.com).

## What you can do

- **Move your cursor.** It's the magnet: the spikes on the liquid grow toward it.
- **Press and hold.** The liquid stretches toward you until a droplet tears off and follows your hand. Let go and it falls back in.
- **Point at a notification.** The liquid leans toward the one you choose.
- **Flip the quiet-hours switch.** The spikes settle and the puddle turns into a still mirror.

## How it works

Everything on screen behind the words is one WebGL2 fragment shader. There are no 3D models, no textures except the big word on the wall, and no libraries.

- **The liquid is a height field.** The puddle is a dome, and the spikes sit on a hexagonal lattice, each one a sharp cone whose height depends on how close it is to the magnet. That's how real ferrofluid behaves: spikes form a hex pattern and the tallest ones rise under the field.
- **It's ray-marched.** For every pixel the shader steps a ray through the scene until it meets the liquid, then shades it as a near-perfect black mirror reflecting a studio of softboxes and the room's colour.
- **The floor mirrors it.** Rays that hit the floor bounce once and march again, so the puddle and its droplets reflect in the glossy floor.
- **Droplets are blended in.** Loose drops are spheres joined to the puddle with a smooth minimum, so a thread of liquid stretches between them before they separate.
- **The physics is small.** Damped springs move the magnet, the pull and the colours; droplets follow your hand, fall, bounce on the floor and roll home in plain JavaScript.
- **It adapts.** If frames start running slow, the render resolution drops a step.

## Run it

Any static server works:

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000. It needs a browser with WebGL 2 (any recent Chrome, Safari, Edge or Firefox).

## Files

```
index.html   the page and its story
style.css    layout and type
main.js      WebGL setup, the magnet, droplets, scroll story
fluid.js     the shader
```

Type is [Switzer](https://www.fontshare.com/fonts/switzer) from Fontshare.
