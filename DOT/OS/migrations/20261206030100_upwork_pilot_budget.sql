CREATE TABLE pantheon.jarvis_pilot_bids (
    opportunity_id uuid PRIMARY KEY REFERENCES pantheon.jarvis_opportunities(id),
    connects integer NOT NULL CHECK(connects BETWEEN 1 AND 15),
    reserved_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE pantheon.jarvis_pilot_bids ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pantheon.jarvis_pilot_bids FROM PUBLIC,anon,authenticated,service_role,dot_brain_writer;
GRANT SELECT ON pantheon.jarvis_pilot_bids TO dot_brain_writer;
CREATE POLICY pilot_budget_read ON pantheon.jarvis_pilot_bids FOR SELECT TO dot_brain_writer USING(true);

CREATE FUNCTION pantheon.reserve_pilot_bid(job uuid, amount integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE previous integer; used integer;
BEGIN
    PERFORM pg_advisory_xact_lock(6722110);
    IF amount IS NULL OR amount NOT BETWEEN 1 AND 15 OR NOT EXISTS
        (SELECT 1 FROM pantheon.jarvis_opportunities WHERE id=job AND source='upwork') THEN
        RAISE EXCEPTION 'Invalid Upwork job or Connects cost';
    END IF;
    SELECT connects INTO previous FROM pantheon.jarvis_pilot_bids WHERE opportunity_id=job;
    SELECT coalesce(sum(connects),0) INTO used FROM pantheon.jarvis_pilot_bids;
    IF previous IS NOT NULL THEN
        IF previous<>amount THEN RAISE EXCEPTION 'Existing reservation has different cost'; END IF;
        RETURN 15-used;
    END IF;
    IF used+amount>15 THEN RAISE EXCEPTION 'Pilot budget exceeded'; END IF;
    INSERT INTO pantheon.jarvis_pilot_bids(opportunity_id,connects) VALUES(job,amount);
    RETURN 15-used-amount;
END $$;
REVOKE ALL ON FUNCTION pantheon.reserve_pilot_bid(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION pantheon.reserve_pilot_bid(uuid,integer) TO dot_brain_writer;
