/**
 * Journal serveur structuré (JSON par ligne). PRD SEC-09 : aucune donnée personnelle ni jeton.
 * Défense en profondeur : seuls des champs techniques sont journalisés (méthode, gabarit de route,
 * statut, durée, identifiant de requête), ET toute valeur est filtrée (clés sensibles, e-mails, jetons).
 */
export type LogFields = Record<string, string | number | boolean | null>;

export interface Logger {
  info(event: string, fields?: LogFields): void;
  warn(event: string, fields?: LogFields): void;
  error(event: string, fields?: LogFields): void;
}

const SENSITIVE_KEY = /token|authorization|cookie|secret|password|email|mail|body|content|label|note|url|name|motivation/i;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const TOKEN = /kos_[os]_[A-Za-z0-9_-]+|Bearer\s+\S+/g;

export function redact(fields: LogFields = {}): LogFields {
  const out: LogFields = {};
  for (const [k, v] of Object.entries(fields)) {
    if (SENSITIVE_KEY.test(k)) out[k] = '[REDACTED]';
    else if (typeof v === 'string') out[k] = v.replace(TOKEN, '[REDACTED_TOKEN]').replace(EMAIL, '[REDACTED_EMAIL]');
    else out[k] = v;
  }
  return out;
}

export function createLogger(sink: (line: string) => void, now: () => Date = () => new Date()): Logger {
  const write = (level: string, event: string, fields?: LogFields) =>
    sink(JSON.stringify({ ...redact(fields), at: now().toISOString(), level, event }));
  return {
    info: (e, f) => write('info', e, f),
    warn: (e, f) => write('warn', e, f),
    error: (e, f) => write('error', e, f),
  };
}
