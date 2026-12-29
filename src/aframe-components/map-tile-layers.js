/**
 * The components that draw the base maps, as one lazy chunk (3d-tiles-renderer
 * alone is 170 KiB): only a located scene needs them. street-geo loads it
 * before it creates its first map layer; never import it from src/index.js.
 */
import './google-maps-aerial.js';
import './tiled-basemap.js';
import './osm-buildings.js';
import './osm-streets.js';
