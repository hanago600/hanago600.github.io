// Typed bridge to the pure, unit-tested domain engines in the repository.

import morseDataMod from '../../morse/js/morse-data.js';
import curriculumMod from '../../morse/js/curriculum.js';
import audioMod from '../../morse/js/audio.js';
import storageMod from '../../morse/js/storage.js';
import i18nMod from '../../morse/js/i18n.js';

const g = globalThis as Record<string, unknown>;
g.MORSE_CODE = morseDataMod.MORSE_CODE;
g.MORSE_TO_CHAR = morseDataMod.MORSE_TO_CHAR;

export interface QCodeEntry {
  meaning: string;
  response: string;
}

export interface ProsignEntry {
  code: string;
  meaning: string;
}

export interface AbbrEntry {
  meaning: string;
}

export interface QSOTurn {
  sender: string;
  message: string;
  translation: string;
}

export interface QSOConversation {
  name: string;
  turns: QSOTurn[];
}

export const MORSE_CODE: Record<string, string> = morseDataMod.MORSE_CODE as Record<string, string>;
export const MORSE_TO_CHAR: Record<string, string> = morseDataMod.MORSE_TO_CHAR as Record<string, string>;
export const LETTERS: string[] = morseDataMod.LETTERS;
export const NUMBERS: string[] = morseDataMod.NUMBERS;
export const ALL_CHARS: string[] = morseDataMod.ALL_CHARS;
export const Q_CODES: Record<string, QCodeEntry> = morseDataMod.Q_CODES;
export const PROSIGNS: Record<string, ProsignEntry> = morseDataMod.PROSIGNS;
export const ABBREVIATIONS: Record<string, AbbrEntry> = morseDataMod.ABBREVIATIONS;
export const generateCallsign: () => string = morseDataMod.generateCallsign;
export const generateRandomQSO: () => QSOConversation = morseDataMod.generateRandomQSO;

export interface CursorToken {
  char: string;
  expected: string;
  isSpace: boolean;
}

export interface CursorState {
  text: string;
  tokens: CursorToken[];
  cursorIndex: number;
  hadMistake: boolean;
  completed: boolean;
}

export type CursorCommitResult =
  | { status: 'empty' }
  | { status: 'advance'; char: string; expected: string; nextIndex: number }
  | { status: 'completed'; char: string; expected: string; nextIndex: number }
  | { status: 'mismatch'; char: string; expected: string; received: string };

type TypedMorseCurriculum = Omit<
  typeof curriculumMod,
  'createCursorTarget' | 'getActiveCursorToken' | 'commitCursorSymbol'
> & {
  createCursorTarget: (text: string, morseTable?: Record<string, string>) => CursorState;
  getActiveCursorToken: (state: CursorState | null | undefined) => CursorToken | null;
  commitCursorSymbol: (state: CursorState, bufferedMorse: string) => CursorCommitResult;
};

export const MorseCurriculum: TypedMorseCurriculum = curriculumMod as TypedMorseCurriculum;
export const MorseAudioClass = audioMod.MorseAudio;
export const morseAudio = audioMod.morseAudio;
export const MorseStorageClass = storageMod.MorseStorage;
export const morseStorage = storageMod.morseStorage;
export const LEGACY_TRANSLATIONS: {
  en: Record<string, string>;
  zh: Record<string, string>;
} = i18nMod.TRANSLATIONS;
