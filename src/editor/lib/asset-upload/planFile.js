/**
 * PDF input for the asset upload flow (#2278, docs/plan-layers.md).
 *
 * A PDF is never stored: one page is drawn to an image in the browser and
 * that image is uploaded like any other. pdf.js loads on first use.
 */
import { FILE_PICKER_ACCEPT, isAcceptedAssetFile } from '@shared/asset-upload';
import { planMessage } from '../planMessages.js';
import usePdfPageStore from '../../state/pdfPageStore.js';

export const PDF_EXT = '.pdf';

/** What the editor's file pickers and drops take: every asset, and PDFs. */
export const SCENE_FILE_ACCEPT = `${FILE_PICKER_ACCEPT},${PDF_EXT}`;

export function isPdfFile(file) {
  return (
    file?.type === 'application/pdf' ||
    !!file?.name?.toLowerCase().endsWith(PDF_EXT)
  );
}

export function isAcceptedSceneFile(file) {
  return isPdfFile(file) || isAcceptedAssetFile(file);
}

/**
 * One page of a PDF as an image File, asking which when there are several.
 * PdfPageModal is open from start to finish and shows what is happening.
 * Resolves to null when the user cancels or the file can't be read (they
 * have been told).
 */
export async function pdfToImageFile(file) {
  const { open, choosePage, close } = usePdfPageStore.getState();
  const signal = open(file.name);
  // pdf.js draws in short slices, one per animation frame, so a heavy scene
  // redrawing behind the dialog slows it down many times over.
  const viewport = AFRAME.scenes[0]?.systems['render-on-demand'];
  viewport?.suspend();
  let pdf = null;
  try {
    const { openPdf } = await import('./pdfPages.js');
    signal.throwIfAborted();
    pdf = await openPdf(file);
    signal.throwIfAborted();
    // Closing the file stops a page being drawn.
    signal.addEventListener('abort', () => pdf.close());
    const pageNumber = await choosePage(signal, pdf);
    if (!pageNumber) return null;
    const image = await pdf.renderToFile(pageNumber);
    signal.throwIfAborted();
    return image;
  } catch (error) {
    if (signal.aborted) return null;
    const isLocked = error?.name === 'PasswordException';
    if (isLocked) console.warn('PDF needs a password:', error);
    else console.error('Reading a PDF failed:', error);
    STREET.notify.errorMessage(
      planMessage(isLocked ? 'pdfPassword' : 'pdfUnreadable')
    );
    return null;
  } finally {
    close(signal);
    viewport?.resume();
    pdf?.close();
  }
}
