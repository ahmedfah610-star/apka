-- bobas-shopping — Doradca AI: zapis rozmów do monitorowania (panel → Doradca AI).
-- Uruchom raz w Supabase → SQL Editor. Bez tej tabeli doradca działa, tylko nie zapisuje rozmów.
-- Dane: anonimowe (bez logowania; e-maile, telefony, numery kont maskowane przed zapisem),
-- kasowane automatycznie po 30 dniach (codzienny cron /api/cron/opinie).

create table if not exists asystent_rozmowy (
  id uuid primary key,
  utworzono timestamptz not null default now(),
  zaktualizowano timestamptz not null default now(),
  urzadzenie text,
  strona text,
  grupa text,
  wiadomosci jsonb not null default '[]'::jsonb,
  znaczniki text[] not null default '{}',
  bez_wynikow text[] not null default '{}',
  ocena smallint,
  tokeny_we integer not null default 0,
  tokeny_wy integer not null default 0,
  koszt_usd numeric(10, 6) not null default 0,
  sprawdzone boolean not null default false
);

create index if not exists asystent_rozmowy_utworzono on asystent_rozmowy (utworzono desc);

-- Dostęp tylko z serwera sklepu (klucz serwisowy). Brak polityk = nikt z przeglądarki nie czyta ani nie pisze.
alter table asystent_rozmowy enable row level security;
