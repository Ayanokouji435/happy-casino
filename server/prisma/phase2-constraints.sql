-- Complete-state invariant: nullable active keys cannot bypass database uniqueness.
ALTER TABLE "PhysicalRound" ADD CONSTRAINT "PhysicalRound_state_check" CHECK (
  ("endedAt" IS NULL AND "durationMs" IS NULL AND "endedById" IS NULL AND "finishReason" IS NULL
    AND "version" = 0 AND "activeTableId" IS NOT NULL AND "activeDealerId" IS NOT NULL
    AND "activeTableId" = "tableId" AND "activeDealerId" = "dealerId")
  OR
  ("endedAt" IS NOT NULL AND "endedById" IS NOT NULL AND "durationMs" IS NOT NULL
    AND "version" = 1 AND "activeTableId" IS NULL AND "activeDealerId" IS NULL
    AND "endedAt" >= "startedAt" AND "durationMs" >= 0
    AND "durationMs" = EXTRACT(EPOCH FROM ("endedAt" - "startedAt")) * 1000)
);
