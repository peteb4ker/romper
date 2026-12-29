// Reusable type definitions for sample management operations

// Generic operation result type for undo/redo operations
export interface OperationResult {
  data?: unknown;
  error?: string;
  /** Something to tell the user about an operation that succeeded */
  notice?: string;
  success: boolean;
}
