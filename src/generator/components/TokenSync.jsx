/**
 * TokenSync - Syncs the token profile and the team library generations are
 * saved to into window.authState for vanilla JS access
 */
import { useEffect } from 'react';
import { useAuthContext } from '../../editor/contexts';
import { generationLibraryOrgId } from '@shared/utils/generationLibrary';

const TokenSync = () => {
  const { currentUser, tokenProfile } = useAuthContext();
  const libraryOrgId = generationLibraryOrgId(currentUser);

  useEffect(() => {
    if (window.authState) window.authState.libraryOrgId = libraryOrgId;
  }, [libraryOrgId]);

  useEffect(() => {
    // Update window.authState with tokenProfile
    if (window.authState) {
      window.authState.tokenProfile = tokenProfile;
    }

    // Dispatch event so main.js can update button states
    // Use CustomEvent with detail to match mount-auth.js format
    window.dispatchEvent(
      new CustomEvent('authStateChanged', {
        detail: {
          user: window.authState?.currentUser,
          isAuthenticated: !!window.authState?.currentUser
        }
      })
    );
  }, [tokenProfile]);

  return null; // This component doesn't render anything
};

export default TokenSync;
