export type ChoiceKind = 'plural' | 'selectordinal' | 'select';
export type MessageNode = {
  readonly type: 'text';
  readonly value: string;
} |
{
  readonly type: 'variable';
  readonly name: string;
} |
{
  readonly type: 'count';
  readonly name: string;
} |
{
  readonly type: 'tag';
  readonly id: number;
  readonly children: readonly MessageNode[];
} | {
  readonly type: 'choice';
  readonly kind: ChoiceKind;
  readonly name: string;
  readonly cases: Readonly<Record<string, readonly MessageNode[]>>;
};
export declare function parseMessage(source: string): MessageNode[];