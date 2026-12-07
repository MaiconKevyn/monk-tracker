-- Each personal diary is provisioned by its owner. API clients cannot enumerate or create vaults.
create schema monk_private;
revoke all on schema monk_private from public;
create table monk_private.diaries (
  vault_id text primary key check (vault_id ~ '^[0-9a-f]{64}$'),
  revision bigint not null default 0,
  ciphertext text,
  check ((revision = 0 and ciphertext is null) or (revision > 0 and ciphertext is not null))
);
alter table monk_private.diaries enable row level security;
revoke all on monk_private.diaries from public, anon, authenticated;

create function monk_private.exchange(p_token text, p_revision bigint, p_ciphertext text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  vault text;
  entry monk_private.diaries;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise insufficient_privilege using message = 'Invalid diary code';
  end if;
  vault := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  if p_ciphertext is not null then
    if octet_length(p_ciphertext) not between 40 and 8388608 then
      raise data_exception using message = 'Invalid diary size';
    end if;
    update monk_private.diaries set revision = revision + 1, ciphertext = p_ciphertext
      where vault_id = vault and revision = p_revision returning * into entry;
    if found then return jsonb_build_object('revision', entry.revision, 'saved', true); end if;
  end if;
  select * into entry from monk_private.diaries where vault_id = vault;
  if not found then raise insufficient_privilege using message = 'Invalid diary code'; end if;
  return jsonb_build_object('revision', entry.revision, 'ciphertext',
    case when entry.revision is distinct from p_revision then entry.ciphertext end);
end;
$$;
create function public.monk_sync(p_token text, p_revision bigint, p_ciphertext text default null)
returns jsonb language sql security invoker set search_path = ''
as $$ select monk_private.exchange(p_token, p_revision, p_ciphertext) $$;
revoke all on function monk_private.exchange(text,bigint,text), public.monk_sync(text,bigint,text) from public;
grant usage on schema monk_private to anon, authenticated;
grant execute on function monk_private.exchange(text,bigint,text), public.monk_sync(text,bigint,text) to anon, authenticated;
