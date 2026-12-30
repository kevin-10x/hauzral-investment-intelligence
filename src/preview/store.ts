// Fail closed; private account records are never read or changed in the preview.
async function unavailable(..._args: unknown[]): Promise<never> {
  throw new Error("Private data storage is disabled in the read-only sample preview.");
}
export const syncUserProfile = unavailable;
export const loadAccountData = unavailable;
export const saveHolding = unavailable;
export const deleteHolding = unavailable;
export const toggleWatchlist = unavailable;
export const saveFinancialRecord = unavailable;
export const deleteFinancialRecord = unavailable;
export const saveCompanyStatement = unavailable;
export const deleteCompanyStatement = unavailable;
export const addProjectFlow = unavailable;
export const deleteProjectFlow = unavailable;
