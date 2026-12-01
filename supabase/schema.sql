-- PromoValid — Schema PostgreSQL (Supabase)
-- Execute este script no SQL Editor do Supabase antes do primeiro uso.

create extension if not exists "pgcrypto";

-- 1. Cadastro de Produtos (referência do ERP)
create table if not exists public.produtos (
  cod_produto text primary key,
  descricao text not null,
  categoria text not null,
  preco_atual numeric(10, 2) not null,
  custo numeric(10, 2) not null
);

-- 2. Cadastro de Filiais (referência do ERP)
create table if not exists public.filiais (
  cod_filial text primary key,
  nome text not null,
  cidade text not null,
  uf text not null,
  situacao text not null check (situacao in ('ativa', 'inativa'))
);

-- 3. Lotes de Importação (histórico de planilhas enviadas)
create table if not exists public.lotes (
  id uuid primary key default gen_random_uuid(),
  nome_arquivo text not null,
  data_referencia date not null,
  total_recebidas integer not null default 0,
  total_cadastradas integer not null default 0,
  total_revisao integer not null default 0,
  total_rejeitadas integer not null default 0,
  resumo_ia text,
  criado_em timestamptz not null default now()
);

-- 4. Promoções Cadastradas (representa o ERP destino)
create table if not exists public.promocoes_cadastradas (
  id uuid primary key default gen_random_uuid(),
  lote_id uuid not null references public.lotes(id) on delete cascade,
  id_linha text not null,
  cod_produto text not null references public.produtos(cod_produto),
  descricao_produto text not null,
  categoria text not null,
  cod_filial text not null references public.filiais(cod_filial),
  nome_filial text not null,
  preco_atual numeric(10, 2) not null,
  custo numeric(10, 2) not null,
  preco_promocional numeric(10, 2) not null,
  desconto_pct numeric(6, 2) not null,
  margem_pct numeric(6, 2) not null,
  data_inicio date not null,
  data_fim date not null,
  duracao_dias integer not null,
  solicitante text not null,
  foi_normalizada boolean not null default false,
  normalizacoes jsonb not null default '[]'::jsonb,
  origem_aprovacao text not null check (origem_aprovacao in ('automatica', 'revisao_humana')),
  motivo_aprovacao text not null,
  criado_em timestamptz not null default now()
);

create index if not exists idx_promos_cad_lote on public.promocoes_cadastradas(lote_id);
create index if not exists idx_promos_cad_filial on public.promocoes_cadastradas(cod_filial);
create index if not exists idx_promos_cad_produto on public.promocoes_cadastradas(cod_produto);
create index if not exists idx_promos_cad_periodo on public.promocoes_cadastradas(data_inicio, data_fim);

-- 5. Promoções em Exceção (Revisão Humana e Rejeitadas)
create table if not exists public.promocoes_excecoes (
  id uuid primary key default gen_random_uuid(),
  lote_id uuid not null references public.lotes(id) on delete cascade,
  id_linha text not null,
  status text not null check (status in ('REVISAO_HUMANA', 'REJEITADA')),
  cod_produto text,
  cod_produto_sugerido text,
  descricao_produto text not null,
  categoria text,
  cod_filial text,
  nome_filial text,
  preco_atual numeric(10, 2),
  custo numeric(10, 2),
  preco_promocional numeric(10, 2),
  preco_raw text not null default '',
  data_inicio date,
  data_fim date,
  data_inicio_raw text not null default '',
  data_fim_raw text not null default '',
  duracao_dias integer,
  solicitante text not null,
  motivo_principal text not null,
  motivo_codigo text not null,
  todos_motivos jsonb not null default '[]'::jsonb,
  explicacao_ia text not null,
  normalizacoes jsonb not null default '[]'::jsonb,
  criado_em timestamptz not null default now()
);

create index if not exists idx_promos_exc_lote on public.promocoes_excecoes(lote_id);
create index if not exists idx_promos_exc_status on public.promocoes_excecoes(status);
create index if not exists idx_promos_exc_filial on public.promocoes_excecoes(cod_filial);
create index if not exists idx_promos_exc_produto on public.promocoes_excecoes(cod_produto);
