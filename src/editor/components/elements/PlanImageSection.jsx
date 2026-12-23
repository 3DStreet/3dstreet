import PropTypes from 'prop-types';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import {
  alignBlocker,
  isImagePlane,
  setTransformLock
} from '../../lib/planLayer.js';
import { isTransformLocked } from '../../lib/transformLock.js';
import usePlanAlignStore from '../../state/planAlignStore.js';
import BooleanWidget from '../widgets/BooleanWidget';
import { Button } from '../elements';
import { planMessages } from '../../lib/planMessages.js';
import useAssetUploadStatus from './useAssetUploadStatus';

const blockers = defineMessages({
  'no-location': {
    id: 'planLayer.needsLocation',
    defaultMessage: "Set the scene's location to align this image to the map."
  },
  uploading: {
    id: 'planLayer.needsUpload',
    defaultMessage:
      'You can align this image to the map once it is saved to the cloud.'
  }
});

const noteStyle = {
  fontSize: '12px',
  lineHeight: 1.45,
  color: '#b8b8b8',
  padding: '4px 12px'
};

/** A placed image's lock, and the way to pin it to the map (#2278). */
const PlanImageSection = ({ entity }) => {
  const intl = useIntl();
  // Shown again when the upload finishes and aligning becomes possible.
  useAssetUploadStatus(entity);
  const start = usePlanAlignStore((state) => state.start);
  if (!isImagePlane(entity)) return null;
  const blocker = alignBlocker(entity);

  return (
    <div className="sidepanelContent">
      <div className="propertyRow">
        <label className="text" htmlFor="plan-image-lock">
          <FormattedMessage
            id="planLayer.lock"
            defaultMessage="Lock in place"
          />
        </label>
        <BooleanWidget
          id="plan-image-lock"
          name="lock"
          value={isTransformLocked(entity)}
          onChange={(_name, value) => setTransformLock(entity, value)}
        />
      </div>
      <div style={{ padding: '8px 12px' }}>
        <Button
          variant="toolbtn"
          disabled={!!blocker}
          onClick={() => start(entity.id)}
        >
          <FormattedMessage {...planMessages.alignTitle} />
        </Button>
      </div>
      {blocker && (
        <div style={noteStyle}>{intl.formatMessage(blockers[blocker])}</div>
      )}
    </div>
  );
};

PlanImageSection.propTypes = { entity: PropTypes.object.isRequired };

export default PlanImageSection;
