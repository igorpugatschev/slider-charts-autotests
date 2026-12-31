import { expect } from "@playwright/test";
import { getProductRepoStatuses } from "../guards/product-repos.js";

export async function expectProductReposClean(): Promise<void> {
  const statuses = await getProductRepoStatuses();
  const dirty = statuses.filter((repo) => !repo.status.clean);

  expect(
    dirty,
    dirty
      .map((repo) => `${repo.name} has changes: ${repo.status.entries.join(", ")}`)
      .join("\n")
  ).toEqual([]);
}
