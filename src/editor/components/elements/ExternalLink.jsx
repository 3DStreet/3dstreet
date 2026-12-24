import PropTypes from 'prop-types';
import { faArrowUpRightFromSquare } from '@fortawesome/free-solid-svg-icons';
import { AwesomeIcon } from './AwesomeIcon';
import styles from './DataSourceLinks.module.scss';

/** A link that leaves the editor, in a new tab, marked as one. */
const ExternalLink = ({ href, title, children }) => (
  <a
    className={styles.link}
    href={href}
    title={title}
    aria-label={children ? undefined : title}
    target="_blank"
    rel="noopener noreferrer"
  >
    {children}
    {children && ' '}
    <AwesomeIcon icon={faArrowUpRightFromSquare} size={10} />
  </a>
);

ExternalLink.propTypes = {
  href: PropTypes.string.isRequired,
  title: PropTypes.string,
  children: PropTypes.node
};

export default ExternalLink;
