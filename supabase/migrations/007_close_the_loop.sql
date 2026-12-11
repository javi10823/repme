-- Close the loop: private note and reply timestamp per person. Pipeline status/timestamps already exist (status, contacted_at, next_action_at, meeting_confirmed_at).
alter table public.repme_opportunities
  add column if not exists note text,
  add column if not exists replied_at timestamptz;
create index if not exists repme_opp_user_status on public.repme_opportunities(user_id, status);
