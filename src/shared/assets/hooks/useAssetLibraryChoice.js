/**
 * Which asset library a panel shows (#1267 Phase 4): the user's own assets
 * (null) or an active team's (orgId).
 *
 * First shown: `defaultLibrary` (e.g. the open team scene's team), else the
 * user's active team (the team switcher, docs/settings.md), else their own.
 * Once the user picks one, the pick wins for the life of the component, or
 * for as long as the host keeps it: pass `pick` (undefined = none yet) and
 * `onPick` to store it outside a component that unmounts.
 *
 * Used inside AssetsPanelBody, and by a host that draws its own library
 * switch (the editor's Assets panel puts it in its source pill) and passes
 * the result back as AssetsPanelBody's controlled `library`.
 */
import { useState } from 'react';
import posthog from 'posthog-js';
import { useAuthContext } from '@shared/contexts';
import { libraryTeams } from '../teamLibrary.js';

const useAssetLibraryChoice = (
  defaultLibrary = null,
  { pick, onPick } = {}
) => {
  const { currentUser } = useAuthContext();
  const teams = libraryTeams(currentUser?.orgs);
  const [ownPick, setOwnPick] = useState(undefined);
  const chosenLibrary = onPick ? pick : ownPick;
  const wanted =
    chosenLibrary === undefined
      ? (defaultLibrary ?? currentUser?.activeOrgId ?? null)
      : chosenLibrary;
  const library = teams.some((org) => org.orgId === wanted) ? wanted : null;
  const libraryTeam = teams.find((org) => org.orgId === library) || null;

  const chooseLibrary = (orgId) => {
    (onPick || setOwnPick)(orgId || null);
    posthog.capture('assets_library_switched', {
      library: orgId ? 'team' : 'personal'
    });
  };

  return { library, libraryTeam, teams, chooseLibrary };
};

export default useAssetLibraryChoice;
