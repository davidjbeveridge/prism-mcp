#!/usr/bin/env node

process.env.PRISM_SUPPRESS_OPTIONAL_ENV_WARNINGS ??= "true";
process.noDeprecation = true;

async function main() {
  const { Command } = await import("commander");
  const { SqliteStorage } = await import("./storage/sqlite.js");
  const { handleVerifyStatus, handleGenerateHarness } = await import("./verification/cliHandler.js");
  const path = await import("path");

  const program = new Command();

  program
    .name("prism")
    .description("Prism Configuration & CLI")
    .version("7.3.1");

  const verifyCmd = program
    .command("verify")
    .description("Manage the verification harness");

  verifyCmd
    .command("status")
    .description("Check the current verification state and view config drift")
    .option("-p, --project <name>", "Project name", path.basename(process.cwd()))
    .option("-f, --force", "Bypass verification failures and drift tracking constraints")
    .option("-u, --user <id>", "User ID for tenant isolation", "default")
    .option("--json", "Emit machine-readable JSON output with stable keys")
    .action(async (options) => {
      const storage = new SqliteStorage();
      await storage.initialize("./prism-local.db");

      try {
        await handleVerifyStatus(storage, options.project, !!options.force, options.user, !!options.json);
      } finally {
        await storage.close();
      }
    });

  verifyCmd
    .command("generate")
    .description("Bless the current ./verification_harness.json as the canonical rubric")
    .option("-p, --project <name>", "Project name", path.basename(process.cwd()))
    .option("-f, --force", "Bypass verification failures and drift tracking constraints")
    .option("-u, --user <id>", "User ID for tenant isolation", "default")
    .option("--json", "Emit machine-readable JSON output with stable keys")
    .action(async (options) => {
      const storage = new SqliteStorage();
      await storage.initialize("./prism-local.db");

      try {
        await handleGenerateHarness(storage, options.project, !!options.force, options.user, !!options.json);
      } finally {
        await storage.close();
      }
    });

  await program.parseAsync(process.argv);
}

void main();
