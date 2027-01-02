# Email-link sign-in

Passwordless sign-in by emailed link
([#2193](https://github.com/3DStreet/3dstreet/issues/2193)), for people whose IT
blocks the Google, Microsoft and Apple options. Prototype, behind a build flag.

## Turning it on

1. Firebase console of the project → Authentication → Sign-in method →
   Email/Password → enable **Email link (passwordless sign-in)**.
2. Authentication → Settings → User account linking → **Link accounts that use
   the same email**, so an address stays one account however it signs in.
3. The app's domain must be in Authentication → Settings → Authorized domains.
4. Build with `EMAIL_LINK_SIGN_IN=true`. It is `true` in
   `config/.env.development` (local, staging) and `false` in
   `config/.env.production`. When off, the form is hidden and links are ignored.

Step 1 also lets anyone create a password account through Firebase's API, under
an address they don't own. So nothing may trust an unverified address: team-domain
Pro checks `hasTrustedEmail` (`public/functions/pro-pass.js`), and invitations
need a verified one. Deploy the functions with that check before step 1 in
production.

The email itself is Firebase's template, in the page's language.

## How it works

| Step                                                 | Code                                         |
| ---------------------------------------------------- | -------------------------------------------- |
| Address form, "Check your email", resend (30 s wait) | `src/shared/auth/components/EmailSignIn.jsx` |
| State of the dialog, finishing a link                | `src/shared/auth/components/SignInModal.jsx` |
| Firebase calls, error messages, analytics            | `src/shared/auth/api/auth.js`                |
| Link URL, pending address                            | `src/shared/auth/emailLinkLanding.js`        |

- **The link returns to the page it was asked from**, marked `?emailSignIn=1`.
  The hash (e.g. `#invite=…`) travels in the query and is put back on arrival;
  a hash over 500 characters is left out.
- **`emailLinkLanding.js` is the first import of every app.** It takes the
  sign-in code out of the address bar before Sentry or PostHog can report the
  URL, and before the app reads its hash.
- **Two tabs.** The link opens in a new tab, and Firebase signs in every tab of
  the browser. The tab that asked may hold an unsaved scene, so that one runs
  `onSuccess` (the save) as soon as it sees the user. The new tab only says so.
- **Another device** doesn't know the address, so it asks for it.
- **The address** is kept in localStorage until sign-in completes or the user
  goes back, and is dropped after an hour.

Events: `sign_in_opened`, `sign_in_provider_clicked` (`provider: 'email'`),
`sign_in_email_link_sent`, `_opened` (`same_browser`), `_failed` (`step`,
`code`), then the usual `user_signed_up` / `sign_in_completed` with
`provider: 'email_link'`. Invitations: `org_members_invited` and
`org_invitation_accepted`.

## Trying it locally

With `npm run emulators` and `npm run start:emulators` no email is sent: the
link is printed in the emulator's log, and listed at
`http://127.0.0.1:9099/emulator/v1/projects/demo-3dstreet/oobCodes`.

## Open before production

- Test with a real agency inbox (Safe Links, quarantine).
- Brand the email. Firebase sends it, not our Postmark code. The console sets the
  sender and domain (Authentication → Templates), but its docs don't list the
  sign-in email's text as editable. For full control, generate the link in a
  function (`generateSignInWithEmailLink`) and send it through Postmark's
  transactional stream; that function needs its own rate limits.
