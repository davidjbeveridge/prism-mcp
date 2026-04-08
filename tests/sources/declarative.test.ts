import { describe, expect, it } from "vitest";

import {
  buildNormalizedSourceDocument,
  getPathValue,
  parsePayload,
  renderTemplate,
} from "../../src/sources/declarative.js";
import type { RegisteredSourceConfig } from "../../src/sources/types.js";

describe("declarative source helpers", () => {
  it("renders simple mustache-style placeholders", () => {
    const rendered = renderTemplate("{{item.id}}:{{checkpoint.cursor}}:{{source.source_id}}", {
      item: { id: "123" },
      checkpoint: { cursor: "cursor-1" },
      source: { source_id: "test-source" },
    });

    expect(rendered).toBe("123:cursor-1:test-source");
  });

  it("extracts dotted paths from nested values", () => {
    expect(getPathValue({ a: { b: ["zero", { c: "value" }] } }, "a.b.1.c")).toBe("value");
  });

  it("parses text, json, and jsonl payloads", () => {
    expect(parsePayload("plain text", "text")).toBe("plain text");
    expect(parsePayload("{\"ok\":true}", "json")).toEqual({ ok: true });
    expect(parsePayload("{\"id\":1}\n{\"id\":2}\n", "jsonl")).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it("builds normalized documents from declarative normalize rules", () => {
    const config: RegisteredSourceConfig = {
      source_id: "cli-source",
      connector_name: "generic_cli",
      source_kind: "cli",
      execution_mode: "cli_command",
      auth_mode: "preauthenticated",
      default_project: "prism-mcp",
      normalize: {
        source_item_id_path: "item.id",
        locator_template: "gh://{{item.id}}",
        title_template: "{{fetch.name}}",
        body_path: "fetch.body",
        updated_at_path: "fetch.updated_at",
        author_path: "fetch.author",
        metadata_paths: {
          team: "fetch.team",
        },
        source_type: "github.issue",
      },
      added_at: "2026-04-01T00:00:00.000Z",
      updated_at: "2026-04-01T00:00:00.000Z",
    };

    const normalized = buildNormalizedSourceDocument(
      config,
      {
        item_id: "fallback",
        locator: "fallback",
        raw_item: { id: "42" },
      },
      {
        raw_payload: {
          name: "Issue 42",
          body: "Body text",
          updated_at: "2026-04-05T00:00:00.000Z",
          author: "octocat",
          team: "platform",
        },
      }
    );

    expect(normalized.source_item_id).toBe("42");
    expect(normalized.locator).toBe("gh://42");
    expect(normalized.title).toBe("Issue 42");
    expect(normalized.body_text).toBe("Body text");
    expect(normalized.source_type).toBe("github.issue");
    expect(normalized.provenance.author).toBe("octocat");
    expect(normalized.provenance.metadata?.team).toBe("platform");
  });
});
