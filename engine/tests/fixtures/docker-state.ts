import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { dockerProject } from "../../src/isolation/docker-project.js";

// Chỉ đọc tên tài nguyên kiểm thử. Không dọn tài nguyên bằng wildcard.
const docker = dockerProject("mock");
export async function containers() {
  return docker.docker("ps", "-a", "--filter", "name=vnpt-g5-", "--format", "{{.Names}}");
}
export async function resources() {
  const names = await containers();
  const volumes = await docker.docker("volume", "ls", "--filter", "name=vnpt-g5-", "--format", "{{.Name}}");
  return [names, volumes].map(list => list.split("\n").sort());
}

export async function checkCleanup(check: (initial: string[]) => Promise<void>) {
  await docker.verifyLocal();
  const before = await resources();
  try {
    await check(before[0]);
  } finally {
    assert(isDeepStrictEqual(await resources(), before), "Tài nguyên Docker thay đổi sau kiểm thử");
  }
}
