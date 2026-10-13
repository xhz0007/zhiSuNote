export interface SanitizationResult {
  sanitizedText: string;
  redactionCount: number;
}

const REDACTION_PATTERNS: Array<{ regex: RegExp; replace: string }> = [
  // API Keys (e.g. OpenAI sk-..., AWS, Github tokens)
  { regex: /\b(sk-[a-zA-Z0-9_-]{20,})\b/g, replace: '[REDACTED_API_KEY]' },
  { regex: /\b(ghp_[a-zA-Z0-9]{36,})\b/g, replace: '[REDACTED_GITHUB_TOKEN]' },
  // Bearer tokens
  { regex: /Bearer\s+([a-zA-Z0-9_\-\.]{20,})/gi, replace: 'Bearer [REDACTED_TOKEN]' },
  // Passwords / secrets assignments in code or markdown
  {
    regex: /(password|passwd|secret|api_key|token)\s*[:=]\s*["']([^"']+)["']/gi,
    replace: '$1: "[REDACTED]"',
  },
  // Credit card numbers (13-16 digits with dashes or spaces)
  { regex: /\b(?:\d{4}[ -]?){3}\d{4}\b/g, replace: '[REDACTED_CARD]' },
  // Private Emails (keep domain, mask local part, e.g. a***@enterprise.com)
  {
    regex: /\b([a-zA-Z0-9_.+-])[a-zA-Z0-9_.+-]*@([a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+)\b/g,
    replace: '$1***@$2',
  },
];

export function sanitizePrompt(text: string): SanitizationResult {
  if (!text) {
    return { sanitizedText: '', redactionCount: 0 };
  }

  let sanitized = text;
  let count = 0;

  for (const { regex, replace } of REDACTION_PATTERNS) {
    const matches = sanitized.match(regex);
    if (matches) {
      count += matches.length;
      sanitized = sanitized.replace(regex, replace);
    }
  }

  return {
    sanitizedText: sanitized,
    redactionCount: count,
  };
}
