import { once } from "node:events";
import { createApp } from "../../src/api/app.js";
import { withTcpReceiver } from "./tcp-target.js";

async function demo() {
  const token = process.env.ENGINE_V2_EXECUTION_TOKEN;
  delete process.env.ENGINE_V2_EXECUTION_TOKEN;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new Error();
  let stop!: () => void;
  const finished = new Promise<void>(resolve => { stop = resolve; });
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  const expiry = setTimeout(stop, 55 * 60_000);
  const options = { ingress: process.argv.includes("--ingress") };
  try {
    await withTcpReceiver(false, async plain => withTcpReceiver(true, async secure => {
      const directory = { subjectId: "portal-demo", read: () => [plain.approval, secure.approval] };
      const server = createApp(undefined, undefined, { token, directory }).listen(3001, "127.0.0.1");
      server.headersTimeout = 10000;
      server.requestTimeout = 30000;
      await once(server, "listening");
      console.log("V2_DEMO_READY");
      process.stdin.once("data", stop);
      await finished;
      process.stdin.pause();
      await new Promise<void>(done => server.close(() => done()));
    }, options), options);
    console.log("V2_DEMO_STOPPED");
  } finally { clearTimeout(expiry); }
}

demo().catch(() => { console.error("V2_DEMO_FAILED"); process.exitCode = 1; });
