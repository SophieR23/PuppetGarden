# Firefly Puppet Garden

A small browser app where webcam motion guides a girl puppet to catch glowing fireflies and release them back into the garden.

## Run it

Because browsers usually require a secure context for webcam access, serve the folder locally instead of opening `index.html` directly.

### Option 1: VS Code on Mac or Windows

Open the folder in VS Code, then run:

```bash
npm start
```

Then open [http://localhost:4173](http://localhost:4173).

### Option 2: VS Code Live Server

If you use the Live Server extension, opening the folder that way will also work.

## How it works

- `index.html` sets up the HUD, camera preview, and puppet stage.
- `styles.css` creates the night-garden look, puppet styling, and glowing fireflies.
- `app.js` compares webcam frames to estimate motion, moves the puppet toward the motion centroid, catches nearby fireflies, and releases them from the jar.
