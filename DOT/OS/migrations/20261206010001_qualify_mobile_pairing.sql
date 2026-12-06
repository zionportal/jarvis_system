CREATE OR REPLACE FUNCTION public.ava_mobile_session(pairing text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE result jsonb;
BEGIN
    IF length($1) <> 64 OR NOT EXISTS (
        SELECT 1 FROM ava_mobile.pairing WHERE digest = encode(sha256(convert_to($1,'UTF8')), 'hex')
    ) THEN RETURN NULL; END IF;
    DELETE FROM ava_mobile.passes WHERE id = (
        SELECT id FROM ava_mobile.passes WHERE issued_at > now() - interval '100 seconds'
        ORDER BY issued_at DESC, id LIMIT 1 FOR UPDATE SKIP LOCKED
    ) RETURNING jsonb_build_object('url',endpoint,'token',token) INTO result;
    RETURN result;
END;
$$;
