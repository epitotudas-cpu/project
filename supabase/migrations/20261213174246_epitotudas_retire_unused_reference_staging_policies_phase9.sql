-- Phase 9: Retire obsolete authenticated access to the unused staging bucket.
-- The bucket remains private and existing objects are preserved.
DROP POLICY IF EXISTS "Staging bucket authenticated insert" ON storage.objects;
DROP POLICY IF EXISTS "Staging bucket authenticated select" ON storage.objects;
DROP POLICY IF EXISTS "Staging bucket authenticated update" ON storage.objects;
