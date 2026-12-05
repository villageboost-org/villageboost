-- 15_reward_delivery_days.sql
-- Reward delivery is now "how many days after the campaign ends", not a
-- calendar date. A creator can't know the exact date while writing the
-- campaign (it depends on when it's approved and ends), but they do know
-- "about 30 days after it closes".
--
-- Renaming keeps the column-level update grant from 14_campaign_launch_setup.
-- Any existing dates are cleared, since a date can't be turned into days.

alter table public.rewards
  rename column estimated_delivery to delivery_days;

alter table public.rewards
  alter column delivery_days type integer using null;

alter table public.rewards
  add constraint rewards_delivery_days_check
  check (delivery_days is null or delivery_days between 1 and 365);

comment on column public.rewards.delivery_days is
  'Days after the campaign ends that the creator expects to deliver this reward (1–365). Sets backer expectations.';
