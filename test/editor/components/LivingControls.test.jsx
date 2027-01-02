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

  it('marks only the active Living Cities environment controls as beta', () => {
    citySettings.setState({ active: true });
    show();
    expect(screen.getByText('Living Cities').textContent).toContain('Beta');
  });

  it('shows the map build date without shifting it into the previous local day', () => {
    citySettings.setState({ active: true, built: '2026-11-30' });
    const { container } = render(
      <IntlProvider locale="en-US" timeZone="America/Los_Angeles">
        <LivingDisplay />
      </IntlProvider>
    );
    const time = container.querySelector('time');
    expect(time.dateTime).toBe('2026-11-30');
    expect(time.parentElement.textContent).toBe('Map built Nov 30, 2026');
  });

  it('omits the date when the source has no build date', () => {
    citySettings.setState({ active: true });
    const { container } = show();
    expect(container.querySelector('time')).toBeNull();
    expect(screen.queryByText(/Map built/)).toBeNull();
  });

  it('only applies a valid local time on request, keeping the scene sun limits', () => {
    citySettings.setState({
      active: true,
      city: { name: 'Boston', timeZone: 'America/New_York' },
      origin: { latitude: 42.3554, longitude: -71.0605 }
    });
    const applied = [];
    render(
      <IntlProvider locale="en">
        <LivingEnvironment
          night={false}
          onSetSun={(value) => applied.push(value)}
        />
      </IntlProvider>
    );
    const input = screen.getByLabelText('Local date and time in Boston');
    expect(screen.getByText('By date')).toBeTruthy();
    const change = (value) => fireEvent.change(input, { target: { value } });
    change('2026-03-08T02:10');
    expect(screen.getByText('Set scene sun').closest('button').disabled).toBe(
      true
    );
    change('2026-12-30T07:40');
    expect(applied).toHaveLength(0);
    fireEvent.click(screen.getByText('Set scene sun'));
    expect(applied[0]).toMatchObject({ elevation: 10, night: false });
    change('2026-12-30T19:30');
    fireEvent.click(screen.getByText('Use Night preset'));
    expect(applied[1]).toMatchObject({ hour: 19.5, night: true });
    expect(citySettings.getState().solar.day).toEqual(applied[0]);
    expect(applied[1].altitude).toBeLessThan(-20);
    change('2026-07-01T12:15');
    expect(citySettings.getState().solar.day).toEqual(applied[0]);
    fireEvent.click(screen.getByText('Set scene sun'));
    expect(citySettings.getState().solar.day.foliage).toEqual([1, 0, 0, 1]);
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
    expect(citySettings.getState().display.skyline).toBe(false);
    fireEvent.click(screen.getByLabelText('Distant skyline'));
    expect(citySettings.getState().display.skyline).toBe(true);
    fireEvent.click(screen.getByLabelText('Depth of field'));
    expect(citySettings.getState().display).toMatchObject({
      depthOfField: true,
      bloom: false
    });
    fireEvent.click(screen.getByLabelText('Bloom'));
    expect(citySettings.getState().display.bloom).toBe(true);
    fireEvent.click(screen.getByLabelText('Sharpen detail'));
    expect(citySettings.getState().display.sharpen).toBe(true);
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

  it('restores full static detail without starting or stopping motion', () => {
    citySettings.setState({ active: true });
    show();
    fireEvent.click(screen.getByLabelText('Trees'));
    fireEvent.click(screen.getByLabelText('City shadows'));
    fireEvent.click(screen.getByText('Full detail'));
    expect(citySettings.getState().display).toMatchObject({
      trees: true,
      shadows: true,
      fineShadows: true,
      depthOfField: true,
      bloom: true,
      sharpen: true,
      skyline: true,
      wind: false,
      traffic: false
    });
    fireEvent.click(screen.getByLabelText('Tree and water motion'));
    fireEvent.click(screen.getByText('Full detail'));
    expect(citySettings.getState().display).toMatchObject({
      wind: true,
      traffic: false
    });
    fireEvent.click(screen.getByText('Reset defaults'));
    expect(citySettings.getState().display).toEqual(CITY_DEFAULTS);
  });
});
