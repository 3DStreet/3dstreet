/**
 * 3DStreet Admin pages, opened by a URL hash and loaded only then, so they
 * stay out of the main bundle:
 *   #admin         Admin hub (AdminHomeModal)
 *   #admin/health  System Health (JobHealthModal)
 *   #admin/teams   Teams: terms, renewals, tokens, transfers (StaffTeamsModal)
 *   #admin/feed    Live feed of what people create (AdminFeedModal)
 * Each page checks the `admin` claim; the data behind it is admin-only.
 */
import { Suspense, useEffect, useState } from 'react';
import { lazyOrReload } from '../modals/LoadOnOpen';

const lazyPage = (load) =>
  lazyOrReload(load, () => {
    window.location.hash = '';
  });

const AdminHomeModal = lazyPage(() => import('./AdminHomeModal.jsx'));
const PAGES = {
  '#admin': AdminHomeModal,
  '#admin/': AdminHomeModal,
  '#admin/health': lazyPage(() => import('./JobHealthModal.jsx')),
  '#admin/teams': lazyPage(() => import('./StaffTeamsModal.jsx')),
  '#admin/feed': lazyPage(() => import('./AdminFeedModal.jsx'))
};

const pageOf = () => PAGES[(window.location.hash || '').toLowerCase()] || null;

export default function AdminPages() {
  const [Page, setPage] = useState(pageOf);
  useEffect(() => {
    // Kept once loaded: each page follows the hash itself to close.
    const onHashChange = () => setPage((current) => pageOf() || current);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  return Page ? (
    <Suspense fallback={null}>
      <Page />
    </Suspense>
  ) : null;
}
