/**
 * The user's pending team invitations (#1267, docs/orgs.md), by their
 * verified email, for the Teams list in Settings. An unverified email can't
 * read invitations (firestore.rules): none then.
 */
import { useEffect, useState } from 'react';
import { invitationState, listMyInvitations } from '@shared/api/orgs';

export function usePendingInvitations(email) {
  const [invitations, setInvitations] = useState([]);
  useEffect(() => {
    if (!email) {
      setInvitations([]);
      return undefined;
    }
    let cancelled = false;
    listMyInvitations(email)
      .then((list) => {
        if (!cancelled) {
          setInvitations(
            list.filter((inv) => invitationState(inv) === 'pending')
          );
        }
      })
      .catch((error) => {
        if (error?.code !== 'permission-denied') {
          console.error('Error loading invitations:', error);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [email]);
  return invitations;
}
