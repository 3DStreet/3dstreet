/** What the Console shows for commands by hand: suggestions and answers. */
import { useEffect, useRef } from 'react';
import classNames from 'classnames';
import styles from './HandCommands.module.scss';

export const SUGGESTIONS_ID = 'console-suggestions';
export const suggestionId = (index) => `${SUGGESTIONS_ID}-${index}`;

/** The list above the input, and what Enter will do. */
export function CommandSuggestions({ hand }) {
  const { suggestions, preview, active, accept } = hand;
  const listRef = useRef(null);
  useEffect(() => {
    listRef.current?.children[Math.max(active, 0)]?.scrollIntoView?.({
      block: 'nearest'
    });
  }, [active, suggestions]);

  if (!suggestions.length && !preview) return null;
  return (
    // Not taking the focus keeps the cursor in the input.
    <div className={styles.popup} onMouseDown={(e) => e.preventDefault()}>
      {suggestions.length > 0 && (
        <div
          ref={listRef}
          id={SUGGESTIONS_ID}
          className={styles.list}
          role="listbox"
          aria-label="Suggestions"
        >
          {suggestions.map((suggestion, index) => (
            <div
              key={suggestion.text + suggestion.label}
              id={suggestionId(index)}
              role="option"
              aria-selected={index === active}
              className={classNames(
                styles.option,
                index === active && styles.active,
                suggestion.kind === 'hint' && styles.hint
              )}
              onClick={() => accept(suggestion)}
            >
              {suggestion.img && (
                <img
                  className={styles.thumbnail}
                  src={suggestion.img}
                  alt=""
                  loading="lazy"
                />
              )}
              {suggestion.color && (
                <span
                  className={styles.swatch}
                  style={{ backgroundColor: suggestion.color }}
                />
              )}
              <span className={styles.label}>{suggestion.label}</span>
              {suggestion.detail && (
                <span className={styles.detail}>{suggestion.detail}</span>
              )}
            </div>
          ))}
        </div>
      )}
      {preview && (
        <div
          className={classNames(styles.preview, preview.ready && styles.ready)}
          role="status"
        >
          {preview.ready ? (
            <>
              <kbd>Enter</kbd> {preview.text}
            </>
          ) : (
            <>
              {preview.text}
              {preview.usage && (
                <code className={styles.usage}>{preview.usage}</code>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** A command that ran, and its answer. */
export function HandCommandMessage({ message, onChoose }) {
  const { input, status, text, choices } = message;
  return (
    <div className={classNames(styles.message, styles[status])}>
      <div className={styles.input}>{input}</div>
      {text && <div className={styles.text}>{text}</div>}
      {choices?.length > 0 && (
        <div className={styles.choices}>
          {choices.map((choice) => (
            <button
              key={choice.input}
              type="button"
              className={styles.choice}
              onClick={() => onChoose(choice.input)}
            >
              {choice.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
