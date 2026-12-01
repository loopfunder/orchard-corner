const pollMs = 20_000;

export function arrivalFrame(start, now, reducedMotion) {
  const t = reducedMotion ? 1 : Math.max(0, Math.min(1, (now - start) / 1600));
  return {lift: .48*(1-t)**3, opacity: Math.min(1,t*2), glow: .7*(1-t), done: t===1};
}

// Keep the previous successful generation while a deployment is missing or a
// request fails. A paused or disposed request can no longer update the street.
export function watchCatalogue({
  onUpdate, onFailure, onSuccess,
  get = fetch, now = Date.now, every = setInterval, cancel = clearInterval,
}) {
  let previous = null, built = new Set(), timer = null, request = null, disposed = false;

  async function refresh() {
    if (disposed || request || timer === null) return;
    const current = new AbortController();
    request = current;
    try {
      const response = await get('parts/catalog.json?rev='+Math.floor(now()/pollMs), {
        cache:'no-store', signal:AbortSignal.any([current.signal,AbortSignal.timeout(15_000)]),
      });
      if (!response.ok) throw Error('Catalogue HTTP '+response.status+'.');
      const text = await response.text();
      if (current.signal.aborted) return;
      if (previous !== text) {
        const data = JSON.parse(text);
        if (data.version!==2 || !Array.isArray(data.items)) throw Error('Missing catalogue.');
        const initial = previous===null, completed = data.items.filter(i=>i.design);
        const arrivals = initial ? [] : completed.filter(i=>!built.has(i.item_id));
        onUpdate(data.items,arrivals,initial);
        built = new Set(completed.map(i=>i.item_id));
        previous = text;
      }
      onSuccess();
    } catch (error) {
      if (!current.signal.aborted) onFailure({error,initial:previous===null});
    } finally {
      if (request===current) request=null;
    }
  }

  function setLive(enabled) {
    if (disposed) return;
    if (enabled && timer===null) {
      timer=every(refresh,pollMs);
      void refresh();
    } else if (!enabled && timer!==null) {
      cancel(timer);
      timer=null;
      request?.abort();
      request=null;
    }
  }
  setLive(true);
  return {setLive, dispose() {setLive(false); disposed=true;}};
}
