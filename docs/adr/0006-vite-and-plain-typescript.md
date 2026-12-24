# Use Vite and plain TypeScript, deployed as a static site

The flip check is one page with no server, so it is built with Vite and TypeScript, drawn with the DOM and a canvas, and tested with Vitest. Vite turns it into static files that the existing Vercel project deploys when `main` changes. The project has no framework preset, so a checked-in `vercel.json` sets it to Vite.

## Considered options

- Next.js: brings a server and React that this page would not use. Revisit it for the human-only feed.
- React with Vite: the page has a handful of states and a canvas that redraws every frame, so React adds a dependency without removing work.
- A single HTML file with no build: the simplest to deploy, but it gives up type checking and makes the detection rules awkward to unit test.
