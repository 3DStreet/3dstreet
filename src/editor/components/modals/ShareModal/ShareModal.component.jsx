import { useState, useEffect } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import styles from './ShareModal.module.scss';
import { useAuthContext } from '../../../contexts';
import { Button, Toggle } from '../../elements';
import Modal from '@shared/components/Modal/Modal.jsx';
import posthog from 'posthog-js';
import useStore from '@/store';
import { getDoc, doc } from 'firebase/firestore';
import { db } from '@shared/services/firebase';
import {
  setSceneVisibility as saveSceneVisibility,
  setSceneRemix as saveSceneRemix
} from '../../../api/scene';
import {
  faArrowLeft,
  faArrowUpFromBracket,
  faEnvelope,
  faGear,
  faSpinner,
  faGlobe,
  faLink,
  faLock,
  faUsers
} from '@fortawesome/free-solid-svg-icons';
import { AwesomeIcon } from '../../elements/AwesomeIcon';
import { isTeamManagerRole } from '@/editor/lib/sceneAccess';
import { ShareTeamSection } from './ShareTeamSection.jsx';
import { getUserProfile } from '@shared/utils/username';
import { commonMessages } from '@/editor/i18n/commonMessages';
import { formatLocationString } from '../../../../utils.js';
import { scenePath } from '@/tested/scene-url-utils.js';

// Who can open the scene (#1267): one "General access" dropdown, ordered
// from most to least restricted.
const accessMessages = defineMessages({
  heading: { id: 'shareModal.generalAccess', defaultMessage: 'General access' },
  privateLabel: { id: 'shareModal.accessOnlyMe', defaultMessage: 'Only me' },
  privateDescription: {
    id: 'shareModal.visibilityPrivateDescription',
    defaultMessage: 'Only you can open it. Embeds are disabled.'
  },
  unlistedLabel: {
    id: 'shareModal.accessAnyoneWithLink',
    defaultMessage: 'Anyone with the link'
  },
  unlistedDescription: {
    id: 'shareModal.visibilityUnlistedDescription',
    defaultMessage: 'Anyone with the link can open it. Not listed.'
  },
  publicLabel: { id: 'shareModal.visibilityPublic', defaultMessage: 'Public' },
  publicDescription: {
    id: 'shareModal.visibilityPublicDescription',
    defaultMessage: 'Anyone can open it. Listed in the community scenes.'
  },
  // A team scene's private (#1267 Phase 2): the team's members.
  teamOnlyLabel: {
    id: 'shareModal.accessTeamOnly',
    defaultMessage: 'Only {team}'
  },
  teamOnlyDescription: {
    id: 'shareModal.visibilityTeamOnlyDescription',
    defaultMessage: 'Only members of {team} can open it. Embeds are disabled.'
  },
  proSuffix: { id: 'shareModal.proSuffix', defaultMessage: '{label} (Pro)' },
  updating: { id: 'shareModal.updatingAccess', defaultMessage: 'Updating…' },
  teamSharingManagersOnly: {
    id: 'shareModal.teamSharingManagersOnly',
    defaultMessage:
      "Only the team's owners and managers can change who can open it."
  }
});

const ACCESS_OPTIONS = [
  {
    value: 'public',
    icon: faGlobe,
    label: accessMessages.publicLabel,
    description: accessMessages.publicDescription
  },
  {
    value: 'unlisted',
    icon: faLink,
    label: accessMessages.unlistedLabel,
    description: accessMessages.unlistedDescription
  },
  {
    value: 'private',
    icon: faLock,
    label: accessMessages.privateLabel,
    description: accessMessages.privateDescription
  }
];

// `teamName`: a team scene, whose private is team-only and paid by the team.
// Without `onChange` the access is shown read-only.
function GeneralAccess({ value, isPro, isSaving, onChange, teamName }) {
  const intl = useIntl();
  const optionFor = (base) =>
    teamName && base.value === 'private'
      ? {
          ...base,
          icon: faUsers,
          label: {
            ...accessMessages.teamOnlyLabel,
            values: { team: teamName }
          },
          description: {
            ...accessMessages.teamOnlyDescription,
            values: { team: teamName }
          }
        }
      : base;
  const options = ACCESS_OPTIONS.map(optionFor);
  const current =
    options.find((o) => o.value === value) ||
    options.find((o) => o.value === 'public');
  const labelOf = (option) => {
    const label = intl.formatMessage(option.label, option.label.values);
    return option.value !== 'public' && !isPro && !teamName
      ? intl.formatMessage(accessMessages.proSuffix, { label })
      : label;
  };
  return (
    <div className={styles.access}>
      <div className={styles.sectionHeading}>
        <FormattedMessage {...accessMessages.heading} />
      </div>
      <div className={styles.accessRow}>
        <span className={styles.accessIcon}>
          {isSaving ? (
            <span className={styles.spinning}>
              <AwesomeIcon icon={faSpinner} size={16} />
            </span>
          ) : (
            <AwesomeIcon icon={current.icon} size={16} />
          )}
        </span>
        <div className={styles.accessBody}>
          {onChange ? (
            <select
              className={styles.accessSelect}
              value={current.value}
              disabled={isSaving}
              aria-label={intl.formatMessage(accessMessages.heading)}
              onChange={(e) => onChange(e.target.value)}
            >
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {labelOf(option)}
                </option>
              ))}
            </select>
          ) : (
            <div className={styles.accessLabel}>{labelOf(current)}</div>
          )}
          <div className={styles.accessDescription} aria-live="polite">
            {isSaving ? (
              <FormattedMessage {...accessMessages.updating} />
            ) : (
              <FormattedMessage
                {...current.description}
                values={current.description.values}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ShareModal() {
  const intl = useIntl();
  const setModal = useStore((state) => state.setModal);
  const modal = useStore((state) => state.modal);
  const storeVisibility = useStore((state) => state.sceneVisibility);
  const { currentUser } = useAuthContext();

  const [sceneData, setSceneData] = useState(null);
  const [authorUsername, setAuthorUsername] = useState(null);
  const [locationString, setLocationString] = useState(null);
  const [isSavingVisibility, setIsSavingVisibility] = useState(false);
  const [isSavingRemix, setIsSavingRemix] = useState(false);
  // The gear's settings view: remixing, thumbnail, team.
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    if (modal !== 'share') setShowSettings(false);
  }, [modal]);

  // Get current scene data
  useEffect(() => {
    const fetchSceneData = async () => {
      const sceneId = STREET.utils.getCurrentSceneId();
      if (!sceneId || !currentUser) {
        setSceneData(null);
        return;
      }

      try {
        const sceneDocRef = doc(db, 'scenes', sceneId);
        const sceneSnapshot = await getDoc(sceneDocRef);
        if (sceneSnapshot.exists()) {
          const data = sceneSnapshot.data();
          setSceneData(data);

          // Fetch author username
          if (data.author) {
            try {
              const profile = await getUserProfile(data.author);
              setAuthorUsername(profile?.username || null);
            } catch (error) {
              console.error('Error fetching author profile:', error);
              setAuthorUsername(null);
            }
          }
        } else {
          setSceneData(null);
          setAuthorUsername(null);
        }
      } catch (error) {
        console.error('Error fetching scene data:', error);
        setSceneData(null);
        setAuthorUsername(null);
      }
    };

    if (modal === 'share') {
      fetchSceneData();

      // Get location string from street-geo component
      const geoLayer = document.getElementById('reference-layers');
      if (geoLayer && geoLayer.hasAttribute('street-geo')) {
        const geoData = geoLayer.getAttribute('street-geo');
        const cleanedLocation = formatLocationString(geoData.locationString);
        if (cleanedLocation) {
          setLocationString(cleanedLocation);
        }
      } else {
        setLocationString(null);
      }
    }
  }, [modal, currentUser]);

  // Track when share modal opens for camera positioning
  useEffect(() => {
    if (modal === 'share') {
      posthog.capture('share_modal_opened', {
        scene_id: STREET.utils.getCurrentSceneId()
      });
    }
  }, [modal]);

  const copyToClipboard = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      STREET.notify.successMessage(
        intl.formatMessage({
          id: 'shareModal.linkCopied',
          defaultMessage: 'Link copied'
        })
      );
    } catch (err) {
      console.error('Failed to copy text: ', err);
    }
  };

  const getShareUrl = () => {
    const sceneId = STREET.utils.getCurrentSceneId();
    if (sceneId) {
      // Path form so pasted links unfurl per-scene (server-visible, #1970)
      return `https://3dstreet.app${scenePath(sceneId)}`;
    }
    return window.location.href;
  };

  const handleEmailShare = () => {
    const sceneTitle =
      sceneData?.title ||
      intl.formatMessage({
        id: 'shareModal.untitledScene',
        defaultMessage: 'Untitled Scene'
      });
    const authorName =
      authorUsername ||
      intl.formatMessage({
        id: 'shareModal.anonymous',
        defaultMessage: 'anonymous'
      });
    const location =
      locationString ||
      intl.formatMessage({
        id: 'shareModal.locationNotSet',
        defaultMessage: 'Location not set'
      });

    const subject = encodeURIComponent(
      intl.formatMessage(
        {
          id: 'shareModal.emailSubject',
          defaultMessage: 'Check out "{sceneTitle}" on 3DStreet'
        },
        { sceneTitle }
      )
    );
    const body = encodeURIComponent(
      intl.formatMessage(
        {
          id: 'shareModal.emailBody',
          defaultMessage:
            'I wanted to share this 3DStreet scene with you:\n\nTitle: {sceneTitle}\nCreated by: @{authorName}\nLocation: {location}\n\nView scene: {shareUrl}'
        },
        { sceneTitle, authorName, location, shareUrl }
      )
    );
    window.open(`mailto:?subject=${subject}&body=${body}`);
    posthog.capture('share_via_email', {
      scene_id: STREET.utils.getCurrentSceneId()
    });
  };

  const handleOSShare = async () => {
    if (navigator.share) {
      try {
        const sceneTitle =
          sceneData?.title ||
          intl.formatMessage({
            id: 'shareModal.untitledScene',
            defaultMessage: 'Untitled Scene'
          });
        const authorName =
          authorUsername ||
          intl.formatMessage({
            id: 'shareModal.anonymous',
            defaultMessage: 'anonymous'
          });

        await navigator.share({
          title: intl.formatMessage(
            {
              id: 'shareModal.osShareTitle',
              defaultMessage: '{sceneTitle} - 3DStreet Scene'
            },
            { sceneTitle }
          ),
          text: intl.formatMessage(
            {
              id: 'shareModal.osShareText',
              defaultMessage:
                'Check out "{sceneTitle}" by @{authorName} on 3DStreet'
            },
            { sceneTitle, authorName }
          ),
          url: shareUrl
        });
        posthog.capture('share_via_os', {
          scene_id: STREET.utils.getCurrentSceneId()
        });
      } catch (error) {
        if (error.name !== 'AbortError') {
          console.error('Error sharing:', error);
        }
      }
    } else {
      STREET.notify.errorMessage(
        intl.formatMessage({
          id: 'shareModal.webShareUnsupported',
          defaultMessage: 'Web Share API is not supported in this browser'
        })
      );
    }
  };

  const sceneId = STREET.utils.getCurrentSceneId();
  const shareUrl = getShareUrl();
  const canShare = currentUser && sceneId;
  // The store knows the open scene's visibility, so the dropdown shows it
  // before the scene doc arrives instead of flashing Public.
  const visibility = sceneData?.visibility || storeVisibility || 'public';
  const allowRemix = sceneData?.allowRemix !== false;
  const isAuthor = !!currentUser && sceneData?.author === currentUser.uid;
  // A team scene (#1267 Phase 2): its owners and admins manage sharing.
  const sceneTeam = sceneData?.orgId
    ? (currentUser?.orgs || []).find((org) => org.orgId === sceneData.orgId)
    : null;
  const canManageSharing = sceneData?.orgId
    ? isTeamManagerRole(sceneTeam?.role) && sceneTeam.status === 'active'
    : isAuthor;

  const openPrivateScenePaywall = (requested) => {
    posthog.capture('private_scene_paywall', {
      scene_id: sceneId,
      visibility: requested
    });
    useStore.getState().startCheckout('private_scene');
  };

  const handleVisibilityChange = async (next) => {
    if (next === visibility || isSavingVisibility) return;
    // Lowering a private scene to unlisted needs no Pro.
    const isRestricting =
      next === 'private' || (next === 'unlisted' && visibility === 'public');
    if (isRestricting && !sceneData?.orgId && !currentUser?.isPro) {
      openPrivateScenePaywall(next);
      return;
    }
    setIsSavingVisibility(true);
    try {
      const saved = await saveSceneVisibility(sceneId, next);
      setSceneData((data) => ({ ...data, visibility: saved }));
      useStore.getState().setSceneVisibility(saved);
      posthog.capture('scene_visibility_changed', {
        scene_id: sceneId,
        visibility: saved
      });
    } catch (error) {
      if (error?.details?.reason === 'pro-required') {
        openPrivateScenePaywall(next);
      } else {
        console.error('Error changing scene visibility:', error);
        STREET.notify.errorMessage(
          intl.formatMessage({
            id: 'shareModal.visibilityError',
            defaultMessage: 'Could not change who can open this scene.'
          })
        );
      }
    } finally {
      setIsSavingVisibility(false);
    }
  };

  const handleRemixChange = async (next) => {
    if (next === allowRemix || isSavingRemix) return;
    if (next === false && !sceneData?.orgId && !currentUser?.isPro) {
      openPrivateScenePaywall('no_remix');
      return;
    }
    setIsSavingRemix(true);
    try {
      const saved = await saveSceneRemix(sceneId, next);
      setSceneData((data) => ({ ...data, allowRemix: saved }));
      useStore.getState().setSceneAllowRemix(saved);
      posthog.capture('scene_remix_changed', {
        scene_id: sceneId,
        allow_remix: saved
      });
    } catch (error) {
      if (error?.details?.reason === 'pro-required') {
        openPrivateScenePaywall('no_remix');
      } else {
        console.error('Error changing scene remix setting:', error);
        STREET.notify.errorMessage(
          intl.formatMessage({
            id: 'shareModal.remixError',
            defaultMessage: 'Could not update the remix setting.'
          })
        );
      }
    } finally {
      setIsSavingRemix(false);
    }
  };

  const sceneTitle =
    sceneData?.title ||
    intl.formatMessage({
      id: 'shareModal.untitledScene',
      defaultMessage: 'Untitled Scene'
    });
  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const close = () => setModal(null);

  return (
    <Modal
      className={styles.shareModalWrapper}
      isOpen={modal === 'share'}
      onClose={close}
      titleElement={
        <div className={styles.header}>
          {showSettings ? (
            <>
              <button
                type="button"
                className={styles.iconButton}
                onClick={() => setShowSettings(false)}
                aria-label={intl.formatMessage({
                  id: 'shareModal.back',
                  defaultMessage: 'Back'
                })}
              >
                <AwesomeIcon icon={faArrowLeft} size={16} />
              </button>
              <h2 className={styles.title}>
                <FormattedMessage
                  id="shareModal.settingsTitle"
                  defaultMessage="Settings"
                />
              </h2>
            </>
          ) : (
            <h2 className={styles.title}>
              {canShare ? (
                <FormattedMessage
                  id="shareModal.titleWithName"
                  defaultMessage="Share “{title}”"
                  values={{ title: sceneTitle }}
                />
              ) : (
                <FormattedMessage
                  id="shareModal.title"
                  defaultMessage="Share Scene"
                />
              )}
            </h2>
          )}
          {canShare && !showSettings && (
            <button
              type="button"
              className={styles.iconButton}
              onClick={() => setShowSettings(true)}
              aria-label={intl.formatMessage({
                id: 'shareModal.settings',
                defaultMessage: 'Sharing settings'
              })}
            >
              <AwesomeIcon icon={faGear} size={16} />
            </button>
          )}
        </div>
      }
    >
      <div className={styles.wrapper}>
        {!canShare ? (
          <div className={styles.notShareable}>
            <h3>
              {!currentUser ? (
                <FormattedMessage
                  id="shareModal.signInToShare"
                  defaultMessage="Please sign in to share your scene"
                />
              ) : (
                <FormattedMessage
                  id="shareModal.saveToShare"
                  defaultMessage="Please save your scene to share it"
                />
              )}
            </h3>
            {!currentUser && (
              <Button onClick={() => useStore.getState().openSignInToSave()}>
                <FormattedMessage {...commonMessages.signInToCloud} />
              </Button>
            )}
          </div>
        ) : showSettings ? (
          <div className={styles.content}>
            {canManageSharing && (
              <div className={styles.settingRow}>
                <div className={styles.settingText}>
                  <div className={styles.settingLabel}>
                    <FormattedMessage
                      id="shareModal.allowRemixSwitch"
                      defaultMessage="Others can open a copy in the editor"
                    />
                    {!currentUser?.isPro && !sceneData?.orgId && (
                      <span className={styles.proBadge}>PRO</span>
                    )}
                  </div>
                  <div className={styles.settingDescription} aria-live="polite">
                    {isSavingRemix ? (
                      <FormattedMessage {...accessMessages.updating} />
                    ) : (
                      <FormattedMessage
                        id="shareModal.allowRemixSwitchDescription"
                        defaultMessage="Turning this off hides Remix. It's a deterrent, not protection: anyone who can open the scene can still see it."
                      />
                    )}
                  </div>
                </div>
                <div className={styles.settingControl}>
                  {isSavingRemix && (
                    <span className={styles.spinning}>
                      <AwesomeIcon icon={faSpinner} size={16} />
                    </span>
                  )}
                  <Toggle
                    id="share-allow-remix"
                    status={allowRemix}
                    disabled={isSavingRemix}
                    onChange={handleRemixChange}
                  />
                </div>
              </div>
            )}
            {canManageSharing && (
              <div className={styles.settingRow}>
                <div className={styles.settingText}>
                  <div className={styles.settingLabel}>
                    <FormattedMessage
                      id="shareModal.thumbnail"
                      defaultMessage="Thumbnail"
                    />
                  </div>
                  <div className={styles.settingDescription}>
                    <FormattedMessage
                      id="shareModal.thumbnailDescription"
                      defaultMessage="Shown in link previews and scene lists."
                    />
                  </div>
                </div>
                <Button
                  variant="toolbtn"
                  onClick={() => setModal('screenshot')}
                >
                  <FormattedMessage
                    id="shareModal.changeThumbnail"
                    defaultMessage="Change Thumbnail"
                  />
                </Button>
              </div>
            )}
            <ShareTeamSection
              sceneId={sceneId}
              sceneData={sceneData}
              currentUser={currentUser}
              onMoved={(orgId, projectId) =>
                setSceneData((data) => ({ ...data, orgId, projectId }))
              }
            />
          </div>
        ) : (
          <div className={styles.content}>
            <GeneralAccess
              value={visibility}
              isPro={!!currentUser?.isPro}
              isSaving={isSavingVisibility}
              onChange={canManageSharing ? handleVisibilityChange : null}
              teamName={sceneTeam?.name}
            />
            {sceneTeam?.status === 'active' && !canManageSharing && (
              <p className={styles.note}>
                <FormattedMessage {...accessMessages.teamSharingManagersOnly} />
              </p>
            )}

            <div className={styles.footer}>
              <div className={styles.actions}>
                <Button
                  variant="toolbtn"
                  onClick={handleEmailShare}
                  leadingIcon={<AwesomeIcon icon={faEnvelope} size={14} />}
                >
                  <FormattedMessage
                    id="shareModal.emailButton"
                    defaultMessage="Email"
                  />
                </Button>
                {canNativeShare && (
                  <Button
                    variant="toolbtn"
                    onClick={handleOSShare}
                    leadingIcon={
                      <AwesomeIcon icon={faArrowUpFromBracket} size={14} />
                    }
                  >
                    <FormattedMessage {...commonMessages.share} />
                  </Button>
                )}
                <Button
                  variant="toolbtn"
                  onClick={() => copyToClipboard(shareUrl)}
                  leadingIcon={<AwesomeIcon icon={faLink} size={14} />}
                >
                  <FormattedMessage
                    id="shareModal.copyLink"
                    defaultMessage="Copy link"
                  />
                </Button>
              </div>
              <Button onClick={close}>
                <FormattedMessage id="shareModal.done" defaultMessage="Done" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

export { ShareModal };
