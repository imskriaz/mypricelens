-- One approved source submission may create at most one entity of either
-- model. Route-level conditional status claims make approval atomic; these
-- indexes provide a final database invariant against duplicate retries.
CREATE UNIQUE INDEX "Shop_sourceSubmissionId_key" ON "Shop"("sourceSubmissionId");
CREATE UNIQUE INDEX "Provider_sourceSubmissionId_key" ON "Provider"("sourceSubmissionId");
