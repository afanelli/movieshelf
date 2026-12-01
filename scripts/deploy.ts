import { execFileSync } from "node:child_process";
import { existsSync, unlinkSync } from "node:fs";

const PI_HOST = process.env.DEPLOY_HOST;
const REMOTE_DIR = process.env.DEPLOY_REMOTE_DIR;

const LOCAL_IMAGE = "movieshelf-web:latest";
const TAR_FILE = "movieshelf-web.tar";

if (!PI_HOST || !REMOTE_DIR) {
  throw new Error("Missing deployment configuration. Check .env.deploy");
}

function run(command: string, args: string[]) {
  console.log(`\n▶ ${command} ${args.join(" ")}\n`);
  execFileSync(command, args, { stdio: "inherit" });
}

function deploy() {
  console.log("🚀 Starting MovieShelf deployment...\n");

  // 1. Build Docker image
  run("docker", [
    "buildx", "build",
    "--platform", "linux/arm64",
    "-t", LOCAL_IMAGE,
    "--load",
    ".",
  ]);

  // 2. Export Docker image
  if (existsSync(TAR_FILE)) {
    unlinkSync(TAR_FILE);
  }

  run("docker", ["save", "-o", TAR_FILE, LOCAL_IMAGE]);

  // 3. Transfer image to Raspberry Pi
  const remoteTar = `${REMOTE_DIR}/movieshelf-web.tar`;
  run("scp", [TAR_FILE, `${PI_HOST}:${remoteTar}`]);
  run("scp", ["docker-compose.yml", `${PI_HOST}:${REMOTE_DIR}/docker-compose.yml`]);

  // 4. Load image and restart application
  const remoteCommand =
    `docker load -i ${remoteTar} && ` +
    `rm -f ${remoteTar} && ` +
    `cd ${REMOTE_DIR} && ` +
    `docker compose up -d --no-deps web`;

  run("ssh", [PI_HOST, remoteCommand]);

  console.log("\n✅ MovieShelf deployment completed!");
}

try {
  deploy();
} catch (error) {
  console.error("\n❌ Deployment failed!");
  process.exitCode = 1;
}
