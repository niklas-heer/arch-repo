// Package names and supported targets are reviewed here. Remote data only supplies versions.
export const channels = { brew: "Formula", cask: "Cask", arch: "Arch Linux", omarchy: "Omarchy" };
const both = ["brew", "arch", "omarchy"];
const app = ["cask"];
const all = "Apple silicon & Intel";
const cpu = "ARM64 & x86-64";
const desktop = "macOS 14+ · Apple silicon";
export const packages = [
  ["ardia-bin", "Browse the web with tabs in a sidebar.", ["arch", "omarchy"]],
  ["focal", "Review Markdown edits and leave notes for your agent.", app],
  ["keywink", "Launch commands with short key sequences.", app],
  ["kindred", "Build a family tree from Markdown notes.", ["brew"], "", "x86-64 (glibc 2.35+)"],
  ["kipferl", "Bundle Python command-line apps as standalone binaries.", both],
  ["latchrun", "Give a command access to just the credentials it needs.", both, "15+", cpu + " (glibc 2.39+)"],
  ["morrow", "Embed a typed scripting language in your app.", both, "", cpu + " (glibc 2.39+)"],
  ["quirl", "Pass structured data between shell commands.", both],
  ["repot", "Find, clone and update your Git repositories.", both],
  ["sceno", "Draw architecture diagrams and slides from KDL.", both, "13+"],
  ["sideporch", "Host team chat with a single binary.", both],
  ["spokn", "Listen to text and follow the highlighted words.", app],
  ["takewise", "Record a video voiceover one line at a time.", app],
  ["tdx", "Check off Markdown tasks in your terminal.", both],
  ["vrdx", "Record engineering decisions and trace their history.", both, "15+", cpu + " (glibc 2.39+)"],
  ["yearwood", "Branch a database and replay its history.", both, "15+", "x86-64 & ARM64 (ARM requires glibc 2.39+)"],
  ["zdeck", "Search output and discover tasks in Bash or Zsh.", both, "", cpu + " (glibc 2.39+)"],
  ["zeile", "Edit code with modal shortcuts and Agent Studio.", ["brew", "cask", "arch", "omarchy"], "14+", "x86-64 (glibc 2.39+)"],
].map(([name, description, formats, min = "", linux = cpu]) => ({
  name, description, formats,
  brew: ["macOS" + (min ? " " + min : "") + " · " + (name === "zeile" ? "Apple silicon" : all), "Linux · " + linux],
  cask: [name === "keywink" ? "macOS 13+ · " + all : desktop],
  arch: ["Arch Linux · x86-64"], omarchy: ["Omarchy · x86-64"],
}));

export function recipe(format, name) {
  return (format === "brew" ? "Formula/" : "Casks/") + name + ".rb";
}

export function command(format, name) {
  if (format === "arch") return "sudo pacman -Syu nheer/" + name;
  if (format === "omarchy") return "omarchy pkg add " + name;
  const flag = format === "cask" ? "--cask " : name === "zeile" ? "--formula " : "";
  return "brew install " + flag + "niklas-heer/tap/" + name;
}
