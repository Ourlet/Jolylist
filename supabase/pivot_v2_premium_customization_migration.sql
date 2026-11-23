-- =============================================================================
-- CadeauBot V2 — Personnalisation de liste réservée au Pass Liste Magique
-- =============================================================================
-- Ajoute :
--   - `theme_preset` ('classic', 'starry', 'pastel', 'festive', 'adventure')
--   - `welcome_message` (mot d'accueil des parents <= 400 caractères)
--   - `cover_image_url` (/images/... ou https://...)
-- Protège ces champs par privilèges colonnes, politique INSERT et trigger
-- `enforce_list_premium_features()` (lève 42501 PASS_REQUIRED hors Pass).
-- =============================================================================

alter table public.lists
  add column if not exists theme_preset text not null default 'classic'
    check (theme_preset in ('classic', 'starry', 'pastel', 'festive', 'adventure')),
  add column if not exists welcome_message text
    check (welcome_message is null or char_length(welcome_message) <= 400),
  add column if not exists cover_image_url text
    check (
      cover_image_url is null
      or cover_image_url ~ '^https://'
      or cover_image_url ~ '^/images/[a-zA-Z0-9._-]+$'
    );

grant select (theme_preset, welcome_message, cover_image_url)
  on public.lists to anon, authenticated;

grant update (theme_preset, welcome_message, cover_image_url)
  on public.lists to authenticated;

alter policy "Parent inserts own lists"
  on public.lists
  to authenticated
  with check (
    (select auth.uid()) = parent_id
    and bonus_savings_cents = 0
    and is_premium = false
    and premium_unlocked_at is null
    and ai_generations_used = 0
    and external_pot_url is null
    and theme_preset = 'classic'
    and welcome_message is null
    and cover_image_url is null
  );

create or replace function public.enforce_list_premium_features()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (select auth.uid()) is not null and new.is_premium = false then
    if new.external_pot_url is not null
       and (tg_op = 'INSERT' or new.external_pot_url is distinct from old.external_pot_url)
    then
      raise exception 'PASS_REQUIRED: le lien de cagnotte externe est réservé au Pass Liste Magique'
        using errcode = '42501';
    end if;

    if new.theme_preset <> 'classic'
       and (tg_op = 'INSERT' or new.theme_preset is distinct from old.theme_preset)
    then
      raise exception 'PASS_REQUIRED: les thèmes visuels sont réservés au Pass Liste Magique'
        using errcode = '42501';
    end if;

    if new.welcome_message is not null
       and (tg_op = 'INSERT' or new.welcome_message is distinct from old.welcome_message)
    then
      raise exception 'PASS_REQUIRED: le mot d''accueil personnalisé est réservé au Pass Liste Magique'
        using errcode = '42501';
    end if;

    if new.cover_image_url is not null
       and (tg_op = 'INSERT' or new.cover_image_url is distinct from old.cover_image_url)
    then
      raise exception 'PASS_REQUIRED: la bannière de couverture est réservée au Pass Liste Magique'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_lists_enforce_premium_features on public.lists;
create trigger trg_lists_enforce_premium_features
  before insert or update of external_pot_url, theme_preset, welcome_message, cover_image_url on public.lists
  for each row execute function public.enforce_list_premium_features();
