-- Lakebase Change Data Feed needs REPLICA IDENTITY FULL on every table in the schema.
-- These tables are owned by the login that ran the early migrations, so run this as that login
-- (Lakebase SQL Editor, connected as shravanidhus1@gmail.com). The app role owns the other tables and is handled by
-- scripts/set-replica-identity.ts. Idempotent. To undo: REPLICA IDENTITY DEFAULT.

ALTER TABLE rr_portal."approval_requests" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."arb_meetings" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."arb_numbers" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."bcr_codes" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."chat_messages" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."impact_notifications" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."notifications" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."owned_databases" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_ad_group_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_approval_stages" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_attachments" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_bugfix_impacted_table_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_cicd_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_component_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_current_state" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_dag_attachment_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_dag_file_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_data_dictionary_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_data_path_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_delivery_artifact_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_deployment_property_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_deployment_stages" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_deployment_transitions" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_dfd_reference_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_document_sections" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_es_index_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_final_table_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_impacted_table_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_index_content" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_job_mapping_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_kafka_topic_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_kpi_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_live_tracker" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_members" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_reconciliation_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_related_links" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_sample_data_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_script_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_search_results" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_search_threads" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_search_turns" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_source_table_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_stage_transitions" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_steps" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_summaries" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_table_freq_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_table_sample_rows" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_use_cases" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rr_work_item_links" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."rrs" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."saved_team_members" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."saved_teams" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."source_access_requests" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."stage_role_permissions" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."tops_deployment_info" REPLICA IDENTITY FULL;
ALTER TABLE rr_portal."users" REPLICA IDENTITY FULL;

-- check: every table should report 'f'
SELECT c.relname, c.relreplident FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'rr_portal' AND c.relkind = 'r' AND c.relreplident <> 'f' ORDER BY 1;
