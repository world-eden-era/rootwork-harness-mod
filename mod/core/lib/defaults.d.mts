// Die Typen zu defaults.mjs, soweit die Tests des Fensters sie brauchen.
export const TYPES: readonly string[]
export const LEVEL_FIELDS: Record<string, { min?: number; max?: number } | undefined>
export const SUPER_BOARD: Record<string, { schluessel: string; standard: string | number }>
export const HARNESS_FIELDS: Record<string, unknown>
export function defaults(): unknown
