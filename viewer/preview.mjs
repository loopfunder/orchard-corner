import {effectiveItem} from './design-check.mjs';

// Pin the historical installation to its actual archived file. Another design
// for this slot uses today's mounting plate, even when its dimensions coincide.
export async function previewItem(item, text) {
  const archive=item.archivedMount;
  if (archive && globalThis.crypto?.subtle) {
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
    const hex=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
    if (hex===archive.sha256) {
      return {...item,spec:{...item.spec,anchor:archive.anchor,envelope:archive.envelope}};
    }
  }
  return effectiveItem(item);
}
