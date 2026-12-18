# Fresh Migration Ledger Reconciliation — Prompt 07/40

**Target:** `campus_db_fresh_prompt07_20261126`  
**Database identity:** local PostgreSQL 16.9 at `127.0.0.1:55432`  
**Ledger:** `drizzle.__drizzle_migrations`  
**Result:** 47 of 47 journal entries match the runner-generated source fingerprint in journal order. No unknown, duplicate, or missing ledger hashes were observed.  
**Hash contract:** SHA-256 over the JavaScript UTF-8-decoded SQL string, matching `packages/database/migrate.mjs`; this is not a raw-byte hash for migration 0041.

| # | Migration | Journal index | Expected runner fingerprint | Observed ledger fingerprint | Match | Second run |
|---:|---|---:|---|---|---|---|
| 01 | 0000_omniscient_morlun.sql | 0 | `94bd371e5afb66c5d03dd509dd59e6a09bec87002d8372844fe0674c24962689` | `94bd371e5afb66c5d03dd509dd59e6a09bec87002d8372844fe0674c24962689` | MATCH | skipped/already applied |
| 02 | 0001_grey_blue_shield.sql | 1 | `e825458fb3eaad61dfa365cb6aeb010c722ecaac2cf64a6ae10dd66a5eb3ec2a` | `e825458fb3eaad61dfa365cb6aeb010c722ecaac2cf64a6ae10dd66a5eb3ec2a` | MATCH | skipped/already applied |
| 03 | 0002_sweet_ricochet.sql | 2 | `a586303ed9d1938d48f345dcfb6d995ff9f8363b28e51a20c2d34f6e3e30ef8f` | `a586303ed9d1938d48f345dcfb6d995ff9f8363b28e51a20c2d34f6e3e30ef8f` | MATCH | skipped/already applied |
| 04 | 0003_add_check_constraints.sql | 3 | `2ee1194f86739a12deaccf070fe968b08063448b780fbf248d0de73376877dce` | `2ee1194f86739a12deaccf070fe968b08063448b780fbf248d0de73376877dce` | MATCH | skipped/already applied |
| 05 | 0004_add_composite_pkeys.sql | 4 | `8fd99f74de6795aa968a4a2581b67f7f1c5a7b9e9381cf06ca12859c3a3047ac` | `8fd99f74de6795aa968a4a2581b67f7f1c5a7b9e9381cf06ca12859c3a3047ac` | MATCH | skipped/already applied |
| 06 | 0005_add_invitations.sql | 5 | `96fcd56515da3f8bb9e1b2761d6c44f3e7e50b0436a7adcae46e8d32b589a43d` | `96fcd56515da3f8bb9e1b2761d6c44f3e7e50b0436a7adcae46e8d32b589a43d` | MATCH | skipped/already applied |
| 07 | 0006_busy_mentor.sql | 6 | `4d7e6fb1ae6876223e4f235ef9e4406db87f02bf4dd26834273f47451d8e9e6d` | `4d7e6fb1ae6876223e4f235ef9e4406db87f02bf4dd26834273f47451d8e9e6d` | MATCH | skipped/already applied |
| 08 | 0007_academic_permissions.sql | 7 | `7ce8ca6868adcd5ec5980ecc60ac5e6e026f70137d5115d0767f2fc89e6051d4` | `7ce8ca6868adcd5ec5980ecc60ac5e6e026f70137d5115d0767f2fc89e6051d4` | MATCH | skipped/already applied |
| 09 | 0008_crazy_blizzard.sql | 8 | `87fb74a3fdc995771b4896f2076284b4b55e0394731f03c9cfd37922cc4b8318` | `87fb74a3fdc995771b4896f2076284b4b55e0394731f03c9cfd37922cc4b8318` | MATCH | skipped/already applied |
| 10 | 0009_sweet_makkari.sql | 9 | `eb3706e50936bd21319e23f30834400b275610d489528737c43f2284a840d85c` | `eb3706e50936bd21319e23f30834400b275610d489528737c43f2284a840d85c` | MATCH | skipped/already applied |
| 11 | 0010_known_bloodaxe.sql | 10 | `62476f358023f56dbdd203b7cd7d7f7e4c5e871771e6c73f0639cd85579cdfb4` | `62476f358023f56dbdd203b7cd7d7f7e4c5e871771e6c73f0639cd85579cdfb4` | MATCH | skipped/already applied |
| 12 | 0011_red_ricochet.sql | 11 | `5b96639344cd1d5dd6060f13c6fa0b8e424b889b4d2698414844f5dccb9864c9` | `5b96639344cd1d5dd6060f13c6fa0b8e424b889b4d2698414844f5dccb9864c9` | MATCH | skipped/already applied |
| 13 | 0012_greedy_silhouette.sql | 12 | `2ec649baaae1f1ad1e4fe2c46a74213b3ddcf6ba6a7c785f88afbaabe55aa62c` | `2ec649baaae1f1ad1e4fe2c46a74213b3ddcf6ba6a7c785f88afbaabe55aa62c` | MATCH | skipped/already applied |
| 14 | 0013_optimal_spencer_smythe.sql | 13 | `89b4d922ad7a8297466db78851e65189128849456558e3bb06596f33ddb80fdf` | `89b4d922ad7a8297466db78851e65189128849456558e3bb06596f33ddb80fdf` | MATCH | skipped/already applied |
| 15 | 0014_optimal_senator_kelly.sql | 14 | `6bb968ceb608cbec50ad1cdd3909ed9d57eba00fc25701b82ca5ba9ec44c7dd8` | `6bb968ceb608cbec50ad1cdd3909ed9d57eba00fc25701b82ca5ba9ec44c7dd8` | MATCH | skipped/already applied |
| 16 | 0015_true_gauntlet.sql | 15 | `76397eb4adb7894726a028a60148b6a75f8718d3211918527ff70eb8574c67ac` | `76397eb4adb7894726a028a60148b6a75f8718d3211918527ff70eb8574c67ac` | MATCH | skipped/already applied |
| 17 | 0016_quick_arachne.sql | 16 | `f8b87b7b4d23bc2fe95afabc1b2c321bd10ca882ef318cd24d2b923348122183` | `f8b87b7b4d23bc2fe95afabc1b2c321bd10ca882ef318cd24d2b923348122183` | MATCH | skipped/already applied |
| 18 | 0017_content_domain.sql | 17 | `79aab4d84d3d44e3837d3108f87ccebeeda034b19efceb996ab837f5c2e73150` | `79aab4d84d3d44e3837d3108f87ccebeeda034b19efceb996ab837f5c2e73150` | MATCH | skipped/already applied |
| 19 | 0018_notifications.sql | 18 | `e4b4277d26a676db0e710bf6a9696ad5763d2a5dad256c5c1d69e08a3a8eb3c0` | `e4b4277d26a676db0e710bf6a9696ad5763d2a5dad256c5c1d69e08a3a8eb3c0` | MATCH | skipped/already applied |
| 20 | 0019_lowly_ikaris.sql | 19 | `45fe143ba177dd82d52a617355886c148df536779dd55d5b14f0aebe27aca870` | `45fe143ba177dd82d52a617355886c148df536779dd55d5b14f0aebe27aca870` | MATCH | skipped/already applied |
| 21 | 0020_neat_agent_brand.sql | 20 | `c678dcb4b56d4cc5dd60024a6f9a8e2481f7dc6111932b2e48e9884827aee1d2` | `c678dcb4b56d4cc5dd60024a6f9a8e2481f7dc6111932b2e48e9884827aee1d2` | MATCH | skipped/already applied |
| 22 | 0021_database_security_context.sql | 21 | `c36e75406bfa4a1c5c456f46297415e9c5036a5c30b27fb40bc601c68b7a57d0` | `c36e75406bfa4a1c5c456f46297415e9c5036a5c30b27fb40bc601c68b7a57d0` | MATCH | skipped/already applied |
| 23 | 0022_direct_tenant_row_level_security.sql | 22 | `33d74402397ab3566e0481cf836efee1742d54609052b93564bec4118939124e` | `33d74402397ab3566e0481cf836efee1742d54609052b93564bec4118939124e` | MATCH | skipped/already applied |
| 24 | 0023_transitive_tenant_row_level_security.sql | 23 | `b5bfa3815f7c6357b1acf89a469ca6ad41edfab50cbc9b707757ded8fc3e4d42` | `b5bfa3815f7c6357b1acf89a469ca6ad41edfab50cbc9b707757ded8fc3e4d42` | MATCH | skipped/already applied |
| 25 | 0024_identity_self_boundary.sql | 24 | `2e620e008c3606e69e1710400845e256d92fae8a1085dd5e8ff8766d5ff47ba8` | `2e620e008c3606e69e1710400845e256d92fae8a1085dd5e8ff8766d5ff47ba8` | MATCH | skipped/already applied |
| 26 | 0025_postgrest_claim_compatibility.sql | 25 | `1de81124c8531c16c2b7ee25c90b408c1080e04d6b919b15218c0624a8553f1b` | `1de81124c8531c16c2b7ee25c90b408c1080e04d6b919b15218c0624a8553f1b` | MATCH | skipped/already applied |
| 27 | 0026_institution_configuration.sql | 26 | `cf5c8bf7d565d1f52a804af04e5ef68afdade4c99c962f3cdbb71e8e84d265fb` | `cf5c8bf7d565d1f52a804af04e5ef68afdade4c99c962f3cdbb71e8e84d265fb` | MATCH | skipped/already applied |
| 28 | 0027_institution_config_branding_logo.sql | 27 | `7b234d0783d5af3dd9d7da9c7da392f4a3fc18a72a5d2ece336220c538156e2b` | `7b234d0783d5af3dd9d7da9c7da392f4a3fc18a72a5d2ece336220c538156e2b` | MATCH | skipped/already applied |
| 29 | 0028_audit_platform_actor.sql | 28 | `2414c5404f959700f59d57b02059ae2141c3309cbec7a53aea4799d6dfdf6273` | `2414c5404f959700f59d57b02059ae2141c3309cbec7a53aea4799d6dfdf6273` | MATCH | skipped/already applied |
| 30 | 0029_kindly_aurora.sql | 29 | `4eb39fd8c6d60c446c54429838914f5cb0da6455526627809c2c5a973da56353` | `4eb39fd8c6d60c446c54429838914f5cb0da6455526627809c2c5a973da56353` | MATCH | skipped/already applied |
| 31 | 0030_academic_year_rollover.sql | 30 | `2c1546fad7e9996d1c2151d07fd56a24919c80a0d90cc11e6986c7990bb1a192` | `2c1546fad7e9996d1c2151d07fd56a24919c80a0d90cc11e6986c7990bb1a192` | MATCH | skipped/already applied |
| 32 | 0031_calendar_events.sql | 31 | `348516f00067c1982a2c47cbbbe45ce21857ad653dc93ec654fcca6747f5325c` | `348516f00067c1982a2c47cbbbe45ce21857ad653dc93ec654fcca6747f5325c` | MATCH | skipped/already applied |
| 33 | 0032_fresh_marvel_boy.sql | 32 | `8d822cc7e013ab644e78078df6786aba8f2ab36fa7e133ffcd7dccae46341a56` | `8d822cc7e013ab644e78078df6786aba8f2ab36fa7e133ffcd7dccae46341a56` | MATCH | skipped/already applied |
| 34 | 0033_assignment_attachments.sql | 33 | `b9af8a1aa76235a285aa29b3b4bdb08d776447b610dfd1c039443df6feb1f4c0` | `b9af8a1aa76235a285aa29b3b4bdb08d776447b610dfd1c039443df6feb1f4c0` | MATCH | skipped/already applied |
| 35 | 0035_teacher_feedback.sql | 35 | `cdd1694eb92088eb7634567e07636a658473a999cca4ad0432c69a57dabda8bc` | `cdd1694eb92088eb7634567e07636a658473a999cca4ad0432c69a57dabda8bc` | MATCH | skipped/already applied |
| 36 | 0036_prompt1_question_bank.sql | 36 | `2616b702cd131ea854c03570c250c50be070ce6c71f0bba3aead03f5443f1558` | `2616b702cd131ea854c03570c250c50be070ce6c71f0bba3aead03f5443f1558` | MATCH | skipped/already applied |
| 37 | 0037_prompt2_assessment_composition.sql | 37 | `201dff7debd6c45eaba818caf7dcd3f8f28dedea62d33f5b8b553b4351d033a5` | `201dff7debd6c45eaba818caf7dcd3f8f28dedea62d33f5b8b553b4351d033a5` | MATCH | skipped/already applied |
| 38 | 0038_attendance_risk_policy.sql | 38 | `368f5365176eb8161df6461572c1e8ad1f4e8785653ca301196b6eb29125102b` | `368f5365176eb8161df6461572c1e8ad1f4e8785653ca301196b6eb29125102b` | MATCH | skipped/already applied |
| 39 | 0039_attendance_alerts.sql | 39 | `fff265fff128dbf37d32c5b01634caadda773d4c1020888590bab8d23df2e4cf` | `fff265fff128dbf37d32c5b01634caadda773d4c1020888590bab8d23df2e4cf` | MATCH | skipped/already applied |
| 40 | 0040_notification_delivery.sql | 40 | `cdb258cc19bca7f27656442e48b4ae7b3baa230e4f3f839a9d6578eaeceefd32` | `cdb258cc19bca7f27656442e48b4ae7b3baa230e4f3f839a9d6578eaeceefd32` | MATCH | skipped/already applied |
| 41 | 0041_notification_retry_scheduling.sql | 41 | `67473a891076d807503498d644f096a219870dbe81fc5b3970ae66a07f220ddd` | `67473a891076d807503498d644f096a219870dbe81fc5b3970ae66a07f220ddd` | MATCH | skipped/already applied |
| 42 | 0042_support_requests.sql | 42 | `fc588277fc3e5529f49be78cdbd164645177be4d92ae8fbbe0e2d3d90cbc8942` | `fc588277fc3e5529f49be78cdbd164645177be4d92ae8fbbe0e2d3d90cbc8942` | MATCH | skipped/already applied |
| 43 | 0043_soft_quicksilver.sql | 43 | `6e6fc55ab61c9163f8ccd854a1f998b230a80c548d15f83380300af27c0eaa82` | `6e6fc55ab61c9163f8ccd854a1f998b230a80c548d15f83380300af27c0eaa82` | MATCH | skipped/already applied |
| 44 | 0044_audit_check_phase8.sql | 44 | `8fd7536285c41776dad80e71627dfdad3e4b29c3c1a06cffd6e282a8d555eaa4` | `8fd7536285c41776dad80e71627dfdad3e4b29c3c1a06cffd6e282a8d555eaa4` | MATCH | skipped/already applied |
| 45 | 0045_default_year_trigger_repair.sql | 45 | `ba30bb3757685006744a45ea5f1fd2d59d6ea25dd87f65c821aef943951815a2` | `ba30bb3757685006744a45ea5f1fd2d59d6ea25dd87f65c821aef943951815a2` | MATCH | skipped/already applied |
| 46 | 0046_tenant_table_rls_closure.sql | 46 | `62fbc7a9f0b9ca462d9586e8206db57c93d1f53777440aa6b7cbd65d5c40fae2` | `62fbc7a9f0b9ca462d9586e8206db57c93d1f53777440aa6b7cbd65d5c40fae2` | MATCH | skipped/already applied |
| 47 | 0047_assignment_attachments_rls.sql | 47 | `5f37f84a47172fd999114381d622060f0dce35e5ea2f258e80227ce9f7c7f267` | `5f37f84a47172fd999114381d622060f0dce35e5ea2f258e80227ce9f7c7f267` | MATCH | skipped/already applied |

## Reconciliation summary

- Source migrations: **47**; journal entries: **47**; observed ledger records: **47**.
- Distinct observed hashes: **47**; expected/observed ordered pairs matching: **47/47**.
- Missing canonical identities: **0**; additional/unknown hashes: **0**; duplicate hashes: **0**.
- First run: **47 applied, 0 skipped**. Second run: **0 applied, 47 skipped**.
- Migration 0041's observed hash is the runner's UTF-8 string hash and equals its declared alias. The alias did not add a second ledger record. DB-MIG-005 remains open because its test still does not prove a distinct historical digest.
- This clean ledger belongs only to the new local disposable database. It does not explain or authorize changes to the historical `education_platform_dev` row described by DB-MIG-002.
