import PropTypes from 'prop-types';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import posthog from 'posthog-js';
import { commonMessages } from '@/editor/i18n/commonMessages';
import {
  alignmentProblem,
  alignPlan
} from '../../../../tested/plan-georeference.js';
import { useViewOnlyTip } from '@/editor/lib/useViewOnly';
import Events from '../../../lib/Events';
import { PlanAlignViewport } from '../../../lib/planAlignViewport.js';
import { pinPlan, planImageUrl } from '../../../lib/planLayer.js';
import { planMessage, planMessages } from '../../../lib/planMessages.js';
import usePlanAlignStore from '../../../state/planAlignStore.js';
import { Button } from '../Button';
import PlanImageView from './PlanImageView.jsx';
import styles from './PlanAlignPanel.module.scss';

// Metres above the points picked, so the plan doesn't flicker into the ground.
const LIFT_M = 0.1;

// What to do next, by how many points have been placed: plan, scene, plan,
// scene, then check the result.
const steps = defineMessages({
  0: {
    id: 'planAlign.step1',
    defaultMessage:
      'Click a point on the plan you can also find in the scene, like a street corner.'
  },
  1: {
    id: 'planAlign.step2',
    defaultMessage: 'Now click the same place in the scene.'
  },
  2: {
    id: 'planAlign.step3',
    defaultMessage: 'Click a second point on the plan, far from the first.'
  },
  3: {
    id: 'planAlign.step4',
    defaultMessage: 'Click that place in the scene.'
  },
  4: {
    id: 'planAlign.check',
    defaultMessage: 'Does the plan line up? Look around, then apply.'
  }
});

const problems = defineMessages({
  image: {
    id: 'planAlign.tooCloseOnPlan',
    defaultMessage:
      'The two points on the plan are too close together. Go back and pick one farther away.'
  },
  scene: {
    id: 'planAlign.tooCloseInScene',
    defaultMessage:
      'The two places in the scene are too close together. Go back and pick one farther away.'
  }
});

function AlignPanel({ entity, url, size, onClose }) {
  const intl = useIntl();
  // Clicks in order: plan, scene, plan, scene.
  const [picks, setPicks] = useState([]);
  const viewportRef = useRef(null);
  const [left] = useState(
    () =>
      (document.getElementById('left-panel-header')?.getBoundingClientRect()
        .right ?? 0) + 12
  );
  const wantsPlan = picks.length === 0 || picks.length === 2;
  const wantsScene = picks.length === 1 || picks.length === 3;

  const pairs = useMemo(
    () => [
      { image: picks[0], scene: picks[1] },
      { image: picks[2], scene: picks[3] }
    ],
    [picks]
  );
  const problem = picks.length === 4 ? alignmentProblem(pairs, size) : null;
  const pose = useMemo(() => {
    if (picks.length < 4 || problem) return null;
    const aligned = alignPlan(pairs, size);
    return { ...aligned, y: aligned.y + LIFT_M };
  }, [picks, pairs, problem, size]);

  useEffect(() => {
    const viewport = new PlanAlignViewport(entity, (point) =>
      setPicks((current) =>
        current.length % 2 === 1 ? [...current, point] : current
      )
    );
    viewportRef.current = viewport;

    // Picking another tool or selecting something ends the alignment.
    const onSelect = (object) => object && onClose();
    const onHistory = () => !entity.isConnected && onClose();
    Events.on('objectselect', onSelect);
    Events.on('toolchange', onClose);
    Events.on('transformmodechange', onClose);
    Events.on('historychanged', onHistory);
    return () => {
      Events.off('objectselect', onSelect);
      Events.off('toolchange', onClose);
      Events.off('transformmodechange', onClose);
      Events.off('historychanged', onHistory);
      viewport.dispose();
      viewportRef.current = null;
    };
  }, [entity, onClose]);

  useEffect(() => {
    viewportRef.current?.setPicking(wantsScene);
  }, [wantsScene]);
  useEffect(() => {
    viewportRef.current?.setPoints([picks[1], picks[3]]);
  }, [picks]);
  useEffect(() => {
    viewportRef.current?.setPreview(pose, url);
  }, [pose, url]);

  const cancel = () => {
    onClose();
    AFRAME.INSPECTOR.selectEntity(entity);
  };

  // Escape: a step back, then out. Captured, so no other tool acts on it.
  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      if (document.querySelector('.modal:not(.hide)')) return;
      event.stopPropagation();
      if (event.type !== 'keyup') return;
      if (picks.length) setPicks(picks.slice(0, -1));
      else cancel();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
    };
  });

  const apply = () => {
    const { id } = entity;
    onClose();
    if (!pinPlan(entity, pose)) {
      STREET.notify.errorMessage(planMessage('refused'));
      return;
    }
    posthog.capture('plan_aligned');
    const placed = document.getElementById(id);
    if (placed) AFRAME.INSPECTOR.selectEntity(placed);
  };

  return (
    <div className={`clickable ${styles.panel}`} style={{ left }}>
      <div className={styles.header}>
        <FormattedMessage {...planMessages.alignTitle} />
      </div>
      <p className={styles.step} role="status">
        {intl.formatMessage(problem ? problems[problem] : steps[picks.length])}
      </p>
      <PlanImageView
        url={url}
        size={size}
        points={[picks[0], picks[2]]}
        picking={wantsPlan}
        onPick={(point) => setPicks([...picks, point])}
      />
      <div className={styles.actions}>
        <Button variant="toolbtn" onClick={cancel}>
          <FormattedMessage {...commonMessages.cancel} />
        </Button>
        <Button
          variant="toolbtn"
          disabled={!picks.length}
          onClick={() => setPicks(picks.slice(0, -1))}
        >
          <FormattedMessage id="planAlign.back" defaultMessage="Undo point" />
        </Button>
        <Button variant="toolbtn" disabled={!pose} onClick={apply}>
          <FormattedMessage id="planAlign.apply" defaultMessage="Apply" />
        </Button>
      </div>
    </div>
  );
}

AlignPanel.propTypes = {
  entity: PropTypes.object.isRequired,
  url: PropTypes.string.isRequired,
  size: PropTypes.object.isRequired,
  onClose: PropTypes.func.isRequired
};

/**
 * Matches an image to the map by two points: click one on the plan, then the
 * same place in the scene, twice. Doc: docs/plan-layers.md.
 */
export const PlanAlignPanel = () => {
  const entityId = usePlanAlignStore((state) => state.entityId);
  const stop = usePlanAlignStore((state) => state.stop);
  const [loaded, setLoaded] = useState(null); // { entity, url, size }

  useEffect(() => {
    setLoaded(null);
    const entity = entityId && document.getElementById(entityId);
    if (!entity) return undefined;
    const url = planImageUrl(entity);
    const image = new Image();
    image.onload = () =>
      setLoaded({
        entity,
        url,
        size: { width: image.naturalWidth, height: image.naturalHeight }
      });
    image.onerror = () => {
      STREET.notify.errorMessage(planMessage('imageUnreadable'));
      stop();
    };
    image.src = url;
    return () => {
      image.onload = image.onerror = null;
    };
  }, [entityId, stop]);

  // The scene becoming view-only ends it.
  const isViewOnly = !!useViewOnlyTip();
  useEffect(() => {
    if (isViewOnly && entityId) stop();
  }, [isViewOnly, entityId, stop]);

  // Leaving the editor (play, another scene) ends it too.
  useEffect(() => stop, [stop]);

  if (!loaded || loaded.entity.id !== entityId) return null;
  return <AlignPanel key={entityId} {...loaded} onClose={stop} />;
};
