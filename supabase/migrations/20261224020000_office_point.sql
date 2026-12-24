-- Office Point: branch outreach and leave decisions in the work log, with an optional note.
alter table public.work_events drop constraint if exists work_events_kind_check;
alter table public.work_events add constraint work_events_kind_check check (kind in (
  'login', 'logout', 'break_start', 'break_end', 'meeting_start', 'meeting_end',
  'outreach_start', 'outreach_end', 'leave_approved', 'leave_rejected'));
alter table public.work_events add column note text check (char_length(note) <= 200);
