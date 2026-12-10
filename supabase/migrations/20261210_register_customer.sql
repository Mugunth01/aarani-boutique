-- Customer sign-up from the shop's account drawer. Creates the account if the phone is new;
-- never overwrites an existing customer's details.
create or replace function public.register_customer(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := regexp_replace(coalesce(p ->> 'phone', ''), '\D', '', 'g');
  v_name text := btrim(coalesce(p ->> 'name', ''));
  v_email text := nullif(btrim(coalesce(p ->> 'email', '')), '');
  v_n int;
begin
  if char_length(v_name) not between 2 and 60 then raise exception 'Please enter your name.'; end if;
  if char_length(v_phone) not between 10 and 13 then raise exception 'Please enter a valid phone number.'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'That email address does not look right.'; end if;
  insert into public.customers (name, phone, email, gender, age_group)
  values (v_name, v_phone, v_email,
    case when p ->> 'gender' in ('Woman','Man','Other','Prefer not to say') then p ->> 'gender' end,
    case when p ->> 'age_group' in ('Under 18','18-24','25-34','35-44','45-54','55+') then p ->> 'age_group' end)
  on conflict (phone) do nothing;
  get diagnostics v_n = row_count;
  return jsonb_build_object('created', v_n > 0);
end $$;
revoke all on function public.register_customer(jsonb) from public;
grant execute on function public.register_customer(jsonb) to anon, authenticated;
