import { runStaticCollection } from "../engines/newman/newman-runtime.js";
import { RunnerError } from "../engines/newman/newman.types.js";
import { batch, limits, readMessage } from "./plan.js";

// Chỉ một execution cho mỗi tiến trình. Không nhận SDK options hoặc mã script.
const watchdog = setTimeout(() => process.exit(1), limits.execution + 5000);
try {
  const requests = batch.parse(await readMessage());
  const report = await runStaticCollection(requests);
  process.stdout.write(JSON.stringify({ report }));
} catch (error) {
  const code = error instanceof RunnerError ? error.code : "ISOLATION_FAILED";
  process.stdout.write(JSON.stringify({ code }), () => process.exit(0));
} finally {
  clearTimeout(watchdog);
}
