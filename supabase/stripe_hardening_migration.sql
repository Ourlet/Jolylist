-- ============================================================================
-- CadeauBot — Étape 3 Stripe : RPC idempotente + révocation anon/authenticated
-- ============================================================================

create or replace function public.record_stripe_contribution(
  p_stripe_session_id text,
  p_list_id uuid,
  p_target_gift_id uuid,
  p_guest_name text,
  p_guest_message text,
  p_amount_cents integer,
  p_tip_cents integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session_id text := nullif(trim(coalesce(p_stripe_session_id, '')), '');
  v_list record;
  v_target_gift record;
  v_contrib_id uuid;
  v_alloc record;
  v_gift_info record;
  v_allocations jsonb := '[]'::jsonb;
  v_clean_name text;
begin
  if v_session_id is null then
    raise exception 'Identifiant de session Stripe manquant.';
  end if;

  if p_amount_cents is null or p_amount_cents < 100 or p_amount_cents > 500000 then
    raise exception 'Montant de contribution invalide (entre 1 € et 5 000 €).';
  end if;

  if p_tip_cents is null or p_tip_cents < 0 or p_tip_cents > 50000 then
    raise exception 'Montant de pourboire invalide.';
  end if;

  select id, title, slug into v_list
  from public.lists
  where id = p_list_id and status = 'active'
  limit 1;

  if not found then
    raise exception 'Liste introuvable ou inactive.';
  end if;

  if p_target_gift_id is not null then
    select id, title into v_target_gift
    from public.gifts
    where id = p_target_gift_id and list_id = v_list.id
    limit 1;
  end if;

  if v_target_gift.id is null then
    select id, title into v_target_gift
    from public.gifts
    where list_id = v_list.id
    order by position asc, created_at asc
    limit 1;
  end if;

  if v_target_gift.id is null then
    raise exception 'Aucun cadeau disponible dans cette liste.';
  end if;

  v_clean_name := coalesce(nullif(trim(p_guest_name), ''), 'Un proche attentionné');

  insert into public.contributions (
    list_id,
    gift_id,
    guest_name,
    guest_message,
    amount_cents,
    tip_cents,
    stripe_session_id,
    payment_status
  ) values (
    v_list.id,
    v_target_gift.id,
    v_clean_name,
    nullif(trim(coalesce(p_guest_message, '')), ''),
    p_amount_cents,
    p_tip_cents,
    v_session_id,
    'paid'
  )
  on conflict (stripe_session_id) do nothing
  returning id into v_contrib_id;

  if v_contrib_id is null then
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'allocations', '[]'::jsonb
    );
  end if;

  for v_alloc in
    select * from public.allocate_contribution_with_overflow(
      v_list.id,
      v_target_gift.id,
      p_amount_cents
    )
  loop
    select id, title, price_cents, merchant, external_url into v_gift_info
    from public.gifts
    where id = v_alloc.allocated_gift_id;

    v_allocations := v_allocations || jsonb_build_array(
      jsonb_build_object(
        'gift_id', v_alloc.allocated_gift_id,
        'title', coalesce(v_gift_info.title, 'Cadeau'),
        'merchant', coalesce(v_gift_info.merchant, 'Boutique partenaire'),
        'price_cents', coalesce(v_gift_info.price_cents, 0),
        'external_url', v_gift_info.external_url,
        'allocated_cents', v_alloc.allocated_cents,
        'new_status', v_alloc.new_status
      )
    );

    if v_alloc.new_status = 'funded' then
      insert into public.agent_logs (
        list_id,
        gift_id,
        status,
        title,
        detail,
        badge
      ) values (
        v_list.id,
        v_alloc.allocated_gift_id,
        'done',
        format('Palier 100 %% atteint : %s', coalesce(v_gift_info.title, 'Cadeau')),
        format(
          'Cagnotte Stripe confirmée (%s €) par %s. Vérification du meilleur prix chez %s et déclenchement de l''agent d''achat.',
          trim(to_char(coalesce(v_gift_info.price_cents, 0) / 100.0, 'FM999990D00')),
          v_clean_name,
          coalesce(v_gift_info.merchant, 'le marchand')
        ),
        'Palier 100 %'
      );
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'contribution_id', v_contrib_id,
    'list_id', v_list.id,
    'list_title', v_list.title,
    'allocations', v_allocations
  );
end;
$$;

revoke execute on function public.record_stripe_contribution(text, uuid, uuid, text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.record_stripe_contribution(text, uuid, uuid, text, text, integer, integer)
  to service_role;

revoke execute on function public.submit_guest_contribution(text, uuid, text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.submit_guest_contribution(text, uuid, text, text, integer, integer)
  to service_role;
