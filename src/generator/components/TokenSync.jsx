/**
 * TokenSync - Syncs the token profile, the team library generations are
 * saved to and the AI models the user's teams allow into window.authState for vanilla JS access
 */
import { useEffect } from 'react';
import { useAuthContext } from '../../editor/contexts';
import { generationLibraryOrgId } from '@shared/utils/generationLibrary';
import { allowedAiModelsOf } from '@shared/utils/aiModelPolicy.js';
import { ALLOWED_MODELS_EVENT } from '../allowed-models.js';

const TokenSync = () => {
  const { currentUser, tokenProfile } = useAuthContext();
  const libraryOrgId = generationLibraryOrgId(currentUser);

  useEffect(() => {
    if (window.authState) window.authState.libraryOrgId = libraryOrgId;
  }, [libraryOrgId]);

  // As a string, so that only a change of the list is announced.
  const allowedModels = JSON.stringify(allowedAiModelsOf(currentUser));
  useEffect(() => {
    if (!window.authState) return;
    window.authState.allowedAiModels = JSON.parse(allowedModels);
    window.dispatchEvent(new Event(ALLOWED_MODELS_EVENT));
  }, [allowedModels]);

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
