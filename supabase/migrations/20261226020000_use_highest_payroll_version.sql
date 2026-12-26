-- 같은 회원사·귀속연월·유형의 급여내역은 파일명의 버전(ver)이 가장 높은 것을 쓴다.
-- 전에는 합계 확인을 통과한 자료를 먼저 썼고, 같은 버전을 다시 올리면 다음 번호를 붙여 순서가 바뀔 수 있었다.

create or replace view public.payroll_latest with (security_invoker = true) as
  select distinct on (company_id, period, pay_type)
    id, company_id, period, pay_type, version, verified, employee_count, file_name, created_at
  from public.payroll_sheets
  where deleted_at is null
  order by company_id, period, pay_type, version desc;

-- 목록에서 뺀 버전의 번호는 다시 쓸 수 있게 한다
alter table public.payroll_sheets drop constraint payroll_sheets_company_id_period_pay_type_version_key;
create unique index payroll_sheets_live_version_key on public.payroll_sheets (company_id, period, pay_type, version) where deleted_at is null;
create index payroll_sheets_company_id_idx on public.payroll_sheets (company_id);

-- 파일명에 버전이 없으면 v1로 본다
create or replace function public.save_payroll(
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

  v_version := greatest(coalesce(p_version, 1), 1);
  select s.id into v_id from public.payroll_sheets s
    where s.company_id = p_company and s.period = p_period and s.pay_type = v_type and s.version = v_version and s.content_hash = p_hash and s.deleted_at is null;
  if v_id is not null then
    return query select v_id, v_version, 0, true;
    return;
  end if;
  -- 같은 버전을 다시 올리면 새 파일로 바꾼다 (앞의 것은 지우지 않고 목록에서만 뺀다)
  update public.payroll_sheets s set deleted_at = now()
    where s.company_id = p_company and s.period = p_period and s.pay_type = v_type and s.version = v_version and s.deleted_at is null;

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
