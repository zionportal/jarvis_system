-- Intake is deliberately restricted to Jarvis's opportunity records.
CREATE TABLE pantheon.jarvis_opportunities (
    id uuid PRIMARY KEY,
    source text NOT NULL CHECK (source IN ('upwork','kyle')),
    family text NOT NULL,
    title text NOT NULL,
    evidence text NOT NULL,
    source_ref text NOT NULL,
    first_seen timestamptz NOT NULL DEFAULT now(),
    last_seen timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE pantheon.jarvis_market_events (
    opportunity_id uuid NOT NULL REFERENCES pantheon.jarvis_opportunities(id),
    kind text NOT NULL CHECK (kind IN ('offer','declined','accepted','paid','cost','delivered','refunded')),
    receipt text NOT NULL CHECK (length(trim(receipt))>0),
    usd numeric(12,2),
    occurred_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (opportunity_id,kind,receipt),
    CHECK (CASE WHEN kind IN ('paid','cost','refunded') THEN usd IS NOT NULL AND usd>0 ELSE usd IS NULL END)
);
CREATE UNIQUE INDEX jarvis_financial_receipts ON pantheon.jarvis_market_events(kind,receipt) WHERE usd IS NOT NULL;
ALTER TABLE pantheon.jarvis_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE pantheon.jarvis_market_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pantheon.jarvis_opportunities,pantheon.jarvis_market_events FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON pantheon.jarvis_opportunities TO dot_brain_writer;
GRANT UPDATE(title,evidence,source_ref,last_seen) ON pantheon.jarvis_opportunities TO dot_brain_writer;
GRANT SELECT ON pantheon.jarvis_market_events TO dot_brain_writer;
CREATE POLICY jarvis_read ON pantheon.jarvis_opportunities FOR SELECT TO dot_brain_writer USING(true);
CREATE POLICY jarvis_add ON pantheon.jarvis_opportunities FOR INSERT TO dot_brain_writer WITH CHECK(true);
CREATE POLICY jarvis_refresh ON pantheon.jarvis_opportunities FOR UPDATE TO dot_brain_writer USING(true) WITH CHECK(true);
CREATE POLICY jarvis_outcomes ON pantheon.jarvis_market_events FOR SELECT TO dot_brain_writer USING(true);
CREATE VIEW pantheon.jarvis_kyle_work WITH (security_barrier=true) AS
SELECT id,work_id_and_title->>'title' AS title,status,next_action_and_last_update->>'next_action' AS next_action
FROM pantheon."workAndHandoffs_DB" WHERE work_id_and_title->>'client'='Kyle Konet';
REVOKE ALL ON pantheon.jarvis_kyle_work FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON pantheon.jarvis_kyle_work TO dot_brain_writer;
