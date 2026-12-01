/**
 * AdminHomeModal: the 3DStreet Admin hub, opened at `#admin` (or `#admin/`).
 * Links to all admin pages (#admin/teams, #admin/health). Admin-only, so its
 * text is English and not in the i18n catalogs.
 */

import { useEffect, useState } from 'react';
import { auth } from '@shared/services/firebase';
import Modal from '@shared/components/Modal/Modal.jsx';
import { Button } from '@shared/components/Button';
import useStore from '@/store';

const isOpenHash = () => {
  const h = (window.location.hash || '').toLowerCase();
  return h === '#admin' || h === '#admin/';
};

const TOOLS = [
  {
    hash: '#admin/teams',
    title: 'Teams',
    description:
      'Create teams, edit plans, seats or site licenses, renewals & contract links, tokens, and run bulk transfers.'
  },
  {
    hash: '#admin/feed',
    title: 'Feed',
    description:
      'Live feed of what people create, starting with AI outputs (images, videos, meshes, splats), with filters and visibility badges.'
  },
  {
    hash: '#admin/health',
    title: 'System Health',
    description:
      'Live heartbeats, schedules, summaries, and recent runs for all background jobs.'
  }
];

export default function AdminHomeModal() {
  const [open, setOpen] = useState(isOpenHash);
  const [user, setUser] = useState(undefined);
  const [isAdmin, setIsAdmin] = useState(null);

  useEffect(() => {
    const onHashChange = () => setOpen(isOpenHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    setIsAdmin(null);
    return auth.onAuthStateChanged(async (u) => {
      setUser(u || null);
      if (!u) {
        setIsAdmin(false);
        return;
      }
      const token = await u.getIdTokenResult().catch(() => null);
      setIsAdmin(token?.claims.admin === true);
    });
  }, [open]);

  const close = () => {
    setOpen(false);
    if (isOpenHash()) {
      history.replaceState(
        null,
        '',
        window.location.pathname + window.location.search
      );
    }
  };

  if (!open) return null;

  return (
    <Modal isOpen={open} onClose={close} title="3DStreet Admin">
      <div
        style={{ width: 520, maxWidth: '100%', color: '#e5e7eb', fontSize: 13 }}
      >
        {isAdmin === null && <p>Checking access…</p>}
        {isAdmin === false && (
          <div>
            <p style={{ color: '#9ca3af', marginBottom: 12 }}>
              {user
                ? `Signed in as ${user.email || user.uid}. This page requires a 3DStreet Admin account.`
                : '3DStreet Admin only. Sign in with an admin account.'}
            </p>
            {!user && (
              <Button
                onClick={() => {
                  useStore.getState().setModal('signin');
                }}
              >
                Sign in
              </Button>
            )}
          </div>
        )}
        {isAdmin === true && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {TOOLS.map((tool) => (
              <button
                key={tool.hash}
                type="button"
                onClick={() => {
                  window.location.hash = tool.hash;
                }}
                style={{
                  textAlign: 'left',
                  border: '1px solid #2a2a2a',
                  borderRadius: 8,
                  padding: '12px 14px',
                  background: '#1b1b1b',
                  color: '#e5e7eb',
                  cursor: 'pointer'
                }}
              >
                <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>
                  {tool.title}{' '}
                  <span
                    style={{ color: '#6b7280', fontWeight: 400, fontSize: 12 }}
                  >
                    {tool.hash}
                  </span>
                </div>
                <div style={{ color: '#9ca3af', fontSize: 12 }}>
                  {tool.description}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
