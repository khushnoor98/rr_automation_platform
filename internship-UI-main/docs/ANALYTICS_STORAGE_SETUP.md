# Analytics storage and the Lakebase change feed (Bronze)

Set up 2026-10-16. Why: Lakebase CDF only writes to a Unity Catalog catalog whose storage is **external** (not Databricks' default managed storage, which the Free Edition workspace has). So the analytics catalog lives on an S3 bucket we own.

## What exists

| Where | Object | Purpose |
|---|---|---|
| AWS (us-east-2) | S3 bucket `rr-portal-uc-sd-3110` | Storage for the `rr_analytics` catalog. Public access blocked |
| AWS IAM | Policy `rr-portal-uc-access` | Read/write/delete/list on that one bucket, plus `sts:AssumeRole` on the role itself |
| AWS IAM | Role `rr-portal-uc-role` | Trusts only the Unity Catalog master role, with the workspace's external ID, and itself (Databricks requires the self-assume) |
| Databricks | Storage credential `rr_portal_uc_cred` | Wraps the role |
| Databricks | External location `rr_portal_uc_loc` -> `s3://rr-portal-uc-sd-3110/` | Validated by Databricks (write test) |
| Databricks | Catalog `rr_analytics` (root `s3://rr-portal-uc-sd-3110/rr_analytics`) | Bronze / Silver / Gold |
| Databricks | Schema `rr_analytics.bronze` | The 65 `lb_<table>_history` tables written by the feed |
| Lakebase | CDF: `databricks_postgres.rr_portal` -> `rr_analytics.bronze`, Enabled | Streams every insert/update/delete (flushed ~15 s) |
| Lakebase | `REPLICA IDENTITY FULL` on all 65 tables | Required by CDF. Scripts: `server/scripts/set-replica-identity.ts`, `server/scripts/replica-identity-owner.sql` |

## Verified 2026-10-16

A test RR (`e2e-live/masking.mjs`) was created, edited 7 times and deleted. Bronze `lb_rrs_history` held 1 insert, 7 update pre/post image pairs and 1 delete, each within seconds. Starting the feed restarted the database compute once; the endpoint came back ACTIVE.

## Bronze columns

Each history table has the source columns plus `_pg_change_type` (insert, update_preimage, update_postimage, delete), `_pg_lsn`, `_pg_xid`, `_timestamp`, `_sort_by`. Updates appear as a before and an after row. A column add/drop/type change on a source table triggers a full re-snapshot of that table.

## Access and sensitivity

- The feed copies **every table** in `rr_portal` (no table selection exists), so Bronze also holds `lb_users_history` (includes the password hash) and `lb_rr_attachment_blobs_history` (file bytes). **Nothing is granted to anyone but the owner** on `rr_analytics` and `rr_analytics.bronze`. Silver and Gold must never read those two tables, and Gold exposes only id / name / role from users.
- Unity Catalog cannot separate the portal's 7 roles (they are not Databricks identities on Free Edition); the portal server enforces role scoping.

## Cost and cleanup

- AWS account is on a paid plan (no free-plan credits; the phone/card matched a closed account). Expected cost is cents per month (small S3 storage and requests, plus a managed file-event queue created by the external location). A $5 monthly budget alert should exist on the account. Check it.
- To undo: Lakebase CDF tab -> Disable (stops the feed, no compute restart); drop catalog `rr_analytics`, external location, credential; delete the bucket, role and policy; optionally `REPLICA IDENTITY DEFAULT` on the tables.
- The AWS account was created with the Builder-ID-based sign-up first, which fixed the region to Sydney and could not be changed without an irreversible upgrade; a second, standard account was created instead. MFA on the root user is recommended.

## If the feed ever stops

Check the Lakebase CDF tab (Status), the endpoint (`databricks postgres list-endpoints ...`: a disabled/suspended endpoint has happened before, see the Lakebase endpoint note), and that the IAM policy is still attached to the role.
