-- 작업자 기능을 없앴으므로 workers 표를 지운다. 저장 기록의 worker_id 칸은 남지만 더 가리키는 표가 없다.
-- 찾기 함수는 workers를 참조하지 않게 다시 만든다 (돌려주는 칸에서 worker_name을 뺌).
drop function if exists public.search_retirement_settlements(text);

create function public.search_retirement_settlements(p_name text)
returns table (
  id uuid, created_at timestamptz, employee_name text, settlement_year smallint, hire_date date, loss_date date,
  total_pay bigint, months_worked smallint
)
language plpgsql stable security definer set search_path = ''
as $$
declare v_q text := replace(btrim(coalesce(p_name, '')), ' ', '');
begin
  if v_q = '' then
    return;
  end if;
  -- 띄어쓰기는 무시하고 이름 일부로 찾는다 (%, _ 는 글자 그대로)
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  return query
    select r.id, r.created_at, r.employee_name, r.settlement_year, r.hire_date, r.loss_date,
      r.total_pay, r.months_worked
    from public.retirement_settlements r
    where replace(r.employee_name, ' ', '') like '%' || v_q || '%'
    order by r.created_at desc
    limit 50;
end;
$$;

revoke execute on function public.search_retirement_settlements(text) from public;
grant execute on function public.search_retirement_settlements(text) to anon, authenticated;

drop table public.workers cascade;
