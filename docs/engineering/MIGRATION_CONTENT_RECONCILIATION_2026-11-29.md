# Production migration content reconciliation — 2026-11-29
Baseline: `b41b0b343cabb3421b1faf30ed14be3df3e26b1b`. Read-only production ledger; no SQL bodies or patient records in the evidence JSON.

| Metric | Count |
|---|---:|
| Repository migration files | 254 |
| Production ledger entries | 260 |
| Matching version IDs | 125 |
| Files matching reconstructed ledger content | 172 |
| Unique content matches | 171 |
| Ambiguous content matches | 1 |
| Unique content matches at different versions (repository version absent) | 86 |
| Unmatched repository file content | 82 |
| Unmatched production entry content | 87 |

Git blob hash equality proves exact byte equality with one specified reconstruction of the recorded statements, including optional trailing newline or terminator. It does not prove successful historical replay, semantic equivalence, present schema state, or safe ordering. The one ambiguous file `20261113064000` matches two production entries `20261112221028` and `20261112230825`. Do not silently choose one.

## Reproduce
Export the following read-only SQL result as JSON, using the production project and an authorized database operator:
```sql
with raw as (select version,name,cardinality(statements) as parts,array_to_string(statements,E';\n') as sql_body from supabase_migrations.schema_migrations), variants as (select r.version,r.name,r.parts,v.variant,v.body from raw r cross join lateral (values ('joined',r.sql_body),('joined_newline',r.sql_body||E'\n'),('joined_terminator',r.sql_body||E';\n')) v(variant,body)) select version,name,parts,jsonb_object_agg(variant,case when body is not null then encode(extensions.digest(convert_to('blob '||octet_length(body)::text,'UTF8')||decode('00','hex')||convert_to(body,'UTF8'),'sha1'),'hex') end) as blobs from variants group by version,name,parts order by version;
```
Run `node scripts/audit-supabase-migration-content.mjs path/to/export.json`. Nonzero exit on unresolved drift or version aliases is intentional. Historical evidence: `migration-content-evidence-2026-11-29.json`.

Do not replay historical reset/restore/cleanup migrations, change timestamps, or fabricate applied entries. The unmatched 82 files and 87 production entries require statement-level review, schema comparison and isolated restoration before a reconciled baseline may be approved. Existing production migration branch metadata remains separate.
