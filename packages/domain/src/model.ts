/**
 * Modèle canonique KitchenOS — L1 (Room + Passport) + L2 (découverte, sources) + L3 (implantation).
 *
 * Règles de contrat (PRD V3 §5) :
 * - Dimensions : entiers, millimètres. Angles : degrés, explicites.
 * - Toute valeur métier mesurée/déclarée porte sa provenance.
 * - Inconnu ≠ 0 : une valeur inconnue est un état distinct (`kind: 'unknown'`) avec motif.
 * - Le relevé (longueurs + angles saisis) est la source de vérité ; le polygone est dérivé.
 */

/** v1 = L1 (pièce + budget) ; v2 = L2 (+ découverte, sources) ; v3 = L3 (+ implantation). Migration : `migrateContent`. */
export const SCHEMA_VERSION = 3 as const;

export type IsoDateTime = string;

export type SourceType =
  | 'user_input'
  /** Valeur posée par un gabarit (ex. angle droit du preset rectangle) : à vérifier. */
  | 'preset_assumption'
  | 'fixture_synthetic'
  | 'file_reference'
  /** Dimension reprise d'une variante du catalogue générique (à valider par Julien, PRD CAT-01). */
  | 'catalog_generic'
  /** Élément issu d'une proposition automatique ACCEPTÉE explicitement par l'utilisateur (PRD AI-01). */
  | 'assistant_proposal';

export type EnteredBy = 'client' | 'concepteur' | 'system' | 'fixture';

export type VerificationStatus = 'declared' | 'verified_by_professional' | 'contested';

export interface Provenance {
  readonly sourceType: SourceType;
  readonly sourceRef: string | null;
  readonly enteredBy: EnteredBy;
  readonly enteredAt: IsoDateTime;
  readonly verificationStatus: VerificationStatus;
}

export type UnknownReason =
  | 'not_measured'
  | 'client_does_not_know'
  | 'not_yet_asked'
  | 'contested';

export interface Known<T> {
  readonly kind: 'known';
  readonly value: T;
  readonly provenance: Provenance;
}

export interface Unknown {
  readonly kind: 'unknown';
  readonly unknownReason: UnknownReason;
  readonly provenance: Provenance;
}

export type Measured<T> = Known<T> | Unknown;

export const valueOrNull = <T>(m: Measured<T>): T | null => (m.kind === 'known' ? m.value : null);

/* ----------------------------- Room ----------------------------- */

export interface Wall {
  readonly id: string;
  readonly label: string;
  readonly lengthMm: Measured<number>;
  /** Angle intérieur au sommet de FIN du mur (entre ce mur et le suivant). */
  readonly interiorAngleDeg: Measured<number>;
}

export type OpeningType = 'door' | 'window' | 'french_window' | 'passage';

export interface SwingSpec {
  /** Côté d'ouverture du vantail ; `sliding` = coulissant ; `none` = baie libre. */
  readonly side: 'into_room' | 'out_of_room' | 'sliding' | 'none';
  /** Charnière côté début ou fin du mur (sens de parcours). `na` si sans charnière. */
  readonly hinge: 'wall_start' | 'wall_end' | 'na';
}

export interface Opening {
  readonly id: string;
  readonly type: OpeningType;
  readonly wallId: string;
  /** Distance le long du mur, depuis son sommet de départ, jusqu'au premier tableau. */
  readonly offsetMm: Measured<number>;
  readonly widthMm: Measured<number>;
  readonly heightMm: Measured<number>;
  /** Allège (hauteur du bas de l'ouverture au-dessus du sol fini). */
  readonly sillHeightMm: Measured<number>;
  readonly swing: Measured<SwingSpec>;
}

export type ObstacleKind =
  | 'radiator'
  | 'column'
  | 'boiler'
  | 'duct'
  | 'meter'
  | 'existing_sink'
  | 'other';

export type Mobility = 'fixed' | 'movable' | 'unknown';

export interface WallPlacement {
  readonly mode: 'wall';
  readonly wallId: string;
  readonly offsetMm: Measured<number>;
}

export interface Obstacle {
  readonly id: string;
  readonly kind: ObstacleKind;
  readonly label: string;
  readonly placement: WallPlacement;
  readonly widthMm: Measured<number>;
  readonly depthMm: Measured<number>;
  readonly heightMm: Measured<number>;
  readonly elevationMm: Measured<number>;
  readonly mobility: Mobility;
  readonly state: 'existing' | 'projected';
}

export type UtilityKind = 'water_supply' | 'drain' | 'electric' | 'gas' | 'ventilation';

export interface Utility {
  readonly id: string;
  readonly kind: UtilityKind;
  /** Position déclarée sur un mur ; inconnue par défaut. Un évier existant n'est PAS une preuve. */
  readonly location: Measured<{ readonly wallId: string; readonly offsetMm: number }>;
}

export interface LevelChange {
  readonly id: string;
  readonly description: string;
  readonly heightDifferenceMm: Measured<number>;
}

export interface Room {
  readonly id: string;
  readonly name: string;
  /** Ordre CCW vu de dessus, intérieur à gauche. */
  readonly walls: readonly Wall[];
  readonly ceilingHeightMm: Measured<number>;
  readonly openings: readonly Opening[];
  readonly obstacles: readonly Obstacle[];
  readonly utilities: readonly Utility[];
  readonly levelChanges: readonly LevelChange[];
}

/* ----------------------------- Budget ----------------------------- */

export type TaxBasis = 'TTC' | 'HT';

export type BudgetScopeItem =
  | 'furniture'
  | 'appliances'
  | 'sink_tap'
  | 'worktop'
  | 'installation'
  | 'delivery'
  | 'other_works';

export type BudgetValue =
  | { readonly mode: 'amount'; readonly amountCents: number; readonly taxBasis: TaxBasis }
  | { readonly mode: 'range'; readonly minCents: number; readonly maxCents: number; readonly taxBasis: TaxBasis };

export interface BudgetDeclaration {
  /** Enveloppe DÉCLARÉE par le client. Jamais un prix, jamais un devis (décision D01). */
  readonly envelope: Measured<BudgetValue>;
  /** Postes déclarés inclus ; les autres sont inconnus, pas exclus. */
  readonly scopeIncluded: readonly BudgetScopeItem[];
}

/* ----------------------------- Projet ----------------------------- */

export type ProjectOrigin = 'kitchenos_acquisition' | 'partner_link' | 'unknown';

/** Statut du projet (PRD V3 §5) : `ready_to_share` = dossier prêt, PAS faisabilité. */
export type ProjectStatus = 'draft' | 'ready_to_share' | 'shared';

/* ----------------------------- Découverte (L2, PRD S02 / Atelier 02) ----------------------------- */

export type ProjectKind = 'new_build' | 'renovation';
/** Options proposées : HYPOTHÈSE H-30 (libellés et découpage à valider par Julien). */
export type Horizon = 'lt_3_months' | '3_6_months' | '6_12_months' | 'gt_12_months';
export type Usage =
  | 'daily_cooking'
  | 'quick_meals'
  | 'batch_cooking'
  | 'baking'
  | 'hosting'
  | 'kids_participate'
  | 'work_at_table';
export type StorageNeed = 'more_than_now' | 'same_as_now' | 'less_than_now';
export type BackKitchen = 'wanted' | 'not_wanted' | 'existing_kept';

/** État d'une préférence (Atelier 02 §2). `unknown` ≠ absent : le client n'a pas tranché. */
export type PreferencePriority = 'must_have' | 'nice_to_have' | 'optional' | 'unknown';
export type PreferenceType = 'wish' | 'appliance' | 'constraint' | 'style';
export type ApplianceAction = 'keep' | 'replace' | 'add';

export interface Preference {
  readonly id: string;
  readonly type: PreferenceType;
  /** Valeur exprimée par le client (ex. « îlot »). Texte libre, jamais réinterprété. */
  readonly label: string;
  readonly priority: PreferencePriority;
  /** Non nul si et seulement si `type === 'appliance'`. */
  readonly applianceAction: ApplianceAction | null;
  readonly note: string;
  readonly provenance: Provenance;
  /** Révision du projet où la préférence a été créée ou modifiée en dernier (tamponnée au commit). */
  readonly revision: number;
}

/** Arbitrage explicite du client (ex. « îlot plutôt que table »). Conservé tel quel dans le dossier. */
export interface Tradeoff {
  readonly id: string;
  readonly statement: string;
  readonly provenance: Provenance;
}

export interface Household {
  readonly adults: number;
  readonly children: number;
}

export interface Discovery {
  readonly motivation: Measured<string>;
  readonly household: Measured<Household>;
  readonly usages: Measured<readonly Usage[]>;
  readonly projectKind: Measured<ProjectKind>;
  readonly horizon: Measured<Horizon>;
  readonly storage: Measured<StorageNeed>;
  readonly backKitchen: Measured<BackKitchen>;
  /** Liste de Noël + appareils + contraintes + style, dans l'ordre de saisie. */
  readonly preferences: readonly Preference[];
  readonly tradeoffs: readonly Tradeoff[];
}

/* ----------------------------- Sources (L2, PRD S03) ----------------------------- */

export type FileSourceKind = 'photo' | 'plan_pdf' | 'sketch' | 'other_document';
export type AllowedMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';

/** Référence à un fichier privé stocké côté serveur. Aucun OCR : référence manuelle uniquement. */
export interface FileSource {
  readonly id: string;
  readonly fileId: string;
  readonly kind: FileSourceKind;
  readonly label: string;
  readonly mime: AllowedMime;
  readonly sizeBytes: number;
  readonly sha256: string;
  /** Permission explicite du client : visible par le destinataire d'un partage. Défaut false. */
  readonly shareWithRecipient: boolean;
  readonly provenance: Provenance;
}

/** Lien d'inspiration : URL conservée, jamais récupérée ni copiée (pas d'appropriation). */
export interface InspirationLink {
  readonly id: string;
  readonly url: string;
  readonly label: string;
  readonly note: string;
  readonly shareWithRecipient: boolean;
  readonly provenance: Provenance;
}

export interface Sources {
  readonly files: readonly FileSource[];
  readonly inspirations: readonly InspirationLink[];
}

/* ----------------------------- Implantation (L3, PRD S05 / OBJ-01) ----------------------------- */

export type ModuleFamily = 'base' | 'wall' | 'tall' | 'island' | 'filler';
export type FrontKind = 'door' | 'drawers' | 'appliance_door' | 'open' | 'none';

export interface FrontSpec {
  readonly kind: FrontKind;
  /**
   * Profondeur balayée devant la façade à l'ouverture (vantail : largeur du vantail ; tiroir : course).
   * Inconnue → jamais de faux PASS (Atelier 03, M03-05).
   */
  readonly clearanceMm: Measured<number>;
  /** Partie ouvrante de la façade le long de x local [from ; to] (ex. angle : partie aveugle exclue). Défaut [0 ; largeur]. */
  readonly spanFromMm: number;
  readonly spanToMm: number;
  /**
   * Composition GÉNÉRIQUE choisie par l'utilisateur (D-R11-52, Julien 11/12) : jamais une référence certifiée.
   * Absente = « non renseignée » (état antérieur, aucune migration, D-R11-55). Les rangées viennent de la table du
   * catalogue (`@kitchenos/catalog` compositions) ; `kind` et `clearanceMm` en sont dérivés par la commande.
   */
  readonly composition?: FrontComposition;
}

/** Compositions génériques de façades (D-R11-52) : 8 entrées, aucune proportion documentée (H-44). */
export const COMPOSITION_IDS = ['door1', 'door2', 'drawer1_door1', 'drawer1_door2', 'pullout2', 'drawer1_pullout2', 'drawer3', 'drawer4'] as const;
export type CompositionId = (typeof COMPOSITION_IDS)[number];

export type CompositionRowKind = 'door' | 'drawer' | 'pullout';
export interface CompositionRow { readonly kind: CompositionRowKind; readonly leaves: 1 | 2 }

/** Rangées de chaque composition, de haut en bas : SEULE source (catalogue, règles, symboles 2D, pièces 3D). */
export const COMPOSITION_ROWS: Readonly<Record<CompositionId, readonly CompositionRow[]>> = (() => {
  const D: CompositionRow = { kind: 'drawer', leaves: 1 };
  const P: CompositionRow = { kind: 'pullout', leaves: 1 };
  const door = (leaves: 1 | 2): CompositionRow => ({ kind: 'door', leaves });
  const t: Record<CompositionId, readonly CompositionRow[]> = {
    door1: [door(1)], door2: [door(2)], drawer1_door1: [D, door(1)], drawer1_door2: [D, door(2)],
    pullout2: [P, P], drawer1_pullout2: [D, P, P], drawer3: [D, D, D], drawer4: [D, D, D, D],
  };
  for (const k of COMPOSITION_IDS) Object.freeze(t[k]);
  return Object.freeze(t);
})();

export interface FrontComposition {
  readonly id: CompositionId;
  /** Choix de l'utilisateur sur une liste générique ; la validation finale reste au concepteur (catalogue réel). */
  readonly source: 'user_generic';
}

/** Système de prise des façades (constructif : une gorge peut changer les hauteurs, BR-DIM-USAGE, R12 en attente). */
export const HANDLE_SYSTEMS = ['bar', 'knob', 'profile', 'push', 'gorge'] as const;
export type HandleSystem = (typeof HANDLE_SYSTEMS)[number];

export interface FrontSystem {
  readonly handle: HandleSystem;
  readonly source: 'user_generic';
}

export interface CatalogRef {
  readonly catalogId: string;
  readonly catalogVersion: string;
  readonly variantId: string;
}

/**
 * Module placé. Repère local : origine au coin ARRIÈRE GAUCHE, x le long de la largeur, y vers la FAÇADE.
 * Repère pièce : celui du relevé (mm, vue de dessus), z vers le haut depuis le sol fini.
 * Le même objet alimente la vue 2D, la vue 3D et le dossier (une seule source géométrique, PRD DATA-03).
 */
export interface PlacedModule {
  readonly id: string;
  readonly label: string;
  /** null = objet sans référence (ex. appareil existant conservé). Une référence absente du catalogue n'est jamais inventée. */
  readonly catalogRef: CatalogRef | null;
  readonly family: ModuleFamily;
  /** Étiquettes fonctionnelles du catalogue (évier, lave-vaisselle…) ; jamais une référence fabricant. */
  readonly tags: readonly string[];
  readonly widthMm: number;
  readonly depthMm: number;
  readonly heightMm: number;
  readonly elevationMm: number;
  readonly xMm: number;
  readonly yMm: number;
  /** Rotation autour de z (degrés, sens trigonométrique, centièmes). */
  readonly rotationDeg: number;
  readonly front: FrontSpec;
  readonly hasWorktop: boolean;
  readonly state: 'existing' | 'projected';
  readonly mobility: Mobility;
  readonly provenance: Provenance;
}

export interface Layout {
  readonly modules: readonly PlacedModule[];
  /** Débord du plan de travail au-delà des façades. Inconnu → passages non certifiés (M03-03). */
  readonly worktopOverhangMm: Measured<number>;
  /** Signatures des propositions refusées : jamais reproposées automatiquement (M02-03, M03-06). */
  readonly refusedProposals: readonly string[];
  /** Système de prise choisi (D-R11-54) ; absent = non renseigné, convention d'affichage barre (H-43). */
  readonly frontSystem?: FrontSystem;
}

/**
 * Présentation ESTHÉTIQUE (P3b2b, D-R11-54) : intentions d'aspect, de finition, de veinage et de lumière, par surface
 * et par portée (tout, groupe de meubles, meuble). Jamais une matière réelle, un produit, une épaisseur ni une marque :
 * hors scène, hors `geometryHash`, hors nomenclature, hors règles. Absente = rendu neutre (P3b1). Extension additive du
 * schéma 3 (D-R11-55) : un projet sans présentation reste identique octet pour octet.
 */
export const PRESENTATION_SURFACES = ['fronts', 'carcass', 'worktop', 'splashback', 'plinth', 'handles', 'floor', 'walls'] as const;
export type PresentationSurface = (typeof PRESENTATION_SURFACES)[number];
/** Surfaces de la pièce : portée « all » seulement. */
export const ROOM_SURFACES: readonly PresentationSurface[] = ['floor', 'walls'];
export const PRESENTATION_GROUPS = ['base', 'wall', 'tall', 'island'] as const;
export type PresentationGroup = (typeof PRESENTATION_GROUPS)[number];
export const SURFACE_FINISHES = ['matt', 'satin', 'gloss'] as const;
export type SurfaceFinish = (typeof SURFACE_FINISHES)[number];
export const GRAIN_DIRECTIONS = ['vertical', 'horizontal'] as const;
export type GrainDirection = (typeof GRAIN_DIRECTIONS)[number];
export const LIGHT_MOODS = ['day', 'golden', 'evening'] as const;
export type LightMood = (typeof LIGHT_MOODS)[number];
export const MAX_SCHEMES = 3;
export type AssignmentScope = 'all' | `group:${PresentationGroup}` | `module:${string}`;

export interface AppearanceChoice {
  /** Identifiant d'aspect générique de la bibliothèque (`@kitchenos/materials`), jamais une référence. */
  readonly appearance: string;
  readonly finish?: SurfaceFinish;
  readonly grain?: GrainDirection;
}
export interface PresentationAssignment {
  readonly surface: PresentationSurface;
  readonly scope: AssignmentScope;
  readonly choice: AppearanceChoice;
}
/** Variante d'aspect (PRD-PAR-E) : 1 à 3 par projet, une active. */
export interface PresentationScheme {
  readonly name: string;
  readonly assign: readonly PresentationAssignment[];
}
export interface Presentation {
  readonly version: 1;
  readonly light: LightMood;
  readonly active: number;
  readonly schemes: readonly PresentationScheme[];
}

export interface ProjectContentV1 {
  readonly schemaVersion: 1;
  readonly name: string;
  readonly room: Room;
  readonly budget: BudgetDeclaration;
}

export interface ProjectContentV2 {
  readonly schemaVersion: 2;
  readonly name: string;
  readonly room: Room;
  readonly budget: BudgetDeclaration;
  readonly discovery: Discovery;
  readonly sources: Sources;
}

export interface ProjectContent {
  readonly schemaVersion: typeof SCHEMA_VERSION;
  readonly name: string;
  readonly room: Room;
  readonly budget: BudgetDeclaration;
  readonly discovery: Discovery;
  readonly sources: Sources;
  readonly layout: Layout;
  /** Présentation esthétique (D-R11-54) ; absente = rendu neutre. */
  readonly presentation?: Presentation;
}

export interface Project {
  readonly id: string;
  readonly tenantId: string;
  readonly origin: ProjectOrigin;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
  /** Révision courante (≥ 1). Les révisions sont immuables. */
  readonly revision: number;
  readonly content: ProjectContent;
}

export interface Revision {
  readonly projectId: string;
  readonly revision: number;
  readonly createdAt: IsoDateTime;
  readonly content: ProjectContent;
  readonly contentChecksum: string;
}
