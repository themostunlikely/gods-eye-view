import { createOdinLayer } from '../../layers/odin/index.js';
import { overlayHost } from './overlayHost.js';
import { inputFor } from '../../input/dispatcher.js';
import * as picking from '../../data/pickRegistry.js';
import { isPointerFree } from '../../data/inputOwnership.js';
import { requestWorldFocus } from '../../worldFocus.js';

/**
 * Wire the Odin grid to the application overlay host, and its markers to
 * the globe's clicks: a clicked point shows its detail card.
 */
export function createApplicationOdin(options) {
  return createOdinLayer({
    overlayHost,
    input: (viewer) => inputFor(viewer),
    picking,
    pointer: { isPointerFree },
    focus: { requestWorldFocus },
    ...options,
  });
}
