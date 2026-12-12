-- 작업자 기능을 없앤 뒤: 이름을 고르지 않아도 퇴직정산 보수총액을 찾을 수 있게 하는 함수.
-- 예전 함수(작업자 등록·잡기·풀기·지우기, 탭 확인이 있는 찾기)와 workers 표는 아직 남아 있다 (앱은 더 쓰지 않음).

create function public.search_retirement_settlements(p_name text)
returns table (
  id uuid, created_at timestamptz, employee_name text, settlement_year smallint, hire_date date, loss_date date,
  total_pay bigint, months_worked smallint, worker_name text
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
      r.total_pay, r.months_worked, w.name
    from public.retirement_settlements r
    left join public.workers w on w.id = r.worker_id
    where replace(r.employee_name, ' ', '') like '%' || v_q || '%'
    order by r.created_at desc
    limit 50;
end;
$$;

revoke execute on function public.search_retirement_settlements(text) from public;
grant execute on function public.search_retirement_settlements(text) to anon, authenticated;
