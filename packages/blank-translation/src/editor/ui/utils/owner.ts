// In development each <T> renders inside a <bt-t> element with `display: contents`, so the editor finds a text
// by that element. It has no box of its own, so the box of a text is the box of its contents.

export interface Owner<T> {
  /** What `lookup` gave for the element. */
  owner: T;
  /** The marker elements of the text, found again on each call. */
  nodes: () => Array<Element>;
}

const TEXT = 'bt-t[data-bt-source]';

/** The nearest text up the tree from `element` that `lookup` knows. */
export function findOwner<T>(
  element: Element,
  lookup: (marker: Element) => T | undefined,
): Owner<T> | undefined {
  for (
    let marker = element.closest(TEXT);
    marker;
    marker = marker.parentElement?.closest(TEXT) ?? null
  ) {
    const owner = lookup(marker);
    const found = marker;

    if (owner !== undefined) {
      return { owner, nodes: () => [found] };
    }
  }

  return undefined;
}

/** Each text marker on the page, in the order of the document. */
export function markersOn(doc: Document): Array<Element> {
  return [...doc.querySelectorAll(TEXT)];
}

/** The union of the boxes of the contents of the elements, or undefined when none of them shows. */
export function boxOf(nodes: ReadonlyArray<Element>): DOMRect | undefined {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;

  for (const node of nodes) {
    if (!node.isConnected) {
      continue;
    }

    const range = node.ownerDocument.createRange();
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();

    if (box.width === 0 && box.height === 0) {
      continue;
    }

    left = Math.min(left, box.left);
    top = Math.min(top, box.top);
    right = Math.max(right, box.right);
    bottom = Math.max(bottom, box.bottom);
  }

  return left === Infinity ? undefined : new DOMRect(left, top, right - left, bottom - top);
}

/**
 * The innermost text marker whose words are under the point. A marker has no box, so the element at the point is
 * its parent, such as the paragraph or the button that holds it. Of the markers in that element, the one with the
 * smallest line box at the point wins.
 */
export function markerAt(doc: Document, x: number, y: number, skip: Element): Element | undefined {
  for (const element of doc.elementsFromPoint(x, y)) {
    if (skip.contains(element)) {
      continue;
    }

    const inside = element.closest(TEXT);
    let best: { marker: Element; area: number } | undefined;

    for (const marker of inside
      ? [inside, ...inside.querySelectorAll(TEXT)]
      : element.querySelectorAll(TEXT)) {
      const range = doc.createRange();
      range.selectNodeContents(marker);

      for (const box of range.getClientRects()) {
        if (x < box.left - 2 || x > box.right + 2 || y < box.top - 2 || y > box.bottom + 2) {
          continue;
        }

        const area = box.width * box.height;

        if (!best || area < best.area) {
          best = { marker, area };
        }
      }
    }

    if (best) {
      return best.marker;
    }
  }

  return undefined;
}
