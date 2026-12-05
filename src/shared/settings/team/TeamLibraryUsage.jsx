/**
 * The team asset library's storage (#1267 Phase 4, docs/team-assets.md):
 * the bytes it uses, live, for the Storage tile of the team's Settings page.
 * Its limit is teamLibraryLimit(org) (@shared/assets).
 */
import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@shared/services/firebase';

export function useTeamLibraryBytes(orgId) {
  const [bytesUsed, setBytesUsed] = useState(null);
  useEffect(
    () =>
      onSnapshot(
        doc(db, 'orgs', orgId, 'meta', 'usage'),
        (snapshot) => setBytesUsed(snapshot.data()?.bytesUsed || 0),
        (error) => console.error('Error loading team library usage:', error)
      ),
    [orgId]
  );
  return bytesUsed;
}
