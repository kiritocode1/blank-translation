export type ErrorCode =
  | 'invalid-config'
  | 'invalid-message'
  | 'missing-dependency'
  | 'missing-locales'
  | 'missing-plugin'
  | 'missing-request-file'
  | 'model-unavailable'
  | 'unsupported-locale'
  | 'untranslatable';

/** Every error this library throws on purpose. Branch on `code`, not on the message text. */
export class BlankTranslationError extends Error {
  override readonly name = 'BlankTranslationError';
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
