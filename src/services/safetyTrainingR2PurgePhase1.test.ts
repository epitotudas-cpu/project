import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Pure reference evaluator mirroring the Phase 1 7-day SQL purge eligibility rules
 * so all 14 edge cases can be deterministically unit-tested without live DB or R2 calls.
 */
interface SimulatedDocument {
  id: string;
  event_id: string;
  document_type: 'attendance_sheet_pdf' | 'signed_attendance_scan' | 'supporting_doc';
  storage_path: string;
  delete_status: 'active' | 'deleted';
  created_at: string;
  deleted_at: string | null;
}

interface SimulatedUploadIntent {
  id: string;
  event_id: string;
  storage_path: string;
  status: 'pending' | 'r2_verified' | 'completed' | 'failed' | 'expired';
  created_at: string;
  expires_at: string;
}

function isObjectEligibleForAutoPurge(
  candidate:
    | { kind: 'intent'; intent: SimulatedUploadIntent }
    | { kind: 'document'; document: SimulatedDocument },
  activeDocuments: SimulatedDocument[],
  nowMs: number,
  retentionDays = 7
): boolean {
  const effectiveDays = Math.max(retentionDays, 7);
  const cutoffMs = nowMs - effectiveDays * 24 * 60 * 60 * 1000;

  if (candidate.kind === 'document') {
    const doc = candidate.document;
    // Active documents (attendance_sheet_pdf, signed_attendance_scan, supporting_doc) are NEVER auto-deleted
    if (doc.delete_status !== 'deleted') return false;
    const refTimeMs = new Date(doc.deleted_at ?? doc.created_at).getTime();
    return refTimeMs <= cutoffMs;
  }

  const intent = candidate.intent;
  const effectiveStatus =
    intent.status === 'pending' && new Date(intent.expires_at).getTime() <= nowMs
      ? 'expired'
      : intent.status;

  if (effectiveStatus !== 'expired' && effectiveStatus !== 'failed') {
    return false;
  }

  const hasActiveDoc = activeDocuments.some(
    (d) => d.delete_status === 'active' && d.storage_path === intent.storage_path
  );
  if (hasActiveDoc) return false;

  return new Date(intent.created_at).getTime() <= cutoffMs;
}

describe('Phase 1 R2 7-day automatic purge contracts & eligibility rules', () => {
  const migrationSql = readFileSync(
    resolve(
      process.cwd(),
      'supabase/migrations/20261213160000_phase6_r2_7day_scheduled_purge.sql'
    ),
    'utf8'
  );
  const edgeFnCode = readFileSync(
    resolve(process.cwd(), 'supabase/functions/safety-training-documents/index.ts'),
    'utf8'
  );
  const workflowYaml = readFileSync(
    resolve(process.cwd(), '.github/workflows/r2-scheduled-purge.yml'),
    'utf8'
  );

  const NOW = new Date('2026-12-13T12:00:00.000Z').getTime();
  const daysAgo = (days: number) => new Date(NOW - days * 24 * 60 * 60 * 1000).toISOString();

  it('1-3: rejects 6-day temporary objects and allows 7-day and 8-day expired/failed intents', () => {
    const intent6d: SimulatedUploadIntent = {
      id: 'i-6',
      event_id: 'ev-1',
      storage_path: 'training-docs/p1/ev-1/doc6.pdf',
      status: 'expired',
      created_at: daysAgo(6),
      expires_at: daysAgo(6),
    };
    const intent7d: SimulatedUploadIntent = { ...intent6d, id: 'i-7', created_at: daysAgo(7) };
    const intent8d: SimulatedUploadIntent = { ...intent6d, id: 'i-8', created_at: daysAgo(8) };

    expect(isObjectEligibleForAutoPurge({ kind: 'intent', intent: intent6d }, [], NOW)).toBe(false);
    expect(isObjectEligibleForAutoPurge({ kind: 'intent', intent: intent7d }, [], NOW)).toBe(true);
    expect(isObjectEligibleForAutoPurge({ kind: 'intent', intent: intent8d }, [], NOW)).toBe(true);
  });

  it('4-7 & 14: never auto-deletes active attendance_sheet_pdf, signed_attendance_scan, closed-event docs, or ambiguous supporting_doc', () => {
    const docs: SimulatedDocument[] = [
      {
        id: 'd-pdf',
        event_id: 'ev-closed',
        document_type: 'attendance_sheet_pdf',
        storage_path: 'training-docs/p1/ev-closed/pdf.pdf',
        delete_status: 'active',
        created_at: daysAgo(30),
        deleted_at: null,
      },
      {
        id: 'd-scan',
        event_id: 'ev-closed',
        document_type: 'signed_attendance_scan',
        storage_path: 'training-docs/p1/ev-closed/scan.jpg',
        delete_status: 'active',
        created_at: daysAgo(30),
        deleted_at: null,
      },
      {
        id: 'd-sup',
        event_id: 'ev-open',
        document_type: 'supporting_doc',
        storage_path: 'training-docs/p1/ev-open/sup.pdf',
        delete_status: 'active',
        created_at: daysAgo(30),
        deleted_at: null,
      },
    ];

    for (const doc of docs) {
      expect(isObjectEligibleForAutoPurge({ kind: 'document', document: doc }, docs, NOW)).toBe(
        false
      );
      // Even if a stale intent exists with the same storage_path, active doc blocks it
      expect(
        isObjectEligibleForAutoPurge(
          {
            kind: 'intent',
            intent: {
              id: `i-${doc.id}`,
              event_id: doc.event_id,
              storage_path: doc.storage_path,
              status: 'failed',
              created_at: daysAgo(30),
              expires_at: daysAgo(30),
            },
          },
          docs,
          NOW
        )
      ).toBe(false);
    }
  });

  it('8-13: enforces SQL service_role isolation, active-doc guard, idempotency, retry, and scheduler auth', () => {
    // 8. Event and attendee tables are never deleted by the migration
    expect(migrationSql).not.toMatch(/DELETE\s+FROM\s+public\.safety_training_events/i);
    expect(migrationSql).not.toMatch(/DELETE\s+FROM\s+public\.safety_training_attendees/i);
    expect(migrationSql).not.toMatch(/DELETE\s+FROM\s+public\.audit_logs/i);

    // 9 & 4-7. SQL enforces GREATEST(..., 7) days floor and blocks active documents in all 3 RPCs
    expect(migrationSql).toContain('GREATEST(COALESCE(p_retention_days, 7), 7)');
    expect(migrationSql).toContain("WHERE d.delete_status = 'deleted'");
    expect(migrationSql).toContain("AND d.delete_status = 'active'");
    expect(migrationSql).toContain(
      'Aktív dokumentum fizikailag nem törölhető az R2 tárhelyről.'
    );

    // 10, 11, 13. Uses existing purge queue, ON CONFLICT DO NOTHING idempotency, FOR UPDATE locking, and service_complete_r2_purge retry
    expect(migrationSql).toContain('ON CONFLICT (storage_path)');
    expect(migrationSql).toContain('FOR UPDATE');
    expect(migrationSql).toContain(
      'REVOKE ALL ON FUNCTION public.service_enqueue_expired_r2_purges(integer) FROM PUBLIC, anon, authenticated;'
    );
    expect(migrationSql).toContain(
      'GRANT EXECUTE ON FUNCTION public.service_enqueue_expired_r2_purges(integer) TO service_role;'
    );
    expect(migrationSql).toContain(
      'REVOKE ALL ON FUNCTION public.service_list_due_r2_purges(integer) FROM PUBLIC, anon, authenticated;'
    );
    expect(migrationSql).toContain(
      'GRANT EXECUTE ON FUNCTION public.service_list_due_r2_purges(integer) TO service_role;'
    );

    // 12. Edge Function scheduler requires both R2_PURGE_CRON_SECRET and service_role key via constant-time check
    expect(edgeFnCode).toContain("action === 'run-scheduled-r2-purge'");
    expect(edgeFnCode).toContain('R2_PURGE_CRON_SECRET');
    expect(edgeFnCode).toContain('constantTimeEqual');
    expect(edgeFnCode).toContain('return reply(cors, 401');
    expect(edgeFnCode).toContain('service_enqueue_expired_r2_purges');
    expect(edgeFnCode).toContain('service_list_due_r2_purges');
    expect(edgeFnCode).toContain('service_begin_r2_purge');
    expect(edgeFnCode).toContain('service_complete_r2_purge');

    // Cron workflow uses GitHub Secrets only
    expect(workflowYaml).toContain("cron: '0 3 * * *'");
    expect(workflowYaml).toContain('secrets.R2_PURGE_CRON_SECRET');
    expect(workflowYaml).toContain('secrets.SUPABASE_SERVICE_ROLE_KEY');
  });

  it('1-11 (Audit fixes): verifies 42702 fix, stuck purging recovery, parallel 55P03 lock, r2_failed retry, purged dedupe, and partial failure exit', () => {
    const fixMigrationSql = readFileSync(
      resolve(
        process.cwd(),
        'supabase/migrations/20261213163000_phase6_r2_7day_purge_fixes.sql'
      ),
      'utf8'
    );

    // 1. No ambiguous purge_queue_id in service_begin_r2_purge (42702 fix)
    expect(fixMigrationSql).toContain('UPDATE public.safety_training_document_delete_intents AS di');
    expect(fixMigrationSql).toContain('WHERE di.purge_queue_id = p_queue_id');
    expect(fixMigrationSql).toContain('FOR UPDATE OF di;');
    expect(fixMigrationSql).not.toMatch(/WHERE\s+purge_queue_id\s*=\s*p_queue_id/);

    // 2 & 10. Stuck 'purging' rows without active non-expired 'pending' intent are re-listed and recoverable
    expect(fixMigrationSql).toContain("q.purge_status = 'purging'");
    expect(fixMigrationSql).toContain("di.status = 'pending'");
    expect(fixMigrationSql).toContain('di.expires_at > clock_timestamp()');

    // 3 & 6. Active non-expired 'pending' intent raises 55P03 so parallel schedulers never double-DELETE R2
    expect(fixMigrationSql).toContain("USING ERRCODE = '55P03'");
    expect(edgeFnCode).toContain("beginError.code === '55P03'");
    expect(edgeFnCode).toContain('skipped += 1');

    // 4. r2_failed intent retry transitions cleanly in Edge Function
    expect(edgeFnCode).toContain(".in('status', ['pending', 'r2_failed'])");

    // 5. Already 'purged' objects are excluded from both enqueue INSERT branches
    expect(fixMigrationSql).toContain("AND q.purge_status = 'purged'");
    const purgedChecks = fixMigrationSql.match(/q\.purge_status\s*=\s*'purged'/g) ?? [];
    expect(purgedChecks.length).toBeGreaterThanOrEqual(3); // 2 in enqueue + 1 in begin_r2_purge

    // 7-9. Active documents remain strictly protected in fix migration too
    expect(fixMigrationSql).toContain("AND d.delete_status = 'active'");
    expect(fixMigrationSql).toContain(
      'Aktív dokumentum fizikailag nem törölhető az R2 tárhelyről.'
    );

    // 11. GitHub Actions fails on partial batch errors (failed > 0) even with HTTP 200
    expect(workflowYaml).toContain("jq -e '.success == true and ((.failed // 0) == 0)'");
    expect(workflowYaml).toContain('exit 1');
  });
});
