-- 작업자 기능을 없앤 뒤 앱이 더 쓰지 않는 함수를 지운다 (공개 키로 부를 수 없게).
-- workers 표와 저장 기록의 worker_id는 지난 기록의 '저장한 작업자'를 보여 주려고 남겨 둔다.
drop function if exists public.list_workers(uuid);
drop function if exists public.add_worker(text);
drop function if exists public.claim_worker(uuid, uuid);
drop function if exists public.release_worker(uuid);
drop function if exists public.delete_worker(uuid, uuid);
drop function if exists public.search_retirement_settlements(uuid, text);
