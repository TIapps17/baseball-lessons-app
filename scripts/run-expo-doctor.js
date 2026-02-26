const { spawnSync } = require("node:child_process");

const env = { ...process.env };

for (const key of Object.keys(env)) {
  if (key.toLowerCase().startsWith("npm_")) {
    delete env[key];
  }
}

const result = spawnSync("npm exec expo-doctor", {
  env,
  shell: true,
  stdio: "inherit",
});

if (result.error) {
  console.error(result.error.message);
}

process.exit(result.status ?? 1);
