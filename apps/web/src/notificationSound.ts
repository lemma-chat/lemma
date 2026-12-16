import { shouldShowInAppNotification } from "@comamessenger/core";
export { shouldShowInAppNotification };
import type {
  Chat,
  DurableEvent,
  User,
  UserPreferences,
} from "@comamessenger/core";

let audioContext: AudioContext | null = null;

export function unlockNotificationSound(): void {
  const AudioContextClass = window.AudioContext;
  if (!AudioContextClass) return;
  audioContext ??= new AudioContextClass();
  if (audioContext.state === "suspended") void audioContext.resume();
}

export function playNotificationSound(): boolean {
  if (!audioContext || audioContext.state !== "running") return false;
  const startedAt = audioContext.currentTime;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(660, startedAt);
  oscillator.frequency.exponentialRampToValueAtTime(880, startedAt + 0.09);
  gain.gain.setValueAtTime(0.0001, startedAt);
  gain.gain.exponentialRampToValueAtTime(0.12, startedAt + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startedAt + 0.16);
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start(startedAt);
  oscillator.stop(startedAt + 0.17);
  return true;
}

export function shouldPlayNotificationSound(
  event: DurableEvent,
  user: User,
  preferences: UserPreferences | null,
  chat?: Chat,
): boolean {
  // "Without sound" is the sender's wish: the notification still shows.
  if (event.data.silent === true) return false;
  return Boolean(
    preferences?.sound_enabled &&
      shouldShowInAppNotification(event, user, preferences, chat),
  );
}
