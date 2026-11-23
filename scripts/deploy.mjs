// Avaldamine nii, et lehe jaluses olev versioon vastab avalikule koodile GitHubis.
// Keeldub, kui on commit'imata muudatusi või kui commit pole veel GitHubi saadetud.
import { execSync } from 'node:child_process';

const sh = (cmd) => execSync(cmd, { encoding: 'utf8' }).trim();

if (sh('git status --porcelain')) {
  console.error("Avaldamine katkestatud: commit'imata muudatused. Tee enne commit ja push.");
  process.exit(1);
}
const head = sh('git rev-parse HEAD');
sh('git fetch origin --quiet');
if (!sh(`git branch -r --contains ${head}`).includes('origin/')) {
  console.error('Avaldamine katkestatud: commit pole GitHubis. Tee enne push.');
  process.exit(1);
}
console.log(`Avaldan versiooni ${head.slice(0, 7)}`);
execSync(`npx wrangler deploy --var VERSION:${head}`, { stdio: 'inherit' });
