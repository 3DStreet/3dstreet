import PropTypes from 'prop-types';
import classNames from 'classnames';
import { useViewOnlyTip } from '../../lib/useViewOnly';

// A click on one of these only changes what the panel shows, or leads
// somewhere: section headers, links, and what a panel marks itself.
const ALLOWED = '[data-view-only-ok], .collapsible > .static, a[href]';
const CONTROLS =
  'button, input, select, textarea, [role="button"], [role="slider"], [role="switch"], [role="combobox"], .select-widget, [draggable="true"]';
// Moving focus, scrolling and copying text.
const ALLOWED_KEYS = new Set([
  'Tab',
  'Escape',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  'Shift',
  'Control',
  'Meta',
  'Alt'
]);

const isAllowed = (target) => {
  const allowed = target.closest?.(ALLOWED);
  if (!allowed) return false;
  // A control of its own inside an allowed area (a remove button in a section
  // header) isn't covered by it.
  const control = target.closest(CONTROLS);
  return !control || control === allowed || control.contains(allowed);
};

const isInside = (event) => event.currentTarget.contains(event.target);

function blockPress(event) {
  // React also sends events from portals (dialogs a panel opened): not ours.
  if (!isInside(event) || isAllowed(event.target)) return;
  if (event.type !== 'click' && !event.target.closest(CONTROLS)) return;
  event.preventDefault();
  event.stopPropagation();
}

function blockKey(event) {
  if (!isInside(event) || isAllowed(event.target)) return;
  if (!event.target.closest(CONTROLS)) return;
  if (ALLOWED_KEYS.has(event.key)) return;
  if (event.ctrlKey || event.metaKey) {
    // Copy and select all; undo, cut and paste are edits.
    if (['c', 'a'].includes(event.key.toLowerCase())) return;
  }
  event.preventDefault();
  event.stopPropagation();
}

function blockInput(event) {
  if (!isInside(event)) return;
  event.preventDefault();
  event.stopPropagation();
}

/**
 * The properties panel in a view-only scene (#2196): every value can be read,
 * sections open and close, and nothing can be changed. Not a disabled
 * <fieldset>, which would also stop the buttons that only look or navigate,
 * and miss the controls that are not form elements. `data-view-only-ok` on an
 * element keeps it working.
 */
export function ViewOnlyGuard({ children }) {
  const tip = useViewOnlyTip();
  const isBlocked = !!tip;
  const press = isBlocked ? blockPress : undefined;
  const input = isBlocked ? blockInput : undefined;
  return (
    <div
      className={classNames({ 'view-only': isBlocked })}
      role="group"
      aria-disabled={isBlocked || undefined}
      title={tip || undefined}
      onPointerDownCapture={press}
      onMouseDownCapture={press}
      onTouchStartCapture={press}
      onDoubleClickCapture={press}
      onClickCapture={press}
      onKeyDownCapture={isBlocked ? blockKey : undefined}
      onBeforeInputCapture={input}
      onPasteCapture={input}
      onCutCapture={input}
      onDragStartCapture={input}
      onDropCapture={input}
    >
      {children}
    </div>
  );
}

ViewOnlyGuard.propTypes = { children: PropTypes.node };
