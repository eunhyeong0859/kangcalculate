-- 로그인(이메일 계정)을 없애고, 처음 들어올 때 비밀번호 하나만 확인한다.
-- 비밀번호가 맞으면 임시 열쇠를 주고, 화면은 요청마다 x-app-key 헤더로 보낸다. 열쇠가 없으면 공개 키(anon)만으로는 아무것도 못 한다.
-- 비밀번호 값은 저장소가 공개이므로 여기 적지 않는다 (organizations.pin_hash 에 해시로만 있다).

alter table public.organizations rename column rrn_pin_hash to pin_hash;
comment on column public.organizations.pin_hash is '들어올 때와 주민번호 전체를 볼 때 쓰는 비밀번호(해시)';

create table public.app_sessions (
  key_hash text primary key,
  org_id uuid not null references public.organizations (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '12 hours'
);
create index app_sessions_org_id_idx on public.app_sessions (org_id);
comment on table public.app_sessions is '비밀번호를 맞힌 브라우저의 임시 열쇠(해시). 12시간 쓰지 않으면 끝난다';

create table public.pin_failures (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now()
);
comment on table public.pin_failures is '틀린 비밀번호 기록(마구 넣어 보는 것을 막는 용도, 1시간만 보관)';

alter table public.app_sessions enable row level security;
alter table public.pin_failures enable row level security;
revoke all on public.app_sessions, public.pin_failures from anon, authenticated;

create function private.app_key_hash() returns text
language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(nullif(current_setting('request.headers', true), '')::json ->> 'x-app-key', 'UTF8')), 'hex');
$$;
create or replace function private.my_org() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.org_id from public.app_sessions s where s.key_hash = private.app_key_hash() and s.expires_at > now();
$$;
create or replace function private.pin_ok(p_org uuid, p_pin text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organizations o
    where o.id = p_org and o.pin_hash is not null and o.pin_hash = extensions.crypt(coalesce(p_pin, ''), o.pin_hash));
$$;

-- 비밀번호 확인. 틀린 기록이 남아야 하므로 오류를 내지 않고 결과로 알린다: ok / wrong / locked / unset
create function public.enter_app(p_pin text) returns table (result text, app_key text)
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_key text;
begin
  -- 동시에 여러 번 넣어 횟수 제한을 피하지 못하게 한 번에 하나씩
  perform pg_advisory_xact_lock(hashtext('enter_app'));
  delete from public.pin_failures f where f.created_at < now() - interval '1 hour';
  delete from public.app_sessions s where s.expires_at < now();
  if not exists (select 1 from public.organizations o where o.pin_hash is not null) then
    return query select 'unset'::text, null::text; return;
  end if;
  if (select count(*) from public.pin_failures) >= 10 then
    return query select 'locked'::text, null::text; return;
  end if;
  select o.id into v_org from public.organizations o where private.pin_ok(o.id, p_pin) order by o.created_at limit 1;
  if v_org is null then
    insert into public.pin_failures default values;
    return query select 'wrong'::text, null::text; return;
  end if;
  v_key := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.app_sessions (key_hash, org_id) values (encode(sha256(convert_to(v_key, 'UTF8')), 'hex'), v_org);
  return query select 'ok'::text, v_key;
end;
$$;
-- 화면을 열 때: 열쇠가 살아 있으면 12시간 늘린다
create function public.check_app() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.app_sessions s set expires_at = now() + interval '12 hours' where s.key_hash = private.app_key_hash() and s.expires_at > now();
  return found;
end;
$$;
create function public.leave_app() returns void
language sql security definer set search_path = '' as $$ delete from public.app_sessions s where s.key_hash = private.app_key_hash() $$;

-- ── 계정 관련 정리 (가입한 사람이 없어 자료가 없다)
drop function public.join_org(text);
drop table public.org_members;
drop function private.is_admin();
alter table public.payroll_sheets drop column created_by;

-- ── 권한을 로그인 사용자에서 열쇠를 가진 요청으로 옮긴다
revoke all on public.companies, public.employees, public.payroll_sheets, public.payroll_lines, public.payroll_latest, public.payroll_latest_lines from authenticated;
grant usage on schema private to anon;
revoke usage on schema private from authenticated;
grant select on public.companies, public.employees, public.payroll_sheets, public.payroll_lines, public.payroll_latest, public.payroll_latest_lines to anon;
grant insert (name, aliases, biz_no, representative, phone, address, manager, pay_day, memo),
  update (name, aliases, biz_no, representative, phone, address, manager, pay_day, memo, updated_at, deleted_at) on public.companies to anon;
grant insert (company_id, name, hire_date, leave_date, pay_type, department, position, memo),
  update (name, hire_date, leave_date, pay_type, department, position, memo, updated_at, deleted_at) on public.employees to anon;
grant update (verified, deleted_at) on public.payroll_sheets to anon;

alter policy "조직 회원사 보기" on public.companies to anon;
alter policy "조직 회원사 추가" on public.companies to anon;
alter policy "조직 회원사 수정" on public.companies to anon;
alter policy "조직 근로자 보기" on public.employees to anon;
alter policy "조직 근로자 추가" on public.employees to anon;
alter policy "조직 근로자 수정" on public.employees to anon;
alter policy "조직 급여내역 보기" on public.payroll_sheets to anon;
alter policy "조직 급여내역 확인" on public.payroll_sheets to anon;
alter policy "조직 급여 요약 보기" on public.payroll_lines to anon;

-- ── 기존 정산 표도 비밀번호를 거친 화면에서만 저장·조회·삭제한다 (자료는 그대로)
alter policy "anon can insert year-end settlements" on public.year_end_settlements with check ((select private.my_org()) is not null);
alter policy "anon can insert retirement settlements" on public.retirement_settlements with check ((select private.my_org()) is not null);
create or replace function public.list_retirement_settlements()
returns table (
  id uuid, created_at timestamptz, company_name text, employee_name text, settlement_year smallint,
  hire_date date, loss_date date, total_pay bigint, months_worked smallint
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.created_at, r.company_name, r.employee_name, r.settlement_year,
    r.hire_date, r.loss_date, r.total_pay, r.months_worked
  from public.retirement_settlements r
  where (select private.my_org()) is not null
  order by r.created_at desc
  limit 500;
$$;
create or replace function public.delete_retirement_settlement(p_id uuid) returns void
language sql volatile security definer set search_path = '' as $$
  delete from public.retirement_settlements where id = p_id and (select private.my_org()) is not null;
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_org(), private.my_companies() to anon;
revoke execute on function public.enter_app(text), public.check_app(), public.leave_app(), public.check_rrn_pin(text), public.reveal_rrns(uuid, text),
  public.set_employee_rrn(uuid, text), public.save_payroll(uuid, text, text, integer, boolean, text, text, text, jsonb, jsonb),
  public.list_retirement_settlements(), public.delete_retirement_settlement(uuid) from public, authenticated;
grant execute on function public.enter_app(text), public.check_app(), public.leave_app(), public.check_rrn_pin(text), public.reveal_rrns(uuid, text),
  public.set_employee_rrn(uuid, text), public.save_payroll(uuid, text, text, integer, boolean, text, text, text, jsonb, jsonb) to anon;
