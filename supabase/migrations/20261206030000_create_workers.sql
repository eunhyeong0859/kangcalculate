-- 작업자: 여러 사람이 같은 사이트를 쓰므로 이름을 골라야 작업할 수 있다.
-- 한 이름은 한 번에 한 탭(session_id)만 쓸 수 있고, 90초 동안 신호가 없으면 풀린다.
create table public.workers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 1 and 20 and name = btrim(name)),
  session_id uuid,
  seen_at timestamptz,
  created_at timestamptz not null default now()
);
comment on table public.workers is '작업자';
comment on column public.workers.id is '고유id';
comment on column public.workers.name is '이름';
comment on column public.workers.session_id is '지금 이 이름으로 작업 중인 브라우저 탭';
comment on column public.workers.seen_at is '그 탭이 마지막으로 보낸 신호 시각';

-- 표는 직접 읽고 쓸 수 없게 막고, 아래 함수로만 다룬다 (다른 탭의 session_id가 드러나지 않게)
alter table public.workers enable row level security;
revoke all on table public.workers from anon, authenticated;

-- 목록: 다른 탭이 쓰는 중인지(in_use), 내 탭이 쓰는 중인지(mine)
create function public.list_workers(p_session uuid)
returns table (id uuid, name text, in_use boolean, mine boolean)
language sql stable security definer set search_path = ''
as $$
  select w.id, w.name,
    (w.session_id is not null and w.session_id <> p_session and w.seen_at > now() - interval '90 seconds'),
    (w.session_id = p_session and w.seen_at > now() - interval '90 seconds')
  from public.workers w
  order by w.name;
$$;

create function public.add_worker(p_name text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  insert into public.workers (name) values (btrim(p_name)) returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception '이미 등록된 이름입니다.' using errcode = 'P0001';
end;
$$;

-- 이름을 잡는다(신호 보내기도 같은 함수). 다른 탭이 쓰는 중이면 false.
create function public.claim_worker(p_id uuid, p_session uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  update public.workers set session_id = null, seen_at = null
    where session_id = p_session and id <> p_id;
  update public.workers set session_id = p_session, seen_at = now()
    where id = p_id
      and (session_id is null or session_id = p_session or seen_at < now() - interval '90 seconds');
  return found;
end;
$$;

create function public.release_worker(p_session uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.workers set session_id = null, seen_at = null where session_id = p_session;
$$;

-- 다른 탭이 쓰는 중이 아니면 지운다
create function public.delete_worker(p_id uuid, p_session uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.workers
    where id = p_id
      and (session_id is null or session_id = p_session or seen_at < now() - interval '90 seconds');
  return found;
end;
$$;

revoke execute on function public.list_workers(uuid), public.add_worker(text), public.claim_worker(uuid, uuid),
  public.release_worker(uuid), public.delete_worker(uuid, uuid) from public;
grant execute on function public.list_workers(uuid), public.add_worker(text), public.claim_worker(uuid, uuid),
  public.release_worker(uuid), public.delete_worker(uuid, uuid) to anon, authenticated;

-- 연말정산 보험료를 누가 저장했는지
alter table public.year_end_settlements
  add column worker_id uuid references public.workers (id) on delete set null;
create index year_end_settlements_worker_id_idx on public.year_end_settlements (worker_id);
comment on column public.year_end_settlements.worker_id is '저장한 작업자';
