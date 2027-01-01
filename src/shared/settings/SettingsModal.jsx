/* global VERSION */
/**
 * Settings (Kieran's review, docs/settings.md), opened from the profile
 * menu: the sections are listed on the left (tabs on a phone):
 *   Account      private: how they sign in (Log out), their own plan and
 *                tokens, and which team pays their AI
 *   Profile      public: the @username (a picture and more later)
 *   Teams        one entry per team (its page: usage, members, what
 *                members can edit), then pending invitations, which open
 *                the invitation
 * The version is at the foot of the section list.
 * Shared by the editor and the generator; each passes what's app-specific
 * (SettingsHost.js).
 *
 * Props:
 *   isOpen, onClose
 *   section          { id: 'account' | 'profile' | 'team', orgId? } and
 *                    onSectionChange(section); the older 'billing' opens
 *                    Account, or with an orgId the team's page
 *   notify, onUpgrade, onOpenInvitation, onOpenTeamScenes   see SettingsHost.js
 *   loadMessages     for an app without a react-intl IntlProvider (the
 *                    generator): () => Promise<{ [locale]: messages }>
 */
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { IntlContext, IntlProvider, useIntl } from 'react-intl';
import posthog from 'posthog-js';
import Modal from '@shared/components/Modal/Modal.jsx';
import { ConfirmModal } from '@shared/components/ConfirmModal';
import { useAuthContext } from '@shared/contexts';
import { getActiveLocale } from '@shared/utils/format';
import classNames from 'classnames';
import { parseSettingsHash, settingsHash } from '../../tested/settings-hash.js';
import { SettingsHostContext } from './SettingsHost';
import { settingsMessages } from './settingsMessages';
import { AccountSection } from './sections/AccountSection';
import { PublicProfileSection } from './sections/PublicProfileSection';
import { usePendingInvitations } from './usePendingInvitations';
import { TeamSection } from './team/TeamSection';
import styles from './SettingsModal.module.scss';

function SettingsPanel({
  isOpen,
  section,
  onSectionChange,
  onClose,
  notify,
  onUpgrade,
  onOpenInvitation,
  onOpenTeamScenes
}) {
  const intl = useIntl();
  const { currentUser } = useAuthContext();
  const [confirmState, setConfirmState] = useState(null);

  const confirm = useCallback(
    (options) =>
      new Promise((resolve) => setConfirmState({ ...options, resolve })),
    []
  );
  const settle = (answer) => {
    confirmState?.resolve(answer);
    setConfirmState(null);
  };

  const host = useMemo(
    () => ({
      notify,
      confirm,
      onUpgrade,
      onOpenInvitation,
      onOpenTeamScenes,
      close: onClose
    }),
    [notify, confirm, onUpgrade, onOpenInvitation, onOpenTeamScenes, onClose]
  );

  const teams = currentUser?.orgs || [];
  // A section of a team the user left (or never had) shows Account.
  const team = section?.orgId
    ? teams.find((org) => org.orgId === section.orgId)
    : null;
  const current =
    (section?.id === 'team' || section?.id === 'billing') && team
      ? { id: 'team', orgId: team.orgId }
      : section?.id === 'profile'
        ? { id: 'profile', orgId: null }
        : { id: 'account', orgId: null };
  const invitations = usePendingInvitations(currentUser?.email);

  // The URL follows the section (#/modal/settings/..., settings-hash.js),
  // so a reload reopens it and Back and Forward move between sections (Back
  // past the first closes Settings). Only while the hash is free or already
  // Settings': a Streetmix link or the generator's tab is left alone.
  useEffect(() => {
    if (!isOpen) return;
    const { hash, pathname, search } = window.location;
    const shown = hash ? parseSettingsHash(hash) : null;
    if (hash && !shown) return;
    const next = settingsHash(current);
    if (hash === next) return;
    // A link that names this same section (an old or billing link) is
    // rewritten in place; a different section is a new history entry.
    const same =
      shown &&
      settingsHash(
        shown.id === 'billing' && shown.orgId
          ? { id: 'team', orgId: shown.orgId }
          : shown
      ) === next;
    history[same ? 'replaceState' : 'pushState'](
      null,
      '',
      pathname + search + next
    );
  }, [isOpen, current.id, current.orgId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isOpen) return undefined;
    const onPopState = () => {
      const shown = parseSettingsHash(window.location.hash);
      if (shown) onSectionChange(shown);
      else onClose();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isOpen, onSectionChange, onClose]);

  useEffect(() => {
    if (isOpen) {
      posthog.capture('modal_opened', { modal: `settings_${current.id}` });
    }
  }, [isOpen, current.id]);

  const navItem = (target, label, sub = false) => {
    const selected =
      current.id === target.id && current.orgId === (target.orgId || null);
    return (
      <li key={`${target.id}-${target.orgId || ''}`}>
        <button
          type="button"
          className={classNames(styles.navItem, {
            [styles.navSelected]: selected,
            [styles.navSub]: sub
          })}
          aria-current={selected ? 'page' : undefined}
          onClick={() => onSectionChange(target)}
        >
          {label}
        </button>
      </li>
    );
  };

  return (
    <SettingsHostContext.Provider value={host}>
      <Modal
        className={styles.modalWrapper}
        isOpen={isOpen}
        onClose={onClose}
        title={intl.formatMessage(settingsMessages.title)}
      >
        <div className={styles.layout}>
          <nav
            className={styles.nav}
            aria-label={intl.formatMessage(settingsMessages.sections)}
          >
            <ul>
              {navItem(
                { id: 'account' },
                intl.formatMessage(settingsMessages.account)
              )}
              {navItem(
                { id: 'profile' },
                intl.formatMessage(settingsMessages.profile)
              )}
              {(teams.length > 0 || invitations.length > 0) && (
                <li className={styles.navHeading}>
                  {intl.formatMessage(settingsMessages.teams)}
                </li>
              )}
              {teams.map((org) =>
                navItem({ id: 'team', orgId: org.orgId }, org.name, true)
              )}
              {invitations.map((inv) => (
                <li key={`invitation-${inv.id}`}>
                  <button
                    type="button"
                    className={classNames(styles.navItem, styles.navSub)}
                    onClick={() => onOpenInvitation(inv.id)}
                  >
                    {inv.orgName}{' '}
                    <span className={styles.navTag}>
                      {intl.formatMessage(settingsMessages.invited)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {typeof VERSION !== 'undefined' && (
              <p className={styles.version}>3DStreet {VERSION}</p>
            )}
          </nav>
          <section className={styles.content}>
            {current.id === 'account' && <AccountSection />}
            {current.id === 'profile' && <PublicProfileSection />}
            {current.id === 'team' && (
              <TeamSection
                key={current.orgId}
                orgId={current.orgId}
                // Just accepted an invitation (InvitationModal): a welcome.
                joined={section?.joined === true}
              />
            )}
          </section>
        </div>
      </Modal>
      <ConfirmModal
        isOpen={!!confirmState}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmLabel={confirmState?.confirmLabel}
        cancelLabel={intl.formatMessage(settingsMessages.cancel)}
        destructive={!!confirmState?.destructive}
        onConfirm={() => settle(true)}
        onCancel={() => settle(false)}
      />
    </SettingsHostContext.Provider>
  );
}

/**
 * Provides react-intl to Settings where the app has none (the generator),
 * with the editor's catalogs loaded on first open.
 */
function SettingsIntl({ loadMessages, children }) {
  const existing = useContext(IntlContext);
  const [catalogs, setCatalogs] = useState(null);
  useEffect(() => {
    if (existing || !loadMessages || catalogs) return;
    loadMessages()
      .then(setCatalogs)
      .catch((error) => console.error('Error loading Settings text:', error));
  }, [existing, loadMessages, catalogs]);
  if (existing) return children;
  if (!catalogs) return null;
  const locale = getActiveLocale();
  return (
    <IntlProvider
      locale={locale}
      defaultLocale="en"
      messages={catalogs[locale] || catalogs.en}
      onError={(error) => {
        if (error.code !== 'MISSING_TRANSLATION') console.error(error);
      }}
    >
      {children}
    </IntlProvider>
  );
}

export function SettingsModal({ loadMessages, ...props }) {
  if (!props.isOpen) return null;
  return (
    <SettingsIntl loadMessages={loadMessages}>
      <SettingsPanel {...props} />
    </SettingsIntl>
  );
}

SettingsModal.propTypes = {
  isOpen: PropTypes.bool,
  section: PropTypes.shape({ id: PropTypes.string, orgId: PropTypes.string }),
  onSectionChange: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
  notify: PropTypes.func.isRequired,
  onUpgrade: PropTypes.func.isRequired,
  onOpenInvitation: PropTypes.func.isRequired,
  onOpenTeamScenes: PropTypes.func,
  loadMessages: PropTypes.func
};
