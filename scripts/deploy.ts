import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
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
import { createConnection, createServer } from "node:net";
import { join, posix as posixPath } from "node:path";
import { Client } from "pg";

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

function paint(value: string, color: string) {
  return process.stdout.isTTY ? `\u001b[${color}m${value}\u001b[0m` : value;
}

function printBanner() {
  const letters = [
    ["#   #", "## ##", "# # #", "#   #", "#   #"], // M
    [" ### ", "#   #", "#   #", "#   #", " ### "], // O
    ["#   #", "#   #", "#   #", " # # ", "  #  "], // V
    ["#####", "  #  ", "  #  ", "  #  ", "#####"], // I
    ["#####", "#    ", "#### ", "#    ", "#####"], // E
    [" ####", "#    ", " ### ", "    #", "#### "], // S
    ["#   #", "#   #", "#####", "#   #", "#   #"], // H
    ["#####", "#    ", "#### ", "#    ", "#####"], // E
    ["#    ", "#    ", "#    ", "#    ", "#####"], // L
    ["#####", "#    ", "#### ", "#    ", "#    "], // F
  ];
  const logo = Array.from({ length: 5 }, (_, row) =>
    letters.map((letter) => letter[row]).join(" ")
  ).join("\n");
  const subtitle = "Deploy in corso";
  const leftPadding = Math.floor((letters.length * 6 - 1 - subtitle.length) / 2);
  console.log(`\n${paint(logo, "1;36")}`);
  console.log(`\n${" ".repeat(leftPadding)}${subtitle}\n`);
}

function run(command: string, args: string[], description?: string, env?: NodeJS.ProcessEnv) {
  console.log(`\n${paint("▶", "36")} ${paint(description ?? `${command} ${args.join(" ")}`, "1;36")}\n`);
  execFileSync(command, args, { stdio: "inherit", ...(env ? { env } : {}) });
}

function getAvailableLocalPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Could not allocate a local port for the SSH tunnel."));
        return;
      }
      server.close((error) => error ? reject(error) : resolve(address.port));
    });
  });
}

function getDatabaseUrlForTunnel(localPort: number) {
  const compose = JSON.parse(execFileSync("docker", ["compose", "config", "--format", "json"], { encoding: "utf8" })) as {
    services?: { web?: { environment?: { DATABASE_URL?: unknown } } };
  };
  const configuredUrl = compose.services?.web?.environment?.DATABASE_URL;
  if (typeof configuredUrl !== "string") {
    throw new Error("Could not read DATABASE_URL from the web Compose service.");
  }

  const databaseUrl = new URL(configuredUrl);
  databaseUrl.hostname = "127.0.0.1";
  databaseUrl.port = String(localPort);
  return databaseUrl.toString();
}

function getLocalMigrationNames() {
  return readdirSync("prisma/migrations", { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

async function getRemoteMigrationState(databaseUrl: string) {
  const client = new Client({ connectionString: databaseUrl });
  try {
    await client.connect();
    const failedResult = await client.query<{ migration_name: string }>(
      'SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NULL AND rolled_back_at IS NULL'
    );
    if (failedResult.rows.length > 0) {
      throw new Error(`Il database ha migrazioni interrotte: ${failedResult.rows.map((row) => row.migration_name).join(", ")}. Deploy annullato.`);
    }
    const appliedResult = await client.query<{ migration_name: string }>(
      'SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL'
    );
    return new Set(appliedResult.rows.map((row) => row.migration_name));
  } finally {
    await client.end();
  }
}

async function withRemoteDatabaseTunnel<T>(callback: (databaseUrl: string) => Promise<T>) {
  if (!PI_HOST) throw new Error("Missing deployment host.");
  const localPort = await getAvailableLocalPort();
  const controlSocket = join(tmpdir(), `ms-ssh-${process.pid}-${localPort}.sock`);
  let tunnelStarted = false;

  try {
    execFileSync("ssh", [
      "-M",
      "-S", controlSocket,
      "-f",
      "-N",
      "-o", "ExitOnForwardFailure=yes",
      "-L", `127.0.0.1:${localPort}:127.0.0.1:5432`,
      PI_HOST,
    ], { stdio: "inherit" });
    tunnelStarted = true;

    let tunnelReady = false;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      tunnelReady = await new Promise<boolean>((resolve) => {
        const socket = createConnection({ host: "127.0.0.1", port: localPort });
        socket.setTimeout(500);
        socket.once("connect", () => { socket.destroy(); resolve(true); });
        socket.once("error", () => { socket.destroy(); resolve(false); });
        socket.once("timeout", () => { socket.destroy(); resolve(false); });
      });
      if (tunnelReady) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    if (!tunnelReady) throw new Error("SSH tunnel to the Raspberry Pi database did not become ready.");

    return await callback(getDatabaseUrlForTunnel(localPort));
  } finally {
    if (tunnelStarted) {
      try {
        execFileSync("ssh", ["-S", controlSocket, "-O", "exit", PI_HOST], { stdio: "ignore" });
      } catch (error) {
        console.warn("Could not close the temporary SSH tunnel cleanly.", error);
      }
    }
    if (existsSync(controlSocket)) {
      try {
        unlinkSync(controlSocket);
      } catch (error) {
        console.warn("Could not remove the temporary SSH control socket.", error);
      }
    }
  }
}

async function getSelectedPendingMigrations(databaseUrl: string, requestedMigrations: string[]) {
    const localMigrations = getLocalMigrationNames();
    const unknownMigrations = requestedMigrations.filter((name) => !localMigrations.includes(name));
    if (unknownMigrations.length > 0) {
      throw new Error(`Migrazioni non presenti in prisma/migrations: ${unknownMigrations.join(", ")}.`);
    }

    const appliedMigrations = await getRemoteMigrationState(databaseUrl);
    const pendingMigrations = localMigrations.filter((name) => !appliedMigrations.has(name));
    const unselectedPendingMigrations = pendingMigrations.filter((name) => !requestedMigrations.includes(name));
    if (unselectedPendingMigrations.length > 0) {
      throw new Error(
        `Deploy annullato: sul Raspberry sono pendenti anche migrazioni non selezionate: ${unselectedPendingMigrations.join(", ")}. ` +
        "Nessuna migrazione è stata applicata."
      );
    }

    const selectedPendingMigrations = pendingMigrations.filter((name) => requestedMigrations.includes(name));
    return selectedPendingMigrations;
}

function showPrismaMigrationStatus(databaseUrl: string, expectedPendingMigrations: string[]) {
  console.log(`\n${paint("▶", "36")} ${paint("Controllo delle migrazioni Prisma pendenti sul Raspberry Pi", "1;36")}\n`);
  let output: string;
  try {
    output = execFileSync("npx", ["prisma", "migrate", "status"], {
      encoding: "utf8",
      env: { ...process.env, DATABASE_URL: databaseUrl },
    });
    process.stdout.write(output);
  } catch (error) {
    const result = error as { status?: number | null; stdout?: Buffer | string; stderr?: Buffer | string };
    const stdout = Buffer.isBuffer(result.stdout) ? result.stdout.toString("utf8") : result.stdout ?? "";
    const stderr = Buffer.isBuffer(result.stderr) ? result.stderr.toString("utf8") : result.stderr ?? "";
    process.stdout.write(stdout);
    process.stderr.write(stderr);

    const allOutput = `${stdout}\n${stderr}`;
    const pendingBlock = allOutput.match(/(?:Following migration have not yet been applied|The migrations? have not yet been applied):\s*([\s\S]*?)(?:\n\s*\n|$)/i)?.[1];
    const reportedPendingMigrations = pendingBlock
      ?.split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => /^\d{14}_[\w-]+$/.test(line))
      .sort() ?? [];
    const expected = [...expectedPendingMigrations].sort();
    const hasDivergence = /not found locally|history[\s\S]*different|failed migration|no migration table/i.test(allOutput);
    const onlyExpectedPending = result.status === 1 && !hasDivergence &&
      expected.length > 0 && reportedPendingMigrations.length === expected.length &&
      reportedPendingMigrations.every((name, index) => name === expected[index]);

    if (!onlyExpectedPending) throw error;
  }
}

async function checkRemoteMigrations(requestedMigrations: string[]) {
  return withRemoteDatabaseTunnel(async (databaseUrl) => {
    const selectedPendingMigrations = await getSelectedPendingMigrations(databaseUrl, requestedMigrations);
    showPrismaMigrationStatus(databaseUrl, selectedPendingMigrations);
    console.log("\nMigrazioni che verranno applicate:");
    if (selectedPendingMigrations.length === 0) {
      console.log("  Nessuna: le migrazioni selezionate risultano già applicate.");
    } else {
      for (const migration of selectedPendingMigrations) console.log(`  - ${migration}`);
    }
    console.log("\nAnteprima completata: il database non è stato modificato e l’app non è stata riavviata.");
  });
}

async function applyRemoteMigrations(requestedMigrations: string[]) {
  return withRemoteDatabaseTunnel(async (databaseUrl) => {
    const selectedPendingMigrations = await getSelectedPendingMigrations(databaseUrl, requestedMigrations);
    console.log(selectedPendingMigrations.length > 0
      ? `Migrazioni selezionate da applicare: ${selectedPendingMigrations.join(", ")}`
      : "Le migrazioni selezionate risultano già applicate; nessuna modifica al database.");
    showPrismaMigrationStatus(databaseUrl, selectedPendingMigrations);
    run(
      "npx",
      ["prisma", "migrate", "deploy"],
      "Applicazione delle migrazioni Prisma pendenti sul Raspberry Pi",
      { ...process.env, DATABASE_URL: databaseUrl }
    );
  });
}

function showProgress(completed: number, total: number) {
  const width = 24;
  const filled = Math.round((completed / total) * width);
  const bar = `${paint("█".repeat(filled), "32")}${paint("░".repeat(width - filled), "90")}`;
  const percent = Math.round((completed / total) * 100);
  console.log(`  ${bar} ${paint(`${percent}%`, "1;33")} (${completed}/${total})`);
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
    "printf '\\n▶ [1/9] Caricamento dell’immagine Docker\\n'",
    `remote_tar=${quote(remoteTar)}`,
    `remote_dump=${quote(remoteDump)}`,
    `remote_backup=${quote(remoteBackup)}`,
    `remote_backup_temp=${quote(remoteBackupTemp)}`,
    `trap 'rm -f -- "$remote_tar" "$remote_dump" "$remote_backup_temp"' EXIT`,
    `docker load -i "$remote_tar"`,
    "printf '\\n▶ [2/9] Avvio e controllo di PostgreSQL\\n'",
    `cd ${quote(REMOTE_DIR)}`,
    "docker compose up -d postgres",
    "health=",
    "attempt=0",
    "printf 'Attendo PostgreSQL: il controllo può richiedere fino a un minuto.\\n'",
    "while [ \"$attempt\" -lt 30 ]; do",
    "  health=$(docker inspect --format '{{.State.Health.Status}}' movieshelf-postgres 2>/dev/null || true)",
    "  [ \"$health\" = healthy ] && break",
    "  if [ $((attempt % 5)) -eq 0 ]; then printf '  PostgreSQL non è ancora pronto...\\n'; fi",
    "  sleep 2",
    "  attempt=$((attempt + 1))",
    "done",
    "if [ \"$health\" != healthy ]; then echo 'PostgreSQL container did not become healthy.' >&2; exit 1; fi",
    "start_web() {",
    "  if ! docker compose up -d --no-deps web; then echo 'Could not start the web container.' >&2; return 1; fi",
    "  web_running=$(docker inspect --format '{{.State.Running}}' movieshelf-web 2>/dev/null || true)",
    "  if [ \"$web_running\" != true ]; then echo 'Web container is not running.' >&2; return 1; fi",
    "}",
    "printf '\\n▶ [3/9] Arresto temporaneo di MovieShelf\\n'",
    "if ! docker compose stop web; then",
    "  echo 'Could not stop the web container; database was not changed.' >&2",
    "  if ! start_web; then echo 'Could not confirm web is running after the failed stop.' >&2; fi",
    "  exit 1",
    "fi",
    "printf '\\n▶ [4/9] Backup di sicurezza del database Raspberry Pi\\n'",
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
    "printf '\\n▶ [5/9] Ricreazione del database locale sul Raspberry\\n'",
    "if ! recreate_database; then",
    "  echo 'Could not recreate the database; attempting rollback.' >&2",
    "  if ! rollback_and_restart_web; then echo 'Automatic recovery did not complete successfully.' >&2; fi",
    "  exit 1",
    "fi",
    "printf '\\n▶ [6/9] Ripristino del database esportato dal computer\\n'",
    "if ! docker exec -i movieshelf-postgres pg_restore -U movieshelf -d movieshelf --no-owner --no-acl < \"$remote_dump\"; then",
    "  echo 'Local database restore failed; attempting rollback.' >&2",
    "  if ! rollback_and_restart_web; then echo 'Automatic recovery did not complete successfully.' >&2; fi",
    "  exit 1",
    "fi",
    "printf '\\n▶ [7/9] Verifica dei dati ripristinati\\n'",
    `verify_database() {`,
    `  if ! remote_counts=$(${remoteCountCommand}); then echo 'Could not verify restored database tables.' >&2; return 1; fi`,
    `  if [ "$remote_counts" != ${quote(localTableCounts)} ]; then echo 'Restored database row counts do not match the local database.' >&2; return 1; fi`,
    "}",
    "if ! verify_database; then",
    "  echo 'Database verification failed; attempting rollback.' >&2",
    "  if ! rollback_and_restart_web; then echo 'Automatic recovery did not complete successfully.' >&2; fi",
    "  exit 1",
    "fi",
    "printf '\\n▶ [8/9] Riavvio di MovieShelf\\n'",
    "if ! start_web; then echo 'Database restore succeeded, but web failed to start.' >&2; exit 1; fi",
    "printf '\\n▶ [9/9] Applicazione pronta\\n'",
    "echo \"Database restore completed; Raspberry Pi backup retained at $remote_backup.\"",
  ].join("\n");
}

async function deploy(withDatabase: boolean, withMigrations: boolean, checkMigrations: boolean, requestedMigrations: string[]) {
  if (!PI_HOST || (!checkMigrations && !REMOTE_DIR)) {
    throw new Error("Missing deployment configuration. Check .env.deploy");
  }
  if (checkMigrations) {
    if (withDatabase || withMigrations) throw new Error("Use --check-migrations on its own.");
    if (requestedMigrations.length === 0) throw new Error("Specify one or more migration names with --migration.");
    await checkRemoteMigrations(requestedMigrations);
    return;
  }
  if (withDatabase && withMigrations) {
    throw new Error("Use either --with-db or --with-migrations, not both.");
  }
  if (withMigrations && requestedMigrations.length === 0) {
    throw new Error("Specify one or more migration names with --migration when using --with-migrations.");
  }
  if (!withMigrations && requestedMigrations.length > 0) {
    throw new Error("--migration requires --with-migrations.");
  }

  printBanner();

  const stages = [
    "Build immagine per Raspberry Pi",
    "Esportazione immagine Docker",
    ...(withDatabase ? ["Backup del database locale"] : []),
    "Trasferimento immagine al Raspberry Pi",
    "Trasferimento configurazione Docker",
    ...(withDatabase ? ["Trasferimento backup locale"] : []),
    ...(withMigrations ? ["Avvio e controllo di PostgreSQL", "Applicazione migrazioni Prisma selezionate"] : []),
    "Aggiornamento applicazione sul Raspberry Pi",
  ];
  let completedStages = 0;
  const runStage = async (label: string, action: () => void | Promise<void>) => {
    console.log(`\n${paint(`[${completedStages + 1}/${stages.length}]`, "1;34")} ${paint(label, "1;37")}`);
    await action();
    completedStages += 1;
    showProgress(completedStages, stages.length);
  };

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
    await runStage(stages[completedStages], () => run("docker", [
      "buildx", "build",
      "--platform", "linux/arm64",
      "-t", LOCAL_IMAGE,
      "--load",
      ".",
    ], "Build dell’immagine Docker per linux/arm64"));

    if (existsSync(TAR_FILE)) unlinkSync(TAR_FILE);
    await runStage(stages[completedStages], () => run("docker", ["save", "-o", TAR_FILE, LOCAL_IMAGE], "Preparazione del file immagine"));

    let localTableCounts: string | null = null;
    if (withDatabase && localDump) {
      await runStage(stages[completedStages], () => {
        localTableCounts = getLocalTableCounts();
        exportLocalDatabaseDump(localDump);
      });
    }

    if (withDatabase || withMigrations) remoteFilesTransferred = true;
    await runStage(stages[completedStages], () => run("scp", [TAR_FILE, `${PI_HOST}:${remoteTar}`], "Copia immagine sul Raspberry Pi"));
    await runStage(stages[completedStages], () => run("scp", ["docker-compose.yml", `${PI_HOST}:${remotePath("docker-compose.yml")}`], "Copia configurazione Docker"));

    if (withDatabase && localDump && localTableCounts) {
      await runStage(stages[completedStages], () => run("scp", [localDump, `${PI_HOST}:${remoteDump}`], "Copia backup del database"));
      await runStage(stages[completedStages], () => run("ssh", [
        PI_HOST,
        buildDatabaseRemoteCommand(
          remoteTar,
          remoteDump,
          remoteBackup,
          remoteBackupTemp,
          localTableCounts
        ),
      ], "Connessione al Raspberry e deploy con ripristino database (potrebbe chiedere la password SSH)"));
    } else if (withMigrations) {
      const prepareRemoteCommand = [
        "set -eu",
        `docker load -i ${shellQuote(remoteTar)}`,
        `rm -f -- ${shellQuote(remoteTar)}`,
        `cd ${shellQuote(REMOTE_DIR)}`,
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
      ].join("\n");
      await runStage(stages[completedStages], () => run("ssh", [PI_HOST, prepareRemoteCommand], "Caricamento immagine e controllo di PostgreSQL"));
      await runStage(stages[completedStages], () => applyRemoteMigrations(requestedMigrations));
      const startWebCommand = `cd ${shellQuote(REMOTE_DIR)} && docker compose up -d --no-deps web`;
      await runStage(stages[completedStages], () => run("ssh", [PI_HOST, startWebCommand], "Riavvio di MovieShelf con la nuova versione"));
    } else {
      const remoteCommand =
        "printf '\\n▶ [1/3] Caricamento immagine Docker\\n' && " +
        `docker load -i ${shellQuote(remoteTar)} && ` +
        `rm -f -- ${shellQuote(remoteTar)} && ` +
        `cd ${shellQuote(REMOTE_DIR)} && ` +
        "printf '\\n▶ [2/3] Aggiornamento container MovieShelf\\n' && " +
        "docker compose up -d --no-deps web && " +
        "printf '\\n▶ [3/3] Applicazione pronta\\n'";
      await runStage(stages[completedStages], () => run("ssh", [PI_HOST, remoteCommand], "Connessione al Raspberry e aggiornamento remoto (potrebbe chiedere la password SSH)"));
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

    if ((withDatabase || withMigrations) && remoteFilesTransferred && !remoteCommandSucceeded) {
      try {
        const remoteTempFiles = withDatabase
          ? `${shellQuote(remoteTar)} ${shellQuote(remoteDump)}`
          : shellQuote(remoteTar);
        run("ssh", [
          PI_HOST,
          `rm -f -- ${remoteTempFiles}`,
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

  console.log(`\n${paint("✅ MovieShelf deploy completato!", "1;32")}\n`);
}

void (async () => {
  const args = process.argv.slice(2);
  const requestedMigrations: string[] = [];
  let withDatabase = false;
  let withMigrations = false;
  let checkMigrations = false;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--with-db") {
      withDatabase = true;
    } else if (argument === "--with-migrations") {
      withMigrations = true;
    } else if (argument === "--check-migrations") {
      checkMigrations = true;
    } else if (argument === "--migration") {
      const migrationName = args[index + 1];
      if (!migrationName || migrationName.startsWith("--")) {
        throw new Error("--migration requires a migration directory name, such as 20261214120000_add_wishlist.");
      }
      requestedMigrations.push(migrationName);
      index += 1;
    } else {
      throw new Error(`Unsupported deployment option: ${argument}`);
    }
  }
  await deploy(withDatabase, withMigrations, checkMigrations, [...new Set(requestedMigrations)]);
})().catch((error) => {
  console.error(`\n${paint("❌ Deploy fallito!", "1;31")}`);
  console.error(error);
  process.exitCode = 1;
});
