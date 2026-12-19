import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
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

const button = (name) =>
  screen.getByRole('button', { name: `Sign in with ${name}` });

afterEach(() => {
  vi.restoreAllMocks();
  signInWithPopup.mockReset();
});

describe('SignInModal popup handling', () => {
  it('opens no popup until sign-in is prepared', async () => {
    let finish;
    const prepareSignIn = () => new Promise((resolve) => (finish = resolve));
    signInWithPopup.mockReturnValue(new Promise(() => {}));
    render(
      <SignInModal isOpen onClose={vi.fn()} prepareSignIn={prepareSignIn} />
    );

    expect(button('Google')).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(button('Google'));
    expect(signInWithPopup).not.toHaveBeenCalled();

    await act(async () => finish());
    expect(button('Google')).toHaveAttribute('aria-disabled', 'false');
    fireEvent.click(button('Google'));
    expect(signInWithPopup).toHaveBeenCalledTimes(1);
  });

  it.each(['Google', 'Microsoft', 'Apple'])(
    'asks the user to click again when the %s popup is blocked',
    async (provider) => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      const error = Object.assign(new Error('blocked'), {
        code: 'auth/popup-blocked'
      });
      signInWithPopup.mockRejectedValue(error);
      const onNotification = vi.fn();
      const onClose = vi.fn();
      render(
        <SignInModal isOpen onClose={onClose} onNotification={onNotification} />
      );

      await act(async () => fireEvent.click(button(provider)));

      expect(onNotification).toHaveBeenCalledWith(
        'error',
        expect.stringContaining('click the sign-in button again')
      );
      expect(logged).toHaveBeenCalledWith(error); // still reaches Sentry
      expect(onClose).not.toHaveBeenCalled();
    }
  );

  it('still closes after successful sign-in even if onSuccess throws (e.g. failed save)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    signInWithPopup.mockResolvedValue({
      user: {
        uid: 'u1',
        email: 'u1@example.com',
        metadata: { creationTime: 't1', lastSignInTime: 't2' }
      }
    });
    const onClose = vi.fn();
    const onSuccess = vi.fn().mockRejectedValue(new Error('scene-too-large'));
    render(<SignInModal isOpen onClose={onClose} onSuccess={onSuccess} />);

    await act(async () => fireEvent.click(button('Google')));

    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
