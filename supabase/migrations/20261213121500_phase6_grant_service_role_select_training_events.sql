-- PHASE-6: service_role SELECT jogosultsag a public.safety_training_events tablara
-- A safety-training-documents Edge Function create-upload-url aga adminClient (service_role)
-- segitsegevel olvassa az esemeny alapadatait a szerveroldali jogosultsagvizsgalathoz.

BEGIN;

GRANT SELECT ON TABLE public.safety_training_events TO service_role;

COMMIT;
