/**
 * Migrations SQL versionnées (PRD V3 §4 : PostgreSQL, migrations versionnées).
 * Ordre strict ; une migration appliquée ne doit jamais être modifiée (empreinte vérifiée au démarrage).
 * SQL standard PostgreSQL : rejouable tel quel sur un serveur PostgreSQL géré (décision de déploiement = Julien).
 */
export interface Migration {
  readonly id: string;
  readonly sql: string;
}

export const MIGRATIONS: readonly Migration[] = Object.freeze([
  {
    id: '001_core',
    sql: `
create table tenants (
  id text primary key,
  kind text not null check (kind in ('personal','partner','platform')),
  created_at timestamptz not null
);
create table projects (
  id text primary key,
  tenant_id text not null references tenants(id) on delete cascade,
  origin text not null check (origin in ('kitchenos_acquisition','partner_link','unknown')),
  origin_ref text,
  status text not null default 'draft' check (status in ('draft','ready_to_share','shared')),
  revision integer not null check (revision >= 1),
  created_at timestamptz not null,
  updated_at timestamptz not null
);
create index projects_tenant on projects(tenant_id);
create table revisions (
  project_id text not null references projects(id) on delete cascade,
  revision integer not null check (revision >= 1),
  schema_version integer not null,
  content jsonb not null,
  content_checksum text not null,
  created_at timestamptz not null,
  primary key (project_id, revision)
);
create function kitchenos_forbid_update() returns trigger language plpgsql as $$
begin
  raise exception 'immutable_row: %', TG_TABLE_NAME;
end $$;
create trigger revisions_immutable before update on revisions for each row execute function kitchenos_forbid_update();
create table credentials (
  id text primary key,
  tenant_id text not null references tenants(id) on delete cascade,
  project_id text not null references projects(id) on delete cascade,
  role text not null check (role in ('owner')),
  token_hash text not null unique,
  created_at timestamptz not null,
  revoked_at timestamptz
);
create table idempotency_keys (
  scope text not null,
  key text not null,
  fingerprint text not null,
  status integer not null,
  response jsonb not null,
  created_at timestamptz not null,
  primary key (scope, key)
);
`,
  },
  {
    id: '002_sources_passports_sharing',
    sql: `
create table files (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  tenant_id text not null references tenants(id) on delete cascade,
  kind text not null check (kind in ('photo','plan_pdf','sketch','other_document')),
  mime text not null check (mime in ('image/jpeg','image/png','image/webp','application/pdf')),
  size_bytes integer not null check (size_bytes > 0),
  sha256 text not null,
  metadata_stripped boolean not null,
  bytes bytea not null,
  created_at timestamptz not null
);
create index files_project on files(project_id);
create table passports (
  id text primary key,
  project_id text not null,
  tenant_id text not null references tenants(id) on delete cascade,
  revision integer not null,
  status text not null check (status in ('queued','ready','failed')),
  revision_checksum text not null,
  snapshot jsonb,
  export_json jsonb,
  pdf bytea,
  csv text,
  error text,
  created_at timestamptz not null,
  ready_at timestamptz,
  foreign key (project_id, revision) references revisions(project_id, revision) on delete cascade
);
create index passports_project on passports(project_id);
create table share_grants (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  tenant_id text not null references tenants(id) on delete cascade,
  passport_id text not null references passports(id) on delete cascade,
  recipient_email text not null,
  token_hash text not null unique,
  status text not null check (status in ('active','revoked','expired')),
  consent_statement text not null,
  consent_version text not null,
  consent_at timestamptz not null,
  created_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create unique index share_grants_one_active on share_grants(project_id) where status = 'active';
create table share_access_log (
  id bigserial primary key,
  grant_id text not null references share_grants(id) on delete cascade,
  at timestamptz not null,
  action text not null check (action in ('view','download_pdf','download_json','download_csv','download_file')),
  outcome text not null check (outcome in ('ok','revoked','expired'))
);
create table jobs (
  id text primary key,
  kind text not null check (kind in ('render_passport','send_mail')),
  project_id text references projects(id) on delete cascade,
  ref_id text not null,
  status text not null check (status in ('queued','running','done','failed')),
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null,
  updated_at timestamptz not null
);
create index jobs_queued on jobs(status, created_at);
create table outbox (
  id text primary key,
  project_id text references projects(id) on delete cascade,
  grant_id text references share_grants(id) on delete set null,
  to_address text not null,
  subject text not null,
  body_text text not null,
  adapter text not null check (adapter = 'sandbox_outbox'),
  delivery text not null check (delivery = 'not_sent_sandbox'),
  created_at timestamptz not null
);
`,
  },
]);
