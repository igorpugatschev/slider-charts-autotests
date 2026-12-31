import {
  getMissingRequiredSourceFiles,
  getRequiredSourceFiles,
  resolveRequiredSourceFile
} from "../src/inventory/source-files.js";

const files = getRequiredSourceFiles();
const missing = await getMissingRequiredSourceFiles();

for (const file of files) {
  console.log(`${file.repo}: ${file.relativePath} -> ${resolveRequiredSourceFile(file)}`);
}

if (missing.length > 0) {
  console.error("Missing required source files:");
  for (const file of missing) {
    console.error(`- ${file.repo}: ${file.relativePath}`);
  }
  process.exitCode = 1;
}
