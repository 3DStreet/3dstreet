import { useEffect, useRef, useState } from 'react';
import { DropdownMenu } from 'radix-ui';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import { commonMessages } from '@/editor/i18n/commonMessages';
import ScenePlaceholder from '../../../../../ui_assets/ScenePlaceholder.svg';
import styles from './SceneCard.module.scss';
import { formatDistanceToNow } from 'date-fns';
import { es, fr, ptBR } from 'date-fns/locale';
import useStore from '@/store';
import { DropdownIcon } from '@shared/icons';
import { deleteScene, updateSceneIdAndTitle } from '../../../api/scene';
import { Button } from '../Button';
import { getUserProfile } from '@shared/utils/username';
import { dialog } from '@shared/dialog';
import { formatSharedMessage } from '@shared/i18n/sharedMessages';

// Maps our i18n locale codes to date-fns locale objects so the "time ago"
// string ("about 2 months ago") is localized. English is date-fns' default,
// so it needs no entry (undefined -> default en-US).
const DATE_FNS_LOCALES = { es, 'pt-BR': ptBR, fr };

function TimeAgo({ timestamp, includeAgo = false, locale }) {
  // Convert Firestore Timestamp to JavaScript Date object if it exists
  if (!timestamp) return null;

  const date = timestamp.toDate();

  // Use date-fns to get "time ago" format
  const timeAgo = formatDistanceToNow(date, {
    addSuffix: includeAgo,
    locale: DATE_FNS_LOCALES[locale]
  });

  return timeAgo;
}

const messages = defineMessages({
  confirmDelete: {
    id: 'sceneCard.confirmDelete',
    defaultMessage: 'Are you sure you want to delete this scene?'
  },
  deleteError: {
    id: 'sceneCard.deleteError',
    defaultMessage: 'Could not delete the scene.'
  },
  titleSaved: {
    id: 'sceneCard.titleSaved',
    defaultMessage: 'New scene title saved: {title}'
  },
  menu: {
    id: 'sceneCard.menu',
    defaultMessage: 'Scene actions'
  },
  titleError: {
    id: 'sceneCard.titleError',
    defaultMessage: 'Error updating scene title: {error}'
  }
});

// showAuthor: the author's @username under each card (community and team
// scenes). canRename / canDelete: the card menu's actions (your own scenes:
// both; a team's scenes: delete for owners and admins, #1267).
// projectNameOf(scene): the team project shown under the title, if any.
// onMove(scene): the menu's "Move to…" (into a team, or between its
// projects), for the scenes canMove(scene) allows.
const SceneCard = ({
  scenesData,
  handleSceneClick,
  setScenesData,
  isCommunityTabSelected,
  showAuthor = isCommunityTabSelected,
  canRename = !isCommunityTabSelected,
  canDelete = !isCommunityTabSelected,
  projectNameOf,
  canMove,
  onMove
}) => {
  const intl = useIntl();
  const locale = useStore((state) => state.locale);
  const [editIndex, setEditIndex] = useState(null);
  const [editInputValue, setEditInputValue] = useState('');
  const [authorUsernames, setAuthorUsernames] = useState({});
  const editInputRef = useRef(null);
  // Set when the menu's Rename is picked: the menu then leaves focus in the
  // title field instead of returning it to the ⋯ button.
  const renamingRef = useRef(false);

  const handleDeleteScene = async (scene) => {
    const isConfirmed = await dialog.confirm({
      message: formatSharedMessage('deleteSceneConfirm', {
        name: scene.data().title || formatSharedMessage('meshUntitled')
      }),
      confirmLabel: formatSharedMessage('dialogDelete'),
      danger: true
    });

    // Only proceed with the delete if the user pressed OK
    if (isConfirmed) {
      try {
        await deleteScene(scene.id);
      } catch (error) {
        console.error('Error deleting scene:', error);
        STREET.notify.errorMessage(intl.formatMessage(messages.deleteError));
        return;
      }
      const updatedScenesData = scenesData.filter(
        (item) => item.id !== scene.id
      );
      setScenesData(updatedScenesData);
    }
  };

  const handleEditScene = (index) => {
    setEditIndex(index);
    setEditInputValue(scenesData[index].data().title);
    // After state updates, focus and select the input content
    setTimeout(() => {
      editInputRef.current.focus();
      editInputRef.current.select();
    }, 0);
  };

  const handleSaveTitle = async () => {
    try {
      const scene = scenesData[editIndex];
      if (!scene) return;

      await updateSceneIdAndTitle(scene.id, editInputValue);

      const updatedScenes = scenesData.map((s) => {
        if (s.id === scene.id) {
          return {
            ...s,
            id: scene.id,
            data: () => ({ ...s.data(), title: editInputValue })
          };
        }
        return s;
      });

      setScenesData(updatedScenes);
      setEditIndex(null);
      STREET.notify.successMessage(
        intl.formatMessage(messages.titleSaved, { title: editInputValue })
      );
    } catch (error) {
      console.error('Error with update title', error);
      STREET.notify.errorMessage(
        intl.formatMessage(messages.titleError, { error: `${error}` })
      );
    }
  };

  const handleCancelClick = () => {
    if (
      scenesData[editIndex] &&
      scenesData[editIndex].data().title !== undefined
    ) {
      setEditInputValue(scenesData[editIndex].data().title);
    }
    setEditIndex(null);
  };

  const handleChange = (event) => {
    setEditInputValue(event.target.value);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter') {
      handleSaveTitle();
    } else if (event.key === 'Escape') {
      handleCancelClick();
    }
  };

  // Fetch usernames for scene authors
  useEffect(() => {
    const fetchUsernames = async () => {
      const authorsToFetch = {};

      // Collect unique author IDs
      scenesData?.forEach((scene) => {
        const authorId = scene.data().author;
        if (authorId && !authorUsernames[authorId]) {
          authorsToFetch[authorId] = true;
        }
      });

      // Fetch profiles for all unique authors
      const fetchedUsernames = { ...authorUsernames };
      for (const authorId of Object.keys(authorsToFetch)) {
        try {
          const profile = await getUserProfile(authorId);
          fetchedUsernames[authorId] = profile?.username || null;
        } catch (error) {
          console.error(`Error fetching profile for user ${authorId}:`, error);
        }
      }

      setAuthorUsernames(fetchedUsernames);
    };

    if (scenesData?.length > 0) {
      fetchUsernames();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenesData]);

  return (
    <div className={styles.wrapper}>
      {scenesData?.map((scene, index) => (
        <div key={index} className={styles.card} title={scene.data().title}>
          <div
            className={styles.img}
            onClick={(event) => scene.id && handleSceneClick(scene, event)}
            style={{
              backgroundImage: `url(${
                scene.data().imagePath || ScenePlaceholder
              })`,
              backgroundSize: 'cover',
              backgroundPosition: 'center'
            }}
          />
          <div>
            {editIndex === index ? (
              <input
                ref={editInputRef}
                type="text"
                defaultValue={scene.data().title}
                className={styles.editInput}
                onChange={handleChange}
                value={editInputValue}
                onKeyDown={handleKeyDown}
              />
            ) : (
              <>
                <p className={styles.title}>{scene.data().title}</p>
                {projectNameOf?.(scene) && (
                  <p className={styles.project}>{projectNameOf(scene)}</p>
                )}
              </>
            )}
          </div>
          {editIndex !== index ? (
            <>
              <div className={styles.userBlock}>
                <div className={styles.userName}>
                  {showAuthor &&
                  scene.data().author &&
                  authorUsernames[scene.data().author] ? (
                    <div className={styles.communityInfo}>
                      <p className={styles.usernameDisplay}>
                        @{authorUsernames[scene.data().author]}
                      </p>
                      <p className={styles.timestamp}>
                        {TimeAgo({
                          timestamp: scene.data().updateTimestamp,
                          includeAgo: true,
                          locale
                        })}
                      </p>
                    </div>
                  ) : (
                    <div className={styles.communityInfo}>
                      <p className={styles.usernameDisplay}></p>
                      <p className={styles.timestamp}>
                        {TimeAgo({
                          timestamp: scene.data().updateTimestamp,
                          includeAgo: true,
                          locale
                        })}
                      </p>
                    </div>
                  )}
                </div>
                {(canRename || canDelete || (onMove && canMove?.(scene))) && (
                  <DropdownMenu.Root
                    modal={false}
                    onOpenChange={(open) => open && setEditIndex(null)}
                  >
                    <DropdownMenu.Trigger asChild>
                      <button
                        type="button"
                        className={styles.menuTrigger}
                        aria-label={intl.formatMessage(messages.menu)}
                        // Escape closes the menu only: Open closes on the
                        // document's Escape keyup.
                        onKeyUp={(e) =>
                          e.key === 'Escape' && e.stopPropagation()
                        }
                      >
                        <DropdownIcon />
                      </button>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Portal>
                      <DropdownMenu.Content
                        className="MenubarContent"
                        align="end"
                        sideOffset={4}
                        // Rename focuses its title field: keep focus there.
                        onCloseAutoFocus={(e) => {
                          if (renamingRef.current) e.preventDefault();
                          renamingRef.current = false;
                        }}
                      >
                        {canRename && (
                          <DropdownMenu.Item
                            className="MenubarItem"
                            onSelect={() => {
                              renamingRef.current = true;
                              handleEditScene(index);
                            }}
                          >
                            <FormattedMessage
                              id="sceneCard.editName"
                              defaultMessage="Edit scene name"
                            />
                          </DropdownMenu.Item>
                        )}
                        {onMove && canMove?.(scene) && (
                          <DropdownMenu.Item
                            className="MenubarItem"
                            onSelect={() => onMove(scene)}
                          >
                            <FormattedMessage
                              id="sceneCard.moveTo"
                              defaultMessage="Move to…"
                            />
                          </DropdownMenu.Item>
                        )}
                        {canDelete && (
                          <DropdownMenu.Item
                            className="MenubarItem"
                            onSelect={() => handleDeleteScene(scene)}
                          >
                            <FormattedMessage
                              id="sceneCard.delete"
                              defaultMessage="Delete scene"
                            />
                          </DropdownMenu.Item>
                        )}
                      </DropdownMenu.Content>
                    </DropdownMenu.Portal>
                  </DropdownMenu.Root>
                )}
              </div>
              {/* Placeholder to return LastModified here when username + thumbnail done */}
              {/* <p className={styles.date}>
                <LastModified timestamp={scene.data().updateTimestamp} />
              </p> */}
            </>
          ) : (
            <div className={styles.editButtons}>
              <Button
                variant="toolbtn"
                className={styles.editButton}
                onClick={handleSaveTitle}
                disabled={editInputValue === scene.data().title}
              >
                <FormattedMessage
                  id="sceneCard.saveChanges"
                  defaultMessage="Save changes"
                />
              </Button>
              <Button
                variant="toolbtn"
                className={styles.editButton}
                onClick={handleCancelClick}
              >
                <FormattedMessage {...commonMessages.cancel} />
              </Button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

export { SceneCard };
