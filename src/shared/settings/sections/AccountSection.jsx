/**
 * Settings > Account (docs/settings.md): what's private to the user. How
 * they sign in (and Log out), then their own plan and tokens
 * (BillingSection). Their public @username is under Profile.
 */
import { FormattedMessage } from 'react-intl';
import { signOut } from 'firebase/auth';
import posthog from 'posthog-js';
import { auth } from '@shared/services/firebase';
import { useAuthContext } from '@shared/contexts';
import { Button } from '@shared/components/Button';
import {
  renderProfileIcon,
  getAuthProviderName
} from '@shared/auth/components';
import { useSettingsHost } from '../SettingsHost';
import { BillingSection } from './BillingSection';
import styles from '../team/TeamSection.module.scss';

export function AccountSection() {
  const { currentUser, setCurrentUser } = useAuthContext();
  const { close } = useSettingsHost();

  const logOut = async () => {
    close();
    await signOut(auth);
    posthog.reset();
    setCurrentUser(null);
  };

  return (
    <div className={styles.wrapper}>
      <h3 className={styles.sectionTitle}>
        <FormattedMessage
          id="settings.signInTitle"
          defaultMessage="Signed in as"
        />
      </h3>
      <div className={styles.accountRow}>
        {renderProfileIcon(currentUser)}
        <div className={styles.who}>
          <span className={styles.name}>
            {currentUser?.displayName || currentUser?.email}
          </span>
          <span className={styles.muted}>
            {currentUser?.displayName ? `${currentUser.email} · ` : ''}
            <FormattedMessage
              id="profileModal.signedInWith"
              defaultMessage="Signed in with {provider}"
              values={{ provider: getAuthProviderName(currentUser) }}
            />
          </span>
        </div>
        <Button variant="toolbtn" onClick={logOut}>
          <FormattedMessage id="profileModal.logOut" defaultMessage="Log Out" />
        </Button>
      </div>
      <BillingSection />
    </div>
  );
}
