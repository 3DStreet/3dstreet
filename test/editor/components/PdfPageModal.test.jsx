import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { PdfPageModal } from '@/editor/components/modals/PdfPageModal';
import { pdfToImageFile } from '@/editor/lib/asset-upload/planFile.js';
import { openPdf } from '@/editor/lib/asset-upload/pdfPages.js';

vi.mock('@shared/asset-upload', () => ({
  FILE_PICKER_ACCEPT: '',
  isAcceptedAssetFile: () => false
}));
vi.mock('@/editor/lib/asset-upload/pdfPages.js', () => ({ openPdf: vi.fn() }));

// A PDF import shows what it is doing from start to finish.

const deferred = () => {
  const result = {};
  result.promise = new Promise((resolve, reject) => {
    Object.assign(result, { resolve, reject });
  });
  return result;
};
const file = { name: 'plans.pdf', type: 'application/pdf' };
const image = { name: 'plans page 2.png' };

describe('PDF import', () => {
  let opening, drawing, pdf, viewport, notify;

  beforeEach(() => {
    opening = deferred();
    drawing = deferred();
    pdf = {
      pageCount: 3,
      renderThumbnail: vi.fn(),
      renderToFile: vi.fn(() => drawing.promise),
      close: vi.fn()
    };
    openPdf.mockReset().mockReturnValue(opening.promise);
    viewport = { suspend: vi.fn(), resume: vi.fn() };
    vi.stubGlobal('AFRAME', {
      scenes: [{ systems: { 'render-on-demand': viewport } }]
    });
    notify = { errorMessage: vi.fn() };
    vi.stubGlobal('STREET', { notify });
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        disconnect() {}
      }
    );
    render(
      <IntlProvider locale="en">
        <PdfPageModal />
      </IntlProvider>
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const start = () => {
    let result;
    act(() => {
      result = pdfToImageFile(file);
    });
    return result;
  };
  const isClosed = () =>
    waitFor(() => expect(screen.queryByText('plans.pdf')).toBeNull());

  it('stays open while reading, choosing and preparing the page', async () => {
    const result = start();
    expect(screen.getByText('Reading the PDF…')).toBeTruthy();

    opening.resolve(pdf);
    await screen.findByText('Choose a page');
    fireEvent.click(screen.getByText('Page 2'));
    expect(screen.getByText('Preparing the page…')).toBeTruthy();
    await waitFor(() => expect(pdf.renderToFile).toHaveBeenCalledWith(2));

    drawing.resolve(image);
    expect(await result).toBe(image);
    await isClosed();
    expect(viewport.suspend).toHaveBeenCalledTimes(1);
    expect(viewport.resume).toHaveBeenCalledTimes(1);
  });

  it('does not ask about a PDF of one page', async () => {
    pdf.pageCount = 1;
    const result = start();
    opening.resolve(pdf);
    await screen.findByText('Preparing the page…');
    drawing.resolve(image);
    expect(await result).toBe(image);
    expect(pdf.renderToFile).toHaveBeenCalledWith(1);
  });

  it('cancels silently while the page is being prepared', async () => {
    const result = start();
    opening.resolve(pdf);
    await screen.findByText('Choose a page');
    fireEvent.click(screen.getByText('Page 1'));
    await waitFor(() => expect(pdf.renderToFile).toHaveBeenCalled());
    fireEvent.keyUp(document, { keyCode: 27 });
    expect(pdf.close).toHaveBeenCalled();
    drawing.reject(new Error('Rendering cancelled'));
    expect(await result).toBeNull();
    await isClosed();
    expect(notify.errorMessage).not.toHaveBeenCalled();
    expect(viewport.resume).toHaveBeenCalledTimes(1);
  });

  it('closes and says so when the file cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = start();
    opening.reject(new Error('bad file'));
    expect(await result).toBeNull();
    await isClosed();
    expect(notify.errorMessage).toHaveBeenCalledTimes(1);
  });
});
