import { GeneratedSurfacePlugin } from '3d-tiles-renderer/plugins';

// A REPLACE node must have a complete set of children. World Imagery's
// finest zoom varies locally, even within a single viewport. Leave the
// parent as a renderable leaf until ArcGIS confirms all four quadrants.
const BLOCK = 32;
const coordinates = Symbol('arcgisCoordinates');

export class ArcGISSurface extends GeneratedSurfacePlugin {
  constructor(options, template) {
    super(options);
    this.template = template;
    this.blocks = new Map();
    // Parents whose coverage lookup failed. The renderer expands a tile only
    // once, so they stay coarse until retryCoverage() asks again.
    this.unresolved = new Set();
    this.controller = new AbortController();
  }

  createChild(x, y, level) {
    const tile = super.createChild(x, y, level);
    if (tile) tile[coordinates] = { x, y, level };
    return tile;
  }

  expandChildren(tile) {
    const { x, y, level } = tile[coordinates];
    // The low-zoom global overview is continuous.
    if (level < 13) return super.expandChildren(tile);

    const col = 2 * x;
    const row = 2 * y;
    const left = col - (col % BLOCK);
    const top = row - (row % BLOCK);
    const path = [level + 1, top, left, BLOCK, BLOCK].join('/');
    if (!this.blocks.has(path)) {
      // Share in-flight lookups between neighboring parents. Bound the
      // metadata kept while the user pans across a large area.
      if (this.blocks.size >= 128) {
        this.blocks.delete(this.blocks.keys().next().value);
      }
      this.blocks.set(path, this.coverage(path));
    }
    return this.blocks.get(path).then((block) => {
      if (this.controller.signal.aborted) return;
      if (block?.failed) {
        this.unresolved.add(tile);
        this.tiles.dispatchEvent({ type: 'coverage-error' });
        return;
      }
      if (!block) return;
      const { data, location } = block;
      const dx = col - location.left;
      const dy = row - location.top;
      const width = location.width;
      if (dx < 0 || dy < 0 || dx + 1 >= width || dy + 1 >= location.height) {
        return;
      }
      const index = dy * width + dx;
      if (
        [index, index + 1, index + width, index + width + 1].every(
          (i) => data[i] === 1
        )
      ) {
        super.expandChildren(tile);
        this.tiles.dispatchEvent({ type: 'needs-update' });
      }
    });
  }

  retryCoverage() {
    const tiles = [...this.unresolved];
    this.unresolved.clear();
    for (const tile of tiles) this.expandChildren(tile);
  }

  // The block, null where there is no coverage, or { failed } when the
  // service could not answer and is worth asking again.
  async coverage(path) {
    const url = this.template.replace('/tile/{z}/{y}/{x}', '/tilemap/' + path);
    try {
      const response = await fetch(url + '&f=json', {
        signal: this.controller.signal
      });
      let status = response.status;
      if (response.ok) {
        const block = await response.json();
        if (block.location && Array.isArray(block.data)) return block;
        // ArcGIS also reports errors in the body of a 200 response.
        status = block.error?.code;
      }
      if (status !== 429 && !(status >= 500)) return null;
    } catch {
      // Network failures leave the last known valid imagery on screen.
    }
    this.blocks.delete(path);
    return { failed: true };
  }

  dispose() {
    this.controller.abort();
    this.blocks.clear();
    this.unresolved.clear();
    super.dispose();
  }
}
