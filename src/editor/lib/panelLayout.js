import useStore from '@/store';

// Side panel layout by window width (#2338). The same widths are written out
// in the media queries of Main, RightPanel and scenegraph.scss.

export const PANEL_WIDTH_PX = 370;

// A panel covers the whole window, so the docks under it needn't make room.
export const PHONE_QUERY = '(max-width: 767px)';

// Both panels fit, but leave little of the scene between them: not the default.
export const NARROW_QUERY = '(max-width: 1099px)';

export const matchesMedia = (query) =>
  !!globalThis.window?.matchMedia?.(query).matches;

const bothOpen = (state) => state.leftPanelVisible && state.rightPanelVisible;

/**
 * Starts a phone with both panels hidden and a narrow window with only the left
 * one open. On a phone, where a panel is the whole window, opening one then
 * hides the other, whoever opens it; anywhere wider the user may open both.
 *
 * @returns {Function} stops it
 */
export function startPanelLayout() {
  if (!globalThis.window?.matchMedia) return () => {};
  const phone = window.matchMedia(PHONE_QUERY);

  const onPhoneChange = () => {
    if (!phone.matches) return;
    useStore.setState({ leftPanelVisible: false, rightPanelVisible: false });
  };
  onPhoneChange();
  phone.addEventListener('change', onPhoneChange);
  if (matchesMedia(NARROW_QUERY) && bothOpen(useStore.getState())) {
    useStore.setState({ rightPanelVisible: false });
  }

  const unsubscribe = useStore.subscribe((state, previous) => {
    if (!phone.matches || !bothOpen(state) || bothOpen(previous)) return;
    // The one that was open already makes way; opened together, the right one.
    useStore.setState(
      previous.rightPanelVisible || !previous.leftPanelVisible
        ? { rightPanelVisible: false }
        : { leftPanelVisible: false }
    );
  });

  return () => {
    phone.removeEventListener('change', onPhoneChange);
    unsubscribe();
  };
}
