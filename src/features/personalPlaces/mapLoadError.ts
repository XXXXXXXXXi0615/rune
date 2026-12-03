export function isFatalMapLoadError(event: object) {
  return !('tile' in event && Boolean(event.tile));
}
