'use client';
/** Boîte d'envoi BAC À SABLE : e-mails composés mais JAMAIS envoyés (aucun fournisseur branché). */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { OutboxMessage } from '../lib/api-client';
import { api, errorText } from '../lib/api-client';

export function OutboxScreen() {
  const [data, setData] = useState<{ label: string; messages: OutboxMessage[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => void api.outbox().then((r) => (r.ok ? setData(r.body) : setErr(errorText(r)))), []);
  return (
    <main id="main" className="mx-auto max-w-3xl space-y-4 p-3 sm:p-6">
      <Link href="/" className="text-sm text-ko-clay-text underline">Accueil</Link>
      <h1 className="text-[36px] leading-tight sm:text-[44px]">Boîte d’envoi — {data?.label ?? 'SANDBOX'}</h1>
      <p className="rounded bg-ko-warning-soft px-3 py-2 text-sm text-ko-warning">Environnement de test local : ces messages n’ont été envoyés à personne. Les adresses saisies sont des adresses fictives de test.</p>
      {err && <p role="alert">{err}</p>}
      {data && data.messages.length === 0 && <p data-testid="outbox-empty">Aucun message.</p>}
      <ul className="space-y-3" data-testid="outbox">
        {data?.messages.map((m) => (
          <li key={m.id} className="panel space-y-1 text-sm" data-delivery={m.delivery}>
            <p className="text-xs text-ko-muted">{m.createdAt} · à {m.to} · {m.delivery === 'not_sent_sandbox' ? 'non envoyé (bac à sable)' : m.delivery}</p>
            <p className="font-semibold">{m.subject}</p>
            <pre className="whitespace-pre-wrap break-all font-sans text-xs">{m.body}</pre>
          </li>
        ))}
      </ul>
    </main>
  );
}
