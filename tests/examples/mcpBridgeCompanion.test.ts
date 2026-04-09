import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";

const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const COMPANION = join(REPO_ROOT, "examples/mcp-bridge-companion/bridge_companion.py");
const FAKE_PRISM = join(REPO_ROOT, "tests/fixtures/mcp-bridge-companion/fake_prism_server.py");
const TOOL_OK = join(REPO_ROOT, "tests/fixtures/mcp-bridge-companion/bridge_tool_ok.py");
const TOOL_FAIL = join(REPO_ROOT, "tests/fixtures/mcp-bridge-companion/bridge_tool_fail.py");
const TOOL_BAD_JSON = join(REPO_ROOT, "tests/fixtures/mcp-bridge-companion/bridge_tool_bad_json.py");
const TOOL_SLEEP = join(REPO_ROOT, "tests/fixtures/mcp-bridge-companion/bridge_tool_sleep.py");

function execFileAsync(command: string, args: string[]) {
  return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    execFile(command, args, { cwd: REPO_ROOT, env: process.env }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(stderr || error.message));
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

function makeClaim(requestId: string, toolName: string) {
  return {
    request_id: requestId,
    source_id: "slack-history",
    client_profile_id: "desktop",
    source_kind: "mcp_bridge",
    project: "knowledge-ingest",
    mode: "sync",
    status: "claimed",
    created_at: "2026-04-08T00:00:00.000Z",
    updated_at: "2026-04-08T00:00:01.000Z",
    claimed_at: "2026-04-08T00:00:01.000Z",
    claimed_by: "bridge-test",
    checkpoint: {
      cursor: "cursor-1"
    },
    request: {
      tool_name: toolName,
      arguments: {
        channel_id: "C12345",
        cursor: "cursor-1",
        limit: "200"
      },
      payload_format: "json",
      operation: "discovery"
    }
  };
}

async function runScenario(toolMappings: Array<Record<string, unknown>>, claims: Array<Record<string, unknown>>) {
  const tempDir = await mkdtemp(join(tmpdir(), "prism-bridge-"));
  const claimPath = join(tempDir, "claims.json");
  const submitPath = join(tempDir, "submits.jsonl");
  const configPath = join(tempDir, "bridge-tools.json");

  await writeFile(claimPath, JSON.stringify(claims, null, 2), "utf8");
  await writeFile(submitPath, "", "utf8");
  await writeFile(
    configPath,
    JSON.stringify({
      prism: {
        command: "python3",
        args: [FAKE_PRISM],
        env: {
          FAKE_PRISM_CLAIM_PATH: claimPath,
          FAKE_PRISM_SUBMIT_PATH: submitPath,
        },
      },
      claimed_by: "bridge-test",
      claim_limit: 5,
      poll_interval_seconds: 1,
      tools: toolMappings,
    }, null, 2),
    "utf8"
  );

  const result = await execFileAsync("python3", [COMPANION, "--config", configPath, "--once"]);
  const submitted = (await readFile(submitPath, "utf8"))
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);

  return {
    ...result,
    submitted,
  };
}

describe("mcp bridge companion example", () => {
  it("submits raw payload on success and preserves the full request contract", async () => {
    const result = await runScenario(
      [{
        tool_name: "slack_history_export",
        command: ["python3", TOOL_OK],
        payload_format: "json",
      }],
      [makeClaim("bridge-1", "slack_history_export")]
    );

    expect(result.stdout).toContain("processed 1 bridge request");
    expect(result.submitted).toHaveLength(1);
    expect(result.submitted[0].request_id).toBe("bridge-1");
    expect(result.submitted[0].payload_format).toBe("json");
    const payload = JSON.parse(String(result.submitted[0].payload));
    expect(payload.messages[0].text).toContain("slack_history_export");
    expect(payload.messages[0].user).toBe("C12345");
    expect(payload.messages[0].request_id).toBe("bridge-1");
  });

  it("submits an error when the mapped command exits non-zero", async () => {
    const result = await runScenario(
      [{
        tool_name: "slack_history_export",
        command: ["python3", TOOL_FAIL],
        payload_format: "json",
      }],
      [makeClaim("bridge-2", "slack_history_export")]
    );

    expect(result.submitted).toHaveLength(1);
    expect(result.submitted[0].request_id).toBe("bridge-2");
    expect(result.submitted[0].error).toContain("bridge tool failed");
  });

  it("submits an error when a json mapping emits malformed stdout", async () => {
    const result = await runScenario(
      [{
        tool_name: "slack_history_export",
        command: ["python3", TOOL_BAD_JSON],
        payload_format: "json",
      }],
      [makeClaim("bridge-3", "slack_history_export")]
    );

    expect(result.submitted).toHaveLength(1);
    expect(result.submitted[0].request_id).toBe("bridge-3");
    expect(result.submitted[0].error).toContain("Malformed json payload");
  });

  it("submits an error when no mapping exists for the claimed tool", async () => {
    const result = await runScenario([], [makeClaim("bridge-4", "slack_history_export")]);

    expect(result.submitted).toHaveLength(1);
    expect(result.submitted[0].request_id).toBe("bridge-4");
    expect(result.submitted[0].error).toContain("No local command mapping configured");
  });

  it("processes multiple claimed requests independently", async () => {
    const result = await runScenario(
      [{
        tool_name: "slack_history_export",
        command: ["python3", TOOL_OK],
        payload_format: "json",
      }],
      [
        makeClaim("bridge-5", "slack_history_export"),
        makeClaim("bridge-6", "slack_history_export"),
      ]
    );

    expect(result.submitted).toHaveLength(2);
    expect(result.submitted.map((entry) => entry.request_id)).toEqual(["bridge-5", "bridge-6"]);
  });

  it("handles an empty claim batch without submitting anything", async () => {
    const result = await runScenario([], []);

    expect(result.stdout).toContain("processed 0 bridge request");
    expect(result.submitted).toHaveLength(0);
  });

  it("submits an error when a mapped command exceeds its timeout", async () => {
    const result = await runScenario(
      [{
        tool_name: "slack_history_export",
        command: ["python3", TOOL_SLEEP],
        payload_format: "json",
        timeout_seconds: 0.1,
      }],
      [makeClaim("bridge-7", "slack_history_export")]
    );

    expect(result.submitted).toHaveLength(1);
    expect(result.submitted[0].request_id).toBe("bridge-7");
    expect(result.submitted[0].error).toContain("Command timed out");
  });
});
