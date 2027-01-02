import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { sendSignInLinkToEmail, signInWithEmailLink } from 'firebase/auth';
import { SignInModal } from '@shared/auth/components/SignInModal';
import {
  captureEmailLink,
  emailLinkReturnUrl,
  getLandedEmailLink,
  getPendingEmail,
  setPendingEmail
} from '@shared/auth/emailLinkLanding';

vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: class {},
  OAuthProvider: class {
    addScope() {}
  },
  sendSignInLinkToEmail: vi.fn(),
  signInWithEmailLink: vi.fn(),
  signInWithPopup: vi.fn(),
  signOut: vi.fn()
}));

const EMAIL = 'planner+qa1@agency.example';
const LINK_PARAMS = 'apiKey=k&oobCode=secret&mode=signIn&lang=en';
const user = {
  uid: 'u1',
  email: EMAIL,
  metadata: { creationTime: 't1', lastSignInTime: 't2' }
};
const authError = (code) => Object.assign(new Error(code), { code });

/** A Firebase auth stand-in whose sign-in state the test sets. */
const fakeAuth = () => {
  const listeners = new Set();
  return {
    currentUser: null,
    authStateReady: async () => {},
    onAuthStateChanged(listener) {
      listeners.add(listener);
      listener(this.currentUser);
      return () => listeners.delete(listener);
    },
    signIn() {
      this.currentUser = user;
      listeners.forEach((listener) => listener(user));
    }
  };
};

const submit = async (email, button) => {
  fireEvent.change(screen.getByLabelText('Email address'), {
    target: { value: email }
  });
  await act(async () =>
    fireEvent.click(screen.getByRole('button', { name: button }))
  );
};

const land = (path = '/') => {
  window.history.replaceState(null, '', path);
  const url = new URL(emailLinkReturnUrl());
  window.history.replaceState(
    null,
    '',
    `${url.pathname}${url.search}&${LINK_PARAMS}`
  );
  captureEmailLink();
};

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv('EMAIL_LINK_SIGN_IN', 'true');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  window.history.replaceState(null, '', '/');
  captureEmailLink();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  sendSignInLinkToEmail.mockReset();
  signInWithEmailLink.mockReset();
});

describe('email sign-in link URL', () => {
  it('returns to the same page and hash, without the sign-in code', () => {
    land('/scenes/abc?viewer=true#invite=i1');
    expect(window.location.pathname).toBe('/scenes/abc');
    expect(window.location.search).toBe('?viewer=true');
    expect(window.location.hash).toBe('#invite=i1');
    expect(getLandedEmailLink()).toContain('oobCode=secret');
  });

  it('leaves out a hash too long to email', () => {
    const url = emailLinkReturnUrl(`http://localhost/#${'x'.repeat(5000)}`);
    expect(url).toBe('http://localhost/?emailSignIn=1');
  });

  it('ignores other links with the same parameters', () => {
    window.history.replaceState(null, '', `/?${LINK_PARAMS}`);
    captureEmailLink();
    expect(getLandedEmailLink()).toBeNull();
    expect(window.location.search).toBe(`?${LINK_PARAMS}`);
  });

  it('forgets an unused address after an hour', () => {
    vi.useFakeTimers();
    setPendingEmail(EMAIL);
    vi.advanceTimersByTime(59 * 60 * 1000);
    expect(getPendingEmail()).toBe(EMAIL);
    vi.advanceTimersByTime(2 * 60 * 1000);
    expect(getPendingEmail()).toBeNull();
    expect(localStorage).toHaveLength(0);
  });
});

describe('SignInModal, email link', () => {
  it('is hidden unless the build turns it on', () => {
    vi.stubEnv('EMAIL_LINK_SIGN_IN', 'false');
    render(<SignInModal isOpen onClose={vi.fn()} />);
    expect(screen.queryByLabelText('Email address')).toBeNull();
  });

  it('sends a link, then finishes here once another tab signs in', async () => {
    const auth = fakeAuth();
    const onClose = vi.fn();
    const onSuccess = vi.fn();
    render(
      <SignInModal
        isOpen
        firebaseAuth={auth}
        onClose={onClose}
        onSuccess={onSuccess}
      />
    );
    await submit(EMAIL, 'Send sign-in link');
    expect(sendSignInLinkToEmail).toHaveBeenCalledWith(auth, EMAIL, {
      url: 'http://localhost:3000/?emailSignIn=1',
      handleCodeInApp: true
    });
    expect(screen.getByText('Check your email')).toBeInTheDocument();
    expect(screen.getByText(EMAIL)).toBeInTheDocument();
    expect(getPendingEmail()).toBe(EMAIL);
    expect(onSuccess).not.toHaveBeenCalled();

    await act(async () => auth.signIn());
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('lets the user resend only after a wait', async () => {
    vi.useFakeTimers();
    render(<SignInModal isOpen firebaseAuth={fakeAuth()} onClose={vi.fn()} />);
    await submit(EMAIL, 'Send sign-in link');
    const resend = screen.getByRole('button', { name: /Resend link/ });
    await act(async () => fireEvent.click(resend));
    expect(sendSignInLinkToEmail).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 30; i++) {
      await act(async () => vi.advanceTimersByTime(1000));
    }
    await act(async () => fireEvent.click(resend));
    expect(sendSignInLinkToEmail).toHaveBeenCalledTimes(2);
  });

  it('keeps the form and says why when the link was not sent', async () => {
    sendSignInLinkToEmail.mockRejectedValue(
      authError('auth/too-many-requests')
    );
    render(<SignInModal isOpen firebaseAuth={fakeAuth()} onClose={vi.fn()} />);
    await submit(EMAIL, 'Send sign-in link');
    expect(screen.getByRole('alert')).toHaveTextContent('Too many');
    expect(screen.getByLabelText('Email address')).toHaveValue(EMAIL);
    expect(getPendingEmail()).toBeNull();
  });

  it('opens by itself to finish a link, and forgets the address', async () => {
    setPendingEmail(EMAIL);
    land();
    const link = getLandedEmailLink();
    signInWithEmailLink.mockResolvedValue({ user });
    const auth = fakeAuth();
    const onClose = vi.fn();
    await act(async () =>
      render(
        <SignInModal isOpen={false} firebaseAuth={auth} onClose={onClose} />
      )
    );
    expect(signInWithEmailLink).toHaveBeenCalledWith(auth, EMAIL, link);
    expect(screen.getByText('You’re signed in')).toBeInTheDocument();
    expect(getPendingEmail()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Continue here' }));
    expect(screen.queryByText('You’re signed in')).toBeNull();
    // The app didn't open the dialog, so it has nothing to close.
    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks for the address on another device, and lets it be corrected', async () => {
    land();
    signInWithEmailLink
      .mockRejectedValueOnce(authError('auth/invalid-email'))
      .mockResolvedValueOnce({ user });
    await act(async () =>
      render(
        <SignInModal
          isOpen={false}
          firebaseAuth={fakeAuth()}
          onClose={vi.fn()}
        />
      )
    );
    expect(signInWithEmailLink).not.toHaveBeenCalled();
    await submit('typo@agency.example', 'Sign in');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await submit(EMAIL, 'Sign in');
    expect(screen.queryByText('Confirm your email')).toBeNull();
  });

  it('offers a new link when this one expired', async () => {
    setPendingEmail(EMAIL);
    land();
    signInWithEmailLink.mockRejectedValue(
      authError('auth/expired-action-code')
    );
    await act(async () =>
      render(
        <SignInModal
          isOpen={false}
          firebaseAuth={fakeAuth()}
          onClose={vi.fn()}
        />
      )
    );
    expect(screen.getByRole('alert')).toHaveTextContent('expired');
    await submit(EMAIL, 'Send sign-in link');
    expect(screen.getByText('Check your email')).toBeInTheDocument();
  });
});
