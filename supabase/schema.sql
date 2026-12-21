-- bipostit Supabase Veritabanı Şeması
-- Not: Vercel'de Supabase bağlandığında POSTGRES_URL üzerinden tablo otomatik oluşturulur.
-- Yalnızca Supabase REST API anahtarları (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) kullanacaksanız
-- bu SQL'i Supabase Dashboard > SQL Editor bölümünde bir kez çalıştırmanız yeterlidir.

create table if not exists public.bipost_kv (
  key text primary key,
  value jsonb not null,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);

-- RLS etkinleştir (sunucu tarafı service_role veya doğrudan Postgres bağlantısı erişir)
alter table public.bipost_kv enable row level security;

-- İstemci tarayıcısından doğrudan anonim erişimi kapat; tüm okuma/yazma Next.js API üzerinden yapılır.
drop policy if exists "deny_public_access" on public.bipost_kv;
create policy "deny_public_access"
  on public.bipost_kv
  for all
  to anon, authenticated
  using (false)
  with check (false);
