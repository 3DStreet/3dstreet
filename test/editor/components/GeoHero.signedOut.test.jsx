/**
 * The Geospatial panel's call to action: signed out means "sign in to get
 * tokens", never "out of tokens".
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { GeoHero } from '@/editor/components/elements/GeoSidebar.jsx';

const show = (props) => {
  const onAdd = vi.fn();
  const onUpgrade = vi.fn();
  render(
    <IntlProvider locale="en" messages={{}}>
      <GeoHero {...props} onAdd={onAdd} onUpgrade={onUpgrade} />
    </IntlProvider>
  );
  return { onAdd, onUpgrade };
};

afterEach(cleanup);

describe('GeoHero', () => {
  it('asks a signed-out visitor to sign in', () => {
    const { onAdd, onUpgrade } = show({ isSignedIn: false });
    expect(screen.queryByText(/out of free geo tokens/)).toBeNull();
    expect(screen.getByText(/New accounts get 3 free geo tokens/)).toBeTruthy();
    fireEvent.click(screen.getByText('Sign in to add a location'));
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onUpgrade).not.toHaveBeenCalled();
  });

  it('says out of tokens only to a signed-in user with none', () => {
    const { onUpgrade } = show({ isSignedIn: true, geoToken: 0 });
    expect(screen.getByText(/out of free geo tokens/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button'));
    expect(onUpgrade).toHaveBeenCalledTimes(1);
  });

  it('claims nothing while tokens are loading', () => {
    show({ isSignedIn: true, geoToken: undefined });
    expect(screen.queryByText(/geo tokens/)).toBeNull();
  });
});
