-- Seed data so a fresh `supabase db reset` yields a non-empty, already-enriched pool
-- plus a pending review batch — the whole capture → enrich → recall loop is demoable
-- immediately. All rows belong to one demo user.
--
-- Demo login (local):  email demo@tonight.app  /  password tonight-demo
-- (Use Supabase Auth magic-link or password sign-in against the local stack.)

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Demo auth user (fixed id). The on_auth_user_created trigger seeds profiles.
-- ---------------------------------------------------------------------------
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data
)
values (
  '00000000-0000-0000-0000-000000000000',
  '00000000-0000-0000-0000-000000000001',
  'authenticated', 'authenticated', 'demo@tonight.app',
  crypt('tonight-demo', gen_salt('bf')),
  now(), now(), now(),
  '{"provider":"email","providers":["email"]}', '{}'
)
on conflict (id) do nothing;

-- Profile: home base in lower Manhattan (matches the seeded item coordinates).
insert into profiles (id, home_lat, home_lng, novelty_pref)
values ('00000000-0000-0000-0000-000000000001', 40.7190, -73.9990, 0.5)
on conflict (id) do update
  set home_lat = excluded.home_lat,
      home_lng = excluded.home_lng,
      novelty_pref = excluded.novelty_pref;

-- ---------------------------------------------------------------------------
-- Sources
-- ---------------------------------------------------------------------------
insert into sources (id, user_id, type, name) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'whatsapp_group', 'Foodie WhatsApp group'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'in_person',      'Maya'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'newsletter',     'TimeOut newsletter'),
  ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'tiktok',         'TikTok save'),
  ('10000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', 'manual',         'Manual add')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Items (already enriched). Wide hours so "open now" is reliably true in a demo.
-- hours_json: { mon..sun: [["HH:MM","HH:MM"], ...] }  empty array = closed.
-- ---------------------------------------------------------------------------
insert into items (id, user_id, category, name, canonical_ref, address, lat, lng, price_tier, hours_json, link, image_url, expires_at, visited) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001',
   'restaurant', 'Lan Larb', 'place_lanlarb_mott',
   '227 Centre St, New York, NY', 40.7195, -73.9988, 2,
   '{"mon":[["11:30","22:00"]],"tue":[["11:30","22:00"]],"wed":[["11:30","22:00"]],"thu":[["11:30","22:30"]],"fri":[["11:30","23:00"]],"sat":[["12:00","23:00"]],"sun":[["12:00","22:00"]]}',
   'https://maps.google.com/?q=Lan+Larb', null, null, true),

  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001',
   'restaurant', 'Saffron', 'place_saffron_state',
   '18 State St, New York, NY', 40.7042, -74.0123, 3,
   '{"mon":[],"tue":[["17:00","22:30"]],"wed":[["17:00","22:30"]],"thu":[["17:00","22:30"]],"fri":[["17:00","23:30"]],"sat":[["17:00","23:30"]],"sun":[["17:00","21:30"]]}',
   'https://maps.google.com/?q=Saffron+State+St', null, null, false),

  ('20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001',
   'restaurant', 'Tatiana', 'place_tatiana_lincoln',
   '10 Lincoln Center Plaza, New York, NY', 40.7725, -73.9835, 4,
   '{"mon":[],"tue":[["17:00","22:00"]],"wed":[["17:00","22:00"]],"thu":[["17:00","22:30"]],"fri":[["17:00","23:00"]],"sat":[["17:00","23:00"]],"sun":[["16:00","21:00"]]}',
   'https://maps.google.com/?q=Tatiana+Lincoln+Center', null, null, false),

  ('20000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001',
   'movie', 'Dune: Part Two', 'tmdb_693134',
   null, null, null, null, null,
   'https://www.themoviedb.org/movie/693134', null, null, false),

  ('20000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001',
   'event', 'Seaport Night Market', 'place_seaport_night_market',
   'Pier 17, New York, NY', 40.7058, -74.0027, 1,
   '{"fri":[["17:00","23:00"]]}',
   'https://maps.google.com/?q=Seaport+Night+Market',
   null, (now() + interval '5 days'), false),

  ('20000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000001',
   'date_idea', 'Sunset walk on the Brooklyn Heights Promenade', null,
   'Brooklyn Heights Promenade, Brooklyn, NY', 40.6995, -73.9969, 1,
   '{"mon":[["06:00","23:59"]],"tue":[["06:00","23:59"]],"wed":[["06:00","23:59"]],"thu":[["06:00","23:59"]],"fri":[["06:00","23:59"]],"sat":[["06:00","23:59"]],"sun":[["06:00","23:59"]]}',
   null, null, null, true)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Endorsements (provenance). Lan Larb is endorsed twice to demo the dedupe story.
-- ---------------------------------------------------------------------------
insert into endorsements (item_id, user_id, source_id, sentiment, note) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 0.9, 'crispy rice is unreal'),
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000004', 0.7, 'saw it on a TikTok'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 0.6, 'coworker raves about it'),
  ('20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 0.8, 'worth the splurge for date night'),
  ('20000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 0.7, 'holds up, finally streaming'),
  ('20000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 0.5, 'one Friday only at the seaport'),
  ('20000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 0.8, 'Maya: we have to go back')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- A pending review batch (medium-confidence captures) so the queue is non-empty.
-- These are unresolved on purpose — the review screen clears them into the pool.
-- ---------------------------------------------------------------------------
insert into captures (id, user_id, source_id, raw_text, capture_method, status, confidence, suggested_category, suggested_entity, sentiment, context_note) values
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   'the new ramen place on Chapel St is so good', 'whatsapp_export', 'pending', 0.66, 'restaurant', 'Chapel St ramen', 0.8, 'group was talking about weekend food'),
  ('30000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   'we should try that rooftop bar everyone mentions', 'whatsapp_export', 'pending', 0.54, 'date_idea', 'rooftop bar', 0.4, 'implicit, no clear name'),
  ('30000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003',
   'Poor Things is playing at the indie theater this week', 'whatsapp_export', 'pending', 0.72, 'movie', 'Poor Things', 0.6, 'from the newsletter roundup')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- A little instrumentation history so dashboards/tests have data.
-- ---------------------------------------------------------------------------
insert into events_log (user_id, event_type, payload_json) values
  ('00000000-0000-0000-0000-000000000001', 'capture_created', '{"capture_method":"whatsapp_export","count":7}'),
  ('00000000-0000-0000-0000-000000000001', 'item_enriched',   '{"category":"restaurant"}')
on conflict do nothing;
