import { getProductRepoStatuses } from "../src/guards/product-repos.js";

const statuses = await getProductRepoStatuses();
const dirty = statuses.filter((repo) => !repo.status.clean);

for (const repo of statuses) {
  console.log(`${repo.name}: ${repo.status.clean ? "clean" : "dirty"} (${repo.path})`);
}

if (dirty.length > 0) {
  process.exitCode = 1;
}
