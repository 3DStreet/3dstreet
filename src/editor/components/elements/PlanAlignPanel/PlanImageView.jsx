import PropTypes from 'prop-types';
import { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { POINT_COLORS } from '../../../lib/planAlignViewport.js';
import styles from './PlanAlignPanel.module.scss';

const CLICK_PX = 4;
const MAX_SCALE = 8; // screen pixels per image pixel

/**
 * The plan image, to pan (drag), zoom (wheel) and click points on. Points
 * are pixels from the image's top left corner.
 */
const PlanImageView = ({ url, size, points, picking, onPick }) => {
  const boxRef = useRef(null);
  const dragRef = useRef(null);
  const [view, setView] = useState(null); // { scale, x, y }

  // Start with the whole image in view.
  useEffect(() => {
    const { clientWidth, clientHeight } = boxRef.current;
    const scale = Math.min(
      clientWidth / size.width,
      clientHeight / size.height
    );
    setView({
      scale,
      x: (clientWidth - size.width * scale) / 2,
      y: (clientHeight - size.height * scale) / 2
    });
  }, [size]);

  // React's wheel listener is passive, so it can't stop the page zooming.
  useEffect(() => {
    const box = boxRef.current;
    const onWheel = (event) => {
      event.preventDefault();
      event.stopPropagation();
      const rect = box.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const fit = Math.min(rect.width / size.width, rect.height / size.height);
      setView((v) => {
        const scale = Math.min(
          MAX_SCALE,
          Math.max(fit / 2, v.scale * Math.exp(-event.deltaY * 0.0015))
        );
        const k = scale / v.scale;
        return { scale, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
      });
    };
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => box.removeEventListener('wheel', onWheel);
  }, [size]);

  const onPointerDown = (event) => {
    if (event.button !== 0 || !view) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      view
    };
  };
  const endDrag = (event) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  };
  const onPointerMove = (event) => {
    const drag = dragRef.current;
    if (drag?.pointerId !== event.pointerId) return;
    // The release never reached this element (capture lost, a context menu,
    // another window): a pointer with no button down isn't dragging.
    if (!(event.buttons & 1)) {
      dragRef.current = null;
      return;
    }
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) <= CLICK_PX) return;
    drag.moved = true;
    setView({ ...drag.view, x: drag.view.x + dx, y: drag.view.y + dy });
  };
  const onPointerUp = (event) => {
    const drag = dragRef.current;
    if (drag?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (drag.moved || !picking) return;
    const rect = boxRef.current.getBoundingClientRect();
    const x = (event.clientX - rect.left - view.x) / view.scale;
    const y = (event.clientY - rect.top - view.y) / view.scale;
    if (x < 0 || y < 0 || x > size.width || y > size.height) return;
    onPick({ x, y });
  };

  return (
    <div
      ref={boxRef}
      className={classNames(styles.image, picking && styles.picking)}
      data-testid="plan-align-image"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      // A browser drag (of selected text, or the image) would take the pointer.
      onDragStart={(event) => event.preventDefault()}
    >
      {view && (
        <>
          <img
            src={url}
            alt=""
            draggable={false}
            style={{
              width: size.width * view.scale,
              height: size.height * view.scale,
              transform: `translate(${view.x}px, ${view.y}px)`
            }}
          />
          {points.map(
            (point, index) =>
              point && (
                <span
                  key={index}
                  className={styles.point}
                  style={{
                    background: POINT_COLORS[index],
                    left: view.x + point.x * view.scale,
                    top: view.y + point.y * view.scale
                  }}
                >
                  {index + 1}
                </span>
              )
          )}
        </>
      )}
    </div>
  );
};

PlanImageView.propTypes = {
  url: PropTypes.string.isRequired,
  size: PropTypes.object.isRequired,
  points: PropTypes.array.isRequired,
  picking: PropTypes.bool,
  onPick: PropTypes.func.isRequired
};

export default PlanImageView;
