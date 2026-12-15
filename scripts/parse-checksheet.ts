// Parse a saved checksheet page into requirement trees.
//   npm run parse:checksheet -- samples/checksheet-cs-2025.html > samples/cs-2025.json
import { readFileSync } from "node:fs";
import { parseChecksheet } from "../src/lib/checksheet/parseChecksheet";

const file = process.argv[2];
if (!file) {
  console.error("Usage: npm run parse:checksheet -- <file.html>");
  process.exit(1);
}
console.log(JSON.stringify(parseChecksheet(readFileSync(file, "utf8")), null, 2));
