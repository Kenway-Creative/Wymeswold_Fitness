-- Owner access is explicitly provisioned by a database administrator, never by a client.
create schema if not exists wymeswold_private;
revoke all on schema wymeswold_private from public, anon, authenticated;
grant usage on schema wymeswold_private to authenticated;
create table wymeswold_private.permission_owners (
  user_id uuid primary key references auth.users(id) on delete restrict
);
create table wymeswold_private.permission_audit (
  id bigint generated always as identity primary key,
  actor_user_id uuid not null,
  target_profile_id uuid not null,
  old_role text not null,
  new_role text not null,
  changed_at timestamptz not null default now()
);
alter table wymeswold_private.permission_owners enable row level security;
alter table wymeswold_private.permission_audit enable row level security;
revoke all on all tables in schema wymeswold_private from public, anon, authenticated;

create function wymeswold_private.can_manage_permissions()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from wymeswold_private.permission_owners o
    join wymeswold.profiles p on p.user_id = o.user_id
    join auth.users u on u.id = o.user_id
    where o.user_id = auth.uid() and p.role = 'admin' and u.email_confirmed_at is not null
  );
$$;

create function wymeswold_private.set_user_role(p_profile uuid, p_role text, p_expected_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare target wymeswold.profiles%rowtype;
begin
  if not wymeswold_private.can_manage_permissions() then
    raise exception 'Only the owner can manage permissions' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('customer','admin')
     or p_expected_role is null or p_expected_role not in ('customer','admin') then
    raise exception 'Invalid role';
  end if;
  select * into target from wymeswold.profiles where id = p_profile for update;
  if not found then raise exception 'Account not found'; end if;
  if exists (select 1 from wymeswold_private.permission_owners where user_id = target.user_id) then
    raise exception 'The owner account is protected';
  end if;
  if target.user_id is null or not exists (
    select 1 from auth.users where id = target.user_id and email_confirmed_at is not null
  ) then raise exception 'This member must register and confirm their email first'; end if;
  if target.role is distinct from p_expected_role then
    raise exception 'Permissions have changed. Refresh and try again';
  end if;
  if target.role = p_role then return; end if;
  update wymeswold.profiles set role = p_role where id = p_profile;
  insert into wymeswold_private.permission_audit(actor_user_id,target_profile_id,old_role,new_role)
  values(auth.uid(),p_profile,target.role,p_role);
end;
$$;

-- Public API wrappers execute as the caller; privileged implementations live in a private schema.
create function wymeswold.can_manage_permissions()
returns boolean language sql stable security invoker set search_path = '' as $$
  select wymeswold_private.can_manage_permissions();
$$;
create function wymeswold.set_user_role(p_profile uuid, p_role text, p_expected_role text)
returns void language sql security invoker set search_path = '' as $$
  select wymeswold_private.set_user_role(p_profile,p_role,p_expected_role);
$$;
revoke all on function wymeswold_private.can_manage_permissions(), wymeswold_private.set_user_role(uuid,text,text),
  wymeswold.can_manage_permissions(), wymeswold.set_user_role(uuid,text,text) from public, anon, authenticated;
grant execute on function wymeswold_private.can_manage_permissions(), wymeswold_private.set_user_role(uuid,text,text),
  wymeswold.can_manage_permissions(), wymeswold.set_user_role(uuid,text,text) to authenticated;
