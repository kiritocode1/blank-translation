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

afterEach(() => showDraft('k', undefined));

describe('drafts from the editor', () => {
  test('a draft renders with the elements and values of the text', () => {
    showDraft('k', '<x0>{count, plural, other {未読#通}}</x0>があります。');
    const draft = draftOf('k');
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
    showDraft('k', 'ようこそ');
    showDraft('k', 'ようこそ{');
    expect(html('ようこそ')).toBe('ようこそ');
    expect(draftOf('k')).toEqual(parseMessage('ようこそ'));
  });

  test('no draft puts the translation back', () => {
    showDraft('k', 'ようこそ');
    showDraft('k', undefined);
    expect(draftOf('k')).toBeUndefined();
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
