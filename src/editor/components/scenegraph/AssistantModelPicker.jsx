/** The Console's model choice, shown when the server offers more than one. */
import { useIntl } from 'react-intl';
import { useConsoleSessionStore } from '../../lib/consoleSession.js';
import {
  currentAgentModel,
  pickAgentModel
} from '../../lib/agent/agentModels.js';
import styles from './AIChatPanel.module.scss';

export const AssistantModelPicker = ({ disabled }) => {
  const intl = useIntl();
  const models = useConsoleSessionStore((state) => state.agentModels);
  const current = useConsoleSessionStore(currentAgentModel);
  if (models.length < 2) return null;
  const label = intl.formatMessage({
    id: 'assistantModel.label',
    defaultMessage: 'Assistant model'
  });
  return (
    <select
      className={styles.modelPicker}
      aria-label={label}
      title={label}
      value={current.id}
      disabled={disabled}
      onChange={(event) => pickAgentModel(event.target.value)}
    >
      {models.map((model) => (
        <option key={model.id} value={model.id}>
          {model.label}
        </option>
      ))}
    </select>
  );
};
