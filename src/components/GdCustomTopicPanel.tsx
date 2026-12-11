import { useState, type FormEvent } from "react";

export interface GdCustomTopicPanelProps {
  disabled?: boolean;
  onStartDiscussion: (topic: string) => void;
  onBack?: () => void;
}

export function GdCustomTopicPanel({ disabled = false, onStartDiscussion, onBack }: GdCustomTopicPanelProps) {
  const [topic, setTopic] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (disabled) return;
    const trimmed = topic.trim();
    if (!trimmed) {
      setError("Please enter a topic before starting the discussion.");
      return;
    }
    setError("");
    onStartDiscussion(trimmed);
  };

  return (
    <form className="gd-custom-topic-panel" onSubmit={handleSubmit} data-testid="gd-custom-topic-panel">
      <label className="gd-custom-topic-label" htmlFor="gd-custom-topic-input">
        Enter your custom Group Discussion topic
      </label>
      <div className="gd-custom-topic-row">
        <input
          id="gd-custom-topic-input"
          type="text"
          className="gd-custom-topic-input"
          placeholder="e.g., Should AI replace traditional exams?"
          maxLength={200}
          value={topic}
          disabled={disabled}
          autoFocus
          onChange={(e) => {
            setTopic(e.target.value);
            if (error) setError("");
          }}
        />
        <button type="submit" className="btn btn-primary gd-custom-topic-submit" disabled={disabled}>
          Start Discussion
        </button>
        {onBack && (
          <button
            type="button"
            className="btn btn-outline gd-custom-topic-back"
            disabled={disabled}
            onClick={onBack}
          >
            Back
          </button>
        )}
      </div>
      {error && (
        <p className="gd-custom-topic-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
