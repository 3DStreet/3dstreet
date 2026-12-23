import { create } from 'zustand';

/** The open "which page?" question for a PDF being imported (PdfPageModal). */
const usePdfPageStore = create((set, get) => ({
  // { pdf, fileName, resolve } while the question is open.
  request: null,

  /** Resolves to the page picked (from 1), or null when cancelled. */
  ask: (pdf, fileName) => {
    get().answer(null);
    return new Promise((resolve) =>
      set({ request: { pdf, fileName, resolve } })
    );
  },

  answer: (pageNumber) => {
    const { request } = get();
    if (!request) return;
    set({ request: null });
    request.resolve(pageNumber);
  }
}));

export default usePdfPageStore;
