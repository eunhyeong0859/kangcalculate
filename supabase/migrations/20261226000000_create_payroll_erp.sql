-- 회원사 인사급여관리: 조직·담당자, 회원사, 근로자, 월별 급여내역(버전별 누적).
-- 기존 표(year_end_settlements, retirement_settlements)는 건드리지 않는다.
-- 급여·개인정보는 로그인하고 승인된 담당자만, 자기 조직 것만 읽고 쓴다. 공개 키(anon)는 아무것도 할 수 없다.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ── 조직·담당자
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  -- 주민번호 전체 보기 비밀번호(해시). 저장소가 공개이므로 값은 여기 적지 않고 운영 DB에서 따로 넣는다.
  rrn_pin_hash text,
  created_at timestamptz not null default now()
);
comment on table public.organizations is '조직(노무법인)';

create table public.org_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  org_id uuid not null references public.organizations (id) on delete cascade,
  email text not null default '',
  role text not null default 'member' check (role in ('admin', 'member')),
  status text not null default 'pending' check (status in ('active', 'pending')),
  created_at timestamptz not null default now()
);
create index org_members_org_id_idx on public.org_members (org_id);
comment on table public.org_members is '담당자(로그인 계정). 관리자가 승인(active)해야 자료를 볼 수 있다';

insert into public.organizations (name) values ('강앤파트너스');

create function private.my_org() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.org_id from public.org_members m where m.user_id = (select auth.uid()) and m.status = 'active';
$$;
create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.org_members m where m.user_id = (select auth.uid()) and m.status = 'active' and m.role = 'admin');
$$;

-- ── 회원사
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default private.my_org() references public.organizations (id),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  -- 띄어쓰기를 뺀 이름: 중복 등록 방지와 엑셀 회사명 인식에 쓴다
  name_key text generated always as (regexp_replace(name, '\s', '', 'g')) stored,
  -- 엑셀에 다르게 적힌 회사명(담당자가 확인하고 저장한 것)
  aliases text[] not null default '{}',
  biz_no text not null default '',
  representative text not null default '',
  phone text not null default '',
  address text not null default '',
  manager text not null default '',
  pay_day text not null default '',
  memo text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index companies_name_key on public.companies (org_id, name_key) where deleted_at is null;
comment on table public.companies is '회원사';
comment on column public.companies.deleted_at is '목록에서 뺀 시각(자료는 남는다)';

create function private.my_companies() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.companies c where c.org_id = private.my_org();
$$;

-- ── 근로자(현재 인사정보). 과거 급여내역과 분리한다
create table public.employees (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 50),
  rrn_masked text not null default '',
  hire_date date,
  leave_date date,
  pay_type text not null default '',
  department text not null default '',
  position text not null default '',
  memo text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index employees_company_id_idx on public.employees (company_id, name);
comment on table public.employees is '근로자명부';
comment on column public.employees.rrn_masked is '주민번호(생년월일-성별 자리만)';

-- 주민번호 전체: 직접 읽을 수 없고 reveal_rrns()로만 본다
create table public.employee_rrns (
  employee_id uuid primary key references public.employees (id) on delete cascade,
  rrn text not null check (rrn ~ '^\d{6}-\d{7}$')
);
comment on table public.employee_rrns is '주민번호 전체. 정책이 없어 직접 접근할 수 없다';

-- ── 월별 급여내역: 올릴 때마다 새 버전으로 쌓는다
create table public.payroll_sheets (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  period text not null check (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  pay_type text not null default '',
  version integer not null check (version > 0),
  verified boolean not null default false,
  file_name text not null default '',
  sheet_name text not null default '',
  content_hash text not null,
  employee_count integer not null default 0,
  data jsonb not null,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (company_id, period, pay_type, version)
);
create index payroll_sheets_created_by_idx on public.payroll_sheets (created_by);
comment on table public.payroll_sheets is '월별 급여내역(원본 열·헤더·값). 주민번호는 가려서 저장한다';
comment on column public.payroll_sheets.period is '급여 귀속연월 YYYY-MM';
comment on column public.payroll_sheets.verified is '합계 대조를 통과했거나 담당자가 확인한 정상 자료';

-- 계산기 연동용: 근로자 한 명의 그 달 주요 금액
create table public.payroll_lines (
  id bigint generated always as identity primary key,
  payroll_id uuid not null references public.payroll_sheets (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  employee_id uuid references public.employees (id) on delete set null,
  row_no integer not null,
  name text not null,
  gross numeric,
  health numeric,
  ltc numeric,
  items jsonb not null default '[]'::jsonb,
  unique (payroll_id, row_no)
);
create index payroll_lines_employee_id_idx on public.payroll_lines (employee_id);
create index payroll_lines_company_id_idx on public.payroll_lines (company_id);
comment on table public.payroll_lines is '근로자별 월 급여 요약(지급합계·건강보험·장기요양·지급항목)';

-- 회원사·귀속연월·유형마다 쓰는 한 건: 검증된 것 → 높은 버전 (올린 날짜는 보지 않는다)
create view public.payroll_latest with (security_invoker = true) as
  select distinct on (company_id, period, pay_type)
    id, company_id, period, pay_type, version, verified, employee_count, file_name, created_at
  from public.payroll_sheets
  where deleted_at is null
  order by company_id, period, pay_type, verified desc, version desc;

create view public.payroll_latest_lines with (security_invoker = true) as
  select l.id, l.company_id, l.employee_id, l.name, l.gross, l.health, l.ltc, l.items, p.period, p.pay_type, p.verified
  from public.payroll_lines l join public.payroll_latest p on p.id = l.payroll_id;

-- ── 행 수준 보안
alter table public.organizations enable row level security;
alter table public.org_members enable row level security;
alter table public.companies enable row level security;
alter table public.employees enable row level security;
alter table public.employee_rrns enable row level security;
alter table public.payroll_sheets enable row level security;
alter table public.payroll_lines enable row level security;

revoke all on public.organizations, public.org_members, public.companies, public.employees, public.employee_rrns,
  public.payroll_sheets, public.payroll_lines, public.payroll_latest, public.payroll_latest_lines from anon, authenticated;
grant select on public.org_members, public.payroll_latest, public.payroll_latest_lines, public.payroll_lines, public.payroll_sheets to authenticated;
grant update (role, status), delete on public.org_members to authenticated;
grant select on public.companies, public.employees to authenticated;
grant insert (name, aliases, biz_no, representative, phone, address, manager, pay_day, memo),
  update (name, aliases, biz_no, representative, phone, address, manager, pay_day, memo, updated_at, deleted_at) on public.companies to authenticated;
grant insert (company_id, name, hire_date, leave_date, pay_type, department, position, memo),
  update (name, hire_date, leave_date, pay_type, department, position, memo, updated_at, deleted_at) on public.employees to authenticated;
-- 저장은 save_payroll()로만. 담당자는 확인 표시와 목록에서 빼기만 바꿀 수 있다
grant update (verified, deleted_at) on public.payroll_sheets to authenticated;

create policy "담당자 보기" on public.org_members for select to authenticated
  using (user_id = (select auth.uid()) or org_id = (select private.my_org()));
create policy "관리자 승인" on public.org_members for update to authenticated
  using (org_id = (select private.my_org()) and (select private.is_admin()) and user_id <> (select auth.uid()))
  with check (org_id = (select private.my_org()));
create policy "관리자 내보내기" on public.org_members for delete to authenticated
  using (org_id = (select private.my_org()) and (select private.is_admin()) and user_id <> (select auth.uid()));

create policy "조직 회원사 보기" on public.companies for select to authenticated using (org_id = (select private.my_org()));
create policy "조직 회원사 추가" on public.companies for insert to authenticated with check (org_id = (select private.my_org()));
create policy "조직 회원사 수정" on public.companies for update to authenticated
  using (org_id = (select private.my_org())) with check (org_id = (select private.my_org()));

create policy "조직 근로자 보기" on public.employees for select to authenticated using (company_id in (select private.my_companies()));
create policy "조직 근로자 추가" on public.employees for insert to authenticated with check (company_id in (select private.my_companies()));
create policy "조직 근로자 수정" on public.employees for update to authenticated
  using (company_id in (select private.my_companies())) with check (company_id in (select private.my_companies()));

create policy "조직 급여내역 보기" on public.payroll_sheets for select to authenticated using (company_id in (select private.my_companies()));
create policy "조직 급여내역 확인" on public.payroll_sheets for update to authenticated
  using (company_id in (select private.my_companies())) with check (company_id in (select private.my_companies()));
create policy "조직 급여 요약 보기" on public.payroll_lines for select to authenticated using (company_id in (select private.my_companies()));

-- ── 함수
create function private.pin_ok(p_org uuid, p_pin text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organizations o
    where o.id = p_org and o.rrn_pin_hash is not null and o.rrn_pin_hash = extensions.crypt(coalesce(p_pin, ''), o.rrn_pin_hash));
$$;
create function private.mask_rrn(p text) returns text
language sql immutable set search_path = '' as $$ select left(p, 8) || '******' $$;

-- 로그인 뒤 한 번: 담당자로 등록한다. 첫 사람은 확인 비밀번호를 맞히면 관리자가 되고, 그다음부터는 관리자 승인을 기다린다
create function public.join_org(p_pin text default null)
returns table (org_name text, role text, status text, needs_setup boolean)
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_org uuid; v_first boolean;
begin
  if v_uid is null then raise exception '로그인이 필요합니다.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('join_org'));
  if not exists (select 1 from public.org_members m where m.user_id = v_uid) then
    select o.id into v_org from public.organizations o order by o.created_at limit 1;
    v_first := not exists (select 1 from public.org_members m where m.org_id = v_org and m.role = 'admin' and m.status = 'active');
    if v_first and p_pin is null then
      return query select o.name, 'member'::text, 'pending'::text, true from public.organizations o where o.id = v_org;
      return;
    end if;
    if v_first and not private.pin_ok(v_org, p_pin) then
      raise exception '확인 비밀번호가 맞지 않습니다.' using errcode = 'P0001';
    end if;
    insert into public.org_members (user_id, org_id, email, role, status)
    values (v_uid, v_org, coalesce(auth.jwt() ->> 'email', ''),
      case when v_first then 'admin' else 'member' end, case when v_first then 'active' else 'pending' end);
  end if;
  return query select o.name, m.role, m.status, false
    from public.org_members m join public.organizations o on o.id = m.org_id where m.user_id = v_uid;
end;
$$;

create function public.check_rrn_pin(p_pin text) returns boolean
language sql stable security definer set search_path = '' as $$ select private.pin_ok(private.my_org(), p_pin) $$;

-- 비밀번호가 맞을 때만 그 회원사 근로자의 주민번호 전체를 돌려준다
create function public.reveal_rrns(p_company uuid, p_pin text)
returns table (employee_id uuid, rrn text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.pin_ok(private.my_org(), p_pin) then
    raise exception '비밀번호가 맞지 않습니다.' using errcode = 'P0001';
  end if;
  return query select r.employee_id, r.rrn from public.employee_rrns r
    join public.employees e on e.id = r.employee_id
    where e.company_id = p_company and p_company in (select private.my_companies());
end;
$$;

create function public.set_employee_rrn(p_employee uuid, p_rrn text) returns text
language plpgsql security definer set search_path = '' as $$
declare d text := regexp_replace(coalesce(p_rrn, ''), '\D', '', 'g'); v text; v_masked text := '';
begin
  if not exists (select 1 from public.employees e where e.id = p_employee and e.company_id in (select private.my_companies())) then
    raise exception '근로자를 찾을 수 없습니다.' using errcode = 'P0001';
  end if;
  if d = '' then
    delete from public.employee_rrns where employee_id = p_employee;
  elsif d ~ '^\d{13}$' then
    v := left(d, 6) || '-' || right(d, 7);
    v_masked := private.mask_rrn(v);
    insert into public.employee_rrns (employee_id, rrn) values (p_employee, v)
      on conflict (employee_id) do update set rrn = excluded.rrn;
  else
    raise exception '주민번호는 숫자 13자리로 입력해 주세요.' using errcode = 'P0001';
  end if;
  update public.employees set rrn_masked = v_masked, updated_at = now() where id = p_employee;
  return v_masked;
end;
$$;

-- 급여내역 한 건 저장: 버전을 정하고, 근로자명부에 없는 사람은 추가하고, 근로자별 요약을 남긴다.
-- 급여내역에서 빠진 근로자를 퇴사 처리하지 않으며, 명부에 이미 적힌 값은 덮어쓰지 않는다.
create function public.save_payroll(
  p_company uuid, p_period text, p_pay_type text, p_version integer, p_verified boolean,
  p_file_name text, p_sheet_name text, p_hash text, p_data jsonb, p_lines jsonb
) returns table (payroll_id uuid, saved_version integer, new_employees integer, duplicate boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid; v_version integer; v_new integer := 0; v_emp uuid; v_used uuid[] := '{}'; v_type text := btrim(coalesce(p_pay_type, ''));
  l jsonb; v_rrn text; v_name text; v_masked text; v_hire date; v_leave date;
begin
  if not exists (select 1 from public.companies c where c.id = p_company and c.org_id = private.my_org() and c.deleted_at is null) then
    raise exception '회원사를 찾을 수 없습니다.' using errcode = 'P0001';
  end if;
  -- 같은 회원사에 동시에 저장해도 버전이 겹치지 않게
  perform pg_advisory_xact_lock(hashtext(p_company::text));

  select s.id, s.version into v_id, v_version from public.payroll_sheets s
    where s.company_id = p_company and s.period = p_period and s.pay_type = v_type and s.content_hash = p_hash and s.deleted_at is null
    order by s.version desc limit 1;
  if v_id is not null then
    return query select v_id, v_version, 0, true;
    return;
  end if;

  v_version := p_version;
  if v_version is null or v_version < 1 or exists (select 1 from public.payroll_sheets s
      where s.company_id = p_company and s.period = p_period and s.pay_type = v_type and s.version = v_version) then
    select coalesce(max(s.version), 0) + 1 into v_version from public.payroll_sheets s
      where s.company_id = p_company and s.period = p_period and s.pay_type = v_type;
  end if;

  insert into public.payroll_sheets (company_id, period, pay_type, version, verified, file_name, sheet_name, content_hash, employee_count, data)
  values (p_company, p_period, v_type, v_version, coalesce(p_verified, false), coalesce(p_file_name, ''), coalesce(p_sheet_name, ''),
    p_hash, jsonb_array_length(p_lines), p_data)
  returning id into v_id;

  for l in select * from jsonb_array_elements(p_lines) loop
    v_name := left(btrim(l ->> 'name'), 50);
    v_rrn := nullif(l ->> 'rrn', '');
    if v_rrn !~ '^\d{6}-\d{7}$' then v_rrn := null; end if;
    v_masked := coalesce(private.mask_rrn(v_rrn), '');
    v_hire := nullif(l ->> 'hire', '')::date;
    v_leave := nullif(l ->> 'leave', '')::date;
    v_emp := null;
    -- 1) 주민번호가 같은 사람 2) 이름이 같고 주민번호가 서로 어긋나지 않는 사람 (동명이인은 입사일이 같은 쪽 먼저)
    if v_rrn is not null then
      select e.id into v_emp from public.employees e join public.employee_rrns r on r.employee_id = e.id
        where e.company_id = p_company and e.deleted_at is null and r.rrn = v_rrn and e.id <> all (v_used) limit 1;
    end if;
    if v_emp is null then
      select e.id into v_emp from public.employees e left join public.employee_rrns r on r.employee_id = e.id
        where e.company_id = p_company and e.deleted_at is null and e.id <> all (v_used)
          and regexp_replace(e.name, '\s', '', 'g') = regexp_replace(v_name, '\s', '', 'g')
          and (v_rrn is null or r.rrn is null)
        order by (e.hire_date is not distinct from v_hire) desc, e.created_at limit 1;
    end if;
    if v_emp is null then
      insert into public.employees (company_id, name, rrn_masked, hire_date, leave_date, pay_type)
        values (p_company, v_name, v_masked, v_hire, v_leave, v_type) returning id into v_emp;
      v_new := v_new + 1;
    else
      update public.employees e set
        rrn_masked = case when e.rrn_masked = '' then v_masked else e.rrn_masked end,
        hire_date = coalesce(e.hire_date, v_hire), leave_date = coalesce(e.leave_date, v_leave),
        pay_type = case when e.pay_type = '' then v_type else e.pay_type end
        where e.id = v_emp;
    end if;
    if v_rrn is not null then
      insert into public.employee_rrns (employee_id, rrn) values (v_emp, v_rrn) on conflict (employee_id) do nothing;
    end if;
    v_used := v_used || v_emp;
    insert into public.payroll_lines (payroll_id, company_id, employee_id, row_no, name, gross, health, ltc, items)
      values (v_id, p_company, v_emp, (l ->> 'row')::integer, v_name, (l ->> 'gross')::numeric, (l ->> 'health')::numeric,
        (l ->> 'ltc')::numeric, coalesce(l -> 'items', '[]'::jsonb));
  end loop;
  return query select v_id, v_version, v_new, false;
end;
$$;

revoke execute on all functions in schema private from public, anon;
grant execute on function private.my_org(), private.is_admin(), private.my_companies() to authenticated;
revoke execute on function public.join_org(text), public.check_rrn_pin(text), public.reveal_rrns(uuid, text),
  public.set_employee_rrn(uuid, text), public.save_payroll(uuid, text, text, integer, boolean, text, text, text, jsonb, jsonb) from public, anon;
grant execute on function public.join_org(text), public.check_rrn_pin(text), public.reveal_rrns(uuid, text),
  public.set_employee_rrn(uuid, text), public.save_payroll(uuid, text, text, integer, boolean, text, text, text, jsonb, jsonb) to authenticated;
