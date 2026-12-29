import posthog from 'posthog-js';
import { ProfileButton } from '@shared/auth/components';
import useStore from '@/store';
import { useAuthContext } from '../../../contexts';
import styles from './AccountButton.module.scss';

/** The profile menu, top right in the editor and the viewer. */
export const AccountButton = () => {
  const { currentUser, isLoading } = useAuthContext() || {};
  const setModal = useStore((state) => state.setModal);
  const openSettings = useStore((state) => state.openSettings);
  return (
    <ProfileButton
      className={styles.account}
      currentUser={currentUser}
      isLoading={isLoading}
      onClick={() => {
        if (isLoading) return;
        posthog.capture('profile_button_clicked', {
          is_logged_in: !!currentUser
        });
      }}
      tooltipSide="bottom"
      showHoverCard
      onSignIn={() => setModal('signin')}
      onOpenSettings={openSettings}
    />
  );
};
