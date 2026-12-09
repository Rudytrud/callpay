-- CallPay reward engine schema. All SOL amounts are lamports (bigint).

create table callout (
  id            text primary key,
  wallet        text not null,
  username      text,
  views         bigint not null check (views >= 0),
  url           text,
  created_at    timestamptz,
  first_seen_at timestamptz not null,   -- eligibility is measured from here
  last_seen_at  timestamptz not null,
  source        text not null check (source in ('live', 'dev'))
);
create index callout_wallet_idx on callout (wallet);

create table round (
  id                            integer primary key,
  starts_at                     timestamptz not null,
  ends_at                       timestamptz not null,
  phase                         text not null default 'OPEN'
    check (phase in ('OPEN','CLOSED','CLAIMING','CLAIMED','ALLOCATED','RECONCILED','SKIPPED','DRY_RUN')),
  note                          text,
  claim_signature               text,
  claim_last_valid_block_height bigint,
  claim_attempts                integer not null default 0,
  claimed_lamports              bigint,
  pool_lamports                 bigint,
  ops_lamports                  bigint,
  carry_in_lamports             bigint,
  carry_out_lamports            bigint,
  total_eligible_views          bigint,
  source                        text
);
create index round_phase_idx on round (phase);

-- The eligibility decision for one wallet in one round, with the reasons.
create table round_entry (
  round_id       integer not null references round (id),
  wallet         text not null,
  username       text,
  views          bigint not null,
  callout_ids    jsonb not null default '[]',
  eligible       boolean not null,
  reasons        jsonb not null default '[]',
  balance_at_end numeric(40, 0) not null,
  primary key (round_id, wallet)
);
create index round_entry_wallet_idx on round_entry (wallet);

create table payment (
  id                      bigserial primary key,
  round_id                integer not null references round (id),
  wallet                  text not null,
  kind                    text not null default 'CALLER' check (kind in ('CALLER', 'OPS')),
  views                   bigint not null,
  lamports                bigint not null check (lamports > 0),
  status                  text not null default 'PENDING' check (status in ('PENDING','SUBMITTED','CONFIRMED','FAILED')),
  signature               text,
  last_valid_block_height bigint,
  attempts                integer not null default 0,
  confirmed_at            timestamptz,
  created_at              timestamptz not null default now(),
  -- The database itself refuses a second payment to the same wallet for the same round.
  unique (round_id, wallet, kind)
);
create index payment_status_idx on payment (status);
create index payment_wallet_idx on payment (wallet);
create index payment_signature_idx on payment (signature);

-- Single row.
create table engine_state (
  id             integer primary key default 1 check (id = 1),
  carry_lamports bigint not null default 0 check (carry_lamports >= 0),
  paused_reason  text,
  last_tick_at   timestamptz,
  claimable_lamports bigint,
  data_source    text
);
insert into engine_state (id) values (1);

create table engine_lock (
  key        text primary key,
  owner      text not null,
  expires_at timestamptz not null
);

create table flag (
  id         bigserial primary key,
  round_id   integer not null,
  wallet     text,
  kind       text not null,
  detail     text not null,
  created_at timestamptz not null default now()
);
create index flag_round_idx on flag (round_id);
