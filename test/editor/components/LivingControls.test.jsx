import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import {
  LivingDisplay,
  LivingEnvironment
} from '@/editor/components/elements/LivingControls.jsx';
import { CITY_DEFAULTS, citySettings } from '@/living/settings.js';

const show = () =>
  render(
    <IntlProvider locale="en">
      <LivingDisplay />
      <LivingEnvironment />
    </IntlProvider>
  );

describe('Living Cities inspector controls', () => {
  afterEach(() => {
    cleanup();
    citySettings.setState(citySettings.getInitialState(), true);
    localStorage.removeItem('3dstreet-living-display');
  });

  it('hides city options outside the active native preview', () => {
    const { container } = show();
    expect(container.childElementCount).toBe(0);
  });

  it('labels every device preference and resets without changing the weather', () => {
    citySettings.setState({ active: true, season: 'summer', surface: 'wet' });
    show();
    for (const [key, value] of Object.entries(CITY_DEFAULTS)) {
      const input = document.getElementById('living-' + key);
      expect(input.checked).toBe(value);
      expect(input.labels[0].textContent.trim().length).toBeGreaterThan(0);
    }
    fireEvent.click(screen.getByLabelText('City shadows'));
    expect(screen.queryByLabelText('High-resolution shadows')).toBeNull();
    fireEvent.click(screen.getByLabelText('Ambient occlusion'));
    expect(citySettings.getState().display.occlusion).toBe(false);
    fireEvent.click(screen.getByLabelText('Buildings'));
    expect(screen.queryByLabelText('Facade detail')).toBeNull();
    fireEvent.click(screen.getByText('Reset defaults'));
    expect(citySettings.getState()).toMatchObject({
      display: CITY_DEFAULTS,
      season: 'summer',
      surface: 'wet'
    });
    expect(JSON.parse(localStorage.getItem('3dstreet-living-display'))).toEqual(
      CITY_DEFAULTS
    );
  });
});
