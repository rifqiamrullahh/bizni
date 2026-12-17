alter table public.store_settings
  add column if not exists theme_color text not null default '#2563EB';

alter table public.store_settings
  add constraint store_settings_theme_color_hex_check
  check (theme_color ~ '^#[0-9A-Fa-f]{6}$');
