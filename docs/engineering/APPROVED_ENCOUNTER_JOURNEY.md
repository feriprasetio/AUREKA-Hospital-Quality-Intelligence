# Approved encounter journey

The approved canonical encounter UI reads exact live links only. The RPC applies patient permissions and source/target unit scope, matches Clinical Pathway and review patient IDs, and restricts consultation to authorized IGD access. It returns at most 200 records, explicit count, source dates and statuses, not raw source data or SIMRS identifiers. Source dates do not prove a clinical sequence. No historical data is modified. Positive authenticated UAT requires an independently reviewed encounter and remains open.
