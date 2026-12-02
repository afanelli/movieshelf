import { execFileSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  mkdtempSync,
  openSync,
  rmdirSync,
  statSync,
  unlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, posix as posixPath } from "node:path";

const PI_HOST = process.env.DEPLOY_HOST;
const REMOTE_DIR = process.env.DEPLOY_REMOTE_DIR;

const LOCAL_IMAGE = "movieshelf-web:latest";
const TAR_FILE = "movieshelf-web.tar";
const DB_DUMP_FILE = "movieshelf-local.dump";
const TABLE_COUNTS_QUERY = `
  SELECT json_build_object(
    'Movie', (SELECT COUNT(*) FROM "Movie"),
    'PhysicalEdition', (SELECT COUNT(*) FROM "PhysicalEdition"),
    'Collection', (SELECT COUNT(*) FROM "Collection"),
    'OmdbTitle', (SELECT COUNT(*) FROM "OmdbTitle")
  );
`;

function run(command: string, args: string[]) {
  console.log(`\n▶ ${command} ${args.join(" ")}\n`);
  execFileSync(command, args, { stdio: "inherit" });
}

function shellQuote(value: string) {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function isTableCounts(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const counts = value as Record<string, unknown>;
  return ["Movie", "PhysicalEdition", "Collection", "OmdbTitle"].every(
    (table) => typeof counts[table] === "number"
  );
}

function getLocalTableCounts() {
  const output = execFileSync(
    "docker",
    [
      "compose", "exec", "-T", "postgres",
      "psql", "-U", "movieshelf", "-d", "movieshelf",
      "-v", "ON_ERROR_STOP=1", "-At", "-c", TABLE_COUNTS_QUERY,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }
  ).trim();
  let counts: unknown;

  try {
    counts = JSON.parse(output);
  } catch (error) {
    throw new Error("Could not read local database table counts.", { cause: error });
  }

  if (!isTableCounts(counts)) {
    throw new Error("Local database table counts are incomplete.");
  }

  return output;
}

function exportLocalDatabaseDump(dumpPath: string) {
  const fileDescriptor = openSync(dumpPath, "wx");
  try {
    console.log("\n▶ docker compose exec -T postgres pg_dump -U movieshelf -d movieshelf -Fc\n");
    execFileSync(
      "docker",
      ["compose", "exec", "-T", "postgres", "pg_dump", "-U", "movieshelf", "-d", "movieshelf", "-Fc"],
      { stdio: ["ignore", fileDescriptor, "inherit"] }
    );
  } finally {
    closeSync(fileDescriptor);
  }

  if (!statSync(dumpPath).isFile() || statSync(dumpPath).size === 0) {
    throw new Error("Local database export failed or produced an empty dump.");
  }
}

function buildDatabaseRemoteCommand(
  remoteTar: string,
  remoteDump: string,
  remoteBackup: string,
  remoteBackupTemp: string,
  localTableCounts: string
) {
  if (!REMOTE_DIR) throw new Error("Missing deployment configuration. Check .env.deploy");

  const quote = shellQuote;
  const recreateDatabase = [
    "docker exec movieshelf-postgres psql -U movieshelf -d postgres -v ON_ERROR_STOP=1",
    `-c ${quote("DROP DATABASE IF EXISTS movieshelf WITH (FORCE);")}`,
    `-c ${quote("CREATE DATABASE movieshelf OWNER movieshelf;")}`,
  ].join(" ");
  const remoteCountCommand = [
    "docker exec movieshelf-postgres psql -U movieshelf -d movieshelf",
    "-v ON_ERROR_STOP=1 -At",
    `-c ${quote(TABLE_COUNTS_QUERY)}`,
  ].join(" ");
  const restoreBackup = [
    "docker exec -i movieshelf-postgres pg_restore -U movieshelf -d movieshelf --no-owner --no-acl",
    '< "$remote_backup"',
  ].join(" ");

  return [
    "set -eu",
    `remote_tar=${quote(remoteTar)}`,
    `remote_dump=${quote(remoteDump)}`,
    `remote_backup=${quote(remoteBackup)}`,
    `remote_backup_temp=${quote(remoteBackupTemp)}`,
    `trap 'rm -f -- "$remote_tar" "$remote_dump" "$remote_backup_temp"' EXIT`,
    `docker load -i "$remote_tar"`,
    `cd ${quote(REMOTE_DIR)}`,
    "docker compose up -d postgres",
    "health=",
    "attempt=0",
    "while [ \"$attempt\" -lt 30 ]; do",
    "  health=$(docker inspect --format '{{.State.Health.Status}}' movieshelf-postgres 2>/dev/null || true)",
    "  [ \"$health\" = healthy ] && break",
    "  sleep 2",
    "  attempt=$((attempt + 1))",
    "done",
    "if [ \"$health\" != healthy ]; then echo 'PostgreSQL container did not become healthy.' >&2; exit 1; fi",
    "start_web() {",
    "  if ! docker compose up -d --no-deps web; then echo 'Could not start the web container.' >&2; return 1; fi",
    "  web_running=$(docker inspect --format '{{.State.Running}}' movieshelf-web 2>/dev/null || true)",
    "  if [ \"$web_running\" != true ]; then echo 'Web container is not running.' >&2; return 1; fi",
    "}",
    "if ! docker compose stop web; then",
    "  echo 'Could not stop the web container; database was not changed.' >&2",
    "  if ! start_web; then echo 'Could not confirm web is running after the failed stop.' >&2; fi",
    "  exit 1",
    "fi",
    "create_remote_backup() {",
    "  if [ -e \"$remote_backup\" ] || [ -e \"$remote_backup_temp\" ]; then echo 'Remote backup path already exists; refusing to overwrite it.' >&2; return 1; fi",
    "  if ! docker exec movieshelf-postgres pg_dump -U movieshelf -d movieshelf -Fc > \"$remote_backup_temp\"; then echo 'Could not create the Raspberry Pi database backup.' >&2; return 1; fi",
    "  if [ ! -s \"$remote_backup_temp\" ]; then echo 'Remote database backup is missing or empty.' >&2; return 1; fi",
    "  if ! docker exec -i movieshelf-postgres pg_restore --list < \"$remote_backup_temp\" > /dev/null; then echo 'Raspberry Pi database backup is not a valid custom-format archive.' >&2; return 1; fi",
    "  if ! ln \"$remote_backup_temp\" \"$remote_backup\"; then echo 'Could not preserve the Raspberry Pi database backup.' >&2; return 1; fi",
    "  if [ ! -s \"$remote_backup\" ]; then echo 'Preserved Raspberry Pi database backup is missing or empty.' >&2; rm -f -- \"$remote_backup\"; return 1; fi",
    "}",
    "if ! create_remote_backup; then",
    "  echo 'Database was not changed; restarting web with the original database.' >&2",
    "  if ! start_web; then echo 'Could not restart web with the original database.' >&2; fi",
    "  exit 1",
    "fi",
    `recreate_database() { ${recreateDatabase}; }`,
    "rollback_database() {",
    "  if ! recreate_database; then echo 'Could not recreate the database during rollback.' >&2; return 1; fi",
    `  if ! ${restoreBackup}; then echo 'Could not restore the Raspberry Pi backup.' >&2; return 1; fi`,
    "}",
    "rollback_and_restart_web() {",
    "  if ! rollback_database; then echo \"Rollback failed; preserved backup: $remote_backup. Web remains stopped.\" >&2; return 1; fi",
    "  if ! start_web; then echo 'Previous database was restored, but web could not be restarted.' >&2; return 1; fi",
    "  echo 'Previous database restored from backup and web restarted.'",
    "}",
    "if ! recreate_database; then",
    "  echo 'Could not recreate the database; attempting rollback.' >&2",
    "  if ! rollback_and_restart_web; then echo 'Automatic recovery did not complete successfully.' >&2; fi",
    "  exit 1",
    "fi",
    "if ! docker exec -i movieshelf-postgres pg_restore -U movieshelf -d movieshelf --no-owner --no-acl < \"$remote_dump\"; then",
    "  echo 'Local database restore failed; attempting rollback.' >&2",
    "  if ! rollback_and_restart_web; then echo 'Automatic recovery did not complete successfully.' >&2; fi",
    "  exit 1",
    "fi",
    `verify_database() {`,
    `  if ! remote_counts=$(${remoteCountCommand}); then echo 'Could not verify restored database tables.' >&2; return 1; fi`,
    `  if [ "$remote_counts" != ${quote(localTableCounts)} ]; then echo 'Restored database row counts do not match the local database.' >&2; return 1; fi`,
    "}",
    "if ! verify_database; then",
    "  echo 'Database verification failed; attempting rollback.' >&2",
    "  if ! rollback_and_restart_web; then echo 'Automatic recovery did not complete successfully.' >&2; fi",
    "  exit 1",
    "fi",
    "if ! start_web; then echo 'Database restore succeeded, but web failed to start.' >&2; exit 1; fi",
    "echo \"Database restore completed; Raspberry Pi backup retained at $remote_backup.\"",
  ].join("\n");
}

function deploy(withDatabase: boolean) {
  if (!PI_HOST || !REMOTE_DIR) {
    throw new Error("Missing deployment configuration. Check .env.deploy");
  }

  console.log("🚀 Starting MovieShelf deployment...\n");

  const temporaryDirectory = withDatabase
    ? mkdtempSync(join(tmpdir(), "movieshelf-deploy-"))
    : null;
  const localDump = temporaryDirectory
    ? join(temporaryDirectory, DB_DUMP_FILE)
    : null;
  const timestamp = new Date().toISOString().replaceAll(":", "-");
  const remotePath = (filename: string) => posixPath.join(REMOTE_DIR, filename);
  const remoteTar = remotePath("movieshelf-web.tar");
  const remoteDump = remotePath(`movieshelf-local-${timestamp}.dump`);
  const remoteBackup = remotePath(`movieshelf-before-restore-${timestamp}.dump`);
  const remoteBackupTemp = `${remoteBackup}.pending`;
  let remoteFilesTransferred = false;
  let remoteCommandSucceeded = false;
  let deploymentFailed = false;

  try {
    run("docker", [
      "buildx", "build",
      "--platform", "linux/arm64",
      "-t", LOCAL_IMAGE,
      "--load",
      ".",
    ]);

    if (existsSync(TAR_FILE)) unlinkSync(TAR_FILE);
    run("docker", ["save", "-o", TAR_FILE, LOCAL_IMAGE]);

    let localTableCounts: string | null = null;
    if (withDatabase && localDump) {
      localTableCounts = getLocalTableCounts();
      exportLocalDatabaseDump(localDump);
    }

    if (withDatabase) remoteFilesTransferred = true;
    run("scp", [TAR_FILE, `${PI_HOST}:${remoteTar}`]);
    run("scp", ["docker-compose.yml", `${PI_HOST}:${remotePath("docker-compose.yml")}`]);

    if (withDatabase && localDump && localTableCounts) {
      run("scp", [localDump, `${PI_HOST}:${remoteDump}`]);
      run("ssh", [
        PI_HOST,
        buildDatabaseRemoteCommand(
          remoteTar,
          remoteDump,
          remoteBackup,
          remoteBackupTemp,
          localTableCounts
        ),
      ]);
    } else {
      const remoteCommand =
        `docker load -i ${shellQuote(remoteTar)} && ` +
        `rm -f -- ${shellQuote(remoteTar)} && ` +
        `cd ${shellQuote(REMOTE_DIR)} && ` +
        `docker compose up -d --no-deps web`;
      run("ssh", [PI_HOST, remoteCommand]);
    }

    remoteCommandSucceeded = true;
  } catch (error) {
    deploymentFailed = true;
    throw error;
  } finally {
    let cleanupFailure: unknown;
    let hasCleanupFailure = false;

    try {
      if (existsSync(TAR_FILE)) unlinkSync(TAR_FILE);
    } catch (error) {
      console.error(`Could not remove local transfer file ${TAR_FILE}.`, error);
      cleanupFailure = error;
      hasCleanupFailure = true;
    }

    if (withDatabase && remoteFilesTransferred && !remoteCommandSucceeded) {
      try {
        run("ssh", [
          PI_HOST,
          `rm -f -- ${shellQuote(remoteTar)} ${shellQuote(remoteDump)}`,
        ]);
      } catch (error) {
        console.error("Could not clean remote deployment transfer files.", error);
        cleanupFailure ??= error;
        hasCleanupFailure = true;
      }
    }

    if (withDatabase) {
      if (localDump) {
        try {
          if (existsSync(localDump)) unlinkSync(localDump);
        } catch (error) {
          console.error(`Could not remove local transfer file ${localDump}.`, error);
          cleanupFailure ??= error;
          hasCleanupFailure = true;
        }
      }

      try {
        if (temporaryDirectory && existsSync(temporaryDirectory)) rmdirSync(temporaryDirectory);
      } catch (error) {
        console.error("Could not remove local deployment temporary directory.", error);
        cleanupFailure ??= error;
        hasCleanupFailure = true;
      }
    }

    if (hasCleanupFailure && !deploymentFailed) {
      throw new Error("Deployment completed with transfer-file cleanup errors.", {
        cause: cleanupFailure,
      });
    }
  }

  console.log("\n✅ MovieShelf deployment completed!");
}

try {
  const args = process.argv.slice(2);
  const unsupportedArgs = args.filter((argument) => argument !== "--with-db");
  if (unsupportedArgs.length > 0) {
    throw new Error(`Unsupported deployment option(s): ${unsupportedArgs.join(", ")}`);
  }
  deploy(args.includes("--with-db"));
} catch (error) {
  console.error("\n❌ Deployment failed!");
  console.error(error);
  process.exitCode = 1;
}
