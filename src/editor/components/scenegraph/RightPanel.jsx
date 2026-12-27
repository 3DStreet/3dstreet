import { useContext } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Tooltip } from 'radix-ui';
import posthog from 'posthog-js';
import { faLock, faLockOpen } from '@fortawesome/free-solid-svg-icons';
import { ProfileButton } from '@shared/auth/components';
import useStore from '@/store';
import { canSaveInPlace } from '@/editor/lib/sceneAccess';
import { AuthContext } from '@/editor/contexts';
import { commonMessages } from '@/editor/i18n/commonMessages';
import { Button, Tabs } from '../elements';
import { ViewOnlyGuard } from '../elements/ViewOnlyGuard';
import { AwesomeIcon } from '../elements/AwesomeIcon';
import { lazyPart } from '../lazyPart.jsx';
import styles from './RightPanel.module.scss';
import {
  isDomainPro,
  workspaceLabel,
  workspaceOf
} from '@shared/utils/workspace';
import { formatDate } from '@shared/utils/format';

// All mount with this panel, so they download right after the first render
// (bundle budget). The Console can't wait for its tab: mounting it is what
// registers the WebMCP tools.
const ComponentsSidebar = lazyPart('Properties panel', () =>
  import('../elements/Sidebar').then((m) => m.default)
);
const StoryProperties = lazyPart('Story properties', () =>
  import('../elements/Story/StoryProperties.jsx').then((m) => m.StoryProperties)
);
const AIChatPanel = lazyPart('Console', () =>
  import('./AIChatPanel').then((m) => m.default)
);

const TooltipWrapper = ({ children, content, side = 'bottom' }) => (
  <Tooltip.Root delayDuration={0}>
    <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Content
        side={side}
        sideOffset={5}
        style={{
          backgroundColor: '#2d2d2d',
          color: 'white',
          padding: '8px 12px',
          borderRadius: '6px',
          fontSize: '12px',
          border: '1px solid #4b4b4b',
          zIndex: 1000
        }}
      >
        {content}
        <Tooltip.Arrow style={{ fill: '#2d2d2d' }} />
      </Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>
);

export default function RightPanel({ entity }) {
  const intl = useIntl();
  const { currentUser: authUser, isLoading } = useContext(AuthContext) || {};
  const setModal = useStore((s) => s.setModal);
  const openSettings = useStore((s) => s.openSettings);
  const activeTab = useStore((s) => s.rightPanelTab);
  const setActiveTab = useStore((s) => s.setRightPanelTab);
  const panelsVisible = useStore((s) => s.panelsVisible);
  const activeShotId = useStore((s) => s.activeShotId);
  // The shape tool shows its settings in the empty panel.
  const shapeDrawActive = useStore((s) => s.shapeDrawActive);

  // The plan of the workspace the user works in (the team switcher,
  // docs/settings.md): the active team's plan and name, or their own plan
  // under Personal. Clicking it opens that team's settings, or billing.
  const { team: activeTeam, plan: workspacePlan } = workspaceOf(authUser);
  const planLabel = workspaceLabel(authUser);
  const planTooltip = activeTeam
    ? intl.formatMessage(
        {
          id: 'rightPanel.planTooltipActiveTeam',
          defaultMessage: 'Team: {team}'
        },
        { team: activeTeam.name }
      )
    : !workspacePlan
      ? intl.formatMessage({
          id: 'rightPanel.planTooltipFree',
          defaultMessage: '3DStreet Free Community Edition'
        })
      : workspacePlan === 'MAX'
        ? intl.formatMessage({
            id: 'rightPanel.planTooltipMax',
            defaultMessage: '3DStreet Max Plan'
          })
        : isDomainPro(authUser)
          ? intl.formatMessage(
              {
                id: 'rightPanel.planTooltipDomain',
                defaultMessage: '3DStreet Pro Plan (from {domain})'
              },
              { domain: authUser?.teamDomain }
            )
          : authUser?.isProPass && !authUser?.plan
            ? intl.formatMessage(
                {
                  id: 'rightPanel.planTooltipPass',
                  defaultMessage: '3DStreet Pro (Project Pass) until {date}'
                },
                { date: formatDate(authUser?.proUntil) }
              )
            : intl.formatMessage({
                id: 'rightPanel.planTooltipPro',
                defaultMessage: '3DStreet Pro Plan'
              });

  // Closed padlock for a private scene (#1267).
  const sceneVisibility = useStore((state) => state.sceneVisibility);

  const handleShare = () => {
    if (authUser && canSaveInPlace(authUser)) {
      useStore.getState().saveScene(false);
    }
    useStore.getState().setModal('share');
  };

  const openPropertiesTab = () => setActiveTab('properties');
  const openConsoleTab = () => setActiveTab('console');

  return (
    <Tooltip.Provider>
      {/* Auth status stays visible even with panels hidden — a user's
          identity governs what they can do, so it shouldn't vanish with
          the editing chrome. (The full panel below stays mounted but
          display:none so tab/chat state survives the toggle.) */}
      {!panelsVisible && (
        <div className={`clickable ${styles.collapsedAuthDock}`}>
          <ProfileButton
            currentUser={authUser}
            isLoading={isLoading}
            onClick={() => {
              if (isLoading) return;
              posthog.capture('profile_button_clicked', {
                is_logged_in: !!authUser
              });
            }}
            tooltipSide="bottom"
            showHoverCard
            onSignIn={() => setModal('signin')}
            onOpenSettings={openSettings}
          />
        </div>
      )}
      <div
        id="rightPanel"
        className={styles.rightPanel}
        style={{ display: panelsVisible ? 'flex' : 'none' }}
      >
        <div className={styles.header}>
          <div className={styles.headerRow}>
            <TooltipWrapper
              content={
                <FormattedMessage
                  id="rightPanel.shareScene"
                  defaultMessage="Share scene"
                />
              }
            >
              <Button
                leadingIcon={
                  <AwesomeIcon
                    icon={sceneVisibility === 'private' ? faLock : faLockOpen}
                    size={18}
                  />
                }
                onClick={handleShare}
                variant="toolbtn"
              >
                <div>
                  <FormattedMessage {...commonMessages.share} />
                </div>
              </Button>
            </TooltipWrapper>
            <div className={styles.headerSpacer} />
            <TooltipWrapper content={planTooltip}>
              <div
                className={styles.planBadge}
                onClick={() =>
                  !authUser
                    ? setModal('signin')
                    : activeTeam
                      ? openSettings({ id: 'team', orgId: activeTeam.orgId })
                      : openSettings({ id: 'account' })
                }
              >
                {planLabel}
              </div>
            </TooltipWrapper>
            <ProfileButton
              currentUser={authUser}
              isLoading={isLoading}
              onClick={() => {
                if (isLoading) return;
                posthog.capture('profile_button_clicked', {
                  is_logged_in: !!authUser
                });
              }}
              tooltipSide="bottom"
              showHoverCard
              onSignIn={() => setModal('signin')}
              onOpenSettings={openSettings}
            />
          </div>
        </div>
        <div className={styles.tabsRow}>
          <Tabs
            tabs={[
              {
                label: intl.formatMessage({
                  id: 'rightPanel.tabProperties',
                  defaultMessage: 'Properties'
                }),
                value: 'properties',
                isSelected: activeTab === 'properties',
                onClick: openPropertiesTab
              },
              {
                label: intl.formatMessage({
                  id: 'rightPanel.tabConsole',
                  defaultMessage: 'Console'
                }),
                value: 'console',
                isSelected: activeTab === 'console',
                onClick: openConsoleTab
              }
            ]}
          />
        </div>
        <div className={styles.content}>
          <div
            className={`${styles.tabPane} ${styles.tabPaneScroll}`}
            style={{ display: activeTab === 'properties' ? 'block' : 'none' }}
          >
            {!entity && activeShotId && !shapeDrawActive ? (
              <StoryProperties />
            ) : (
              <ViewOnlyGuard>
                <ComponentsSidebar entity={entity} />
              </ViewOnlyGuard>
            )}
          </div>
          <div
            className={`${styles.tabPane} ${styles.tabPaneFlex}`}
            style={{ display: activeTab === 'console' ? 'flex' : 'none' }}
          >
            <AIChatPanel />
          </div>
        </div>
      </div>
    </Tooltip.Provider>
  );
}
