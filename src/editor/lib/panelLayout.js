import useStore from '@/store';

// Side panel layout by window width (#2338). The same widths are written out
// in the media queries of Main, RightPanel and scenegraph.scss.

export const PANEL_WIDTH_PX = 370;

// A panel covers the whole window, so the docks under it needn't make room.
export const PHONE_QUERY = '(max-width: 767px)';

// Both panels open would leave too little of the scene between them.
export const ONE_PANEL_QUERY = '(max-width: 1099px)';

export const matchesMedia = (query) =>
  !!globalThis.window?.matchMedia?.(query).matches;

const bothOpen = (state) => state.leftPanelVisible && state.rightPanelVisible;

/**
 * Starts a phone with both panels hidden, and keeps at most one open in a
 * narrow window: opening one hides the other, whoever opens it.
 *
 * @returns {Function} stops it
 */
export function startPanelLayout() {
  if (!globalThis.window?.matchMedia) return () => {};
  const phone = window.matchMedia(PHONE_QUERY);
  const onePanel = window.matchMedia(ONE_PANEL_QUERY);

  const onWidthChange = () => {
    if (phone.matches) {
      useStore.setState({ leftPanelVisible: false, rightPanelVisible: false });
    } else if (onePanel.matches && bothOpen(useStore.getState())) {
      useStore.setState({ rightPanelVisible: false });
    }
  };
  onWidthChange();
  phone.addEventListener('change', onWidthChange);
  onePanel.addEventListener('change', onWidthChange);

  const unsubscribe = useStore.subscribe((state, previous) => {
    if (!onePanel.matches || !bothOpen(state) || bothOpen(previous)) return;
    // The one that was open already makes way; opened together, the right one.
    useStore.setState(
      previous.rightPanelVisible || !previous.leftPanelVisible
        ? { rightPanelVisible: false }
        : { leftPanelVisible: false }
    );
  });

  return () => {
    phone.removeEventListener('change', onWidthChange);
    onePanel.removeEventListener('change', onWidthChange);
    unsubscribe();
  };
}
