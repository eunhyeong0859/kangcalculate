-- 회원사
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  title text not null
);
comment on table public.companies is '회원사';
comment on column public.companies.id is '고유id';
comment on column public.companies.title is '회원사명';

-- 구성원(연말정산)
create table public.members_year_end (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  settlement_year smallint not null,
  hire_date date,
  total_pay bigint,
  months_worked smallint check (months_worked between 0 and 12),
  paid_health_premium bigint,
  paid_care_premium bigint
);
create index members_year_end_company_id_idx on public.members_year_end (company_id);
comment on table public.members_year_end is '구성원(연말정산)';
comment on column public.members_year_end.id is '고유id';
comment on column public.members_year_end.company_id is '회원사';
comment on column public.members_year_end.name is '이름';
comment on column public.members_year_end.settlement_year is '정산년도';
comment on column public.members_year_end.hire_date is '입사일';
comment on column public.members_year_end.total_pay is '정산년도 보수총액';
comment on column public.members_year_end.months_worked is '정산년도 근무월수';
comment on column public.members_year_end.paid_health_premium is '납부한 보험료(건강)';
comment on column public.members_year_end.paid_care_premium is '납부한 보험료(요양)';

-- 구성원(퇴직정산)
create table public.members_retirement (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  settlement_year smallint not null,
  hire_date date,
  loss_date date,
  total_pay bigint,
  months_worked smallint check (months_worked between 0 and 12),
  paid_health_premium bigint,
  paid_care_premium bigint
);
create index members_retirement_company_id_idx on public.members_retirement (company_id);
comment on table public.members_retirement is '구성원(퇴직정산)';
comment on column public.members_retirement.id is '고유id';
comment on column public.members_retirement.company_id is '회원사';
comment on column public.members_retirement.name is '이름';
comment on column public.members_retirement.settlement_year is '정산년도';
comment on column public.members_retirement.hire_date is '입사일';
comment on column public.members_retirement.loss_date is '상실일(마지막 근무일의 다음날)';
comment on column public.members_retirement.total_pay is '정산년도 보수총액';
comment on column public.members_retirement.months_worked is '정산년도 근무월수';
comment on column public.members_retirement.paid_health_premium is '납부한 보험료(건강)';
comment on column public.members_retirement.paid_care_premium is '납부한 보험료(요양)';

-- 행 수준 보안: 정책을 만들기 전까지 공개 키(anon)로는 접근 불가
alter table public.companies enable row level security;
alter table public.members_year_end enable row level security;
alter table public.members_retirement enable row level security;
