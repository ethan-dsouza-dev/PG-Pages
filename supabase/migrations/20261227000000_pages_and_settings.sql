-- PG Pages and per-user settings (specs/backend-functionality.md §3).
-- The browser talks to these tables directly, so the grants and row level
-- security below are the only thing between users.

create table public.pages (
  user_id     uuid        not null default auth.uid() references auth.users on delete cascade,
  id          uuid        not null,
  -- The whole PGPage (src/domain/types.ts). Emptied when the page is deleted.
  page        jsonb       not null,
  sort_order  integer     not null,
  -- Shape of `page`, so an older app never overwrites newer data (BE-3.5).
  format      integer     not null default 1 check (format >= 1),
  -- Goes up by one on every update; uploads check it to detect conflicts (BE-4.4).
  revision    bigint      not null default 1,
  -- When the user made the change, by their device's clock.
  edited_at   timestamptz not null,
  updated_at  timestamptz not null default now(),
  -- Set when the page is deleted, so other devices learn of it (LS-8.4).
  deleted_at  timestamptz,
  primary key (user_id, id),
  -- "is not distinct from", because a plain "=" lets a page with no id through.
  constraint page_id_matches check (page ->> 'id' is not distinct from id::text),
  constraint page_size check (octet_length(page::text) <= 4000000)
);

create table public.user_settings (
  user_id      uuid        primary key default auth.uid() references auth.users on delete cascade,
  -- This week's ads (LP-8.2, LS-5.2).
  gallery_wall jsonb,
  updated_at   timestamptz not null default now(),
  constraint gallery_wall_size check (octet_length(gallery_wall::text) <= 10000)
);

-- Fills in what the browser is not trusted to set.
create function public.stamp_page() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.deleted_at is null and (tg_op = 'INSERT' or old.deleted_at is not null) then
    if (
      select count(*) from public.pages p
      where p.user_id = new.user_id and p.id <> new.id and p.deleted_at is null
    ) >= 50 then
      raise exception 'page limit reached' using errcode = 'check_violation';
    end if;
  end if;

  if new.deleted_at is not null then
    new.page := jsonb_build_object('id', new.id);
  end if;

  new.revision := case when tg_op = 'INSERT' then 1 else old.revision + 1 end;
  new.updated_at := now();
  -- A device whose clock is ahead must not win every conflict (BE-4.5).
  new.edited_at := least(new.edited_at, now());
  return new;
end;
$$;

create function public.stamp_user_settings() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.stamp_page(), public.stamp_user_settings() from public, anon, authenticated;

create trigger stamp_page before insert or update on public.pages
  for each row execute function public.stamp_page();
create trigger stamp_user_settings before insert or update on public.user_settings
  for each row execute function public.stamp_user_settings();

alter table public.pages enable row level security;
alter table public.user_settings enable row level security;

create policy "Users reach only their own pages" on public.pages
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users reach only their own settings" on public.user_settings
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Supabase may grant everything on new tables, including TRUNCATE, which row
-- level security does not stop. Start from nothing and allow only what is used.
-- user_id, revision and updated_at are never the browser's to set. Pages are
-- marked deleted, not removed, so there is no DELETE.
revoke all on public.pages, public.user_settings from public, anon, authenticated;
grant select on public.pages, public.user_settings to authenticated;
grant insert (id, page, sort_order, format, edited_at) on public.pages to authenticated;
grant update (page, sort_order, format, edited_at, deleted_at) on public.pages to authenticated;
grant insert (gallery_wall), update (gallery_wall) on public.user_settings to authenticated;
