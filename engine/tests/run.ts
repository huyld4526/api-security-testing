import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dockerProject } from "../src/isolation/docker-project.js";

// Không glob thư mục scripts. Mỗi tiến trình độc lập, chạy tuần tự và chỉ
// xuất số đếm cùng ID lỗi. Không chuyển stdout/stderr thô của test ra log.
const unit = ["scope", "collection-cases", "input", "variable-resolver", "postman-validation"];
const integration = ["collection", "scope-gateway", "newman-gateway", "runtime-enforcement",
  "newman-normalizer", "result-sanitizer", "execution-api"];
const staticSuites = ["input", "postman-validation", "collection"];
const dockerSuites = ["runtime-enforcement", "newman-normalizer", "result-sanitizer", "execution-api"];
const local = [...unit, ...integration];
// Chạy riêng sau khi đối chiếu mốc GĐ 0–9. Các ca này chỉ dùng fixture bộ nhớ.
const offlineCases = new Map([
  ["approval-source", ["TC-TS-01", "TC-TS-02", "TC-TS-03", "TC-TS-04", "TC-TS-05", "TC-TS-06"]],
  ["target-validator", ["TC-TV-01", "TC-TV-02", "TC-TV-03", "TC-TV-04", "TC-TV-05", "TC-TV-06", "TC-TV-07"]],
  ["scope-policy-validator", [
    "TC-SP-01", "TC-SP-02", "TC-SP-03", "TC-SP-04", "TC-SP-05", "TC-SP-06",
    "TC-SP-07", "TC-SP-08", "TC-SP-09", "TC-SP-10", "TC-SP-11",
  ]],
  ["input-integration", [
    "TC-II-01", "TC-II-02", "TC-II-03", "TC-II-04", "TC-II-05", "TC-II-06",
    "TC-II-07", "TC-II-08", "TC-II-09", "TC-II-10", "TC-II-11", "TC-II-12",
  ]],
  ["execution-plan", [
    "TC-EP-01", "TC-EP-02", "TC-EP-03", "TC-EP-04", "TC-EP-05", "TC-EP-06",
    "TC-EP-07", "TC-EP-08", "TC-EP-09", "TC-EP-10", "TC-EP-11", "TC-EP-12", "TC-EP-13",
  ]],
  ["gateway-runtime", [
    "TC-GR-01", "TC-GR-02", "TC-GR-03", "TC-GR-04", "TC-GR-05",
    "TC-GR-06", "TC-GR-07", "TC-GR-08", "TC-GR-09", "TC-GR-10",
  ]],
]);
const offline = [...offlineCases.keys()];
// Kiểm tra hợp đồng trong bộ nhớ. Không tính trước các TC-GR tích hợp.
const lab = "local-lab";
const labCases = ["TC-LL-01", "TC-LL-02", "TC-LL-03", "TC-LL-04", "TC-LL-05", "TC-LL-06", "TC-LL-07"];
const contract = "runtime-contract";
const contractChecks = ["RC-01", "RC-02", "RC-03", "RC-04", "RC-05", "RC-06", "RC-07"];
const lifecycle = "runtime-lifecycle";
const lifecycleChecks = ["RL-01", "RL-02", "RL-03", "RL-04", "RL-05", "RL-06"];
const runtimeChannel = "runtime-channel";
const hostChecks = ["HC-01", "HC-02", "HC-03", "HC-04", "HC-05", "HC-06", "HC-07", "HC-08", "HC-09",
  "HC-10", "HC-11"];
const runtimeRequest = "runtime-request";
const requestChecks = ["RQ-01", "RQ-02", "RQ-03", "RQ-04", "RQ-05", "RQ-06", "RQ-07", "RQ-08", "RQ-09", "RQ-10",
  "RQ-11", "RQ-12", "RQ-13", "RQ-14"];
const runtimeForwarding = "runtime-forwarding";
const forwardingChecks = [
  "RF-01", "RF-02", "RF-03", "RF-04", "RF-05", "RF-06", "RF-07",
  "RF-08", "RF-09", "RF-10", "RF-11", "RF-12", "RF-13", "RF-14",
  "RF-15", "RF-16", "RF-17", "RF-18", "RF-19", "RF-20", "RF-21", "RF-22", "RF-23",
];
const newmanV2 = "newman-v2";
const newmanV2Cases = [
  "TC-NV-01", "TC-NV-02", "TC-NV-03", "TC-NV-04", "TC-NV-05",
  "TC-NV-06", "TC-NV-07", "TC-NV-08", "TC-NV-09", "TC-NV-10",
];
const transport = "lab-transport";
const receiver = "receiver-evidence";
const receiverCases = ["TC-IE-01", "TC-IE-02"];
const connector = "target-connector";
const connectorCases = ["TC-CT-01", "TC-CT-02", "TC-CT-03", "TC-CT-04"];
const acceptance = "gateway-acceptance";
const acceptanceCases = ["TC-GR-25", "TC-GR-26"];
const channel = "docker-channel";
const channelCases = ["TC-CC-01", "TC-CC-02", "TC-CC-03", "TC-CC-04",
  "TC-CC-05", "TC-CC-06", "TC-CC-07"];
const scenario = "postman-scenario";
const newmanScenario = "newman-scenario";
const v2Approval = "target-v2";
const v2Docker = "execution-v2";
// Bộ kiểm tra công cụ chủ lab chỉ chạy tường minh trên Windows bằng token thường.
const e2eCases = new Map([...offlineCases, ["lab-owner", ["TC-LO-01", "TC-LO-02", "TC-LO-03",
  "TC-LO-04", "TC-LO-05", "TC-LO-06", "TC-LO-07", "TC-LO-08", "TC-LO-09", "TC-LO-10", "TC-LO-11"]],
  [scenario, ["TC-NS-01", "TC-NS-02", "TC-NS-03", "TC-NS-04", "TC-NS-05", "TC-NS-06",
    "TC-NS-07", "TC-NS-08", "TC-NS-09", "TC-NS-10", "TC-NS-11", "TC-NS-12", "TC-NS-13", "TC-NS-14", "TC-NS-15"]],
  [newmanScenario, ["TC-ND-01", "TC-ND-02", "TC-ND-03", "TC-ND-04", "TC-ND-05", "TC-ND-06",
    "TC-ND-07", "TC-ND-08", "TC-ND-09"]],
  [v2Approval, ["TC-VA-01", "TC-VA-02", "TC-VA-03", "TC-VA-04", "TC-VA-05", "TC-VA-06",
    "TC-VA-07", "TC-VA-08", "TC-VA-09", "TC-VA-10", "TC-VA-11",
    "TC-CP-01", "TC-CP-02", "TC-CP-03", "TC-CP-04", "TC-CP-05", "TC-CP-06", "TC-CP-07", "TC-CP-08"]],
  [v2Docker, ["TC-TC-01", "TC-TC-02", "TC-TC-03", "TC-TC-04", "TC-TC-05",
    "TC-TC-06", "TC-TC-07", "TC-TC-08", "TC-TC-09", "TC-TC-10",
    "TC-IN-01", "TC-IN-02", "TC-IN-03", "TC-IN-04", "TC-IN-05"]],
  [lab, labCases], [transport, ["TC-LT-01"]], [channel, channelCases], [contract, contractChecks],
  // Explicit-only ZAP suites. Keep the Newman regression selection and counts unchanged.
  ["zap-api", ["TC-ZA-01", "TC-ZA-02", "TC-ZA-03", "TC-ZA-04", "TC-ZA-05",
    "TC-ZA-06", "TC-ZA-07", "TC-ZA-08", "TC-ZA-09", "TC-ZA-10"]],
  ["zap-docker", ["TC-ZD-01", "TC-ZD-02", "TC-ZD-03", "TC-ZD-04", "TC-ZD-05", "TC-ZD-06"]],
  ["report-contract", ["TC-RC-01", "TC-RC-02", "TC-RC-03", "TC-RC-04", "TC-RC-05", "TC-RC-06", "TC-RC-07",
    "TC-RC-08", "TC-RC-09", "TC-RC-10", "TC-RC-11", "TC-RC-12", "TC-RC-13", "TC-RC-14"]],
  ["schemathesis-api", ["TC-SM-01", "TC-SM-02", "TC-SM-03", "TC-SM-04",
    "TC-SM-05", "TC-SM-06", "TC-SM-07", "TC-SM-08"]],
  ["schemathesis-docker", ["TC-SD-01", "TC-SD-02", "TC-SD-03", "TC-SD-04"]],
  [lifecycle, lifecycleChecks], [runtimeChannel, hostChecks], [runtimeRequest, requestChecks],
  [runtimeForwarding, forwardingChecks], [acceptance, acceptanceCases], [connector, connectorCases],
  [receiver, receiverCases], [newmanV2, newmanV2Cases]]);
// Một tiêu chí có thể cần nhiều kiểm tra. Chỉ dùng ID đã đạt trong lượt chạy
// hiện tại. Không cộng mã nghiệm thu vào số test đã đếm.
const integrationEvidence = {
  "TC-GR-11": ["RF-01", "RF-03"],
  "TC-GR-12": ["RL-01", "HC-01", "HC-04", "HC-05", "HC-06", "HC-08", "HC-10"],
  "TC-GR-13": ["RC-03", "HC-07", "HC-11"],
  "TC-GR-14": ["RQ-01", "RQ-02", "RQ-06", "RQ-11", "RQ-12", "RQ-13", "RQ-14"],
  "TC-GR-15": ["RQ-04", "RQ-05", "RQ-07", "RF-01", "RF-12"],
  "TC-GR-16": ["RC-07", "HC-03", "HC-09", "HC-10", "RF-14"],
  "TC-GR-17": ["HC-02", "RF-02", "RF-03"],
  "TC-GR-18": ["RF-18", "RF-19"],
  "TC-GR-19": ["RF-15", "RF-16", "RF-17"],
  "TC-GR-20": ["RF-08"],
  "TC-GR-21": ["RC-04", "RC-05", "RC-06", "RF-10", "RF-11", "RF-13", "RF-20", "RF-21", "RF-22"],
  "TC-GR-22": ["RF-04"],
  "TC-GR-23": ["RQ-08", "RF-05", "RF-06", "RF-07"],
  "TC-GR-24": ["RL-04", "RL-05", "RL-06", "RF-23"],
};
const verified = new Set<string>();
function attest(criteria: Record<string, string[]>) {
  for (const [id, required] of Object.entries(criteria)) {
    check(required.length > 0 && required.every(test => verified.has(test)), "Thiếu bằng chứng " + id);
    console.log("PASS " + id + " [" + required.join(", ") + "]");
  }
}

const [mode, ...args] = process.argv.slice(2);
const crapi = args.includes("--crapi");
process.env.COMPOSE_DISABLE_ENV_FILE = "1";
process.env.NODE_USE_ENV_PROXY = "0";
delete process.env.ENGINE_LOCAL_EXECUTION_TOKEN;

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function run(name: string, flags: string[] = []) {
  const group = unit.includes(name) ? "unit"
    : name === "portal" || e2eCases.has(name) ? "e2e" : "integration";
  const path = "tests/" + group + "/test-" + name + ".ts";
  check(existsSync(path), "Thiếu " + path);
  if (crapi && staticSuites.includes(name)) flags.push("--crapi");
  console.log("RUN " + name + " " + flags.join(" "));
  const child = spawnSync(process.execPath, ["--import", "tsx", "--test-reporter=tap", path, ...flags], {
    encoding: "utf8", windowsHide: true, maxBuffer: 2 * 1024 * 1024,
  });
  const output = child.stdout ?? "";
  const failed = [...output.matchAll(/^not ok \d+ - ((?:TC-[A-Z]+|RC|RL|HC|RQ|RF)-\d+)/gm)].map(m => m[1]);
  check(child.status === 0, "FAIL " + name + " " + failed.join(" "));
  if (name === "docker-isolation") {
    check(output.includes("PASS network checks before scripts"), "Thiếu bằng chứng mạng");
    if (flags.includes("--network-only")) console.log("PASS isolation");
    else {
      check(output.includes("PASS trusted Postman fixture and backend verification") &&
        output.includes("Newman fixture assertions 5 failed 0"), "Thiếu bằng chứng fixture");
      console.log("PASS isolation, fixture 5/5, Backend verified");
    }
    return 0;
  }
  if (name === "collection") {
    check(output.includes("Final Result: PREFLIGHT PASSED"), "Preflight không đạt");
    console.log("PASS preflight 49/49");
    return 0;
  }
  const passed = Number(output.match(/^(?:# pass |Passed: )(\d+)\s*$/m)?.[1]);
  const total = Number(output.match(/^(?:# tests |Total: )(\d+)\s*$/m)?.[1]);
  check(total > 0 && passed === total, "Thiếu bằng chứng hoặc có ca bị bỏ qua trong " + name);
  const expected = e2eCases.get(name);
  if (expected) {
    const ids = new Set([...output.matchAll(/^ok \d+ - ((?:TC-[A-Z]+|RC|RL|HC|RQ|RF)-\d+)\b/gm)].map(m => m[1]));
    check(total === expected.length && ids.size === total && expected.every(id => ids.has(id)), "Thiếu hoặc trùng ca " + name);
    for (const id of ids) {
      check(!verified.has(id), "Lặp bằng chứng " + id);
      verified.add(id);
    }
  }
  console.log("PASS " + name + " " + passed + "/" + total);
  return passed;
}

async function main() {
  const selection = args.filter(arg => arg !== "--crapi" && arg !== "--docker");
  const single = mode === "suite";
  const integrationGate = single && selection.length === 1 && selection[0] === "gateway-integration";
  check(["unit", "integration", "local", "static", "suite", "network", "docker",
    "e2e", "regression", "all", "build"].includes(mode), "Nhóm kiểm thử không hợp lệ");
  check(single ? integrationGate || selection.length === 1 && [...local, ...e2eCases.keys()].includes(selection[0]) : !selection.length,
    "Chọn đúng một tên bộ được phép bằng npm run test:suite -- <tên>");
  const selected = integrationGate ? [contract] : single ? selection : mode === "unit" ? unit : mode === "integration" ? integration
    : mode === "static" ? staticSuites : mode === "docker" ? dockerSuites
    : ["local", "regression", "all"].includes(mode) ? local : [];
  const e2e = mode === "all" || mode === "e2e";
  const full = ["docker", "regression", "all"].includes(mode);
  const useDocker = args.includes("--docker");
  check(!useDocker || (single && dockerSuites.includes(selection[0])), "Tùy chọn --docker không hợp lệ");
  if (selected.some(s => staticSuites.includes(s))) {
    if (crapi) check(existsSync("tests/collections/crAPI.normalized.json"),
      "Thiếu crAPI.normalized.json cho kiểm tra tĩnh");
    console.log(crapi ? "Static input: crAPI local" : "Static input: synthetic");
  } else check(!crapi, "Tùy chọn --crapi chỉ dành cho kiểm tra tĩnh");

  const runChannel = mode === "all" || mode === "docker" || selected.includes(channel);
  const gatewaySuites = [lifecycle, runtimeChannel, runtimeRequest, runtimeForwarding];
  const runtimeSuites = integrationGate ? gatewaySuites :
    [...gatewaySuites, acceptance, connector, receiver, newmanV2, transport].filter(name =>
      mode === "all" || mode === "docker" || selected.includes(name));
  const scenarioDocker = mode === "all" || mode === "docker" || selected.includes(newmanScenario);
  const tcpDocker = mode === "all" || mode === "docker" || selected.includes(v2Docker);
  const network = full || e2e || useDocker || mode === "network" || runChannel || runtimeSuites.length > 0 || scenarioDocker || tcpDocker;
  if (network || mode === "build") {
    await dockerProject("mock").verifyLocal().catch(() => {
      throw new Error("Cần Docker cục bộ và Compose hợp lệ");
    });
  }
  if (mode === "build") {
    const build = spawnSync("docker", ["compose", "-p", "vnpt-g9-build", "-f", "compose.yaml", "build", "runner"],
      { windowsHide: true, stdio: "inherit" });
    check(build.status === 0, "Docker Build thất bại");
    return;
  }
  let count = 0;
  for (const name of selected) {
    if (name === channel || name === newmanScenario || name === v2Docker || runtimeSuites.includes(name)) continue;
    if (!(full || useDocker) || !dockerSuites.includes(name)) count += run(name);
  }
  if (network) run("docker-isolation", ["--network-only"]);
  if (full) run("docker-isolation");
  if (full || useDocker) {
    for (const name of selected.filter(s => dockerSuites.includes(s))) count += run(name, ["--docker"]);
  }
  if (mode === "regression" || mode === "all") check(count === 227, "Thiếu ca hồi quy GĐ 0–8");
  if (e2e) count += run("portal");
  if (mode === "local" || mode === "all") {
    const baseline = mode === "local" ? 214 : 230;
    check(count === baseline, "Thiếu ca GĐ 0–9");
    console.log("PASS baseline " + count + "/" + baseline);
    for (const name of offline) count += run(name);
  }
  if (mode === "all") check(count === 289, "Thiếu ca qua GĐ 10.7.2");
  if (runChannel) count += run(channel);
  let extra = 0;
  if (mode === "local" || mode === "all") {
    check(count === (mode === "all" ? 296 : 273), "Thiếu baseline GĐ 10.7.3");
    extra += run(contract);
    extra += run(lab);
    extra += run(scenario);
  }
  // Giữ tổng baseline riêng để không tính lại ca hỗ trợ TC-GR.
  let supporting = 0;
  for (const name of runtimeSuites) {
    const checks = run(name);
    if (single) count += checks;
    else supporting += checks;
  }
  if (integrationGate || mode === "all") {
    attest(integrationEvidence);
    console.log("PASS TC-GR-11–24 14/14");
    if (mode === "all") {
      const gateway = [...offlineCases.get("gateway-runtime")!, ...Object.keys(integrationEvidence), ...acceptanceCases];
      check(new Set(gateway).size === 26 && gateway.every(id =>
        Object.hasOwn(integrationEvidence, id) || verified.has(id)), "Thiếu nghiệm thu Gateway");
      console.log("PASS TC-GR-01–26 26/26 (296 baseline + 16 criteria = 312/312)");
    }
  }
  if (supporting) console.log("PASS runtime Docker checks " + supporting + "/" + supporting);
  if (scenarioDocker) extra += run(newmanScenario);
  if (mode === "all") check(count + supporting + extra === 407, "Thiếu ca qua G11");
  if (mode === "local" || mode === "all") extra += run(v2Approval);
  if (tcpDocker) extra += run(v2Docker);
  const total = count + supporting + extra;
  if (total) console.log("PASS total " + total + "/" + total);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
