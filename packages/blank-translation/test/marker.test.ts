import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test } from 'vitest';
import { parseMessage } from '../src/message.ts';
import { draftOf, showDraft, showSaved } from '../src/react/marker.ts';
import { crossing, crossingElements, renderNodes } from '../src/react/nodes.ts';

// The marker shows the editor's draft in place of a translation. A server render never shows one, so
// these tests read the store and render a draft the way the marker does in the browser.
const html = (message: string, values = {}, elements = [createElement('a', { href: '#unread' })]) =>
  renderToStaticMarkup(
    createElement(Fragment, null, ...renderNodes(parseMessage(message), values, elements, 'ja')),
  );

const page = { locale: 'ja', text: 'k', owner: 'p1' };
afterEach(() => showDraft(page, undefined));

describe('drafts from the editor', () => {
  test('a draft renders with the elements and values of the text', () => {
    showDraft(page, '<x0>{count, plural, other {未読#通}}</x0>があります。');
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
    showDraft(page, 'ようこそ');
    showDraft(page, 'ようこそ{');
    expect(html('ようこそ')).toBe('ようこそ');
    expect(draftOf('ja', 'k')).toEqual(parseMessage('ようこそ'));
  });

  test('a draft belongs to one language, so the same text in another one keeps its translation', () => {
    showDraft(page, 'ようこそ');
    expect(draftOf('pl', 'k')).toBeUndefined();
  });

  test('a closing page leaves the draft of a newer page for the same text', () => {
    showDraft(page, 'ようこそ');
    showDraft({ ...page, owner: 'p2' }, 'こんにちは');
    showDraft(page, undefined);
    expect(draftOf('ja', 'k')).toEqual(parseMessage('こんにちは'));
    showDraft({ ...page, owner: 'p2' }, undefined);
    expect(draftOf('ja', 'k')).toBeUndefined();
  });

  test('a saved message stays when its page closes, and an open draft goes before it', () => {
    const text = { locale: 'ja', text: 'saved' };
    showDraft({ ...text, owner: 'p1' }, '下書き');
    showSaved(text, '保存');
    expect(draftOf('ja', 'saved')).toEqual(parseMessage('下書き'));
    showDraft({ ...text, owner: 'p1' }, undefined);
    expect(draftOf('ja', 'saved')).toEqual(parseMessage('保存'));
    expect(draftOf('pl', 'saved')).toBeUndefined();
  });

  test('no draft puts the translation back', () => {
    showDraft(page, 'ようこそ');
    showDraft(page, undefined);
    expect(draftOf('ja', 'k')).toBeUndefined();
  });
});

describe('values that cross to the marker', () => {
  test('keeps what a server component can give a client component', () => {
    const name = createElement('em', null, 'Ada');
    const when = new Date(0);
    expect(crossing({ n: 1, s: 'x', b: true, z: null, name, when }, true)).toEqual({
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
    expect(crossing({ n: 1, list, f: () => 1, o: { a: 1 }, mixed: [1, () => 1] }, false)).toEqual({
      n: 1,
      list,
    });
  });
});

describe('on the server', () => {
  // A client component imported in a server component is a reference with this mark.
  const Client = Object.assign(() => null, { $$typeof: Symbol.for('react.client.reference') });
  const Server = () => null;

  test('an element of a server component does not cross, and its tag shows only its words', () => {
    const [link, client, server] = crossingElements(
      [createElement('a', { href: '#' }), createElement(Client), createElement(Server)],
      true,
    );
    expect(link?.type).toBe('a');
    expect(client?.type).toBe(Client);
    expect(server).toBeNull();
    expect(crossing({ who: createElement(Server), name: createElement('em') }, true)).toEqual({
      name: createElement('em'),
    });
  });

  test('in the browser every element crosses, because nothing is sent', () => {
    const server = createElement(Server);
    expect(crossingElements([server], false)).toEqual([server]);
  });
});
