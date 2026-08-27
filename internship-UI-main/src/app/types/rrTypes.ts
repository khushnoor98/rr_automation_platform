// rrTypes.ts
// Domain types for Release Request data.
// BaseRRFields captures the common identifier fields shared by all RR variants;
// each concrete type extends it with variant-specific additions.

export interface BaseRRFields {
  title: string;
  areaPath: string;
  iteration: string;
}

export interface NormalRRFields extends BaseRRFields {
  userStoryId: string;
  featureId: string;
  taskId: string;
  arbNumber: string;
  useCaseNumber: string;
}

export interface MinorRRFields extends BaseRRFields {
  parentReleaseNumber: string;
  parentBusinessUseCase: string;
  regularisedCase?: string;
  regularisedByTops?: string;
}

export interface BugFixRRFields extends BaseRRFields {
  parentReleaseNumber: string;
  parentBusinessUseCase: string;
}

// RRSubmissionData is the shape passed to the approval flow.
// taskType discriminates between RR variants at runtime.
export interface RRSubmissionData extends BaseRRFields {
  taskType: string;
}
