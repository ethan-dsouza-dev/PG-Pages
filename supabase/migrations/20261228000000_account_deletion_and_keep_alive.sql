-- Account deletion and the daily keep-alive (specs/backend-functionality.md BE-5.4, BE-6.3).

-- Deletes the caller's own account. Pages and settings go with it (on delete
-- cascade). Runs as its owner, because users have no rights on auth.users; it
-- takes no arguments, so there is no way to name someone else's account.
-- Deleting an account that is already gone is not an error, so a retry after a
-- lost answer succeeds.
create function public.delete_account() returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = 'insufficient_privilege';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

-- Lets the daily job touch the database without being able to read anything.
create function public.keep_alive() returns timestamptz
language sql
volatile
set search_path = ''
as $$ select now() $$;

revoke execute on function public.delete_account(), public.keep_alive() from public, anon, authenticated;
grant execute on function public.delete_account() to authenticated;
grant execute on function public.keep_alive() to anon;
