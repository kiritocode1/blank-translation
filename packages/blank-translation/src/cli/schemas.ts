import { Result, Schema } from 'effect';

// The data that the command reads and did not write itself. Each one is decoded once, where it comes in, so the
// code behind it works with the interface and never checks again. Fields that the command does not use are
// ignored. Locale files have their own check in locales.ts, because the bundler plugins read them too, and no
// Effect may be in those.

const Dependencies = Schema.Record(Schema.String, Schema.String);

/** The app's `package.json`, and the one of an installed package. */
export const PackageJson = Schema.Struct({
  name: Schema.optionalKey(Schema.String),
  version: Schema.optionalKey(Schema.String),
  dependencies: Schema.optionalKey(Dependencies),
  devDependencies: Schema.optionalKey(Dependencies),
});
export interface PackageJson extends Schema.Schema.Type<typeof PackageJson> {}

/** What decides an import alias such as `@/lib/model`. */
export const TsConfig = Schema.Struct({
  extends: Schema.optionalKey(Schema.Union([Schema.String, Schema.Array(Schema.String)])),
  compilerOptions: Schema.optionalKey(
    Schema.Struct({
      baseUrl: Schema.optionalKey(Schema.String),
      paths: Schema.optionalKey(Schema.Record(Schema.String, Schema.Array(Schema.String))),
    }),
  ),
});
export interface TsConfig extends Schema.Schema.Type<typeof TsConfig> {}

/** What the editor page sends for one text: the whole message, or one text for each case of a plural or select. */
export const EditRequest = Schema.Struct({
  id: Schema.NonEmptyString,
  target: Schema.optionalKey(Schema.String),
  cases: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  approve: Schema.optionalKey(Schema.Boolean),
});
export interface EditRequest extends Schema.Schema.Type<typeof EditRequest> {}

/** Reads JSON text of that shape. The failure is a sentence that says what is wrong and where. */
export const fromJson = <A>(schema: Schema.Decoder<A>) => {
  const decode = Schema.decodeUnknownResult(Schema.fromJsonString(schema));
  return (text: string): Result.Result<A, string> =>
    Result.mapError(decode(text), (error) => error.message.replace(/\s*\n\s*/g, ' '));
};
