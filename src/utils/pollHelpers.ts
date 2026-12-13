const POLL_MARKER_REGEX = /^\[poll:([\s\S]+)\]$/;

export function encodePollMessageMarker(question: string): string {
  const clean = question.trim().replace(/\s+/g, ' ');
  return `[poll:${clean}]`;
}

export function parsePollMessageMarker(
  content: string | null | undefined
): { question: string } | null {
  if (!content) return null;
  const match = POLL_MARKER_REGEX.exec(content.trim());
  if (!match || !match[1]) return null;
  return { question: match[1].trim() };
}
