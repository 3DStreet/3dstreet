import useStore from '@/store';
import { useSharedLocale } from '@shared/i18n/sharedMessages';
import { viewOnlyText } from './viewOnly.js';

/**
 * Why the open scene can't be edited, in the user's language, or null when it
 * can (#2196). An editing control is disabled while this is set, and shows it
 * as its tooltip.
 */
export function useViewOnlyTip() {
  const reason = useStore((state) => state.viewOnly);
  const holderName = useStore((state) => state.editLock?.holderName);
  useSharedLocale();
  return reason ? viewOnlyText(reason, holderName) : null;
}
