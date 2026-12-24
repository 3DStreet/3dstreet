import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { signInWithPopup } from 'firebase/auth';
import { SignInModal } from '@shared/auth/components/SignInModal';

vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: class {},
  OAuthProvider: class {
    addScope() {}
  },
  signInWithPopup: vi.fn(),
  signOut: vi.fn()
}));

const LAST_KEY = '3dstreet.lastSignInProvider';
const button = (name) =>
  screen.getByRole('button', { name: new RegExp(`Continue with ${name}`) });
const click = (name) => act(async () => fireEvent.click(button(name)));
const authError = (code) => Object.assign(new Error(code), { code });
const user = {
  uid: 'u1',
  email: 'u1@example.com',
  metadata: { creationTime: 't1', lastSignInTime: 't2' }
};
const deferred = () => {
  const result = {};
  result.promise = new Promise((resolve, reject) =>
    Object.assign(result, { resolve, reject })
  );
  return result;
};

let logged;
beforeEach(() => {
  localStorage.clear();
  logged = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  signInWithPopup.mockReset();
});

describe('SignInModal', () => {
  it('opens no popup until sign-in is prepared', async () => {
    const prepared = deferred();
    const prepareSignIn = () => prepared.promise;
    signInWithPopup.mockReturnValue(new Promise(() => {}));
    render(
      <SignInModal isOpen onClose={vi.fn()} prepareSignIn={prepareSignIn} />
    );

    expect(button('Google')).toHaveAttribute('aria-disabled', 'true');
    await click('Google');
    expect(signInWithPopup).not.toHaveBeenCalled();

    await act(async () => prepared.resolve());
    expect(button('Google')).toHaveAttribute('aria-disabled', 'false');
    await click('Google');
    expect(signInWithPopup).toHaveBeenCalledTimes(1);
  });

  it.each(['{Enter}', ' '])('activates from the keyboard (%j)', async (key) => {
    signInWithPopup.mockReturnValue(new Promise(() => {}));
    render(<SignInModal isOpen onClose={vi.fn()} />);
    button('Apple').focus();
    await userEvent.keyboard(key);
    expect(signInWithPopup).toHaveBeenCalledTimes(1);
  });

  it('is translated', () => {
    localStorage.setItem('locale', 'fr');
    render(<SignInModal isOpen onClose={vi.fn()} />);
    expect(
      screen.getByRole('button', { name: 'Continuer avec Google' })
    ).toBeInTheDocument();
  });

  it('opens one popup at a time and marks the clicked button busy', async () => {
    signInWithPopup.mockReturnValue(new Promise(() => {}));
    const Overlay = () => <div>overlay</div>;
    render(<SignInModal isOpen onClose={vi.fn()} LoadingComponent={Overlay} />);
    await click('Google');
    await click('Google');
    await click('Microsoft');
    expect(signInWithPopup).toHaveBeenCalledTimes(1);
    expect(button('Google')).toHaveAttribute('aria-busy', 'true');
    expect(button('Microsoft')).toHaveAttribute('aria-busy', 'false');
    expect(screen.queryByText('overlay')).toBeNull();
  });

  it('frees the buttons soon after focus returns, and still finishes a late success', async () => {
    vi.useFakeTimers();
    const popup = deferred();
    signInWithPopup.mockReturnValue(popup.promise);
    const onClose = vi.fn();
    render(<SignInModal isOpen onClose={onClose} />);
    await click('Google');

    act(() => {
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
    });
    expect(button('Google')).toHaveAttribute('aria-disabled', 'true');
    act(() => vi.advanceTimersByTime(1000));
    expect(button('Google')).toHaveAttribute('aria-disabled', 'false');

    await act(async () => popup.resolve({ user }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the second provider busy when the abandoned first popup settles', async () => {
    vi.useFakeTimers();
    const first = deferred();
    signInWithPopup
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(new Promise(() => {}));
    render(<SignInModal isOpen onClose={vi.fn()} />);
    await click('Google');
    act(() => {
      window.dispatchEvent(new Event('focus'));
      vi.advanceTimersByTime(1000);
    });
    await click('Microsoft');
    await act(async () => first.reject(authError('auth/internal-error')));
    expect(button('Microsoft')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does nothing more when the dialog was closed before a late success', async () => {
    const popup = deferred();
    signInWithPopup.mockReturnValue(popup.promise);
    const onClose = vi.fn();
    const onSuccess = vi.fn();
    const props = { onClose, onSuccess };
    const { rerender } = render(<SignInModal isOpen {...props} />);
    await click('Google');
    rerender(<SignInModal isOpen={false} {...props} />);
    await act(async () => popup.resolve({ user }));
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each(['Google', 'Microsoft', 'Apple'])(
    'asks in the dialog to click again when the %s popup is blocked',
    async (provider) => {
      const error = authError('auth/popup-blocked');
      signInWithPopup.mockRejectedValue(error);
      const onNotification = vi.fn();
      const onClose = vi.fn();
      render(
        <SignInModal isOpen onClose={onClose} onNotification={onNotification} />
      );
      await click(provider);

      expect(screen.getByRole('alert')).toHaveTextContent(
        'click the sign-in button again'
      );
      expect(onNotification).not.toHaveBeenCalled();
      expect(logged).toHaveBeenCalledWith(error); // still reaches Sentry
      expect(onClose).not.toHaveBeenCalled();
      expect(button(provider)).toHaveAttribute('aria-disabled', 'false');
    }
  );

  it.each(['auth/popup-closed-by-user', 'auth/cancelled-popup-request'])(
    'treats %s as a quiet cancel',
    async (code) => {
      signInWithPopup.mockRejectedValue(authError(code));
      render(<SignInModal isOpen onClose={vi.fn()} />);
      await click('Google');
      expect(screen.queryByRole('alert')).toBeNull();
      expect(logged).not.toHaveBeenCalled();
      expect(button('Google')).toHaveAttribute('aria-disabled', 'false');
    }
  );

  it('shows the overlay only while onSuccess runs, then closes', async () => {
    signInWithPopup.mockResolvedValue({ user });
    const save = deferred();
    const onClose = vi.fn();
    render(
      <SignInModal
        isOpen
        onClose={onClose}
        onSuccess={() => save.promise}
        LoadingComponent={() => <div>overlay</div>}
      />
    );
    await click('Google');
    expect(screen.getByText('overlay')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => save.resolve());
    expect(screen.queryByText('overlay')).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('still closes after successful sign-in even if onSuccess throws (e.g. failed save)', async () => {
    signInWithPopup.mockResolvedValue({ user });
    const onClose = vi.fn();
    const onSuccess = vi.fn().mockRejectedValue(new Error('scene-too-large'));
    render(<SignInModal isOpen onClose={onClose} onSuccess={onSuccess} />);
    await click('Google');
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('remembers the provider after a success and marks it next time', async () => {
    signInWithPopup.mockResolvedValue({ user });
    const { unmount } = render(<SignInModal isOpen onClose={vi.fn()} />);
    expect(screen.queryByText('Last used')).toBeNull();
    await click('Microsoft');
    expect(localStorage.getItem(LAST_KEY)).toBe('microsoft');
    unmount();

    const onAnalytics = vi.fn();
    render(<SignInModal isOpen onClose={vi.fn()} onAnalytics={onAnalytics} />);
    expect(button('Microsoft')).toHaveTextContent('Last used');
    expect(button('Google')).not.toHaveTextContent('Last used');
    await click('Microsoft');
    expect(onAnalytics).toHaveBeenCalledWith('sign_in_provider_clicked', {
      provider: 'microsoft',
      last_used_provider: 'microsoft',
      is_last_used: true
    });
  });

  it('does not remember a provider that failed', async () => {
    signInWithPopup.mockRejectedValue(authError('auth/internal-error'));
    render(<SignInModal isOpen onClose={vi.fn()} />);
    await click('Apple');
    expect(localStorage.getItem(LAST_KEY)).toBeNull();
  });
});
