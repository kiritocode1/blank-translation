import type { MouseEvent, PointerEvent, ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import type { TextEntry } from '../data';
import { statusLabel } from '../data';
import { useLatest } from '../hooks/use-latest';
import type { OverlayHost } from '../utils/host';
import type { PickEnd } from '../utils/model';
import type { Owner } from '../utils/owner';
import { boxOf, findOwner, markerAt, markersOn } from '../utils/owner';
import { scaleOf } from '../utils/scale';
import { eventOrigin, isElement, isTyping } from '../utils/shortcut';

/** The height of the name over the frame and its 4px gap. Under it, the name goes below the frame. */
const NAME_SPACE = 24;

/** The space between the component and the frame, so the ring of the frame does not cover the edge of the component. */
const FRAME_GAP = 4;

/** The keys that frame the next or the previous text. */
const STEPS = new Map<string, 1 | -1>([
  ['ArrowDown', 1],
  ['ArrowUp', -1],
]);

/** What a screen reader hears when a pick starts. Each pointer user can also pick with these keys. */
const KEYS_HINT = 'Press the down or up arrow to frame each text, and Enter to open it.';

interface Hit {
  entry: TextEntry;
  nodes: () => ReadonlyArray<Element>;
  frame: Frame | undefined;
}

/** The box of the component and its gap in the CSS px of the layer, cut to the layer, and the side of the frame where its name has room. */
interface Frame {
  left: number;
  top: number;
  width: number;
  height: number;
  side: 'above' | 'below' | 'inside';
}

interface PickLayerProps {
  host: OverlayHost;
  /** The text of this marker, if the editor knows it. */
  find: (marker: Element) => TextEntry | undefined;
  /** `nodes` gives the marker of the text, found again on each call. */
  onPick: (entry: TextEntry, nodes: () => ReadonlyArray<Element>) => void;
  /** Ends the pick with no new text: Esc, or a click that hits no text. */
  onEnd: (end: PickEnd) => void;
}

/**
 * Covers the root of the overlay while the Pick tool is on, so the app gets no click and no hover.
 * It frames the text under the pointer, and a click opens that text.
 */
export function PickLayer({ host, find, onPick, onEnd }: PickLayerProps): ReactNode {
  const layerRef = useRef<HTMLDivElement>(null);
  const [hit, setHit] = useState<Hit>();
  const [said, setSaid] = useState('');

  // oxlint-disable-next-line react/set-state-in-effect -- A status region announces a change of its text, not the text that it mounts with.
  useEffect(() => setSaid(KEYS_HINT), []);

  const onKey = useLatest((event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }

    if (event.key === 'Escape') {
      // A full-text tip closes first, as a tooltip does. Its listener starts after this one when the pick opened the panel.
      if (host.shadow.querySelector('[data-part="full-text"]')) {
        return;
      }

      // Before the overlay's own Esc, which releases the previews.
      event.preventDefault();
      onEnd('escape');

      return;
    }

    const step = STEPS.get(event.key);
    const layer = layerRef.current;

    // The panel and the text fields keep their own keys.
    if ((step === undefined && event.key !== 'Enter') || !layer || keepsKeys(event)) {
      return;
    }

    if (step === undefined) {
      if (!hit) {
        return;
      }

      event.preventDefault();
      onPick(hit.entry, hit.nodes);

      return;
    }

    event.preventDefault();
    // The page can mount and unmount components between two presses, so each press looks again.
    const owners = ownersOn(layer.ownerDocument, host.host, find);

    if (owners.length === 0) {
      setHit(undefined);
      setSaid('The page shows no text that the editor knows.');

      return;
    }

    const index = hit ? owners.findIndex((owner) => owner.owner.key === hit.entry.key) : -1;
    const next =
      index === -1
        ? step === 1
          ? 0
          : owners.length - 1
        : (index + step + owners.length) % owners.length;
    const picked = owners[next];

    if (!picked) {
      return;
    }

    const { owner, nodes } = picked;
    nodes()[0]?.scrollIntoView?.({ block: 'nearest' });
    setHit({ entry: owner, nodes, frame: frameOf(nodes(), layer) });
    setSaid(`${owner.text.source}, ${statusLabel(owner)}, ${next + 1} of ${owners.length}`);
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => onKey.current(event);
    window.addEventListener('keydown', onKeyDown, true);

    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onKey]);

  const framed = hit !== undefined;
  useEffect(() => {
    if (!framed) {
      return;
    }

    const follow = (): void =>
      setHit(
        (current) => current && { ...current, frame: frameOf(current.nodes(), layerRef.current) },
      );
    window.addEventListener('scroll', follow, { capture: true, passive: true });
    window.addEventListener('resize', follow);
    // A draft from the editor changes the words of the framed text, and the frame takes their new size.
    const observer = new MutationObserver(follow);
    observer.observe(document.body, { childList: true, characterData: true, subtree: true });

    return () => {
      window.removeEventListener('scroll', follow, { capture: true });
      window.removeEventListener('resize', follow);
      observer.disconnect();
    };
  }, [framed]);

  function hitAt(
    event: PointerEvent<HTMLDivElement> | MouseEvent<HTMLDivElement>,
  ): Hit | undefined {
    const layer = event.currentTarget;

    // The page sees the layer as the host of the overlay.
    const marker = markerAt(layer.ownerDocument, event.clientX, event.clientY, host.host);
    const found = marker && findOwner(marker, find);

    return found
      ? { entry: found.owner, nodes: found.nodes, frame: frameOf(found.nodes(), layer) }
      : undefined;
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: the layer covers the app during a pick; the keys of a pick are on the window, above.
    <div
      ref={layerRef}
      className="pick-layer"
      data-part="pick-layer"
      onPointerMove={(event) => setHit(hitAt(event))}
      onPointerLeave={() => setHit(undefined)}
      // A tap has no move before it, so the click finds its own target.
      onClick={(event) => {
        const found = hitAt(event);

        if (found) {
          onPick(found.entry, found.nodes);
        } else {
          onEnd('miss');
        }
      }}
    >
      {hit?.frame && (
        <span
          className="pick-frame"
          data-part="pick-frame"
          data-side={hit.frame.side}
          style={{
            left: hit.frame.left,
            top: hit.frame.top,
            width: hit.frame.width,
            height: hit.frame.height,
          }}
        >
          <span className="pick-name" data-part="pick-name" data-status={hit.entry.status}>
            {statusLabel(hit.entry)}
          </span>
        </span>
      )}
      <span className="sr-only" role="status">
        {said}
      </span>
    </div>
  );
}

/** Whether the key belongs to the panel of the overlay or to a text field, and not to the pick. */
function keepsKeys(event: KeyboardEvent): boolean {
  return (
    isTyping(eventOrigin(event)) ||
    event.composedPath().some((node) => isElement(node) && node.matches('.panel'))
  );
}

/** Each text of the page that shows, once per place, in the order of the document. */
function ownersOn(
  doc: Document,
  overlayHost: Element,
  find: (marker: Element) => TextEntry | undefined,
): Array<Owner<TextEntry>> {
  const seen = new Set<string>();
  const owners: Array<Owner<TextEntry>> = [];

  for (const element of markersOn(doc)) {
    if (overlayHost.contains(element)) {
      continue;
    }

    const found = findOwner(element, find);

    if (!found || seen.has(found.owner.key)) {
      continue;
    }

    seen.add(found.owner.key);

    if (boxOf(found.nodes())) {
      owners.push(found);
    }
  }

  return owners;
}

function frameOf(nodes: ReadonlyArray<Element>, layer: HTMLElement | null): Frame | undefined {
  const box = boxOf(nodes);

  if (!box || !layer) {
    return undefined;
  }

  const area = layer.getBoundingClientRect();
  const scale = scaleOf(layer);
  const gap = FRAME_GAP * scale;
  const left = (Math.max(box.left - gap, area.left) - area.left) / scale;
  const top = (Math.max(box.top - gap, area.top) - area.top) / scale;
  const width = (Math.min(box.right + gap, area.right) - area.left) / scale - left;
  const height = (Math.min(box.bottom + gap, area.bottom) - area.top) / scale - top;

  if (width <= 0 || height <= 0) {
    return undefined;
  }

  const room = area.height / scale - top - height;
  const side = top >= NAME_SPACE ? 'above' : room >= NAME_SPACE ? 'below' : 'inside';

  return { left, top, width, height, side };
}
