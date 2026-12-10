/**
 * SEUL fichier de code autorisé à nommer la CAO cible (ADR-004 §7, décision D-R11-09).
 * Il ne contient que des énoncés NÉGATIFS ou de statut non qualifié (NON_COMPATIBLE, NOT_VERIFIED, HOLD, BLOCKED) :
 * le Masterbrief R11 exige que le dossier W0 déclare explicitement qu'il n'est pas compatible avec la CAO cible.
 * Le test d'architecture vérifie chaque ligne de ce fichier qui nomme la cible.
 */
export const W0_COMPATIBILITY = Object.freeze({ winner: 'NON_COMPATIBLE', note: 'Format ouvert KitchenOS ; non compatible Winner par défaut ; aucun format propriétaire reproduit.' } as const);

export const W0_NOT_COMPATIBLE_LIMITATION = 'Dossier W0 au format ouvert KitchenOS : NON compatible Winner par défaut ; aucun import Winner n’a été qualifié (W1 BLOCKED).';

export const W0_TARGETS = Object.freeze([
  { target: 'Winner room JSON (W1)', status: 'NOT_VERIFIED', reason: 'aucune spécification ni instance Winner qualifiée (W1 BLOCKED) ; aucun fichier n’est nommé compatible Winner' },
  { target: 'Extension Winner (W2)', status: 'HOLD', reason: 'hors périmètre tant que W1 n’est pas qualifié (HOLD)' },
  { target: 'Intégration Winner (W3)', status: 'HOLD', reason: 'hors périmètre tant que W1 n’est pas qualifié (HOLD)' },
] as const);

export const W0_UI_NOTICE = 'Format KitchenOS, non compatible Winner.';
