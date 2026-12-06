-- 연말정산 보험료: 보험료 합산기에서 연말정산을 마치고 퇴직정산으로 넘어갈 때 저장한다
create table public.year_end_settlements (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  employee_name text,
  settlement_year smallint not null,
  hire_date date,
  total_pay bigint,
  months_worked smallint check (months_worked between 0 and 12),
  paid_health_premium bigint,
  paid_care_premium bigint,
  health_settlement bigint not null,
  care_settlement bigint not null,
  monthly jsonb not null default '[]'::jsonb,
  files jsonb not null default '[]'::jsonb
);
comment on table public.year_end_settlements is '연말정산 보험료';
comment on column public.year_end_settlements.id is '고유id';
comment on column public.year_end_settlements.created_at is '저장 시각';
comment on column public.year_end_settlements.employee_name is '이름(명세서에서 읽은 값)';
comment on column public.year_end_settlements.settlement_year is '정산년도';
comment on column public.year_end_settlements.hire_date is '입사일';
comment on column public.year_end_settlements.total_pay is '정산년도 보수총액';
comment on column public.year_end_settlements.months_worked is '정산년도 근무월수';
comment on column public.year_end_settlements.paid_health_premium is '납부한 보험료(건강)';
comment on column public.year_end_settlements.paid_care_premium is '납부한 보험료(요양)';
comment on column public.year_end_settlements.health_settlement is '건강보험 정산액(+추가 납부, -환급)';
comment on column public.year_end_settlements.care_settlement is '장기요양 정산액(+추가 납부, -환급)';
comment on column public.year_end_settlements.monthly is '엑셀 월별 표 1~12월 값';
comment on column public.year_end_settlements.files is '올린 PDF 파일 이름';

-- 로그인 기능이 없으므로 공개 키(anon)는 저장(insert)만 할 수 있고 읽기·수정·삭제는 막는다
alter table public.year_end_settlements enable row level security;
create policy "anon can insert year-end settlements"
  on public.year_end_settlements for insert to anon, authenticated
  with check (true);
