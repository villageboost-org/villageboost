-- 14_campaign_launch_setup.sql
-- Everything "Submit for Review" needs before a creator can save a campaign:
--   1. A start_date column (the Funding step asks for one)
--   2. RLS policies on campaigns and rewards (both tables have RLS on, but no
--      policies yet, so every insert is currently rejected)
--   3. Column limits, so creators can't edit money or lifecycle columns
--   4. A public Storage bucket for cover images, with upload rules
--
-- Who can do what:
--   Anyone            → read live, funded and failed campaigns (and their rewards)
--   The creator       → read all of their own campaigns, any status
--                     → create campaigns as themselves, as draft or pending_review
--                     → edit or delete their own campaigns while draft or pending_review
--   Nobody (client)   → make a campaign live, or touch current_amount, published_at,
--                       closed_at or quantity_claimed. That happens server-side
--                       with the service-role key (which bypasses RLS) or by hand
--                       in the Supabase dashboard.


-- ─── 1. Start date ────────────────────────────────────────────────────────────

alter table public.campaigns
  add column start_date date;

alter table public.campaigns
  add constraint campaigns_start_before_deadline
  check (start_date is null or start_date < (deadline at time zone 'Africa/Nairobi')::date);

comment on column public.campaigns.start_date is
  'First day of fundraising, as a Kenyan calendar date. Chosen by the creator in the Funding step.';
comment on column public.campaigns.deadline is
  'When fundraising ends: the end of the creator''s chosen end date in Nairobi time (23:59:59 EAT).';


-- ─── 2a. Campaign policies ────────────────────────────────────────────────────
-- (select auth.uid()) instead of auth.uid() is Supabase's recommended form:
-- it runs once per query instead of once per row.

create policy "Anyone can view public campaigns"
  on public.campaigns for select
  to anon, authenticated
  using (status in ('live', 'funded', 'failed'));

create policy "Creators can view own campaigns"
  on public.campaigns for select
  to authenticated
  using (creator_id = (select auth.uid()));

create policy "Creators can create own campaigns"
  on public.campaigns for insert
  to authenticated
  with check (
    creator_id = (select auth.uid())
    and status in ('draft', 'pending_review')
    -- New campaigns start with no money and no lifecycle dates
    and current_amount = 0
    and published_at is null
    and closed_at is null
  );

create policy "Creators can edit own unpublished campaigns"
  on public.campaigns for update
  to authenticated
  using (
    creator_id = (select auth.uid())
    and status in ('draft', 'pending_review')
  )
  with check (
    creator_id = (select auth.uid())
    and status in ('draft', 'pending_review')
  );

create policy "Creators can delete own unpublished campaigns"
  on public.campaigns for delete
  to authenticated
  using (
    creator_id = (select auth.uid())
    and status in ('draft', 'pending_review')
  );


-- ─── 2b. Reward policies ──────────────────────────────────────────────────────
-- Rewards have no creator_id of their own, so each rule looks up the
-- reward's campaign.

create policy "Anyone can view rewards of public campaigns"
  on public.rewards for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.campaigns c
      where c.id = rewards.campaign_id
        and c.status in ('live', 'funded', 'failed')
    )
  );

create policy "Creators can view own rewards"
  on public.rewards for select
  to authenticated
  using (
    exists (
      select 1 from public.campaigns c
      where c.id = rewards.campaign_id
        and c.creator_id = (select auth.uid())
    )
  );

create policy "Creators can add rewards to own unpublished campaigns"
  on public.rewards for insert
  to authenticated
  with check (
    quantity_claimed = 0
    and exists (
      select 1 from public.campaigns c
      where c.id = rewards.campaign_id
        and c.creator_id = (select auth.uid())
        and c.status in ('draft', 'pending_review')
    )
  );

create policy "Creators can edit rewards of own unpublished campaigns"
  on public.rewards for update
  to authenticated
  using (
    exists (
      select 1 from public.campaigns c
      where c.id = rewards.campaign_id
        and c.creator_id = (select auth.uid())
        and c.status in ('draft', 'pending_review')
    )
  )
  with check (
    exists (
      select 1 from public.campaigns c
      where c.id = rewards.campaign_id
        and c.creator_id = (select auth.uid())
        and c.status in ('draft', 'pending_review')
    )
  );

create policy "Creators can delete rewards of own unpublished campaigns"
  on public.rewards for delete
  to authenticated
  using (
    exists (
      select 1 from public.campaigns c
      where c.id = rewards.campaign_id
        and c.creator_id = (select auth.uid())
        and c.status in ('draft', 'pending_review')
    )
  );


-- ─── 3. Column limits ─────────────────────────────────────────────────────────
-- RLS decides which ROWS someone can change, not which COLUMNS. Without this,
-- a creator could update their own draft's current_amount or creator_id.
-- So logged-in users may only update the columns the wizard edits.

revoke update on public.campaigns from authenticated;
grant update (
  title, slug, category, story, cover_image_url,
  goal_amount, start_date, deadline, status
) on public.campaigns to authenticated;

revoke update on public.rewards from authenticated;
grant update (
  title, description, amount, quantity_available, estimated_delivery
) on public.rewards to authenticated;


-- ─── 4. Cover image storage ───────────────────────────────────────────────────
-- Public bucket: covers are shown on public campaign pages, so anyone with
-- the URL can view them. The bucket itself enforces the same limits as the
-- Basics step: 5 MB, PNG/JPG/WebP.
--
-- Files are stored as  <user id>/<file name>,  e.g.
--   3f2a…c91/hatukufi-bado-m3x9k2.webp
-- and each user can only write inside their own folder.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'campaign-covers',
  'campaign-covers',
  true,
  5242880, -- 5 MB
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;

create policy "Users can upload covers to own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'campaign-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Public URLs work without this, but Storage needs it to list, replace or
-- delete files through the API (e.g. cleaning up after a failed submit).
create policy "Users can view own covers"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'campaign-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can replace own covers"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'campaign-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can delete own covers"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'campaign-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
