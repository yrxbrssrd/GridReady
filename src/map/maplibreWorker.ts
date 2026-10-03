// MapLibre 6 finds its worker next to its own module via import.meta.url. Vite moves the module
// (dep pre-bundling in dev, chunking in build), so that lookup 404s. Point it at the worker explicitly.
import { setWorkerUrl } from 'maplibre-gl';
import builtWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

setWorkerUrl(import.meta.env.DEV ? '/node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs' : builtWorkerUrl);
