'use client';
/** S01 : lien partenaire `/?source=partenaire&ref=XXX` → origine enregistrée localement, utilisée à la création du projet serveur. */
import { useEffect, useState } from 'react';
import { ORIGIN_KEY, originFromQuery } from '../lib/session';

export function HomeOrigin() {
  const [ref, setRef] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const o = originFromQuery(window.location.search);
    if (!o) return;
    window.localStorage.setItem(ORIGIN_KEY, JSON.stringify(o));
    setRef(o.originRef);
    // Paramètres retirés de l'adresse (pas de propagation dans l'historique ni au Referer).
    window.history.replaceState(null, '', '/');
  }, []);
  if (ref === undefined) return null;
  return <p className="rounded bg-ko-focus-soft px-3 py-2 text-sm text-ko-focus" data-testid="partner-origin">Vous arrivez via un professionnel partenaire{ref ? ` (réf. ${ref})` : ''}. Cette origine sera notée sur votre projet ; vous restez libre de partager ou non votre dossier.</p>;
}
