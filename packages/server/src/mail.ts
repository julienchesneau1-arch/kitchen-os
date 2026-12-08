/**
 * Adaptateur e-mail (PRD ARC-04). Seule implémentation : boîte d'envoi BAC À SABLE — rien n'est envoyé.
 * Aucune pièce jointe possible (PRD API-16 : lien expirant et révocable, pas de fichier privé joint).
 */
import type { Queryable } from './db';

export interface OutgoingMail {
  readonly projectId: string;
  readonly grantId: string | null;
  readonly to: string;
  readonly subject: string;
  readonly bodyText: string;
}

export interface MailAdapter {
  readonly name: 'sandbox_outbox';
  readonly label: string;
  deliver(q: Queryable, id: string, mail: OutgoingMail, at: Date): Promise<void>;
}

export const SANDBOX_LABEL = 'SANDBOX — non envoyé';

export const sandboxOutbox: MailAdapter = Object.freeze({
  name: 'sandbox_outbox' as const,
  label: SANDBOX_LABEL,
  async deliver(q: Queryable, id: string, mail: OutgoingMail, at: Date): Promise<void> {
    await q.query(
      `insert into outbox (id, project_id, grant_id, to_address, subject, body_text, adapter, delivery, created_at)
       values ($1,$2,$3,$4,$5,$6,'sandbox_outbox','not_sent_sandbox',$7)`,
      [id, mail.projectId, mail.grantId, mail.to, `[${SANDBOX_LABEL}] ${mail.subject}`, mail.bodyText, at.toISOString()],
    );
  },
});
