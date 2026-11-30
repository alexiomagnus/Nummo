// Browser navigation can warn about writes still queued in memory. Mobile process death can bypass the event.
export function trackPendingWrites(target: EventTarget | undefined) {
  let pending = 0;
  const beforeUnload = (event: Event) => {
    event.preventDefault();
    if (typeof BeforeUnloadEvent !== 'undefined' && event instanceof BeforeUnloadEvent) event.returnValue = true;
  };
  return <T>(write: Promise<T>): Promise<T> => {
    if (!target) return write;
    if (pending++ === 0) target.addEventListener('beforeunload', beforeUnload);
    return write.finally(() => {
      if (--pending === 0) target.removeEventListener('beforeunload', beforeUnload);
    });
  };
}
