import { useState } from 'react';
import { useIntl } from 'react-intl';
import useStore from '@/store';
import { canCopyScene, sceneSaveMode } from '@/editor/lib/sceneAccess';
import { Button } from '@/editor/components/elements';
import {
  CloudSavedIcon,
  CloudSavingIcon,
  CloudNotSavedIcon
} from '@shared/icons';
import { HoverCard } from 'radix-ui';
import { SaveStatusCard, describeSaveState } from './SaveStatusCard';
import cardStyles from './SaveStatusCard.module.scss';

// The save status button; the saving itself is SceneSaver's. The viewer shows it
// while a teammate is editing (SceneHeader), labeled "View only".
export const Save = ({ currentUser, isViewer = false }) => {
  const intl = useIntl();
  const { isSavingScene, openSignInToSave, saveScene } = useStore();

  // Re-render when the team scene's lock or team changes (sceneSaveMode
  // reads them from the store).
  useStore((state) => state.editLock.status);
  useStore((state) => state.sceneOrgId);
  useStore((state) => state.viewOnly);
  useStore((state) => state.sceneVisibility);
  useStore((state) => state.sceneAllowRemix);
  const saveFailure = useStore((state) => state.saveFailure);
  const saveMode = currentUser ? sceneSaveMode(currentUser) : null;
  const isAuthor = () => saveMode === 'own' || saveMode === 'team';
  // Nothing to save here: a team scene someone else is editing, one the
  // user may only view, or a scene they may not copy either (#2196).
  const isBlockedTeamScene =
    ['team-locked', 'team-viewer', 'team-inactive'].includes(saveMode) ||
    (saveMode === 'copy' && !canCopyScene(currentUser));

  // The icon's state, which the hover card explains (#2248).
  let state;
  if (!currentUser) state = 'signedOut';
  else if (isSavingScene) state = 'saving';
  else if (isBlockedTeamScene) state = 'blocked';
  else if (!isAuthor()) state = 'copy';
  else if (saveFailure) state = 'failed';
  else state = 'saved';

  const [cardOpen, setCardOpen] = useState(false);
  const editLock = useStore((s) => s.editLock);
  const { title } = describeSaveState(intl, state, saveMode, editLock);

  const runAction = (action) => {
    setCardOpen(false);
    if (action === 'signIn') openSignInToSave();
    else if (action === 'saveAs') saveScene(true, true);
    else if (action === 'save') saveScene(false);
    else if (action === 'move') useStore.getState().openShareSettings();
    else if (action === 'share') useStore.getState().setModal('share');
  };
  // What clicking the icon does: the state's action, or save again. A team
  // scene that can't be saved here: the card, as a touch screen has no hover.
  // A save in flight: nothing.
  const onClick = {
    signedOut: () => runAction('signIn'),
    copy: () => runAction('saveAs'),
    failed: () => runAction('save'),
    saved: () => runAction('save'),
    blocked: () => setCardOpen(true)
  }[state];

  const Icon =
    state === 'saving'
      ? CloudSavingIcon
      : state === 'saved'
        ? CloudSavedIcon
        : CloudNotSavedIcon;

  return (
    <HoverCard.Root
      open={cardOpen}
      onOpenChange={setCardOpen}
      openDelay={150}
      closeDelay={200}
    >
      <HoverCard.Trigger asChild>
        <Button
          variant="save"
          aria-label={title}
          data-save-state={state}
          onClick={onClick}
          className={isViewer ? 'view-only-status' : undefined}
        >
          <Icon />
          {isViewer && <span>{title}</span>}
        </Button>
      </HoverCard.Trigger>
      <HoverCard.Portal>
        <HoverCard.Content
          side="bottom"
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className={cardStyles.content}
        >
          <SaveStatusCard
            state={state}
            saveMode={saveMode}
            currentUser={currentUser}
            onAction={runAction}
          />
          <HoverCard.Arrow className={cardStyles.arrow} />
        </HoverCard.Content>
      </HoverCard.Portal>
    </HoverCard.Root>
  );
};
