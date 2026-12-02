export const SOURCE_LIMIT = 32_000
export const INPUT_LIMIT = 8_000

export type RunRequest = {
  sdkUrl: string
  compilerUrl: string
  files: Record<string, string>
  input: string
}

export type RunResponse =
  | { kind: 'status'; message: string }
  | { kind: 'result'; success: boolean; message: string; stdout: string; stderr: string }
