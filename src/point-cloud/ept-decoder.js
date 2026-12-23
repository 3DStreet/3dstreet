/** Main-thread handle on ept.worker.js: one promise per node. */
export class EptDecoder {
  constructor({ crs, origin, geoidHeight }) {
    this.pending = new Map();
    this.nextId = 0;
    this.worker = new Worker(new URL('./ept.worker.js', import.meta.url));
    this.worker.onmessage = ({ data }) => {
      const entry = this.pending.get(data.id);
      this.pending.delete(data.id);
      if (data.node) entry?.resolve(data.node);
      else entry?.reject(new Error(data.message));
    };
    this.worker.onerror = (event) =>
      this.rejectAll(new Error(event.message || 'point cloud worker error'));
    this.worker.postMessage({ type: 'init', crs, origin, geoidHeight });
  }

  decode(buffer, center) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ type: 'decode', id, buffer, center }, [buffer]);
    });
  }

  rejectAll(error) {
    for (const { reject } of this.pending.values()) reject(error);
    this.pending.clear();
  }

  dispose() {
    this.worker.terminate();
    this.rejectAll(new Error('disposed'));
  }
}
