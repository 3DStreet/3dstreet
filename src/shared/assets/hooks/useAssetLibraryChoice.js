/**
 * Which asset library a panel shows (#1267 Phase 4): the user's own assets
 * (null) or an active team's (orgId).
 *
 * First shown: `defaultLibrary` (e.g. the open team scene's team), else the
 * user's active team (the team switcher, docs/settings.md), else their own.
 * Once the user picks one, the pick wins for the life of the component.
 *
 * Used inside AssetsPanelBody, and by a host that draws its own library
 * switch (the editor's Assets panel puts it in its source pill) and passes
 * the result back as AssetsPanelBody's controlled `library`.
 */
import { useState } from 'react';
import posthog from 'posthog-js';
import { useAuthContext } from '@shared/contexts';
import { libraryTeams } from '../teamLibrary.js';

const useAssetLibraryChoice = (defaultLibrary = null) => {
  const { currentUser } = useAuthContext();
  const teams = libraryTeams(currentUser?.orgs);
  const [chosenLibrary, setChosenLibrary] = useState(undefined);
  const wanted =
    chosenLibrary === undefined
      ? (defaultLibrary ?? currentUser?.activeOrgId ?? null)
      : chosenLibrary;
  const library = teams.some((org) => org.orgId === wanted) ? wanted : null;
  const libraryTeam = teams.find((org) => org.orgId === library) || null;

  const chooseLibrary = (orgId) => {
    setChosenLibrary(orgId || null);
    posthog.capture('assets_library_switched', {
      library: orgId ? 'team' : 'personal'
    });
  };

  return { library, libraryTeam, teams, chooseLibrary };
};

export default useAssetLibraryChoice;
