import useStore from '@/store';

/**
 * A click on a row that was already selected: with the Console in the right
 * panel, show the layer's properties, which a second click is likely after.
 * The second click of a double-click is not one: it goes with the first.
 */
export function showPropertiesOnClickAgain(event, wasSelected) {
  if (!wasSelected || event.detail > 1) return;
  const { rightPanelTab, rightPanelVisible, setRightPanelTab } =
    useStore.getState();
  if (rightPanelVisible && rightPanelTab === 'console') {
    setRightPanelTab('properties');
  }
}
