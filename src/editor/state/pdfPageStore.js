import { create } from 'zustand';

/**
 * The PDF being imported (planFile.js), shown by PdfPageModal from the moment
 * the file is chosen until its page is an image.
 */
const usePdfPageStore = create((set, get) => ({
  // { fileName, stage, pdf, pageNumber, controller, resolvePage } or null.
  // stage: 'reading' | 'choosing' | 'drawing'
  request: null,

  /** Starts an import, ending any other. Its signal aborts on cancel. */
  open: (fileName) => {
    get().cancel();
    const controller = new AbortController();
    set({ request: { fileName, stage: 'reading', controller } });
    return controller.signal;
  },

  /**
   * Resolves to the page to draw (from 1), asking when there are several, or
   * null when the import is cancelled.
   */
  choosePage: (signal, pdf) => {
    const { request } = get();
    if (request?.controller.signal !== signal) return Promise.resolve(null);
    return new Promise((resolve) => {
      set({
        request: { ...request, stage: 'choosing', pdf, resolvePage: resolve }
      });
      if (pdf.pageCount === 1) get().pick(1);
    });
  },

  pick: (pageNumber) => {
    const { request } = get();
    if (request?.stage !== 'choosing') return;
    set({ request: { ...request, stage: 'drawing', pageNumber } });
    request.resolvePage(pageNumber);
  },

  /** The user closed the dialog. */
  cancel: () => {
    const { request } = get();
    if (!request) return;
    set({ request: null });
    request.controller.abort();
    request.resolvePage?.(null);
  },

  /** The import has ended by itself. */
  close: (signal) => {
    if (get().request?.controller.signal === signal) set({ request: null });
  }
}));

export default usePdfPageStore;
