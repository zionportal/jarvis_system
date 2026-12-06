-- Index genuine historical measurements using a stable series and reporting period.
CREATE TABLE pantheon.channel_metric_observations (
    platform text NOT NULL, account_ref text NOT NULL, resource_ref text NOT NULL,
    metric text NOT NULL, unit text NOT NULL, period_start timestamptz NOT NULL,
    period_end timestamptz NOT NULL, observed_at timestamptz NOT NULL,
    value numeric NOT NULL, source_ref text NOT NULL,
    CHECK (period_end >= period_start),
    PRIMARY KEY(platform,account_ref,resource_ref,metric,unit,period_start,period_end,observed_at)
);
ALTER TABLE pantheon.channel_metric_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pantheon.channel_metric_observations FROM PUBLIC,anon,authenticated,service_role;
CREATE VIEW pantheon.workbench_rankings WITH (security_barrier=true) AS
SELECT observation_id,keyword_and_site_links->>'project' AS project,
       keyword_and_site_links->>'keyword' AS keyword,metric_and_value->>'value' AS position,
       measurement_period_and_checked_date->>'checked_at' AS checked_at,
       source_and_location_device_context_where_available AS context
FROM pantheon."keywordMetricObservations_DB"
WHERE metric_and_value->>'metric'='organic_position' AND keyword_and_site_links->>'client'='Kyle Konet';
REVOKE ALL ON pantheon.workbench_rankings FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON pantheon.workbench_rankings TO dot_brain_writer;
