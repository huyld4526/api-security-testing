import newman from "newman";

export function runNewman(collectionPath: string, environmentPath: string) {
  return new Promise((resolve, reject) => {
    newman.run(
      {
        collection: collectionPath,
        environment: environmentPath,
        reporters: [],
        timeoutRequest: 30000,
        ignoreRedirects: true,
      },
      (error, summary) => {
        if (error) {
          return reject(error);
        }

        if (!summary || !summary.run) {
          return reject(new Error("Newman did not return results"));
        }

        const stats = summary.run.stats;
        const timings = summary.run.timings;

        const totalAssertions = stats.assertions.total;
        const failedAssertions = stats.assertions.failed;

        const started = timings.started;
        const completed = timings.completed;

        if (
          totalAssertions === undefined ||
          failedAssertions === undefined ||
          started === undefined ||
          completed === undefined
        ) {
          return reject(new Error("Incomplete Newman results"));
        }

        // Thu thập kết quả chi tiết từng Request
        const executions = summary.run.executions.map((execution) => {
          const assertions = (execution.assertions ?? []).map((assertion) => ({
            name: assertion.assertion,
            status: assertion.skipped
              ? "SKIPPED"
              : assertion.error
                ? "FAILED"
                : "PASSED",
            error: assertion.error?.message ?? null,
          }));

          const hasFailure = assertions.some(
            (assertion) => assertion.status === "FAILED",
          );

          const hasPassed = assertions.some(
            (assertion) => assertion.status === "PASSED",
          );

          return {
            name: execution.item?.name ?? "Unknown",

            method: execution.request?.method ?? null,

            url: execution.request?.url?.toString() ?? null,

            statusCode: execution.response?.code ?? null,

            responseTime: execution.response?.responseTime ?? null,

            status:
              hasFailure || !execution.response
                ? "FAILED"
                : assertions.length === 0
                  ? "NO_TESTS"
                  : hasPassed
                    ? "PASSED"
                    : "SKIPPED",

            assertions,
          };
        });

        // Trả về kết quả tổng hợp và chi tiết
        resolve({
          status: summary.run.failures.length > 0 ? "FAILED" : "PASSED",

          requests: {
            total: stats.requests.total ?? 0,
            failed: stats.requests.failed ?? 0,
          },

          assertions: {
            total: totalAssertions,
            passed:
              totalAssertions -
              failedAssertions -
              (stats.assertions.pending ?? 0),
            failed: failedAssertions,
            skipped: stats.assertions.pending ?? 0,
          },

          duration: completed - started,

          averageResponseTime: timings.responseAverage ?? null,

          executions,
        });
      },
    );
  });
}
