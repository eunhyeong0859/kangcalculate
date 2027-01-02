-- 첫 화면 비밀번호를 없애면서, 정산 표의 저장·목록·한 건 지우기를 2026-12-22 상태(비밀번호 없이)로 되돌린다.
-- 회원사·근로자·급여내역 표는 계속 열쇠가 있어야 볼 수 있다.
alter policy "anon can insert year-end settlements" on public.year_end_settlements with check (true);
alter policy "anon can insert retirement settlements" on public.retirement_settlements with check (true);
create or replace function public.list_retirement_settlements()
returns table (
  id uuid, created_at timestamptz, company_name text, employee_name text, settlement_year smallint,
  hire_date date, loss_date date, total_pay bigint, months_worked smallint
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.created_at, r.company_name, r.employee_name, r.settlement_year,
    r.hire_date, r.loss_date, r.total_pay, r.months_worked
  from public.retirement_settlements r
  order by r.created_at desc
  limit 500;
$$;
create or replace function public.delete_retirement_settlement(p_id uuid) returns void
language sql volatile security definer set search_path = '' as $$
  delete from public.retirement_settlements where id = p_id;
$$;
