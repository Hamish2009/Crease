-- Lets the site count visitors who used the free week checker. Counts only: no ages or overs are sent.
-- Run once in Supabase: SQL Editor, paste, Run.
alter table public.site_events drop constraint if exists site_events_step_check;
alter table public.site_events add constraint site_events_step_check
  check (step in ('features','pricing','faq','plan_click','join','paid',
                  'product_features','product_plans','product_compare','product_plan_select',
                  'product_billing_select','product_checkout','product_start_free','product_club_enquiry','code_open','check_week'));
