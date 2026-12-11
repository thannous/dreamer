import { sha256Hex } from './sha256.ts';

/** Binds one analysis authorization to the exact transcript bytes supplied. */
export function hashAnalysisTranscript(transcript: string): Promise<string> {
  return sha256Hex(transcript);
}

// The journal uses the same normalized UTF-16 FNV-1a stamp on all its devices.
// The unnormalized SHA-256 above separately binds model spending and publication.
export function hashJournalAnalysisTranscript(transcript: string): string {
  const canonical = transcript.replace(/\r\n?/g, '\n').trim();
  let hash = 0x811c9dc5;
  for (let index = 0; index < canonical.length; index += 1) {
    hash = Math.imul(hash ^ canonical.charCodeAt(index), 0x01000193);
  }
  return 'v1:' + (hash >>> 0).toString(16).padStart(8, '0');
}
