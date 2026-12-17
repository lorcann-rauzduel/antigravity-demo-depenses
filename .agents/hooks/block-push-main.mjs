// PreToolUse hook: refuse a git push that targets main.
let input = "";
for await (const chunk of process.stdin) input += chunk;
const call = JSON.parse(input).toolCall ?? {};
const command = String(call.args?.CommandLine ?? call.args?.command ?? JSON.stringify(call.args ?? {}));
const pushesMain = /git\s+push/.test(command) && (/\bmain\b/.test(command) || !/\s\S+\s+\S+/.test(command.replace(/.*git\s+push/, "")));
const decision = pushesMain
  ? { decision: "deny", reason: "Le push sur main est interdit dans ce projet. Pousse une branche et ouvre une pull request." }
  : {};
process.stdout.write(JSON.stringify(decision));
