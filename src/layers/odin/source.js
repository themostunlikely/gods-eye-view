import { normalizeOdinSnapshot } from './model.js';

const DATA_URL = `${import.meta.env?.BASE_URL || '/'}data/odin.json`;

/** Fetch and validate the bundled Odin snapshot before it can be drawn. */
export function createOdinSource({
  fetchImpl = (...args) => globalThis.fetch(...args),
  url = DATA_URL,
} = {}) {
  return {
    async getSnapshot({ signal } = {}) {
      signal?.throwIfAborted();
      const response = await fetchImpl(url, { signal });
      if (!response.ok) throw new Error(`Odin data HTTP ${response.status}`);
      const payload = await response.json();
      signal?.throwIfAborted();
      const snapshot = normalizeOdinSnapshot(payload);
      if (!snapshot) throw new Error('Malformed Odin data');
      return snapshot;
    },
  };
}
