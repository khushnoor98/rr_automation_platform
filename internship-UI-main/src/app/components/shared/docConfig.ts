// Rules of the RR Document that more than one component needs to agree on.

/** Retention beyond this many days needs the business owner's approval mail (Databricks release-note template, 2.6).
 *  The portal used 365 before; change this one number if the in-charge says otherwise. */
export const RETENTION_APPROVAL_DAYS = 7;

export const RETENTION_QUESTION = `Retention more than ${RETENTION_APPROVAL_DAYS} days?`;
export const RETENTION_YES_TEXT = `over ${RETENTION_APPROVAL_DAYS} days`;
export const RETENTION_NO_TEXT = `${RETENTION_APPROVAL_DAYS} days or less`;

export const CLUSTER_SIZES = ["Small", "Medium", "Large"] as const;
export const ARB_CLUSTER_TYPES = ["Small", "Medium", "Large", "Serverless"] as const;
export const YES_NO = ["Yes", "No"] as const;
export const YES_NO_NA = ["Yes", "No", "NA"] as const;
