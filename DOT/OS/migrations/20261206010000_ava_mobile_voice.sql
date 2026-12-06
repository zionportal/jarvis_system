CREATE SCHEMA ava_mobile;
REVOKE ALL ON SCHEMA ava_mobile FROM PUBLIC;
CREATE TABLE ava_mobile.passes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    issued_at timestamptz NOT NULL DEFAULT now(),
    token text NOT NULL,
    endpoint text NOT NULL
);
CREATE TABLE ava_mobile.pairing (digest text PRIMARY KEY);
GRANT USAGE ON SCHEMA ava_mobile TO dot_brain_writer;
GRANT SELECT, INSERT, DELETE ON ava_mobile.passes TO dot_brain_writer;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA ava_mobile TO dot_brain_writer;

CREATE FUNCTION public.ava_mobile_session(pairing text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE result jsonb;
BEGIN
    IF length(pairing) <> 64 OR NOT EXISTS (
        SELECT 1 FROM ava_mobile.pairing WHERE digest = encode(sha256(convert_to(pairing,'UTF8')), 'hex')
    ) THEN RETURN NULL; END IF;
    DELETE FROM ava_mobile.passes WHERE id = (
        SELECT id FROM ava_mobile.passes WHERE issued_at > now() - interval '100 seconds'
        ORDER BY issued_at DESC, id LIMIT 1 FOR UPDATE SKIP LOCKED
    ) RETURNING jsonb_build_object('url',endpoint,'token',token) INTO result;
    RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.ava_mobile_session(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ava_mobile_session(text) TO anon;
NOTIFY pgrst, 'reload schema';
