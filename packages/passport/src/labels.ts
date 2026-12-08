/** Libellés français de la découverte et des sources (partagés par le PDF, le CSV et l'interface). */
import type {
  ApplianceAction,
  BudgetScopeItem,
  BackKitchen,
  FileSourceKind,
  Horizon,
  PreferencePriority,
  PreferenceType,
  ProjectKind,
  StorageNeed,
  UnknownReason,
  Usage,
} from '@kitchenos/domain';

export const PROJECT_KIND_FR: Readonly<Record<ProjectKind, string>> = { new_build: 'Neuf', renovation: 'Rénovation' };
export const HORIZON_FR: Readonly<Record<Horizon, string>> = {
  lt_3_months: 'Moins de 3 mois',
  '3_6_months': '3 à 6 mois',
  '6_12_months': '6 à 12 mois',
  gt_12_months: 'Plus de 12 mois',
};
export const USAGE_FR: Readonly<Record<Usage, string>> = {
  daily_cooking: 'Cuisine quotidienne',
  quick_meals: 'Repas rapides',
  batch_cooking: 'Cuisine en grande quantité',
  baking: 'Pâtisserie',
  hosting: 'Recevoir',
  kids_participate: 'Les enfants participent',
  work_at_table: 'Travail ou devoirs à table',
};
export const STORAGE_FR: Readonly<Record<StorageNeed, string>> = {
  more_than_now: 'Plus qu’aujourd’hui',
  same_as_now: 'Autant qu’aujourd’hui',
  less_than_now: 'Moins qu’aujourd’hui',
};
export const BACK_KITCHEN_FR: Readonly<Record<BackKitchen, string>> = {
  wanted: 'Souhaitée',
  not_wanted: 'Non souhaitée',
  existing_kept: 'Existante, conservée',
};
export const PRIORITY_FR: Readonly<Record<PreferencePriority, string>> = {
  must_have: 'Indispensable',
  nice_to_have: 'Souhaité',
  optional: 'Optionnel',
  unknown: 'Non tranché',
};
export const PREF_TYPE_FR: Readonly<Record<PreferenceType, string>> = {
  wish: 'Souhait',
  appliance: 'Appareil',
  constraint: 'Contrainte',
  style: 'Style',
};
export const APPLIANCE_ACTION_FR: Readonly<Record<ApplianceAction, string>> = { keep: 'Conservé', replace: 'Remplacé', add: 'Ajouté' };
export const FILE_KIND_FR: Readonly<Record<FileSourceKind, string>> = {
  photo: 'Photo',
  plan_pdf: 'Plan PDF',
  sketch: 'Croquis',
  other_document: 'Autre document',
};
export const UNKNOWN_FR: Readonly<Record<UnknownReason, string>> = {
  not_measured: 'non mesuré',
  client_does_not_know: 'le client ne sait pas',
  not_yet_asked: 'pas encore renseigné',
  contested: 'contesté',
};

export const DISCOVERY_QUESTIONS_FR = Object.freeze({
  motivation: 'Motivation du projet',
  household: 'Foyer',
  usages: 'Usages de la cuisine',
  projectKind: 'Neuf ou rénovation',
  horizon: 'Horizon envisagé',
  storage: 'Besoin de rangement',
  backKitchen: 'Arrière-cuisine',
});

export const BUDGET_SCOPE_FR: Readonly<Record<BudgetScopeItem, string>> = {
  furniture: 'meubles',
  appliances: 'électroménager',
  sink_tap: 'évier et robinetterie',
  worktop: 'plan de travail',
  installation: 'pose',
  delivery: 'livraison',
  other_works: 'autres travaux',
};
