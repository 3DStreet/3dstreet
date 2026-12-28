/**
 * Draws PDF pages with pdf.js. Loaded on demand by planFile.js: keep pdf.js
 * out of the editor's entry bundle. The legacy build carries the polyfills
 * browsers older than pdf.js's own baseline need.
 */
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.min.mjs';

// Fonts, character maps and image decoders pdf.js fetches when a file needs
// them; rspack copies them beside the bundle.
const PDFJS_ASSETS = '/dist/pdfjs';

// Longest side of the image a page becomes, in pixels: a D-size sheet stays
// readable, and the image is within every GPU's texture limit.
export const PAGE_MAX_PX = 4096;
// A page of photographs is far larger as PNG than line work is.
const PNG_MAX_BYTES = 10 * 1000 * 1000;

const canvasToBlob = (canvas, type, quality) =>
  new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error('The page image is empty')),
      type,
      quality
    )
  );

const EXTENSIONS = {
  'image/png': 'png',
  'image/webp': 'webp',
  'image/jpeg': 'jpg'
};

async function encode(canvas) {
  const png = await canvasToBlob(canvas, 'image/png');
  if (png.size <= PNG_MAX_BYTES) return png;
  const webp = await canvasToBlob(canvas, 'image/webp', 0.92);
  // A browser that can't write WebP hands back a PNG.
  return webp.type === 'image/webp'
    ? webp
    : canvasToBlob(canvas, 'image/jpeg', 0.92);
}

/** Opens a PDF File. The caller must `close()` the result. */
export async function openPdf(file) {
  const data = new Uint8Array(await file.arrayBuffer());
  const port = new Worker(
    new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url),
    { type: 'module' }
  );
  const worker = new pdfjs.PDFWorker({ port });
  const task = pdfjs.getDocument({
    data,
    worker,
    cMapUrl: `${PDFJS_ASSETS}/cmaps/`,
    standardFontDataUrl: `${PDFJS_ASSETS}/standard_fonts/`,
    wasmUrl: `${PDFJS_ASSETS}/wasm/`,
    iccUrl: `${PDFJS_ASSETS}/iccs/`
  });
  const close = () => {
    task
      .destroy()
      .catch((error) => console.warn('Closing a PDF failed:', error))
      .finally(() => {
        worker.destroy();
        port.terminate();
      });
  };

  let doc;
  try {
    doc = await task.promise;
  } catch (error) {
    close();
    throw error;
  }

  const drawPage = async (pageNumber, maxPx, onStart) => {
    const page = await doc.getPage(pageNumber);
    const natural = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({
      scale: maxPx / Math.max(natural.width, natural.height)
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const render = page.render({ canvas, viewport });
    onStart?.(render);
    await render.promise;
    page.cleanup();
    return canvas;
  };

  // Thumbnails being drawn; null once a page is picked and they are moot.
  let thumbnails = new Set();

  /**
   * A page (from 1) as a canvas with its longest side at `maxPx` pixels, or
   * null when a page was picked before it was done.
   */
  const renderThumbnail = async (pageNumber, maxPx) => {
    let own = null;
    try {
      return await drawPage(pageNumber, maxPx, (render) => {
        own = render;
        if (thumbnails) thumbnails.add(render);
        else render.cancel();
      });
    } catch (error) {
      if (!thumbnails) return null;
      throw error;
    } finally {
      thumbnails?.delete(own);
    }
  };

  const renderToFile = async (pageNumber) => {
    // They share the main thread with the page the user is waiting for.
    const unfinished = [...(thumbnails ?? [])];
    thumbnails = null;
    for (const render of unfinished) render.cancel();
    const blob = await encode(await drawPage(pageNumber, PAGE_MAX_PX));
    const base = file.name.replace(/\.pdf$/i, '');
    const suffix = doc.numPages > 1 ? ` page ${pageNumber}` : '';
    return new File([blob], `${base}${suffix}.${EXTENSIONS[blob.type]}`, {
      type: blob.type
    });
  };

  return { pageCount: doc.numPages, renderThumbnail, renderToFile, close };
}
