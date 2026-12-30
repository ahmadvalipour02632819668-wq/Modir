CREATE TABLE public.building_service_contacts(id bigint generated always as identity primary key,building_id integer not null references public.buildings(id),name text not null check(length(btrim(name)) between 1 and 120),service_type text not null check(length(btrim(service_type)) between 1 and 120),phone text not null check(phone ~ '^[+]?[0-9]{7,15}$'),phone2 text check(phone2 is null or phone2 ~ '^[+]?[0-9]{7,15}$'),social_network text check(social_network is null or social_network in ('eitaa','bale','whatsapp','telegram')),social_url text check(social_url is null or (length(social_url)<=500 and social_url ~ '^https://[^[:space:]]+$')),check ((social_network is null) = (social_url is null)),notes text not null default '' check(length(notes)<=2000),history text not null default '' check(length(history)<=2000),active boolean not null default true,created_at timestamptz not null default now());
CREATE INDEX ON public.building_service_contacts(building_id,active,id);
ALTER TABLE public.building_service_contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.building_service_contacts FROM PUBLIC,anon,authenticated;
REVOKE ALL ON SEQUENCE public.building_service_contacts_id_seq FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.app_admin_service_contacts(p_token uuid,p_action text,p_id bigint DEFAULT NULL,p_data jsonb DEFAULT '{}'::jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE me public.accounts;r public.building_service_contacts;result jsonb;
BEGIN
me:=public.bm_admin(p_token);
IF p_action='list' THEN SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.active DESC,c.id DESC),'[]'::jsonb) INTO result FROM public.building_service_contacts c WHERE c.building_id=me.building_id;RETURN result;
ELSIF p_action='delete' THEN DELETE FROM public.building_service_contacts WHERE id=p_id AND building_id=me.building_id RETURNING * INTO r;
ELSIF p_action='save' THEN
IF p_id IS NULL THEN INSERT INTO public.building_service_contacts(building_id,name,service_type,phone,phone2,social_network,social_url,notes,history,active) VALUES(me.building_id,btrim(p_data->>'name'),btrim(p_data->>'service_type'),p_data->>'phone',nullif(p_data->>'phone2',''),nullif(p_data->>'social_network',''),nullif(p_data->>'social_url',''),coalesce(p_data->>'notes',''),coalesce(p_data->>'history',''),coalesce((p_data->>'active')::boolean,true)) RETURNING * INTO r;
ELSE UPDATE public.building_service_contacts SET name=btrim(p_data->>'name'),service_type=btrim(p_data->>'service_type'),phone=p_data->>'phone',phone2=nullif(p_data->>'phone2',''),social_network=nullif(p_data->>'social_network',''),social_url=nullif(p_data->>'social_url',''),notes=coalesce(p_data->>'notes',''),history=coalesce(p_data->>'history',''),active=coalesce((p_data->>'active')::boolean,true) WHERE id=p_id AND building_id=me.building_id RETURNING * INTO r; END IF;
ELSE RAISE EXCEPTION 'عملیات نامعتبر'; END IF;
IF r.id IS NULL THEN RAISE EXCEPTION 'مخاطب پیدا نشد'; END IF;RETURN to_jsonb(r);END $$;
REVOKE ALL ON FUNCTION public.app_admin_service_contacts(uuid,text,bigint,jsonb) FROM PUBLIC,authenticated;
GRANT EXECUTE ON FUNCTION public.app_admin_service_contacts(uuid,text,bigint,jsonb) TO anon;