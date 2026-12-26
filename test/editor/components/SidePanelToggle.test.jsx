import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { SidePanelToggle } from '@/editor/components/elements/SidePanelToggle';
import useStore from '@/store';

const visible = () => {
  const { leftPanelVisible, rightPanelVisible } = useStore.getState();
  return [leftPanelVisible, rightPanelVisible];
};

beforeEach(() => {
  useStore.setState({ leftPanelVisible: true, rightPanelVisible: true });
});

describe('the side panel toggles', () => {
  it('each hide and show their own panel only', () => {
    render(
      <IntlProvider locale="en">
        <SidePanelToggle side="left" />
        <SidePanelToggle side="right" />
      </IntlProvider>
    );
    fireEvent.click(screen.getByLabelText('Hide left panel'));
    expect(visible()).toEqual([false, true]);
    fireEvent.click(screen.getByLabelText('Hide right panel'));
    expect(visible()).toEqual([false, false]);
    fireEvent.click(screen.getByLabelText('Show left panel'));
    expect(visible()).toEqual([true, false]);
  });
});

describe('toggling both panels', () => {
  it('hides whatever is showing, and shows both once both are hidden', () => {
    const { togglePanelsVisible } = useStore.getState();
    useStore.setState({ leftPanelVisible: false });
    togglePanelsVisible();
    expect(visible()).toEqual([false, false]);
    togglePanelsVisible();
    expect(visible()).toEqual([true, true]);
    togglePanelsVisible();
    expect(visible()).toEqual([false, false]);
  });
});

describe('opening a tab of the right panel', () => {
  it('shows that panel and leaves the left one as it was', () => {
    useStore.setState({ leftPanelVisible: false, rightPanelVisible: false });
    useStore.getState().openRightPanelTab('console');
    expect(visible()).toEqual([false, true]);
    expect(useStore.getState().rightPanelTab).toBe('console');
  });
});
