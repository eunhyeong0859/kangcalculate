-- 작업자 표를 지웠으므로 저장 기록의 worker_id 칸도 지운다.
alter table public.year_end_settlements drop column if exists worker_id;
alter table public.retirement_settlements drop column if exists worker_id;

-- 퇴직정산 보수총액은 3일마다 모두 지운다: 매일 한국 시각 자정(UTC 15시)에 돌고,
-- 2026-12-12부터 3일째 되는 날(12-15, 12-18, …)에만 지운다. 앱(RetireSearch)의 '다음 초기화' 안내도 같은 기준.
create extension if not exists pg_cron;

create function public.reset_retirement_settlements()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if ((now() at time zone 'Asia/Seoul')::date - date '2026-12-12') % 3 = 0 then
    delete from public.retirement_settlements where true;
  end if;
end;
$$;
comment on function public.reset_retirement_settlements() is '퇴직정산 보수총액을 3일마다(2026-12-12 기준, 한국 시각 자정) 모두 지운다';

-- 예약 작업만 부르고, 공개 키로는 부를 수 없게
revoke execute on function public.reset_retirement_settlements() from public, anon, authenticated;

select cron.schedule('reset-retirement-settlements', '0 15 * * *', 'select public.reset_retirement_settlements()');
