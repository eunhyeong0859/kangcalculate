-- 퇴직정산 보수총액: 보험료 합산기에서 퇴직정산을 마치면 명세서의 이름과 함께 저장하고, 이름으로 찾아본다
create table public.retirement_settlements (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  worker_id uuid references public.workers (id) on delete set null,
  employee_name text not null check (char_length(btrim(employee_name)) between 1 and 50),
  settlement_year smallint not null,
  hire_date date,
  loss_date date,
  total_pay bigint not null,
  months_worked smallint check (months_worked between 0 and 12),
  paid_health_premium bigint,
  paid_care_premium bigint,
  health_settlement bigint not null,
  care_settlement bigint not null,
  files jsonb not null default '[]'::jsonb
);
comment on table public.retirement_settlements is '퇴직정산 보수총액';
comment on column public.retirement_settlements.id is '고유id';
comment on column public.retirement_settlements.created_at is '저장 시각';
comment on column public.retirement_settlements.worker_id is '저장한 작업자';
comment on column public.retirement_settlements.employee_name is '이름(명세서에서 읽은 값)';
comment on column public.retirement_settlements.settlement_year is '정산년도';
comment on column public.retirement_settlements.hire_date is '입사일';
comment on column public.retirement_settlements.loss_date is '상실일';
comment on column public.retirement_settlements.total_pay is '정산년도 보수총액';
comment on column public.retirement_settlements.months_worked is '정산년도 근무월수';
comment on column public.retirement_settlements.paid_health_premium is '납부한 보험료(건강)';
comment on column public.retirement_settlements.paid_care_premium is '납부한 보험료(요양)';
comment on column public.retirement_settlements.health_settlement is '건강보험 정산액(+추가 납부, -환급)';
comment on column public.retirement_settlements.care_settlement is '장기요양 정산액(+추가 납부, -환급)';
comment on column public.retirement_settlements.files is '올린 PDF 파일 이름';
create index retirement_settlements_worker_id_idx on public.retirement_settlements (worker_id);
create index retirement_settlements_name_idx on public.retirement_settlements (employee_name);

-- 로그인 기능이 없으므로 공개 키(anon)는 저장(insert)만 직접 할 수 있다.
-- 읽기는 아래 함수로만: 지금 작업자 이름을 잡고 있는 탭에서 이름으로 찾을 때만 돌려준다.
alter table public.retirement_settlements enable row level security;
create policy "anon can insert retirement settlements"
  on public.retirement_settlements for insert to anon, authenticated
  with check (true);

create function public.search_retirement_settlements(p_session uuid, p_name text)
returns table (
  id uuid, created_at timestamptz, employee_name text, settlement_year smallint, hire_date date, loss_date date,
  total_pay bigint, months_worked smallint, worker_name text
)
language plpgsql stable security definer set search_path = ''
as $$
declare v_q text := replace(btrim(coalesce(p_name, '')), ' ', '');
begin
  if not exists (
    select 1 from public.workers w where w.session_id = p_session and w.seen_at > now() - interval '90 seconds'
  ) then
    raise exception '왼쪽에서 작업자 이름을 골라야 찾을 수 있습니다.' using errcode = 'P0001';
  end if;
  if v_q = '' then
    return;
  end if;
  -- 띄어쓰기는 무시하고 이름 일부로 찾는다 (%, _ 는 글자 그대로)
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  return query
    select r.id, r.created_at, r.employee_name, r.settlement_year, r.hire_date, r.loss_date,
      r.total_pay, r.months_worked, w.name
    from public.retirement_settlements r
    left join public.workers w on w.id = r.worker_id
    where replace(r.employee_name, ' ', '') like '%' || v_q || '%'
    order by r.created_at desc
    limit 50;
end;
$$;

revoke execute on function public.search_retirement_settlements(uuid, text) from public;
grant execute on function public.search_retirement_settlements(uuid, text) to anon, authenticated;
