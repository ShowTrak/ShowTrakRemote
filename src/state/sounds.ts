// The sounds an alert rule asks for.
//
// The desk plays these through its own speakers; a paired device plays them too,
// because the operator holding the phone is often the one away from the desk.
// The three built-in names map to the same files the desk ships, at the volume
// the desk plays them. A custom sound arrives inline as a data URL, so it is
// written to the cache once per asset and played from there.
//
// Everything here is best-effort: a sound that fails to play must never take
// the alert, or the session, down with it.

import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import type { AlertSoundName, CustomAlertAudio } from '@showtrak/server-sdk';

const BUILT_IN: Record<string, number> = {
  Notification: require('../../assets/audio/alert_1.wav'),
  Alert: require('../../assets/audio/alert_2.wav'),
  Warning: require('../../assets/audio/alert_3.wav'),
};

/** The desk plays its built-in sounds at half volume. */
const BUILT_IN_VOLUME = 0.5;

let ModeSet = false;
const Players = new Set<AudioPlayer>();

async function EnsureAudioMode(): Promise<void> {
  if (ModeSet) return;
  ModeSet = true;
  try {
    // An alert is operational, not media: it should sound with the ringer
    // switch off, and mix with whatever else is playing rather than stop it.
    await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers' });
  } catch {
    /* intentional: fall back to the platform default rather than stay silent */
  }
}

function Play(source: number | string, volume: number): void {
  void EnsureAudioMode().then(() => {
    try {
      const Player = createAudioPlayer(source);
      Player.volume = Math.max(0, Math.min(1, volume));
      Players.add(Player);
      const Done = () => {
        Players.delete(Player);
        try {
          Player.remove();
        } catch {
          /* intentional: already released */
        }
      };
      Player.addListener('playbackStatusUpdate', (Status) => {
        if (Status.didJustFinish) Done();
      });
      // A player that never reports finishing (a decode failure) is released
      // anyway, so a long show does not leak one per alert.
      setTimeout(() => {
        if (Players.has(Player)) Done();
      }, 30_000);
      Player.play();
    } catch {
      /* intentional: best-effort */
    }
  });
}

export function PlayAlertSound(name: AlertSoundName): void {
  const Source = BUILT_IN[name];
  if (Source === undefined) return;
  Play(Source, BUILT_IN_VOLUME);
}

/** The cache file for one custom asset's audio, keyed by its ID and content. */
function CacheFileFor(audio: CustomAlertAudio): File | null {
  const Match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(audio.DataURL || '');
  const Payload = Match?.[3];
  if (!Match || !Match[2] || !Payload) return null;
  const Mime = Match[1] || 'audio/wav';
  const Extension =
    Mime.includes('mpeg') || Mime.includes('mp3') ? 'mp3' : Mime.split('/')[1] || 'wav';
  const Safe = String(audio.ID).replace(/[^A-Za-z0-9_-]/g, '_');
  // Length in the name so a replaced asset with the same ID is written afresh.
  const Target = new File(Paths.cache, `alert-${Safe}-${Payload.length}.${Extension}`);
  if (!Target.exists) {
    Target.create({ overwrite: true });
    Target.write(Payload, { encoding: 'base64' });
  }
  return Target;
}

export function PlayCustomAlertAudio(audio: CustomAlertAudio): void {
  try {
    const Target = CacheFileFor(audio);
    if (!Target) return;
    // The desk's 0–200 is relative to the file's own level; a phone cannot
    // amplify past 1, so anything above 100 plays at full.
    const Volume = typeof audio.Volume === 'number' ? audio.Volume / 100 : 1;
    Play(Target.uri, Volume);
  } catch {
    /* intentional: best-effort */
  }
}
