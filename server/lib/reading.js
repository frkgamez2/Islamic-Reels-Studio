export function translationReadingIssues(segments, { maxCps = 20, minMs = 1200 } = {}) {
  const issues = [];
  for (const s of segments) {
    if (!s.translation) continue;
    const durationMs = s.endMs - s.startMs;
    const cps = Number((s.translation.length / (durationMs / 1000)).toFixed(1));

    if (cps > maxCps) {
      issues.push({ id: s.id, cps, durationMs, reason: 'too fast to read' });
    } else if (durationMs < minMs) {
      issues.push({ id: s.id, cps, durationMs, reason: 'on screen too briefly' });
    }
  }
  return issues;
}
