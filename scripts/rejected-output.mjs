import { Buffer } from 'node:buffer';

// Strict reviews and an audit with findings can both return exit 1 and a
// complete report. Preserve spawn failures, interruptions and other exits.
export function rejectedOutput(error) {
  if (
    !(error instanceof Error) ||
    !('status' in error) ||
    error.status !== 1 ||
    !('stdout' in error)
  )
    throw error;
  const { stdout } = error;
  if ((!Buffer.isBuffer(stdout) && typeof stdout !== 'string') || !stdout.length) throw error;
  return stdout.toString();
}
