import { FormattedMessage } from 'react-intl';
import { useStartAction } from '@/editor/hooks';

/** The Start button's text: what pressing it does in this scene. */
export const StartActionLabel = () => {
  switch (useStartAction()) {
    case 'shots':
      return (
        <FormattedMessage id="startAction.shots" defaultMessage="Play shots" />
      );
    case 'drive':
      return <FormattedMessage id="startAction.drive" defaultMessage="Drive" />;
    case 'fly':
      return <FormattedMessage id="startAction.fly" defaultMessage="Fly" />;
    default:
      return <FormattedMessage id="viewer.play" defaultMessage="Start" />;
  }
};
