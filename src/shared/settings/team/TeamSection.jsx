/**
 * Settings > {team} (docs/orgs.md, docs/settings.md), the team's one page:
 *   - its name (Rename), plan and the user's role; a banner when inactive;
 *   - usage tiles: seats (managers), library storage, AI tokens (seats);
 *     the per-member token limit; paid through and the contract (owners);
 *   - members with roles (and this month's tokens, for managers), pending
 *     invitations in the same list, Invite people;
 *   - what members can edit; the AI models they can use; Leave team.
 * Everyone in the team sees it; owners and admins also manage it.
 */
import { useCallback, useEffect, useState } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import posthog from 'posthog-js';
import { formatDate } from '@shared/utils/format';
import { formatBytes, teamLibraryLimit } from '@shared/assets';
import { publicNameOf } from '@shared/utils/username';
import { sortMembers } from './memberOrder';
import { useAuthContext } from '@shared/contexts';
import { Button } from '@shared/components/Button';
import {
  changeMemberRole,
  getOrg,
  getOrgContract,
  inviteMembers,
  invitationExpiresAtMs,
  invitationState,
  listMemberContacts,
  listMembers,
  listOrgInvitations,
  orgErrorReason,
  refreshMembershipStatus,
  removeMember,
  renameOrg,
  resendInvitation,
  revokeInvitation
} from '@shared/api/orgs';
import {
  inviteResultMessages,
  orgErrorMessage,
  roleDescriptionMessages,
  siteLicenseRoleMessages,
  roleMessages
} from './orgMessages';
import { useSettingsHost } from '../SettingsHost';
import { settingsMessages } from '../settingsMessages';
import styles from './TeamSection.module.scss';
import { TeamPermissionsSection } from './TeamPermissionsSection.jsx';
import { TeamAiModelsSection } from './TeamAiModelsSection.jsx';
import { MemberCapForm, useTeamWallet } from './TeamWalletSection.jsx';
import { useTeamLibraryBytes } from './TeamLibraryUsage.jsx';
import { UsageTile } from './TeamUsage.jsx';

const TEAM_EMAIL = 'team@3dstreet.com';
const isHttpsUrl = (value) => {
  if (typeof value !== 'string') return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};
const toMs = (value) =>
  typeof value?.toMillis === 'function'
    ? value.toMillis()
    : typeof value === 'number'
      ? value
      : null;

const usageMessages = defineMessages({
  seats: { id: 'teamUsage.seats', defaultMessage: 'Seats' },
  storage: { id: 'teamUsage.storage', defaultMessage: 'Library storage' },
  tokens: { id: 'teamUsage.tokens', defaultMessage: 'AI tokens' },
  ofUsed: { id: 'teamUsage.ofUsed', defaultMessage: '{used} of {total}' },
  members: {
    id: 'teamUsage.members',
    defaultMessage: '{count, plural, one {# member} other {# members}}'
  },
  noSeatLimit: { id: 'teamUsage.noSeatLimit', defaultMessage: 'No seat limit' },
  tokensLeft: {
    id: 'teamUsage.tokensLeft',
    defaultMessage: '{balance} of {budget} left'
  },
  thisMonth: { id: 'teamUsage.thisMonth', defaultMessage: 'This month' },
  yourTokens: { id: 'teamUsage.yourTokens', defaultMessage: 'Your AI tokens' },
  tokensUsed: { id: 'teamUsage.tokensUsed', defaultMessage: '{count} used' }
});

const ROLES = ['owner', 'admin', 'member', 'viewer'];
const SEAT_ROLES = ['owner', 'admin', 'member'];
const isManager = (role) => role === 'owner' || role === 'admin';

// Emails pasted from anywhere: split on commas, semicolons and whitespace.
const parseEmails = (text) => [
  ...new Set(
    text
      .split(/[\s,;]+/)
      .map((e) => e.trim())
      .filter(Boolean)
  )
];

function RoleSelect({ value, roles, disabled, onChange, label }) {
  const intl = useIntl();
  return (
    <select
      className={styles.roleSelect}
      value={value}
      disabled={disabled}
      aria-label={label}
      onChange={(e) => onChange(e.target.value)}
    >
      {roles.map((role) => (
        <option key={role} value={role}>
          {intl.formatMessage(roleMessages[role])}
        </option>
      ))}
    </select>
  );
}

function TeamSection({ orgId, joined = false }) {
  const intl = useIntl();
  const { notify, confirm, close, onOpenTeamScenes } = useSettingsHost();
  const { currentUser, setCurrentUser } = useAuthContext();

  const [org, setOrg] = useState(null);
  const [members, setMembers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [inviteText, setInviteText] = useState('');
  const [inviteRole, setInviteRole] = useState('member');
  const [inviteResults, setInviteResults] = useState([]);
  const [newName, setNewName] = useState(null);
  const [showInvite, setShowInvite] = useState(false);
  const [contract, setContract] = useState(null);

  // The role from the user's own memberships: a viewer can't list members.
  const myRole =
    (currentUser?.orgs || []).find((o) => o.orgId === orgId)?.role || null;
  const canManage = isManager(myRole);
  const hasSeat = SEAT_ROLES.includes(myRole);
  const bytesUsed = useTeamLibraryBytes(orgId);
  // The wallet is read by those with a seat, while the team is active.
  const { data: walletData, reload: reloadWallet } = useTeamWallet(
    orgId,
    hasSeat && org?.status === 'active'
  );
  const ownerCount = members.filter((m) => m.role === 'owner').length;
  const seatsUsed =
    members.filter((m) => m.isStaff !== true && SEAT_ROLES.includes(m.role))
      .length +
    invitations.filter(
      (inv) =>
        inv.isStaff !== true &&
        SEAT_ROLES.includes(inv.role) &&
        invitationState(inv) === 'pending'
    ).length;

  const myUid = currentUser?.uid;
  const myEmail = currentUser?.email || null;
  const myName = currentUser?.displayName || null;
  const load = useCallback(async () => {
    if (!orgId) return;
    setIsLoading(true);
    try {
      const role = myRole;
      const nextOrg = await getOrg(orgId);
      // Viewers see no one else (firestore.rules). Emails and account names
      // are for owners and admins, or members when the team shows them;
      // otherwise people show as their public @username.
      const seesEmails =
        isManager(role) ||
        (SEAT_ROLES.includes(role) && nextOrg?.membersSeeEmails === true);
      const [list, contacts] = SEAT_ROLES.includes(role)
        ? await Promise.all([
            listMembers(orgId),
            seesEmails ? listMemberContacts(orgId) : []
          ])
        : [[], []];
      const contactOf = new Map(contacts.map((c) => [c.uid, c]));
      const usernames = await Promise.all(list.map((m) => publicNameOf(m.uid)));
      setOrg(nextOrg);
      setMembers(
        list.map((m, i) => ({
          ...m,
          email: contactOf.get(m.uid)?.email || null,
          displayName: contactOf.get(m.uid)?.displayName || null,
          username: usernames[i],
          // Your own name and email are yours to see.
          ...(m.uid === myUid && { email: myEmail, displayName: myName })
        }))
      );
      const [nextInvitations, nextContract] = await Promise.all([
        isManager(role) ? listOrgInvitations(orgId) : [],
        role === 'owner' ? getOrgContract(orgId).catch(() => null) : null
      ]);
      setInvitations(nextInvitations);
      setContract(nextContract);
    } catch (error) {
      console.error('Error loading team:', error);
      notify(orgErrorMessage(intl, null), 'error');
    } finally {
      setIsLoading(false);
    }
  }, [orgId, myRole, myUid, myEmail, myName, intl, notify]);

  // A section per team: switching teams starts over.
  useEffect(() => {
    setOrg(null);
    setInviteResults([]);
    setInviteText('');
    setNewName(null);
    setShowInvite(false);
    load();
  }, [load]);

  const onSettingsChanged = async () => {
    await load();
    await refreshMembershipStatus(setCurrentUser);
  };

  // Run a callable, report a refusal, reload. Returns the result or null.
  const run = async (action, event, { reload = true } = {}) => {
    setBusy(true);
    try {
      const result = await action();
      if (event) posthog.capture(event, { org_id: orgId });
      return result;
    } catch (error) {
      console.error('Team action failed:', error);
      notify(orgErrorMessage(intl, orgErrorReason(error)), 'error');
      return null;
    } finally {
      setBusy(false);
      if (reload) await load();
    }
  };

  const handleInvite = async (e) => {
    e.preventDefault();
    const emails = parseEmails(inviteText);
    if (emails.length === 0) return;
    const result = await run(
      () =>
        inviteMembers(
          orgId,
          emails.map((email) => ({ email, role: inviteRole }))
        ),
      'org_members_invited'
    );
    if (result) {
      setInviteResults(result.results);
      setInviteText(
        result.results
          .filter((r) => r.status !== 'invited')
          .map((r) => r.email)
          .join(', ')
      );
    }
  };

  const handleRoleChange = (member, role) =>
    run(() => changeMemberRole(orgId, member.uid, role), 'org_role_changed');

  const handleRemove = async (member) => {
    const isSelf = member.uid === currentUser?.uid;
    const confirmed = await confirm({
      title: isSelf
        ? intl.formatMessage({
            id: 'teamModal.leaveTitle',
            defaultMessage: 'Leave this team?'
          })
        : intl.formatMessage({
            id: 'teamModal.removeTitle',
            defaultMessage: 'Remove this member?'
          }),
      message: isSelf
        ? intl.formatMessage(
            {
              id: 'teamModal.leaveMessage',
              defaultMessage:
                'You will lose access to {team} and its plan. An owner or admin can invite you again.'
            },
            { team: org?.name }
          )
        : intl.formatMessage(
            {
              id: 'teamModal.removeMessage',
              defaultMessage:
                '{name} will lose access to {team}, its plan and its scenes, including the ones they created. You can invite them again later.'
            },
            { name: nameOf(member), team: org?.name }
          ),
      confirmLabel: isSelf
        ? intl.formatMessage({
            id: 'teamModal.leave',
            defaultMessage: 'Leave team'
          })
        : intl.formatMessage({
            id: 'teamModal.remove',
            defaultMessage: 'Remove'
          }),
      destructive: true
    });
    if (!confirmed) return;
    // Leaving: the team is no longer readable, so don't reload it.
    const result = await run(
      () => removeMember(orgId, member.uid),
      isSelf ? 'org_left' : 'org_member_removed',
      { reload: !isSelf }
    );
    if (result && isSelf) {
      await refreshMembershipStatus(setCurrentUser);
      close();
    }
  };

  const handleRename = async (e) => {
    e.preventDefault();
    const result = await run(() => renameOrg(orgId, newName), 'org_renamed');
    if (result) {
      setNewName(null);
      await refreshMembershipStatus(setCurrentUser);
    }
  };

  // A site license has no seats to take.
  const describeRole = (role) =>
    (org?.siteLicense && siteLicenseRoleMessages[role]) ||
    roleDescriptionMessages[role];

  // An account name, else the email, else the public @username.
  const nameOf = (member) =>
    member.displayName ||
    member.email ||
    member.username ||
    intl.formatMessage(roleMessages[member.role] || roleMessages.member);
  const me =
    members.find((m) => m.uid === currentUser?.uid) ||
    (myRole ? { uid: currentUser?.uid, role: myRole } : null);
  const wallet = walletData?.wallet || null;
  // A member's own allowance this month: their limit less what they used,
  // never more than the team has left (as when charging, team-wallet.js).
  const myCap = wallet?.memberMonthlyCap ?? null;
  const myUsed = walletData?.usage?.members?.[currentUser?.uid] || 0;
  const myLeft =
    myCap !== null
      ? Math.max(0, Math.min(myCap - myUsed, wallet?.genToken || 0))
      : 0;
  const paidThroughMs = toMs(contract?.paidThrough);
  const contractUrl = isHttpsUrl(contract?.contractUrl)
    ? contract.contractUrl
    : null;

  // Admins don't hand out or change the owner role (org-utils.js).
  const assignableRoles = myRole === 'owner' ? ROLES : ROLES.slice(1);

  return (
    <div className={busy ? `${styles.wrapper} ${styles.busy}` : styles.wrapper}>
      {isLoading && !org ? (
        <p className={styles.muted}>
          <FormattedMessage id="teamModal.loading" defaultMessage="Loading…" />
        </p>
      ) : !org ? null : (
        <>
          {org.status !== 'active' && (
            <p className={styles.banner} role="status">
              <FormattedMessage
                id="settings.teamInactive"
                defaultMessage="This team is inactive: its scenes can be viewed, not changed. Contact 3DStreet to reactivate it."
              />
            </p>
          )}

          {joined && myRole && (
            <p className={styles.welcome} role="status">
              <FormattedMessage
                id="teamModal.welcome"
                defaultMessage="Welcome to {team}! You joined as {role}."
                values={{
                  team: <strong>{org.name}</strong>,
                  role: intl.formatMessage(roleMessages[myRole])
                }}
              />{' '}
              {org.status === 'active' && myRole !== 'viewer' && (
                <FormattedMessage
                  id="teamModal.welcomeSeat"
                  defaultMessage="Its {plan} plan now applies wherever you work, and the team pays for your AI."
                  values={{ plan: org.plan }}
                />
              )}
            </p>
          )}

          <header className={styles.header}>
            {newName === null ? (
              <div className={styles.nameRow}>
                <h2 className={styles.teamName}>{org.name}</h2>
                {canManage && (
                  <button
                    type="button"
                    className={styles.textButton}
                    onClick={() => setNewName(org.name)}
                    disabled={busy}
                  >
                    <FormattedMessage {...settingsMessages.rename} />
                  </button>
                )}
                {/* For every role: viewers open the team's scenes too. */}
                {onOpenTeamScenes && (
                  <div className={styles.viewScenes}>
                    <Button
                      size="small"
                      onClick={() => onOpenTeamScenes(orgId)}
                    >
                      <FormattedMessage
                        id="teamModal.viewScenes"
                        defaultMessage="View team scenes"
                      />
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <form className={styles.inlineForm} onSubmit={handleRename}>
                <input
                  className={styles.input}
                  value={newName}
                  maxLength={80}
                  autoFocus
                  aria-label={intl.formatMessage({
                    id: 'teamModal.nameLabel',
                    defaultMessage: 'Team name'
                  })}
                  onChange={(e) => setNewName(e.target.value)}
                />
                <Button type="submit" disabled={busy || !newName.trim()}>
                  <FormattedMessage id="teamModal.save" defaultMessage="Save" />
                </Button>
                <Button
                  variant="toolbtn"
                  onClick={() => setNewName(null)}
                  disabled={busy}
                >
                  <FormattedMessage {...settingsMessages.cancel} />
                </Button>
              </form>
            )}
            <p className={styles.subtitle}>
              {/* A viewer gets no plan from the team: just their role. */}
              {myRole !== 'viewer' && (
                <span className={styles.planBadge}>{org.plan}</span>
              )}
              {myRole && (
                <FormattedMessage
                  id="teamModal.yourRole"
                  defaultMessage="Your role: {role}"
                  values={{
                    role: intl.formatMessage(roleMessages[myRole])
                  }}
                />
              )}
            </p>
          </header>

          {/* A viewer sees the team's name and their role, nothing of its
              members, usage or settings. */}
          {myRole !== 'viewer' && (
            <>
              <div className={styles.tiles}>
                {/* Pending invitations hold seats and only managers can read
                them, so only managers get a seat count that adds up. */}
                {canManage &&
                  (org.siteLicense ? (
                    <UsageTile
                      label={intl.formatMessage(usageMessages.seats)}
                      value={intl.formatMessage(usageMessages.members, {
                        count: members.length
                      })}
                      detail={intl.formatMessage(usageMessages.noSeatLimit)}
                    />
                  ) : (
                    <UsageTile
                      label={intl.formatMessage(usageMessages.seats)}
                      value={intl.formatMessage(usageMessages.ofUsed, {
                        used: seatsUsed,
                        total: org.seats
                      })}
                      used={seatsUsed}
                      total={org.seats}
                    />
                  ))}
                {bytesUsed !== null && (
                  <UsageTile
                    label={intl.formatMessage(usageMessages.storage)}
                    value={intl.formatMessage(usageMessages.ofUsed, {
                      used: formatBytes(bytesUsed),
                      total: formatBytes(teamLibraryLimit(org))
                    })}
                    used={bytesUsed}
                    total={teamLibraryLimit(org)}
                  />
                )}
                {/* A member sees only their own allowance, not the team's. */}
                {wallet && !canManage && (
                  <UsageTile
                    label={intl.formatMessage(usageMessages.yourTokens)}
                    value={
                      myCap !== null
                        ? intl.formatMessage(usageMessages.tokensLeft, {
                            balance: intl.formatNumber(myLeft),
                            budget: intl.formatNumber(myCap)
                          })
                        : intl.formatMessage(usageMessages.tokensUsed, {
                            count: intl.formatNumber(myUsed)
                          })
                    }
                    detail={intl.formatMessage(usageMessages.thisMonth)}
                    used={myCap !== null ? myUsed : undefined}
                    total={myCap !== null ? myCap : undefined}
                  />
                )}
                {wallet && canManage && (
                  <UsageTile
                    label={intl.formatMessage(usageMessages.tokens)}
                    value={intl.formatMessage(usageMessages.tokensLeft, {
                      balance: intl.formatNumber(wallet.genToken || 0),
                      budget: intl.formatNumber(wallet.monthlyTokenBudget || 0)
                    })}
                    detail={intl.formatMessage(usageMessages.thisMonth)}
                    used={
                      (wallet.monthlyTokenBudget || 0) -
                      Math.min(
                        wallet.genToken || 0,
                        wallet.monthlyTokenBudget || 0
                      )
                    }
                    total={wallet.monthlyTokenBudget || 0}
                  />
                )}
              </div>

              {wallet && canManage && (
                <MemberCapForm
                  orgId={orgId}
                  wallet={wallet}
                  onSaved={reloadWallet}
                />
              )}

              {(paidThroughMs || contractUrl || canManage) && (
                <p className={styles.footnote}>
                  {[
                    paidThroughMs && (
                      <FormattedMessage
                        key="paid"
                        id="settings.teamPaidThrough"
                        defaultMessage="Paid through {date}"
                        values={{
                          date: formatDate(paidThroughMs, { timeZone: 'UTC' })
                        }}
                      />
                    ),
                    contractUrl && (
                      <a
                        key="contract"
                        className={styles.link}
                        href={contractUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <FormattedMessage
                          id="settings.viewContract"
                          defaultMessage="View contract"
                        />
                      </a>
                    ),
                    canManage && (
                      <FormattedMessage
                        key="contact"
                        id="teamModal.contactRequest"
                        defaultMessage="Need more seats, tokens, or changes to your plan? Email {email}."
                        values={{
                          email: (
                            <a
                              className={styles.link}
                              href={`mailto:${TEAM_EMAIL}?subject=${encodeURIComponent(
                                intl.formatMessage(
                                  {
                                    id: 'teamModal.contactSubject',
                                    defaultMessage: '{team}: team request'
                                  },
                                  { team: org.name }
                                )
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              // A mailto link ignores target in some browsers:
                              // open it in a new window so Settings stays.
                              onClick={(e) => {
                                e.preventDefault();
                                window.open(
                                  e.currentTarget.href,
                                  '_blank',
                                  'noopener'
                                );
                              }}
                            >
                              {TEAM_EMAIL}
                            </a>
                          )
                        }}
                      />
                    )
                  ]
                    .filter(Boolean)
                    .flatMap((part, i) => (i ? [' · ', part] : [part]))}
                </p>
              )}

              <section className={styles.block}>
                <div className={styles.blockHead}>
                  <h3 className={styles.sectionTitle}>
                    <FormattedMessage
                      id="teamModal.membersTitle"
                      defaultMessage="Members ({count})"
                      values={{ count: members.length }}
                    />
                  </h3>
                  {canManage && !showInvite && (
                    <Button
                      variant="toolbtn"
                      onClick={() => setShowInvite(true)}
                    >
                      +{' '}
                      <FormattedMessage
                        id="teamModal.inviteTitle"
                        defaultMessage="Invite people"
                      />
                    </Button>
                  )}
                </div>

                {canManage && showInvite && (
                  <form className={styles.inviteForm} onSubmit={handleInvite}>
                    <textarea
                      className={styles.input}
                      rows={2}
                      value={inviteText}
                      disabled={busy}
                      autoFocus
                      placeholder="ana@example.org, ben@example.org"
                      aria-label={intl.formatMessage({
                        id: 'teamModal.inviteEmailsLabel',
                        defaultMessage: 'Email addresses'
                      })}
                      onChange={(e) => setInviteText(e.target.value)}
                      // Enter sends; Shift+Enter starts a new line for more
                      // addresses (commas and spaces separate them too).
                      onKeyDown={(e) => {
                        if (
                          e.key === 'Enter' &&
                          !e.shiftKey &&
                          !e.nativeEvent.isComposing
                        ) {
                          e.preventDefault();
                          e.currentTarget.form?.requestSubmit();
                        }
                      }}
                    />
                    <div className={styles.inviteControls}>
                      <RoleSelect
                        value={inviteRole}
                        roles={assignableRoles}
                        disabled={busy}
                        label={intl.formatMessage({
                          id: 'teamModal.inviteRoleLabel',
                          defaultMessage: 'Role for the people invited'
                        })}
                        onChange={setInviteRole}
                      />
                      <span className={styles.muted}>
                        {intl.formatMessage(describeRole(inviteRole))}
                      </span>
                      <Button
                        variant="toolbtn"
                        onClick={() => {
                          setShowInvite(false);
                          setInviteResults([]);
                          setInviteText('');
                        }}
                        disabled={busy}
                      >
                        <FormattedMessage {...settingsMessages.cancel} />
                      </Button>
                      <Button
                        type="submit"
                        disabled={busy || parseEmails(inviteText).length === 0}
                      >
                        <FormattedMessage
                          id="teamModal.invite"
                          defaultMessage="Invite"
                        />
                      </Button>
                    </div>
                    {inviteResults.length > 0 && (
                      <ul className={styles.results}>
                        {inviteResults.map((r) => (
                          <li
                            key={r.email}
                            className={
                              r.status === 'invited' && r.emailSent !== false
                                ? styles.ok
                                : styles.warning
                            }
                          >
                            {intl.formatMessage(
                              r.status === 'invited' && r.emailSent === false
                                ? inviteResultMessages.invitedNoEmail
                                : inviteResultMessages[r.status],
                              { email: r.email }
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </form>
                )}

                <ul className={styles.list}>
                  {sortMembers(members, ROLES, nameOf).map((member) => {
                    const isSelf = member.uid === currentUser?.uid;
                    const canEditRole =
                      canManage &&
                      !isSelf &&
                      (myRole === 'owner' || member.role !== 'owner');
                    const used = canManage
                      ? walletData?.usage?.members?.[member.uid] || 0
                      : 0;
                    return (
                      <li key={member.uid} className={styles.row}>
                        <div className={styles.who}>
                          <span className={styles.name}>
                            {nameOf(member)}
                            {isSelf && (
                              <span className={styles.you}>
                                <FormattedMessage
                                  id="teamModal.you"
                                  defaultMessage="(you)"
                                />
                              </span>
                            )}
                          </span>
                          {member.displayName && member.email && (
                            <span className={styles.muted}>{member.email}</span>
                          )}
                        </div>
                        {used > 0 && (
                          <span className={styles.muted}>
                            <FormattedMessage
                              id="teamWallet.usedTokens"
                              defaultMessage="{tokens} tokens this month"
                              values={{ tokens: used }}
                            />
                          </span>
                        )}
                        {canEditRole ? (
                          <RoleSelect
                            value={member.role}
                            roles={assignableRoles}
                            disabled={busy}
                            label={intl.formatMessage(
                              {
                                id: 'teamModal.roleOf',
                                defaultMessage: 'Role of {name}'
                              },
                              { name: nameOf(member) }
                            )}
                            onChange={(role) => handleRoleChange(member, role)}
                          />
                        ) : (
                          <span
                            className={styles.role}
                            title={intl.formatMessage(
                              describeRole(member.role)
                            )}
                          >
                            {intl.formatMessage(roleMessages[member.role])}
                          </span>
                        )}
                        {canEditRole && (
                          <button
                            type="button"
                            className={styles.textButton}
                            disabled={busy}
                            onClick={() => handleRemove(member)}
                          >
                            <FormattedMessage
                              id="teamModal.remove"
                              defaultMessage="Remove"
                            />
                          </button>
                        )}
                      </li>
                    );
                  })}
                  {canManage &&
                    invitations.map((inv) => {
                      const expired = invitationState(inv) === 'expired';
                      const canHandle =
                        myRole === 'owner' || inv.role !== 'owner';
                      return (
                        <li key={inv.id} className={styles.row}>
                          <div className={styles.who}>
                            <span className={styles.name}>{inv.email}</span>
                            <span
                              className={
                                expired ? styles.warning : styles.muted
                              }
                            >
                              {expired ? (
                                <FormattedMessage
                                  id="teamModal.invitationExpired"
                                  defaultMessage="Expired"
                                />
                              ) : (
                                <FormattedMessage
                                  id="teamModal.invitationExpires"
                                  defaultMessage="Expires {date}"
                                  values={{
                                    date: formatDate(invitationExpiresAtMs(inv))
                                  }}
                                />
                              )}
                            </span>
                          </div>
                          <span className={styles.tag}>
                            <FormattedMessage
                              id="teamModal.invited"
                              defaultMessage="Invited"
                            />
                          </span>
                          <span className={styles.role}>
                            {intl.formatMessage(roleMessages[inv.role])}
                          </span>
                          {canHandle && (
                            <>
                              <button
                                type="button"
                                className={styles.textButton}
                                disabled={busy}
                                onClick={async () => {
                                  const result = await run(
                                    () => resendInvitation(inv.id),
                                    'org_invitation_resent'
                                  );
                                  if (result) {
                                    notify(
                                      intl.formatMessage(
                                        result.emailSent
                                          ? inviteResultMessages.invited
                                          : inviteResultMessages.invitedNoEmail,
                                        { email: inv.email }
                                      ),
                                      'success'
                                    );
                                  }
                                }}
                              >
                                <FormattedMessage
                                  id="teamModal.resend"
                                  defaultMessage="Resend"
                                />
                              </button>
                              <button
                                type="button"
                                className={styles.textButton}
                                disabled={busy}
                                onClick={() =>
                                  run(
                                    () => revokeInvitation(inv.id),
                                    'org_invitation_revoked'
                                  )
                                }
                              >
                                <FormattedMessage
                                  id="teamModal.revoke"
                                  defaultMessage="Revoke"
                                />
                              </button>
                            </>
                          )}
                        </li>
                      );
                    })}
                </ul>
              </section>

              {/* Only those who can change it: a member learns the rule when
              it applies, and disabled controls read as a setting. */}
              {canManage && (
                <section className={styles.block}>
                  <TeamPermissionsSection
                    org={org}
                    canManage={canManage}
                    onChanged={onSettingsChanged}
                  />
                </section>
              )}
              {/* Members see it too: it says why a model isn't offered. */}
              {(canManage || hasSeat) && (
                <section className={styles.block}>
                  <TeamAiModelsSection
                    org={org}
                    canManage={canManage}
                    onChanged={onSettingsChanged}
                  />
                </section>
              )}
            </>
          )}

          {me && !(me.role === 'owner' && ownerCount <= 1) && (
            <section className={styles.block}>
              <button
                type="button"
                className={styles.dangerLink}
                disabled={busy}
                onClick={() => handleRemove(me)}
              >
                <FormattedMessage
                  id="teamModal.leave"
                  defaultMessage="Leave team"
                />
              </button>
            </section>
          )}
        </>
      )}
    </div>
  );
}

export { TeamSection };
