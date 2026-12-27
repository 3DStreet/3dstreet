import PropTypes from 'prop-types';
import useStore from '@/store';
import { AppSwitcher } from '@shared/navigation/components';
import { SceneEditTitle } from '../elements/SceneEditTitle';
import { Save } from '../elements/Save';
import { SidePanelToggle } from '../elements/SidePanelToggle';
import AppMenu from './AppMenu';
import PanelLoadSheen from './PanelLoadSheen';

/**
 * The top left of the app: logo, menus and scene title. One component for the
 * left panel, open or hidden, and for the viewer (Toolbar.jsx), so it is the
 * same in all of them. The viewer has no panel to toggle and nothing to save;
 * its `note` says whose scene it is and why it can't be edited. While a teammate
 * is editing, it has the save status too: where they'd look for it (#2196).
 */
const SceneHeader = ({ currentUser, isViewer = false, note = null }) => {
  const isLocked = useStore((state) => state.viewOnly === 'locked');
  return (
    <div id="left-panel-header">
      <div className="left-panel-header-row">
        <AppSwitcher />
        <AppMenu currentUser={currentUser} isViewer={isViewer} />
        {!isViewer && (
          <div className="left-panel-toggle">
            <SidePanelToggle side="left" />
          </div>
        )}
      </div>
      <div className="left-panel-title-row">
        {/* Ambient scene load sheen behind title + save (#2009). */}
        <PanelLoadSheen />
        <div className="scene-title clickable truncate">
          <SceneEditTitle readOnly={isViewer} />
        </div>
        {(!isViewer || isLocked) && (
          <Save currentUser={currentUser} isViewer={isViewer} />
        )}
      </div>
      {note && (
        <div className="left-panel-note" data-testid="scene-header-note">
          {note}
        </div>
      )}
    </div>
  );
};

SceneHeader.propTypes = {
  currentUser: PropTypes.object,
  isViewer: PropTypes.bool,
  note: PropTypes.node
};

export default SceneHeader;
