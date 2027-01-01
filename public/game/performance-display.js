export function formatPerformance(fps, duel, pingMs) {
  const frames = fps === null ? '–' : Math.round(fps);
  const knownPing = duel && Number.isFinite(pingMs);
  const ping = knownPing ? Math.round(pingMs) : '–';
  let quality = '';
  if (knownPing && pingMs > 300) quality = 'poor';
  else if (knownPing && pingMs > 150) quality = 'fair';
  return {
    fps: frames + ' FPS',
    ping: duel ? ' · ' + ping + ' ms' : '',
    quality,
  };
}
