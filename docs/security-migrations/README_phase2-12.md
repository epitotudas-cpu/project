# ÉpítőTudás – Security migration source sync (phases 2–12)

These migration files are the source/history copies of changes that have **already been applied** to the production Supabase project `olmavxcmkvvcebgqxohe` on 2026-12-13.

**Do not run or re-apply these migrations against the production project.** This directory is documentation and source-history synchronization, not a deployment instruction.

The SQL files live in `supabase/migrations/` and are intentionally kept as separate, timestamped migrations so the repository preserves their order.

| Phase | Migration | Summary |
|---|---|---|
| 2 | `20261213170622_epitotudas_function_search_path_hardening_phase2.sql` | Harden selected function search paths. |
| 3 | `20261213170842_epitotudas_revoke_anon_auth_only_rpcs_phase3.sql` | Remove anonymous execution from authenticated-only RPCs. |
| 4 | `20261213172059_epitotudas_student_invite_rpc_min_data_trigger_acl_phase4.sql` | Minimize public student-code validation output and restrict trigger-helper execution. |
| 5 | `20261213172354_epitotudas_public_view_counter_scope_phase5.sql` | Scope public view counters to published content and restrict role-helper RPC execution. |
| 6 | `20261213172457_epitotudas_public_rpc_empty_search_path_phase6.sql` | Pin additional public RPC search paths and qualify invitation lookup references. |
| 7 | `20261213173259_epitotudas_reference_upload_intent_authorization_order_phase7.sql` | Run expired-intent cleanup only after authentication, authorization and reference checks. |
| 8 | `20261213173523_epitotudas_partner_reference_storage_authorization_phase8.sql` | Tighten reference Storage writes to editor/partner-admin or intent owner. |
| 9 | `20261213174246_epitotudas_retire_unused_reference_staging_policies_phase9.sql` | Remove obsolete authenticated policies from the unused private staging bucket. |
| 10 | `20261213174548_epitotudas_share_recipient_active_collaboration_scope_phase10.sql` | Limit individual recipient PII and selected-user shares to active expert–partner collaboration. |
| 11 | `20261213175042_epitotudas_partner_invitation_code_entropy_phase11.sql` | Generate new partner invitation codes with 10 cryptographically random characters; existing codes remain valid. |
| 12 | `20261213181727_epitotudas_finalize_reference_image_storage_metadata_guard_phase12.sql` | Require an existing final Storage object whose stored size and declared MIME match the upload intent before inserting the image record. This does not inspect magic bytes. |

The companion frontend update for the fallback invitation-code generator is in `src/services/partnerInvitationService.ts`. It is not part of the SQL migrations.
