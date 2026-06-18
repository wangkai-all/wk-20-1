import type { NodeOutput, RetryPolicy, ExecutionLogger } from "../types";

export class RetryExecutor {
  lastAttemptCount: number = 0;

  async executeWithRetry(
    fn: () => Promise<NodeOutput>,
    policy: RetryPolicy,
    logger: ExecutionLogger
  ): Promise<NodeOutput> {
    let lastError: Error | undefined;
    let attempt = 0;

    for (attempt = 1; attempt <= policy.maxAttempts; attempt++) {
      try {
        const result = await fn();
        this.lastAttemptCount = attempt;
        return result;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));

        if (attempt < policy.maxAttempts) {
          const delay =
            policy.backoff === "exponential"
              ? policy.delayMs * Math.pow(2, attempt - 1)
              : policy.delayMs;

          logger.warn("Retry attempt", {
            attempt: `${attempt}/${policy.maxAttempts}`,
            delay: `${delay}ms`,
            error: lastError.message,
          });

          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    }

    this.lastAttemptCount = attempt - 1;
    throw lastError ?? new Error("Retry exhausted with unknown error");
  }
}
