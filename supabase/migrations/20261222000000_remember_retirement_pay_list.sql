-- 퇴직정산 보수총액 '기억하기': 회사명·이름·보수총액을 목록으로 보고, X로 하나씩 지운다.
-- 3일마다 모두 지우던 예약 작업은 없앤다.

select cron.unschedule('reset-retirement-settlements');
drop function if exists public.reset_retirement_settlements();

alter table public.retirement_settlements
  add column company_name text check (company_name is null or char_length(company_name) <= 100);
comment on column public.retirement_settlements.company_name is '회사명(명세서에서 읽은 값)';

-- 이름으로 찾던 함수 대신, 기억한 보수총액을 최근 것부터 모두 돌려준다 (찾기는 화면에서 거른다)
drop function if exists public.search_retirement_settlements(text);

create function public.list_retirement_settlements()
returns table (
  id uuid, created_at timestamptz, company_name text, employee_name text, settlement_year smallint,
  hire_date date, loss_date date, total_pay bigint, months_worked smallint
)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.created_at, r.company_name, r.employee_name, r.settlement_year,
    r.hire_date, r.loss_date, r.total_pay, r.months_worked
  from public.retirement_settlements r
  order by r.created_at desc
  limit 500;
$$;

-- 목록의 X: 한 건만 지운다
create function public.delete_retirement_settlement(p_id uuid)
returns void
language sql volatile security definer set search_path = ''
as $$
  delete from public.retirement_settlements where id = p_id;
$$;

revoke execute on function public.list_retirement_settlements() from public;
revoke execute on function public.delete_retirement_settlement(uuid) from public;
grant execute on function public.list_retirement_settlements() to anon, authenticated;
grant execute on function public.delete_retirement_settlement(uuid) to anon, authenticated;
