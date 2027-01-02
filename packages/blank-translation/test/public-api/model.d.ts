export type Terms = Readonly<Record<string, string | readonly string[]>>;
export type Verdict = 'accept' | 'review' | 'reject';
export type IssueCode = 'malformed' | 'no-words' | 'control-character' | 'unbalanced-direction' | 'new-url' | 'value-lost' | 'date-order' | 'term-missing' | 'name-lost' | 'meaning-lost' | 'unchanged' | 'untranslated' | 'wrong-script' | 'commentary' | 'context-leaked' | 'repetition' | 'too-long' | 'no-context' | 'choice-added' | 'choice-lost' | 'choice-kind' | 'case-missing' | 'case-unknown' | 'variable-unknown' | 'variable-lost' | 'variable-repeated' | 'tag-unknown' | 'tag-lost' | 'tag-emptied' | 'tag-filled' | 'tag-repeated' | 'tag-split' | 'tag-moved';
export type Issue = {
  readonly severity: 'review' | 'reject';
  readonly code: IssueCode;
    readonly detail: string;
};
export type CheckInput = {
  readonly source: string;
    readonly target: string;
    readonly locale: string;
    readonly sourceLocale?: string;
    readonly context?: string;
    readonly terms?: Terms;
};
export type CheckResult = {
  readonly verdict: Verdict;
  readonly issues: readonly Issue[];
};
export declare function checkTranslation(input: CheckInput): CheckResult;
export type SourceMessage = {
  readonly id: string;
    readonly source: string;
    readonly context?: string;
};
export type ModelMessage = SourceMessage & {
    readonly rejected?: {
    readonly target: string;
    readonly issues: readonly Issue[];
  };
};
export type ModelRequest = {
  readonly from: string;
  readonly to: string;
  readonly messages: readonly ModelMessage[];
    readonly instructions?: string;
    readonly terms?: Readonly<Record<string, readonly string[]>>;
    readonly signal?: AbortSignal;
};
type Answers = Readonly<Record<string, string>>;
export type MessageTranslator = (request: ModelRequest) => Promise<Answers>;
export type SentenceTranslator = (sentences: readonly string[], request: {
  readonly from: string;
  readonly to: string;
  readonly signal?: AbortSignal;
}) => Promise<readonly string[]>;
type RunsOn = 'service' | 'computer';
export type MessageModel = {
  readonly reads: 'messages';
  readonly runsOn: RunsOn;
  readonly translate: MessageTranslator;
};
export type SentenceModel = {
  readonly reads: 'sentences';
  readonly runsOn: RunsOn;
  readonly translate: SentenceTranslator;
};
export type Model = MessageTranslator | MessageModel | SentenceModel;
export type ReadyModel = Pick<MessageModel | SentenceModel, 'reads' | 'runsOn'> & {
    readonly ask: (request: ModelRequest, hasFallback: boolean) => Promise<Answers>;
};
export {};