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
 * Resolves to null when the user cancels or the file can't be read (they
 * have been told).
 */
export async function pdfToImageFile(file) {
  let pdf = null;
  try {
    STREET.notify.infoMessage(planMessage('readingPdf'));
    const { openPdf } = await import('./pdfPages.js');
    pdf = await openPdf(file);
    const pageNumber =
      pdf.pageCount > 1
        ? await usePdfPageStore.getState().ask(pdf, file.name)
        : 1;
    if (!pageNumber) return null;
    return await pdf.renderToFile(pageNumber);
  } catch (error) {
    const isLocked = error?.name === 'PasswordException';
    if (isLocked) console.warn('PDF needs a password:', error);
    else console.error('Reading a PDF failed:', error);
    STREET.notify.errorMessage(
      planMessage(isLocked ? 'pdfPassword' : 'pdfUnreadable')
    );
    return null;
  } finally {
    pdf?.close();
  }
}
