// Live script executions - what to show, and when to stop showing it.
//
// The server keeps a list of executions and re-broadcasts all of it on every
// change. That is what lets a phone that joins mid-run see work already in
// flight, and it is also why the rules below exist: the raw list is a server
// bookkeeping structure, not a display list.
//
// Three of the rules come straight from the desktop (ShowTrakServer's
// client-list.ts), because an operator watching the same run on both should see
// the same thing appear and disappear at the same moments.
//
// Pure, so the dismissal logic can be tested without waiting five seconds.

import type { ScriptExecutionView } from '@showtrak/server-sdk';

// The SDK's own rule (1.8.0), re-exported so the panel and its tests share one
// definition with the desktop: a failed script run or integrated event, never
// housekeeping.
import { IsRetryableExecution } from '@showtrak/server-sdk';

export { IsRetryableExecution };

/**
 * Script deployment, which the server runs for itself on connect.
 *
 * Matched by name because that is the only thing distinguishing it on the wire -
 * `Internal` also covers integrated actions, which an operator DID ask for and
 * should see. The desktop suppresses it by the same name, and for the same
 * reason: a progress bar for housekeeping nobody requested, appearing every time
 * a client connects, teaches people to ignore the panel.
 */
export const DEPLOYMENT_SCRIPT_NAME = 'Deploying Scripts';

/** How long a finished batch stays on screen. The desktop's 5s. */
export const SETTLED_DISMISS_MS = 5000;

/**
 * Has this execution stopped?
 *
 * Queued and running are BOTH `Pending` - the server has no separate running
 * state - so this is the only reliable "is it over" test. Reading running-ness
 * off the status instead would report a client's whole backlog as in progress.
 */
export function IsSettled(execution: ScriptExecutionView): boolean {
  return execution.Status !== 'Pending';
}

/** Is it queued behind other work rather than actually executing? */
export function IsQueued(execution: ScriptExecutionView): boolean {
  return execution.Status === 'Pending' && /queued/i.test(execution.StatusText || '');
}

/**
 * The executions worth putting on screen.
 *
 * Optionally narrowed to one client, for the panel on that client's own page -
 * matched on UUID rather than slug because that is what an execution carries,
 * and a client can be re-slugged mid-run.
 */
export function VisibleExecutions(
  executions: readonly ScriptExecutionView[],
  options: { clientUuid?: string | null } = {}
): ScriptExecutionView[] {
  const Wanted = options.clientUuid;
  return executions.filter((Execution) => {
    if ((Execution.Script?.Name || '').trim() === DEPLOYMENT_SCRIPT_NAME) return false;
    if (Wanted && Execution.Client?.UUID !== Wanted) return false;
    return true;
  });
}

/**
 * Whether the panel should start its dismissal countdown.
 *
 * Only once EVERY execution has settled - success or failure alike. A batch
 * where four machines are done and the fifth is still going is not finished, and
 * hiding it would take away the one thing the operator is waiting on.
 */
export function AllSettled(executions: readonly ScriptExecutionView[]): boolean {
  return executions.length > 0 && executions.every(IsSettled);
}

/**
 * Whether the panel should close itself once the batch is over.
 *
 * Only a clean finish does. A batch with a failure stays up until the operator
 * closes it, as the desktop's panel does: a failure that vanishes after five
 * seconds is one nobody saw, and the Retry button goes with it.
 */
export function ShouldAutoDismiss(executions: readonly ScriptExecutionView[]): boolean {
  return AllSettled(executions) && !executions.some((Execution) => Execution.Status === 'Failed');
}

/** The RequestIDs of the failures the server would retry, in panel order. */
export function RetryableRequestIds(executions: readonly ScriptExecutionView[]): string[] {
  return executions
    .filter((Execution) => IsRetryableExecution(Execution) && !!Execution.RequestID)
    .map((Execution) => Execution.RequestID);
}

export interface ExecutionSummary {
  total: number;
  running: number;
  failed: number;
  completed: number;
  /** One line for the panel header. */
  label: string;
}

/**
 * Roll a batch up into a sentence.
 *
 * Failures are named first and always, even when most of the batch succeeded:
 * "18 of 20 done" reads as success, and the two that did not is the only part
 * anybody has to act on.
 */
export function SummariseExecutions(executions: readonly ScriptExecutionView[]): ExecutionSummary {
  const Total = executions.length;
  const Failed = executions.filter((Execution) => Execution.Status === 'Failed').length;
  const Completed = executions.filter((Execution) => Execution.Status === 'Completed').length;
  const Running = Total - Failed - Completed;

  let Label: string;
  if (Running > 0) {
    Label = Failed > 0 ? `${Running} running · ${Failed} failed` : `${Running} running`;
  } else if (Failed > 0) {
    Label = Completed > 0 ? `${Failed} failed · ${Completed} done` : `${Failed} failed`;
  } else {
    Label = `${Completed} done`;
  }

  return { total: Total, running: Running, failed: Failed, completed: Completed, label: Label };
}

/** How an execution should read on its own row. */
export function DescribeExecution(execution: ScriptExecutionView): string {
  if (execution.Status === 'Failed') return execution.Error?.trim() || 'Failed';
  if (execution.Status === 'Completed') {
    const Ms = execution.Timer?.Duration;
    return typeof Ms === 'number' && Number.isFinite(Ms) ? `Done in ${FormatMs(Ms)}` : 'Done';
  }
  return (execution.StatusText || '').trim() || 'Running';
}

/** Short duration, in the units a person would say out loud. */
export function FormatMs(ms: number): string {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`;
  const Seconds = ms / 1000;
  if (Seconds < 60) return `${Seconds.toFixed(Seconds < 10 ? 1 : 0)}s`;
  const Minutes = Math.floor(Seconds / 60);
  return `${Minutes}m ${Math.round(Seconds % 60)}s`;
}

/** The label for whichever machine an execution is against. */
export function ExecutionClientLabel(execution: ScriptExecutionView): string {
  const Client = execution.Client;
  return (
    (Client?.Nickname || '').trim() ||
    (Client?.Hostname || '').trim() ||
    (Client?.UUID || '').trim() ||
    'Unknown client'
  );
}
