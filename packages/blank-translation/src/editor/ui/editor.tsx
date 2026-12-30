// Adapted from glimse (MIT, github.com/Smintfy/glimse, packages/glimse/src/components/glimse.tsx): the overlay renders
// in the app's React tree, through a portal into a shadow root, so the app's styles and its own stay apart.

import type { ReactNode } from 'react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Overlay } from './components/overlay';
import { useIsomorphicLayoutEffect } from './hooks/use-isomorphic-layout-effect';
import type { EditorProps } from './types';
import type { OverlayHost } from './utils/host';
import { createHost } from './utils/host';
import { storedSettings } from './utils/settings';

export default function Editor(
  props: EditorProps & { locale: string; sourceLocale: string },
): ReactNode {
  const [host, setHost] = useState<OverlayHost | null>(null);

  useIsomorphicLayoutEffect(() => {
    const created = createHost(document.body);
    setHost(created);

    return () => {
      created.remove();
      setHost((current) => (current === created ? null : current));
    };
  }, []);

  return (
    host &&
    createPortal(<Overlay {...props} host={host} settings={storedSettings} />, host.container)
  );
}
