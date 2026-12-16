import { cpSync, rmSync, writeFileSync } from "node:fs";
import { refresh } from "./versions.mjs";

const data = await refresh();
if (Object.keys(data).length !== 3) throw Error("Incomplete package snapshot. Check GitHub access and the package list.");
const dist = new URL("dist/", import.meta.url);
rmSync(dist, { recursive: true, force: true });
cpSync(new URL("public/", import.meta.url), dist, { recursive: true });
writeFileSync(new URL("snapshot.mjs", dist), "export default " + JSON.stringify(data) + ";\n");
for (const [source, { versions }] of Object.entries(data)) console.log(source, versions);
