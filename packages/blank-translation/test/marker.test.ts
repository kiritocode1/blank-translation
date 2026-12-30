import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test } from 'vitest';
import { parseMessage } from '../src/message.ts';
import { draftOf, showDraft } from '../src/react/marker.ts';
import { crossing, renderNodes } from '../src/react/nodes.ts';

// The marker shows the editor's draft in place of a translation. A server render never shows one, so
// these tests read the store and render a draft the way the marker does in the browser.
const html = (message: string, values = {}, elements = [createElement('a', { href: '#unread' })]) =>
  renderToStaticMarkup(
    createElement(Fragment, null, ...renderNodes(parseMessage(message), values, elements, 'ja')),
  );

afterEach(() => showDraft('ja', 'k', undefined));

describe('drafts from the editor', () => {
  test('a draft renders with the elements and values of the text', () => {
    showDraft('ja', 'k', '<x0>{count, plural, other {未読#通}}</x0>があります。');
    const draft = draftOf('ja', 'k');
    expect(draft).toBeDefined();
    expect(
      renderToStaticMarkup(
        createElement(
          Fragment,
          null,
          ...renderNodes(
            draft ?? [],
            { count: 2 },
            [createElement('a', { href: '#unread' })],
            'ja',
          ),
        ),
      ),
    ).toBe('<a href="#unread">未読2通</a>があります。');
  });

  test('a draft that does not parse keeps the last one', () => {
    showDraft('ja', 'k', 'ようこそ');
    showDraft('ja', 'k', 'ようこそ{');
    expect(html('ようこそ')).toBe('ようこそ');
    expect(draftOf('ja', 'k')).toEqual(parseMessage('ようこそ'));
  });

  test('a draft belongs to one language, so the same text in another one keeps its translation', () => {
    showDraft('ja', 'k', 'ようこそ');
    expect(draftOf('pl', 'k')).toBeUndefined();
  });

  test('no draft puts the translation back', () => {
    showDraft('ja', 'k', 'ようこそ');
    showDraft('ja', 'k', undefined);
    expect(draftOf('ja', 'k')).toBeUndefined();
  });
});

describe('values that cross to the marker', () => {
  test('keeps what a server component can give a client component', () => {
    const name = createElement('em', null, 'Ada');
    const when = new Date(0);
    expect(crossing({ n: 1, s: 'x', b: true, z: null, name, when })).toEqual({
      n: 1,
      s: 'x',
      b: true,
      z: null,
      name,
      when,
    });
  });

  test('keeps a list of elements, and leaves out what cannot cross, such as a function', () => {
    const list = [createElement('li', { key: 'a' }, 'a')];
    expect(crossing({ n: 1, list, f: () => 1, o: { a: 1 }, mixed: [1, () => 1] })).toEqual({
      n: 1,
      list,
    });
  });
});
