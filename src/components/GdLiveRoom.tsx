import { useEffect, useRef, useState } from "react";
import { playCoachSpeech, stopCoachAudio } from "../lib/coachVoice";
import type { GdTurnItem } from "../lib/communicationApi";

export interface GdLiveRoomProps {
  topic: string;
  round: number;
  totalRounds: number;
  turns: GdTurnItem[];
  newTurns: GdTurnItem[];
  userName?: string;
  typing: boolean;
  listening: boolean;
  transcribing: boolean;
  micError?: string | null;
  liveTranscript?: string;
  onToggleMic: () => void;
  onEndSession: () => void;
}

type SpeakerRole = "agent_1" | "agent_2" | "human" | null;

function speakerLabel(speaker: string): string {
  if (speaker === "agent_1") return "Arjun (Proponent)";
  if (speaker === "agent_2") return "Meera (Challenger)";
  return "You";
}

export function GdLiveRoom({
  topic,
  round,
  totalRounds,
  turns,
  newTurns,
  userName,
  typing,
  listening,
  transcribing,
  micError,
  liveTranscript,
  onToggleMic,
  onEndSession,
}: GdLiveRoomProps) {
  const [activeSpeaker, setActiveSpeaker] = useState<SpeakerRole>(null);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const completedBatchesRef = useRef<Set<string>>(new Set());
  const playbackRunRef = useRef(0);

  const pendingAiTurns = newTurns.filter(
    (t) => t.speaker === "agent_1" || t.speaker === "agent_2",
  );
  const batchKey = pendingAiTurns.map((t) => `${t.id}:${t.speaker}`).join(",");

  useEffect(() => {
    if (typing) {
      stopCoachAudio();
      return;
    }

    if (!batchKey) {
      setActiveSpeaker("human");
      return;
    }

    if (completedBatchesRef.current.has(batchKey)) {
      return;
    }

    const pending = [...pendingAiTurns];
    const runId = ++playbackRunRef.current;
    let idx = 0;
    setAudioError(null);

    const playNext = () => {
      if (playbackRunRef.current !== runId) return;
      if (idx >= pending.length) {
        completedBatchesRef.current.add(batchKey);
        setActiveSpeaker("human");
        return;
      }
      const turn = pending[idx];
      idx += 1;
      const isArjun = turn.speaker === "agent_1";
      setActiveSpeaker(isArjun ? "agent_1" : "agent_2");

      void playCoachSpeech(turn.content, {
        rate: 0.92,
        voiceName: isArjun ? "onyx" : "nova",
        speakerGender: isArjun ? "male" : "female",
        onStart: () => {
          if (playbackRunRef.current === runId) {
            setActiveSpeaker(isArjun ? "agent_1" : "agent_2");
          }
        },
        onEnd: () => {
          if (playbackRunRef.current === runId) {
            window.setTimeout(playNext, 220);
          }
        },
        onError: () => {
          if (playbackRunRef.current === runId) {
            completedBatchesRef.current.add(batchKey);
            setAudioError(
              `Audio playback failed for ${isArjun ? "Arjun" : "Meera"}. Please open View Transcript or continue.`,
            );
            setActiveSpeaker("human");
          }
        },
      });
    };

    playNext();

    return () => {
      playbackRunRef.current += 1;
      stopCoachAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batchKey, typing]);

  const aiIsSpeaking = activeSpeaker === "agent_1" || activeSpeaker === "agent_2";
  const canSpeak = !typing && !aiIsSpeaking && !transcribing;
  const firstName = (userName || "You").trim().split(/\s+/)[0] || "You";

  const statusText = typing
    ? "Arjun and Meera are preparing their responses..."
    : activeSpeaker === "agent_1"
      ? "Arjun is speaking..."
      : activeSpeaker === "agent_2"
        ? "Meera is speaking..."
        : transcribing
          ? "Turning your speech into your response..."
          : listening
            ? "Listening — speak your point, then tap the microphone to send."
            : micError
              ? micError
              : "Your turn — tap the microphone to join the discussion.";

  return (
    <div className="gd-live-room" data-testid="gd-live-room">
      <div className="gd-live-header">
        <div className="gd-live-meta">
          <span className="gd-live-badge">Live Group Discussion</span>
          <span className="gd-round-pill">Round {round} of {totalRounds}</span>
        </div>
        <h2 className="gd-live-topic">{topic}</h2>
        <div className="gd-live-actions">
          <button
            type="button"
            className="gd-secondary-btn"
            aria-expanded={transcriptOpen}
            onClick={() => setTranscriptOpen((prev) => !prev)}
          >
            {transcriptOpen ? "Hide Transcript" : "View Transcript"}
          </button>
          <button
            type="button"
            className="gd-end-btn"
            onClick={() => {
              stopCoachAudio();
              onEndSession();
            }}
          >
            End Session
          </button>
        </div>
      </div>

      <div className="gd-participants">
        <div className={`gd-participant-card${activeSpeaker === "agent_1" ? " speaking" : ""}`}>
          <div className="gd-avatar gd-avatar-arjun" aria-hidden="true">A</div>
          <div className="gd-participant-info">
            <strong>Arjun</strong>
            <span>Proponent</span>
          </div>
          <div className="gd-participant-status">
            {activeSpeaker === "agent_1" ? (
              <span className="gd-waveform" aria-label="Arjun speaking"><i /><i /><i /><i /></span>
            ) : (
              <span className="gd-listening-label">Listening</span>
            )}
          </div>
        </div>

        <div className={`gd-participant-card${activeSpeaker === "agent_2" ? " speaking" : ""}`}>
          <div className="gd-avatar gd-avatar-meera" aria-hidden="true">M</div>
          <div className="gd-participant-info">
            <strong>Meera</strong>
            <span>Challenger</span>
          </div>
          <div className="gd-participant-status">
            {activeSpeaker === "agent_2" ? (
              <span className="gd-waveform" aria-label="Meera speaking"><i /><i /><i /><i /></span>
            ) : (
              <span className="gd-listening-label">Listening</span>
            )}
          </div>
        </div>

        <div className={`gd-participant-card${activeSpeaker === "human" && listening ? " speaking" : ""}`}>
          <div className="gd-avatar gd-avatar-human" aria-hidden="true">{firstName[0]?.toUpperCase() || "Y"}</div>
          <div className="gd-participant-info">
            <strong>{firstName}</strong>
            <span>You</span>
          </div>
          <div className="gd-participant-status">
            {listening ? (
              <span className="gd-waveform" aria-label="You are speaking"><i /><i /><i /><i /></span>
            ) : (
              <span className="gd-listening-label">{activeSpeaker === "human" && !typing ? "Your turn" : "Listening"}</span>
            )}
          </div>
        </div>
      </div>

      <div className="gd-stage-controls">
        {audioError ? (
          <p className="gd-status-text" role="alert">{audioError}</p>
        ) : (
          <p className="gd-status-text">{statusText}</p>
        )}
        {listening && liveTranscript ? (
          <p className="gd-live-caption">“{liveTranscript}”</p>
        ) : null}
        <button
          type="button"
          className={`gd-mic-btn${listening ? " listening" : ""}`}
          disabled={!canSpeak && !listening}
          aria-label={listening ? "Stop and send response" : "Speak in Group Discussion"}
          onClick={onToggleMic}
        >
          <span className="gd-mic-icon" aria-hidden="true">{listening ? "■" : "🎤"}</span>
          <span>{listening ? "Tap to Send" : aiIsSpeaking ? "Wait for speakers..." : transcribing ? "Transcribing..." : "Tap to Speak"}</span>
        </button>
      </div>

      {transcriptOpen && (
        <div className="gd-transcript-drawer" data-testid="gd-transcript-drawer">
          {turns.map((turn) => (
            <div key={`${turn.id}-${turn.sequence_order}`} className={`gd-transcript-item ${turn.speaker}`}>
              <strong>[Round {turn.round_number}] {speakerLabel(turn.speaker)}:</strong>{" "}
              <span>{turn.content}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
