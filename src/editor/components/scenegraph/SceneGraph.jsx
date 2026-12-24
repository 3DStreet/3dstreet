/* eslint-disable no-unused-vars */
import classNames from 'classnames';
import debounce from 'lodash-es/debounce';
import PropTypes from 'prop-types';
import React from 'react';
import { FormattedMessage, defineMessages, injectIntl } from 'react-intl';
import Events from '../../lib/Events';
import Entity, { isContainer } from './Entity';
import { ToolbarWrapper } from './ToolbarWrapper';
import { AwesomeIcon } from '../elements/AwesomeIcon';
import { faChevronRight } from '@fortawesome/free-solid-svg-icons';
import { FolderPlusIcon, Plus20Circle } from '@shared/icons';
import {
  ensureId,
  getEntityDisplayName,
  reorderEntityRelativeTo
} from '../../lib/entity';
import {
  USER_GROUP_CLASS,
  canReparent,
  isUserGroup
} from '../../lib/groups/groupModel.js';
import { isDataLayer } from '../../lib/geo/dataLayers.js';
import { isReparentInFlight } from '../../lib/commands/EntityReparentCommand.js';
import { newGroupPlacement } from '../../lib/groups/groupPlacement.js';
import {
  groupGapLevels,
  isNoOpDrop,
  levelAtX,
  lineIndentPx,
  pickLevel
} from './dropLevels.js';
import {
  openBlockParts,
  openGroupRole,
  resolveRowClick,
  selectionAfterMove
} from './openGroupRows.js';
import { isEditableTarget } from '@shared/utils/dom.js';
import { useViewOnlyTip } from '@/editor/lib/useViewOnly';
import posthog from 'posthog-js';
import AssetsPanel from './AssetsPanel';
import PanelLoadSheen from './PanelLoadSheen';
import WorldRow from './WorldRow';
import AppMenu from './AppMenu';
import { AppSwitcher } from '@shared/navigation/components';
import { SceneEditTitle } from '../elements/SceneEditTitle';
import { Save } from '../elements/Save';
import { StoryTab } from '../elements/Story';
import { AIRenderProgress } from '../elements/AIRenderProgress';
import { Tabs } from '../elements';
import useStore from '@/store';
import { AuthContext } from '@/editor/contexts';
import { commonMessages } from '@/editor/i18n/commonMessages';
const HIDDEN_CLASSES = ['teleportRay', 'hitEntity', 'hideFromSceneGraph'];
const HIDDEN_IDS = ['dropPlane', 'previewEntity'];

const messages = defineMessages({
  newGroup: {
    id: 'sceneGraph.newGroup',
    defaultMessage: 'New group'
  }
});

// `insertionInfo.host` of a drop over the strip after the last row.
const DROP_STRIP = 'drop-strip';

// A drop line between rows: 2 px centred on the boundary at `gapY` (kept
// inside the list at its top edge), placed absolutely so showing it moves
// nothing. A drop that lands in a group starts at that level's indent, with a
// chevron for "inside"; any other runs the full width.
// How far a drop line stops short of the list's edges, so it ends inside the
// open group's white box (drawn 3px in from the rows' edges, 1px wide).
const DROP_LINE_INSET_PX = 4;

function DropLine({ gapY, indentPx }) {
  const atLevel = indentPx != null;
  return (
    <span
      className={classNames('drop-line', { 'at-level': atLevel })}
      style={{
        top: `${Math.max(0, gapY - 1)}px`,
        left: `${atLevel ? indentPx : DROP_LINE_INSET_PX}px`
      }}
      aria-hidden="true"
    >
      {atLevel && <AwesomeIcon icon={faChevronRight} size={8} />}
    </span>
  );
}
DropLine.propTypes = {
  gapY: PropTypes.number,
  indentPx: PropTypes.number
};

// Expand state outlives the panel: the scene graph unmounts whenever the
// editor closes (Play, View), and a remount that started from a fresh map
// came back with every group collapsed around a still-selected item (#2140).
// Keyed by element, so a newly loaded scene starts collapsed on its own.
const expandedElementsAcrossMounts = new WeakMap();

class SceneGraph extends React.Component {
  static contextType = AuthContext;
  static propTypes = {
    intl: PropTypes.object,
    scene: PropTypes.object,
    selectedEntity: PropTypes.object,
    // Why the scene can't be edited, or null (useViewOnlyTip).
    viewOnlyTip: PropTypes.string
  };

  static defaultProps = {
    selectedEntity: ''
  };

  constructor(props) {
    super(props);
    this.state = {
      entities: [],
      expandedElements: expandedElementsAcrossMounts.set(props.scene, true),
      panelsVisible: useStore.getState().panelsVisible,
      activeTab: useStore.getState().leftPanelTab,
      selectedIndex: -1,
      // Drag and drop state
      draggedEntity: null,
      hoveredDropTarget: null,
      insertionInfo: null,
      // Row whose label is in inline-rename mode (context menu Rename)
      renamingEntity: null
    };
    // Ids of expanded rows whose element a move has just discarded, so the
    // element that replaces it (same id) opens expanded too.
    this.expandedIdsInTransit = new Set();

    this.rebuildEntityOptions = debounce(
      this.rebuildEntityOptions.bind(this),
      0
    );
  }

  onEntityUpdate = (detail) => {
    if (
      detail.component === 'id' ||
      detail.component === 'class' ||
      detail.component === 'mixin' ||
      detail.component === 'visible' ||
      detail.component === 'data-layer-name'
    ) {
      this.rebuildEntityOptions();
    }
  };

  onChildAttachedDetached = (event) => {
    if (this.includeInSceneGraph(event.detail.el)) {
      this.rebuildEntityOptions();
    }
  };

  componentDidMount() {
    this.rebuildEntityOptions();
    Events.on('entityupdate', this.onEntityUpdate);
    // Row badges (getEntityBadges) reflect role components, so a component
    // added or removed on an entity re-renders the rows.
    Events.on('componentadd', this.rebuildEntityOptions);
    Events.on('componentremove', this.rebuildEntityOptions);
    Events.on('openassetspanel', this.showAssetsPanel);
    Events.on('entityremoved', this.onEntityRemoved);
    Events.on('entitycreated', this.onEntityCreated);
    document.addEventListener('child-attached', this.onChildAttachedDetached);
    document.addEventListener('child-detached', this.onChildAttachedDetached);
    this.unsubscribePanels = useStore.subscribe(
      (state) => state.panelsVisible,
      (panelsVisible) => this.setState({ panelsVisible })
    );
    this.unsubscribeTab = useStore.subscribe(
      (state) => state.leftPanelTab,
      (activeTab) => this.setState({ activeTab })
    );
    Events.on('groupscopechanged', this.onGroupScopeChanged);
    // The panel is unmounted while the editor is closed and misses scope
    // changes made then, so it shows whatever is open when it mounts.
    this.showOpenGroup();
    // The selection survives the editor closing, but componentDidUpdate
    // only sees later changes: open the rows down to it now.
    if (this.props.selectedEntity?.isEntity) {
      this.expandToRoot(this.props.selectedEntity);
      this.scrollToRowSoon(this.props.selectedEntity);
    }
  }

  componentWillUnmount() {
    Events.off('entityupdate', this.onEntityUpdate);
    Events.off('componentadd', this.rebuildEntityOptions);
    Events.off('componentremove', this.rebuildEntityOptions);
    Events.off('openassetspanel', this.showAssetsPanel);
    Events.off('entityremoved', this.onEntityRemoved);
    Events.off('entitycreated', this.onEntityCreated);
    document.removeEventListener(
      'child-attached',
      this.onChildAttachedDetached
    );
    document.removeEventListener(
      'child-detached',
      this.onChildAttachedDetached
    );
    this.unsubscribePanels?.();
    this.unsubscribeTab?.();
    Events.off('groupscopechanged', this.onGroupScopeChanged);
    // A pending scroll must not fire after the panel is gone (it reads
    // `document`, which a test environment has already torn down).
    this.scrollTimers.forEach(clearTimeout);
    this.scrollTimers.clear();
  }

  // Pending scrollToRowSoon / scrollToBlockSoon timers, cleared on unmount.
  scrollTimers = new Set();

  scrollSoon = (fn) => {
    const id = setTimeout(() => {
      this.scrollTimers.delete(id);
      fn();
    }, 100);
    this.scrollTimers.add(id);
  };

  // The open groups as elements, outermost first, read from the scope
  // controller each time rather than kept: a moved group keeps its id in the
  // scope but is a new element.
  openGroups = () => AFRAME.INSPECTOR.groupScope?.openElements?.() ?? [];

  innermostOpenGroup = () => {
    const openGroups = this.openGroups();
    return openGroups[openGroups.length - 1] ?? null;
  };

  // Expand the innermost open group (its own members only, and the groups
  // around it as far as its row) and, when nothing is selected, bring its
  // row into view, unless it is the one already shown.
  showOpenGroup = () => {
    const openGroup = this.innermostOpenGroup();
    if (openGroup && openGroup !== this.shownOpenGroup) {
      this.state.expandedElements.set(openGroup, true);
      this.expandToRoot(openGroup);
      this.scrollToBlockSoon(openGroup, () => !this.props.selectedEntity);
    }
    this.shownOpenGroup = openGroup;
  };

  onGroupScopeChanged = () => {
    this.showOpenGroup();
    // The rows read the open groups when they render.
    this.forceUpdate();
  };

  // Expand state is keyed by element, and a move replaces the moved subtree's
  // elements with new ones carrying the same ids.
  onEntityRemoved = (entity) => {
    for (const el of [entity, ...entity.querySelectorAll('[id]')]) {
      if (el.id && this.isExpanded(el)) this.expandedIdsInTransit.add(el.id);
    }
  };

  onEntityCreated = (entity) => {
    if (this.expandedIdsInTransit.size) {
      for (const el of [entity, ...entity.querySelectorAll('[id]')]) {
        if (this.expandedIdsInTransit.delete(el.id)) {
          this.state.expandedElements.set(el, true);
        }
      }
    }
    // Show a data layer just added, under the Geospatial row.
    if (isDataLayer(entity)) {
      this.state.expandedElements.set(entity.parentNode, true);
    }
    // Also re-renders rows whose move has just settled, so they can be
    // dragged again.
    this.setState({ expandedElements: this.state.expandedElements });
  };

  /**
   * Selected entity updated from somewhere else in the app.
   */
  componentDidUpdate(prevProps) {
    if (prevProps.selectedEntity !== this.props.selectedEntity) {
      this.selectEntity(this.props.selectedEntity);
    }
  }

  selectEntity = (entity) => {
    let found = false;
    for (let i = 0; i < this.state.entities.length; i++) {
      const entityOption = this.state.entities[i];
      if (entityOption.entity === entity) {
        this.setState({ selectedIndex: i });
        this.scrollToRowSoon(entity);
        // Make sure selected value is visible in scenegraph
        this.expandToRoot(entity);
        posthog.capture('entity_selected', {
          entity: getEntityDisplayName(entity)
        });
        Events.emit('entityselect', entity);
        found = true;
        break;
      }
    }

    if (!found) {
      this.setState({ selectedIndex: -1 });
      // Not in the Layers list, but shown under the Geospatial row.
      if (isDataLayer(entity)) this.expandToRoot(entity);
    }
  };

  // After 100 ms, by when React has rendered the row, scroll the entity's row
  // into view if it is not fully in view and `shouldScroll()` still agrees.
  // The row is looked up then, not now: the list may not be built yet, or may
  // have been rebuilt meanwhile.
  scrollToRowSoon = (entity, shouldScroll = () => true) => {
    this.scrollSoon(() => {
      if (!shouldScroll()) return;
      const i = this.state.entities.findIndex((o) => o.entity === entity);
      const node = i >= 0 ? document.getElementById('sgnode' + i) : null;
      const scrollableContainer = document.querySelector('#scenegraph .layers');
      if (!node || !scrollableContainer) return;
      const containerRect = scrollableContainer.getBoundingClientRect();
      const nodeRect = node.getBoundingClientRect();
      const isVisible =
        nodeRect.top >= containerRect.top &&
        nodeRect.bottom <= containerRect.bottom;
      if (!isVisible) {
        node.scrollIntoView({ behavior: 'smooth' });
      }
    });
  };

  // Like scrollToRowSoon, for a group's row and the rows listed under it:
  // scroll as little as brings the whole block into view, or, when it is
  // taller than the list, bring its top row to the top.
  scrollToBlockSoon = (group, shouldScroll = () => true) => {
    this.scrollSoon(() => {
      if (!shouldScroll()) return;
      const nodes = [];
      this.state.entities.forEach((o, i) => {
        if (o.entity !== group && !group.contains(o.entity)) return;
        const node = document.getElementById('sgnode' + i);
        if (node) nodes.push(node);
      });
      const container = document.querySelector('#scenegraph .layers');
      if (!nodes.length || !container) return;
      const view = container.getBoundingClientRect();
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const top = first.getBoundingClientRect().top;
      const bottom = Math.max(
        ...nodes.map((node) => node.getBoundingClientRect().bottom)
      );
      if (top >= view.top && bottom <= view.bottom) return;
      if (top < view.top || bottom - top > view.bottom - view.top) {
        first.scrollIntoView({ behavior: 'smooth' });
      } else {
        last.scrollIntoView({ behavior: 'smooth', block: 'end' });
      }
    });
  };

  // A click on a row opens the selected group or selects the row (see
  // resolveRowClick).
  clickRow = (entity, event) => {
    // The later clicks of a double-click do nothing: they would act on what
    // the first click changed (open the group it selected, reopen the group
    // it left).
    if (event.detail > 1) return;
    const scope = AFRAME.INSPECTOR.groupScope;
    const result = resolveRowClick(entity, {
      selected: this.props.selectedEntity,
      openGroups: this.openGroups()
    });
    if (result.action === 'open' && scope) {
      scope.open(result.group);
      return;
    }
    this.selectEntity(entity);
  };

  // A click on the panel below the rows closes every open group, selecting
  // nothing, as a click on a row outside them closes them all. A row's context
  // menu is portalled out of the panel, but its clicks still bubble here
  // through the React tree; they are not clicks on the panel.
  clickBelowRows = (event) => {
    if (!event.currentTarget.contains(event.target)) return;
    if (event.target.closest('.entity') || !this.openGroups().length) return;
    AFRAME.INSPECTOR.groupScope?.close(null);
  };

  // A move made in the panel leaves the open groups as they are: what it
  // selects once the moved item has loaded is chosen to keep them.
  selectAfterMove = (moved) =>
    selectionAfterMove(moved, this.innermostOpenGroup());

  doubleClickRow = (entity) => {
    Events.emit('objectfocus', entity.object3D);
  };

  includeInSceneGraph = (element) => {
    return !(
      element.dataset.isInspector ||
      !element.isEntity ||
      element.isInspector ||
      'aframeInspector' in element.dataset ||
      element.id === 'batch-models-root' ||
      // An old scene's Starting View is shot 1 in the Story tab.
      element.hasAttribute('viewer-start') ||
      HIDDEN_CLASSES.includes(element.className) ||
      HIDDEN_IDS.includes(element.id)
    );
  };

  canBeDragged = (entity) => {
    return (
      !this.props.viewOnlyTip &&
      !isContainer(entity) &&
      !entity.classList.contains('autocreated') &&
      !isReparentInFlight(entity.id)
    );
  };

  /**
   * May `draggedEntity` be dropped at `position` ('before', 'after' or
   * 'child') of the row for `entity`?
   */
  canBeDropTarget = (entity, draggedEntity, position) => {
    // Segments only accept other segments (reorder within their managed
    // street, which relayouts via its childList observer); dropping anything
    // else into a street is still disallowed.
    if (
      !draggedEntity ||
      draggedEntity === entity ||
      entity.id === 'reference-layers' ||
      entity.id === 'environment' ||
      entity.id === 'cameraRig' ||
      (entity.hasAttribute('street-segment') &&
        !draggedEntity.hasAttribute('street-segment')) ||
      isReparentInFlight(draggedEntity.id) ||
      isReparentInFlight(entity.id)
    ) {
      return false;
    }

    if (position === 'child') {
      return isUserGroup(entity) && canReparent(draggedEntity, entity);
    }
    // A reorder within the current parent is allowed wherever it always was;
    // a move to another parent only where the group model allows it.
    const parent = entity.parentNode;
    return (
      parent === draggedEntity.parentNode || canReparent(draggedEntity, parent)
    );
  };

  // May the item drop at the end of the top level (the strip after the last
  // row, at its top level)? So an item can always leave a group, even when
  // that group is the last row.
  canDropAtEnd = (draggedEntity) => {
    const root = this.props.scene.querySelector('#street-container');
    if (!draggedEntity || !root || isReparentInFlight(draggedEntity.id)) {
      return false;
    }
    if (draggedEntity.parentNode === root) {
      // Already the last row: a drop would move nothing the list shows.
      return this.rowFollows(draggedEntity);
    }
    return canReparent(draggedEntity, root);
  };

  // Is a row listed below `entity` among its siblings? Children the list
  // leaves out (such as the batch root) are not.
  rowFollows = (entity) => {
    for (let el = entity.nextElementSibling; el; el = el.nextElementSibling) {
      if (this.includeInSceneGraph(el)) {
        return true;
      }
    }
    return false;
  };

  // May the dragged row land where `insertion` says?
  isDropLegal = (insertion, draggedEntity) =>
    insertion.position === 'end'
      ? this.canDropAtEnd(draggedEntity)
      : this.canBeDropTarget(insertion.ref, draggedEntity, insertion.position);

  /**
   * The drop at the gap between the listed rows `above` and `below` for a
   * pointer at `clientX` over a host whose left edge is `hostLeft`: the
   * legal level nearest the pointer's band, or null if no level is legal.
   * Undefined where no group level is involved, so the host's own zone
   * decides as it always has.
   */
  resolveGroupGap = (above, below, clientX, hostLeft) => {
    const levels = groupGapLevels(above, below);
    if (!levels) return undefined;
    const dragged = this.state.draggedEntity;
    const chosen = pickLevel(
      levels.filter(
        (c) => !isNoOpDrop(dragged, c) && this.isDropLegal(c, dragged)
      ),
      levelAtX(clientX, hostLeft)
    );
    if (!chosen) return null;
    const insideGroup = isUserGroup(chosen.parent);
    return {
      ref: chosen.ref,
      position: chosen.position,
      level: chosen.level,
      insideGroup,
      indentPx: insideGroup ? lineIndentPx(chosen.level) : null
    };
  };

  lastListedRow = () => {
    const rows = this.state.entities;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (this.isVisibleInSceneGraph(rows[i].entity)) return rows[i];
    }
    return null;
  };

  onDragOverEnd = (e) => {
    const draggedEntity = this.state.draggedEntity;
    if (!draggedEntity) return;
    const groupDrop = this.resolveGroupGap(
      this.lastListedRow(),
      null,
      e.clientX,
      e.currentTarget.getBoundingClientRect().left
    );
    const insertion =
      groupDrop === undefined
        ? this.canDropAtEnd(draggedEntity) && {
            ref: null,
            position: 'end',
            level: null
          }
        : groupDrop;
    if (!insertion) {
      if (this.state.insertionInfo?.host === DROP_STRIP) {
        this.setState({ insertionInfo: null });
      }
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const gapY = e.currentTarget.offsetTop;
    const current = this.state.insertionInfo;
    if (
      current?.host !== DROP_STRIP ||
      current.ref !== insertion.ref ||
      current.position !== insertion.position ||
      current.level !== insertion.level ||
      current.gapY !== gapY
    ) {
      this.setState({
        hoveredDropTarget: null,
        insertionInfo: { ...insertion, host: DROP_STRIP, gapY }
      });
    }
  };

  onDragLeaveEnd = () => {
    if (this.state.insertionInfo?.host === DROP_STRIP) {
      this.setState({ insertionInfo: null });
    }
  };

  onDropEnd = (e) => {
    e.preventDefault();
    const insertion = this.state.insertionInfo;
    this.setState({ hoveredDropTarget: null, insertionInfo: null });
    if (insertion?.host === DROP_STRIP) {
      this.dropAt(this.state.draggedEntity, insertion);
    }
  };

  // Carry out a drop the panel resolved, if it is still allowed.
  dropAt = (draggedEntity, insertion) => {
    if (
      !draggedEntity ||
      !insertion ||
      !this.isDropLegal(insertion, draggedEntity)
    ) {
      return;
    }
    if (insertion.position !== 'end') {
      this.onReparentEntity(draggedEntity, insertion.ref, insertion.position);
      return;
    }
    const root = this.props.scene.querySelector('#street-container');
    ensureId(draggedEntity.parentNode);
    AFRAME.INSPECTOR.execute('entityreparent', {
      entity: draggedEntity,
      parentEl: root.id,
      indexInParent: root.children.length,
      select: this.selectAfterMove
    });
  };

  // Drag and drop handlers
  setDraggedEntity = (entity) => {
    this.setState({ draggedEntity: entity });
  };

  setHoveredDropTarget = (entity) => {
    this.setState({ hoveredDropTarget: entity });
  };

  setInsertionInfo = (info) => {
    this.setState({ insertionInfo: info });
  };

  setRenamingEntity = (entity) => {
    this.setState({ renamingEntity: entity });
  };

  onReparentEntity = (draggedEntity, targetEntity, insertionMode = 'child') => {
    if (!draggedEntity || !targetEntity || draggedEntity === targetEntity) {
      return;
    }

    if (insertionMode !== 'child') {
      // Insert before or after targetEntity (same parent)
      reorderEntityRelativeTo(
        draggedEntity,
        targetEntity,
        insertionMode,
        this.selectAfterMove
      );
      return;
    }

    // Make draggedEntity a child of targetEntity, added at the end
    ensureId(targetEntity);
    ensureId(draggedEntity.parentNode);
    const parentEl = targetEntity.id;
    const indexInParent = targetEntity.children.length;

    // Expand the target entity in the UI
    this.state.expandedElements.set(targetEntity, true);
    this.setState({ expandedElements: this.state.expandedElements });

    AFRAME.INSPECTOR.execute('entityreparent', {
      entity: draggedEntity,
      parentEl,
      indexInParent,
      select: this.selectAfterMove
    });
  };

  rebuildEntityOptions = () => {
    const entities = [];

    const treeIterate = (element, depth) => {
      if (!element) {
        return;
      }
      depth += 1;

      for (let i = 0; i < element.children.length; i++) {
        let entity = element.children[i];

        if (!this.includeInSceneGraph(entity)) {
          continue;
        }

        entities.push({
          entity: entity,
          depth: depth,
          id: 'sgnode' + entities.length
        });

        treeIterate(entity, depth);
      }
    };

    const streetContainer = this.props.scene.querySelector('#street-container');
    if (streetContainer) {
      treeIterate(streetContainer, 0);
    }

    this.setState({ entities });
  };

  selectIndex = (index) => {
    if (index >= 0 && index < this.state.entities.length) {
      this.selectEntity(this.state.entities[index].entity);
    }
  };

  onKeyDown = (event) => {
    // The arrow keys walk the list of layers.
    if (this.state.activeTab !== 'scene') return;
    // Events from modals rendered via React portals (e.g. the asset gallery's
    // detail modal) bubble up through the React tree to this handler even though
    // they live elsewhere in the DOM. Never swallow arrow keys while the user is
    // typing in a field, or the caret can't move / edits are blocked (#1735).
    if (isEditableTarget(event.target)) {
      return;
    }
    switch (event.keyCode) {
      case 37: // left
      case 38: // up
      case 39: // right
      case 40: // down
        event.preventDefault();
        event.stopPropagation();
        break;
    }
  };

  onKeyUp = (event) => {
    if (
      this.state.activeTab !== 'scene' ||
      this.props.selectedEntity === null ||
      isEditableTarget(event.target)
    ) {
      return;
    }

    switch (event.keyCode) {
      case 37: // left
        if (this.isExpanded(this.props.selectedEntity)) {
          this.toggleExpandedCollapsed(this.props.selectedEntity);
        }
        break;
      case 38: // up
        this.selectIndex(
          this.previousExpandedIndexTo(this.state.selectedIndex)
        );
        break;
      case 39: // right
        if (!this.isExpanded(this.props.selectedEntity)) {
          this.toggleExpandedCollapsed(this.props.selectedEntity);
        }
        break;
      case 40: // down
        this.selectIndex(this.nextExpandedIndexTo(this.state.selectedIndex));
        break;
    }
  };

  isVisibleInSceneGraph = (x) => {
    let curr = x.parentNode;
    if (!curr) {
      return false;
    }
    // Stop at street-container — it's the implicit root of the tree and isn't
    // rendered, so its expanded state shouldn't gate visibility of its children.
    while (curr?.isEntity && curr.id !== 'street-container') {
      if (!this.isExpanded(curr)) {
        return false;
      }
      curr = curr.parentNode;
    }
    return true;
  };

  // Geospatial opens expanded, so the scene's maps show at a glance.
  isExpanded = (x) =>
    this.state.expandedElements.get(x) ?? x.id === 'reference-layers';

  toggleExpandedCollapsed = (x) => {
    this.setState({
      expandedElements: this.state.expandedElements.set(x, !this.isExpanded(x))
    });
  };

  expandToRoot = (x) => {
    // Expand element all the way to the scene element
    // `curr` is null (not undefined) for a detached entity — e.g. a street
    // segment that was removed between the delete and this update — so a
    // truthiness check is required, not `!== undefined`.
    let curr = x.parentNode;
    while (curr && curr.isEntity) {
      this.state.expandedElements.set(curr, true);
      curr = curr.parentNode;
    }
    this.setState({ expandedElements: this.state.expandedElements });
  };

  previousExpandedIndexTo = (i) => {
    for (let prevIter = i - 1; prevIter >= 0; prevIter--) {
      const prevEl = this.state.entities[prevIter].entity;
      if (this.isVisibleInSceneGraph(prevEl)) {
        return prevIter;
      }
    }
    return -1;
  };

  nextExpandedIndexTo = (i) => {
    for (
      let nextIter = i + 1;
      nextIter < this.state.entities.length;
      nextIter++
    ) {
      const nextEl = this.state.entities[nextIter].entity;
      if (this.isVisibleInSceneGraph(nextEl)) {
        return nextIter;
      }
    }
    return -1;
  };

  setActiveTab = (tab) => {
    useStore.getState().setLeftPanelTab(tab);
  };

  // Reveal the Assets tab on the library receiving the upload when an upload
  // starts elsewhere (a catalog upload card, a file dropped on the scene) so
  // the user sees their upload progress and the finished asset in the same
  // library (uploadAndPlaceAsset targets sceneOrgId || null).
  showAssetsPanel = (orgId) => {
    const store = useStore.getState();
    const sceneOrgId = store.sceneOrgId || null;
    const targetOrgId = orgId !== undefined ? orgId || null : sceneOrgId;
    store.setAssetsLibraryPick({ sceneOrgId, orgId: targetOrgId });
    store.setAssetsSource('library');
    this.setActiveTab('assets');
  };

  // Add Layer is the Assets tab on the 3DStreet catalog.
  openAddLayer = (source) => {
    useStore.getState().setAssetsSource('catalog');
    this.setActiveTab('assets');
    posthog.capture('add_layer_panel_opened', { source });
  };

  createGroup = () => {
    // Not 'custom-group': the Add Layer panel finds its own street-prop
    // holders by that class.
    const definition = {
      class: USER_GROUP_CLASS,
      'data-layer-name': 'Group',
      components: { position: '0 0 0' }
    };
    // Above the selected item, or first in the list (see newGroupPlacement).
    const { parentEl, beforeEl, position } = newGroupPlacement(
      this.props.selectedEntity
    );
    if (parentEl) {
      definition.parentEl = parentEl;
      definition.beforeEl = beforeEl;
      definition.requireParent = true;
      definition.components.position = position;
    }
    AFRAME.INSPECTOR.execute('entitycreate', definition);
  };

  renderEntities = () => {
    const renderedEntities = [];
    const entityOptions = this.state.entities.filter((entityOption) =>
      this.isVisibleInSceneGraph(entityOption.entity)
    );
    const openGroup = this.innermostOpenGroup();
    const blockParts = openBlockParts(entityOptions, openGroup);
    let children = [];
    for (let i = 0; i < entityOptions.length; i++) {
      const entityOption = entityOptions[i];
      const renderedEntity = (
        <Entity
          {...entityOption}
          key={i}
          aboveRow={entityOptions[i - 1] ?? null}
          belowRow={entityOptions[i + 1] ?? null}
          isFiltering={!!this.state.filter}
          isExpanded={this.isExpanded(entityOption.entity)}
          isSelected={this.props.selectedEntity === entityOption.entity}
          openGroupRole={openGroupRole(entityOption.entity, openGroup)}
          openBlockPart={blockParts[i] ?? null}
          selectEntity={this.selectEntity}
          onRowClick={this.clickRow}
          onRowDoubleClick={this.doubleClickRow}
          toggleExpandedCollapsed={this.toggleExpandedCollapsed}
          // Drag and drop props
          draggedEntity={this.state.draggedEntity}
          setDraggedEntity={this.setDraggedEntity}
          hoveredDropTarget={this.state.hoveredDropTarget}
          setHoveredDropTarget={this.setHoveredDropTarget}
          insertionInfo={this.state.insertionInfo}
          setInsertionInfo={this.setInsertionInfo}
          resolveGroupGap={this.resolveGroupGap}
          isDropLegal={this.isDropLegal}
          dropAt={this.dropAt}
          canBeDragged={this.canBeDragged}
          canBeDropTarget={this.canBeDropTarget}
          isMoving={isReparentInFlight(entityOption.entity.id)}
          // Context menu rename state
          renamingEntity={this.state.renamingEntity}
          setRenamingEntity={this.setRenamingEntity}
        />
      );
      children.push(renderedEntity);
      // wrap entities of depth 1 in <div class="layer">
      if (i === entityOptions.length - 1 || entityOptions[i + 1].depth === 1) {
        const className = classNames({
          layer: true,
          active: children[0].props.isSelected
        });
        renderedEntities.push(
          <div className={className} key={i}>
            {children}
          </div>
        );
        children = [];
      }
    }
    return renderedEntities;
  };

  // The strip after the last row: the gap below it, at the top level or, when
  // the last row is inside groups, at any of their levels.
  renderDropStrip = () => (
    <div
      className="layers-drop-end"
      onDragOver={this.onDragOverEnd}
      onDragLeave={this.onDragLeaveEnd}
      onDrop={this.onDropEnd}
    />
  );

  // The line of the drop the pointer means between two rows, drawn by the
  // list so that a gap has one line wherever in it the pointer is.
  renderDropLine = () => {
    const insertion = this.state.insertionInfo;
    if (insertion?.gapY == null) return null;
    if (
      insertion.host !== DROP_STRIP &&
      !this.isDropLegal(insertion, this.state.draggedEntity)
    ) {
      return null;
    }
    return <DropLine gapY={insertion.gapY} indentPx={insertion.indentPx} />;
  };

  render() {
    const { intl, viewOnlyTip } = this.props;
    const isCollapsed = !this.state.panelsVisible;
    const className = classNames({
      'scenegraph-panel': true,
      hide: isCollapsed
    });

    const currentUser = this.context?.currentUser;

    return (
      <div id="scenegraph" className="scenegraph">
        <div
          className={className}
          tabIndex="0"
          onKeyDown={this.onKeyDown}
          onKeyUp={this.onKeyUp}
        >
          <div id="left-panel-header">
            <div className="left-panel-header-row">
              {isCollapsed && <PanelLoadSheen />}
              <AppSwitcher />
              {!isCollapsed && <AppMenu currentUser={currentUser} />}
              {isCollapsed && (
                <>
                  <div className="scene-title clickable truncate">
                    <SceneEditTitle />
                  </div>
                  <Save currentUser={currentUser} />
                </>
              )}
            </div>
            {!isCollapsed && (
              <div className="left-panel-title-row">
                {/* Ambient scene load sheen behind title + save (#2009). */}
                <PanelLoadSheen />
                <div className="scene-title clickable truncate">
                  <SceneEditTitle />
                </div>
                <Save currentUser={currentUser} />
              </div>
            )}
          </div>
          {!isCollapsed && (
            <>
              <div className="left-panel-tabs-row">
                <Tabs
                  className="folder-tabs"
                  selectedTabClassName="folder-tab-active"
                  tabs={[
                    {
                      label: intl.formatMessage({
                        id: 'sceneGraph.tabScene',
                        defaultMessage: 'Scene'
                      }),
                      value: 'scene',
                      isSelected: this.state.activeTab === 'scene',
                      onClick: () => this.setActiveTab('scene')
                    },
                    {
                      label: intl.formatMessage({
                        id: 'story.title',
                        defaultMessage: 'Story'
                      }),
                      value: 'story',
                      isSelected: this.state.activeTab === 'story',
                      onClick: () => {
                        this.setActiveTab('story');
                        posthog.capture('story_tab_opened');
                      }
                    },
                    {
                      label: intl.formatMessage({
                        id: 'sceneGraph.tabAssets',
                        defaultMessage: 'Assets'
                      }),
                      value: 'assets',
                      isSelected: this.state.activeTab === 'assets',
                      onClick: () => this.setActiveTab('assets')
                    }
                  ]}
                />
              </div>
              {this.state.activeTab === 'scene' && (
                <>
                  <div className="scene-section-header world-header">
                    <span role="heading" aria-level={2}>
                      <FormattedMessage
                        id="sceneGraph.worldHeading"
                        defaultMessage="World"
                      />
                    </span>
                  </div>
                  <WorldRow
                    entityId="reference-layers"
                    clickEvent="geo_layer_clicked"
                    selectedEntity={this.props.selectedEntity}
                    isExpanded={this.isExpanded}
                    onToggleExpanded={this.toggleExpandedCollapsed}
                  />
                  <WorldRow
                    entityId="environment"
                    clickEvent="environment_layer_clicked"
                    selectedEntity={this.props.selectedEntity}
                  />
                  <div className="scene-section-header layers-header">
                    <span role="heading" aria-level={2}>
                      <FormattedMessage
                        id="sceneGraph.layersHeading"
                        defaultMessage="Layers"
                      />
                    </span>
                    <button
                      type="button"
                      className="left-panel-add-layer"
                      onClick={() => this.openAddLayer('left_panel_plus')}
                      aria-label={intl.formatMessage(commonMessages.addLayer)}
                      disabled={!!viewOnlyTip}
                      title={
                        viewOnlyTip ||
                        intl.formatMessage(commonMessages.addLayer)
                      }
                    >
                      {/* Cyan, like the scene's own entities; the white folder
                          beside it makes a group, an organising feature. */}
                      <Plus20Circle color="#00FFFF" />
                    </button>
                    <button
                      type="button"
                      className="left-panel-add-layer"
                      onClick={this.createGroup}
                      aria-label={intl.formatMessage(messages.newGroup)}
                      disabled={!!viewOnlyTip}
                      title={
                        viewOnlyTip || intl.formatMessage(messages.newGroup)
                      }
                    >
                      <FolderPlusIcon />
                    </button>
                  </div>
                </>
              )}
              {this.state.activeTab === 'scene' && (
                <div className="layers" onClick={this.clickBelowRows}>
                  {this.state.entities.length === 0 ? (
                    <div className="layers-empty-state">
                      <p>
                        <FormattedMessage
                          id="sceneGraph.emptyStateMessage"
                          defaultMessage="Add a new layer to get started."
                        />
                      </p>
                      <button
                        type="button"
                        className="layers-empty-state-button"
                        disabled={!!viewOnlyTip}
                        title={viewOnlyTip || undefined}
                        onClick={() => this.openAddLayer('layers_empty_state')}
                      >
                        <Plus20Circle />
                        <span>
                          <FormattedMessage
                            id="sceneGraph.addLayerButton"
                            defaultMessage="Add Layer"
                          />
                        </span>
                      </button>
                    </div>
                  ) : (
                    <div className="layers-list">
                      {this.renderEntities()}
                      {this.renderDropStrip()}
                      {this.renderDropLine()}
                    </div>
                  )}
                </div>
              )}
              {this.state.activeTab === 'story' && <StoryTab />}
              {this.state.activeTab === 'assets' && <AssetsPanel />}
            </>
          )}
          {/* Under every tab, which scrolls above it. */}
          <AIRenderProgress isHidden={isCollapsed} />
        </div>
      </div>
    );
  }
}

const SceneGraphWithViewOnly = (props) => (
  <SceneGraph {...props} viewOnlyTip={useViewOnlyTip()} />
);

export default injectIntl(SceneGraphWithViewOnly);
