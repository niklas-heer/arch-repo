import { packages, channels, recipe, command } from "./catalog.mjs";
import snapshot from "./snapshot.mjs";

const $ = selector => document.querySelector(selector);
const query = $("#query");
const label = $("#label");
const compact = matchMedia("(max-width: 810px)");
const homepage = "https://packages.nheer.io";
const repo = "https://github.com/niklas-heer/";
const arch = repo + "arch-repo";
const tap = repo + "homebrew-tap";
const counted = new Set();

function count(action) {
  if (location.origin !== homepage || document.visibilityState !== "visible" ||
      navigator.webdriver || navigator.globalPrivacyControl || navigator.doNotTrack === "1" ||
      counted.has(action)) return;
  counted.add(action);
  fetch("/_events/" + action, {
    method: "POST", headers: { "X-Site-Event": "1" }, keepalive: true,
    credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
  }).catch(() => {});
}
document.addEventListener("visibilitychange", () => count("view"));
document.addEventListener("click", event => {
  const link = event.target.closest("a[data-event]");
  if (link) count(link.dataset.event);
});

let current, format, filter, expanded;
let latest = {};
const rows = new Map();
const filters = [...document.querySelectorAll("[data-filter]")];
const fragment = () => "#" + format + "/" + current.name;

function link(href, text, action) {
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.textContent = text;
  if (action) anchor.dataset.event = action;
  return anchor;
}

function displayVersion() {
  if (!current) return;
  const source = format === "omarchy" ? "arch" : format;
  const remote = latest[source];
  const fresh = remote?.versions?.[current.name] && remote.checked >= snapshot[source].checked;
  const data = fresh ? remote : snapshot[source];
  const date = data.checked.slice(0, 16).replace("T", " ");
  $("#checked").textContent = (fresh ? "Checked " : "Snapshot · ") + date + " UTC";
  $("#version").textContent = "v" + data.versions[current.name].replace(",", " · build ");
}

function position() {
  if (!current) return;
  const row = rows.get(current);
  if (compact.matches) row.after(label);
  else $("#dock").append(label);
  label.hidden = compact.matches && !expanded;
  row.setAttribute("aria-pressed", String(!label.hidden));
}

function show(next, channel, open = true) {
  current = next;
  format = channel;
  expanded = open;
  for (const [item, row] of rows) row.setAttribute("aria-pressed", String(item === current));
  if (!current) { label.hidden = true; return; }
  const { name, description, formats } = current;
  const isArch = format === "arch" || format === "omarchy";
  const event = isArch ? "github" : "brew";
  $("#name").textContent = name;
  $("#description").textContent = description;
  $("#direct").href = fragment();
  $("#kind").textContent = isArch ? "Signed · [nheer]" : "Homebrew · " + channels[format];
  $("#formats").replaceChildren(...formats.map(option => {
    const button = document.createElement("button");
    button.textContent = channels[option];
    button.setAttribute("aria-pressed", String(option === format));
    button.onclick = () => {
      if (format === option) return;
      if (filter !== "all") setFilter("all");
      show(current, option);
      history.replaceState(null, "", fragment());
      $('#formats [aria-pressed="true"]').focus({ preventScroll: true });
      count("platform");
    };
    return button;
  }));
  $("#platforms").replaceChildren(...current[format].map(text => {
    const p = document.createElement("p");
    p.textContent = text;
    return p;
  }));
  const note = name === "zeile" && !isArch ? "Choose either the app cask or the command-line formula. Both install the zeile command."
    : name === "takewise" ? "After installation, run takewise models install to download the 1.5 GB speech model." : "";
  $("#note").textContent = note;
  $("#note").hidden = !note;
  if (isArch) {
    $("#setup").replaceChildren("First, ", link(arch + "#quick-start", "add the signed repository", event),
      format === "omarchy" ? " and update your system." : ". This command also upgrades your system.");
  } else {
    $("#setup").replaceChildren("With ", link("https://brew.sh/", "Homebrew"), " installed, run this in your terminal.");
  }
  $("#recipe").textContent = isArch ? "PKGBUILD ↗" : "View recipe ↗";
  $("#recipe").href = isArch ? arch + "/blob/main/pkgbuilds/" + name + "/PKGBUILD"
    : tap + "/blob/main/" + recipe(format, name);
  $("#recipe").dataset.event = event;
  $("#command").textContent = command(format, name);
  $("#copy").textContent = "Copy";
  $("#status").textContent = "";
  displayVersion();
  position();
}

function setFilter(value) {
  filter = value;
  const terms = query.value.toLowerCase().trim().split(/\s+/);
  const matches = [];
  for (const b of filters) b.setAttribute("aria-pressed", String(b.dataset.filter === filter));
  for (const [pkg, row] of rows) {
    const text = (pkg.name + " " + pkg.description).toLowerCase();
    row.hidden = (filter !== "all" && !pkg.formats.includes(filter)) || !terms.every(term => text.includes(term));
    if (!row.hidden) matches.push(pkg);
  }
  $("#count").textContent = matches.length + (matches.length === 1 ? " package" : " packages");
  $("#empty").hidden = matches.length !== 0;
  return matches;
}

function update(value) {
  const matches = setFilter(value);
  const next = matches[0];
  show(next, value === "all" ? next?.formats[0] : value, matches.length === 1);
  history.replaceState(null, "", value === "all" ? "#demo" : "#" + value);
}

function readLocation() {
  query.value = "";
  const [type, name] = location.hash.slice(1).split("/");
  const valid = Object.hasOwn(channels, type);
  const selected = valid && packages.find(pkg => pkg.name === name && pkg.formats.includes(type));
  const matches = setFilter(valid && !name ? type : "all");
  const next = selected || matches[0];
  show(next, valid && (!name || selected) ? type : next.formats[0], Boolean(selected));
  if (selected) {
    rows.get(next).scrollIntoView({ block: "nearest" });
    if (compact.matches) label.scrollIntoView({ block: "start" });
  }
}

for (const pkg of packages) {
  const row = document.createElement("button");
  const title = document.createElement("strong");
  const options = document.createElement("span");
  const summary = document.createElement("small");
  title.textContent = pkg.name;
  options.textContent = pkg.formats.filter(key => key !== "omarchy")
    .map(key => ({ brew: "Brew", cask: "Cask", arch: "Arch" })[key]).join(" · ");
  summary.textContent = pkg.description;
  row.className = "row";
  row.append(title, options, summary);
  row.onclick = () => {
    if (compact.matches && current === pkg && expanded) {
      expanded = false;
      position();
      history.replaceState(null, "", filter === "all" ? "#demo" : "#" + filter);
      return;
    }
    const option = filter === "all" ? (pkg === current ? format : pkg.formats[0]) : filter;
    show(pkg, option);
    history.replaceState(null, "", fragment());
    if (compact.matches) row.scrollIntoView({ block: "start" });
    count("select");
  };
  $("#rows").append(row);
  rows.set(pkg, row);
}

for (const button of filters) button.onclick = () => {
  if (filter === button.dataset.filter) return;
  update(button.dataset.filter);
  count("platform");
};
query.oninput = () => {
  update(filter);
  if (query.value.trim()) count("search");
};
$("#reset").onclick = () => {
  query.value = "";
  update("all");
  query.focus();
};
document.addEventListener("keydown", event => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === "/" && event.target !== query) {
    event.preventDefault();
    query.select();
    query.focus();
  }
  if (event.key === "Enter" && event.target === query) {
    const first = $(".row:not([hidden])");
    if (first) {
      first.focus();
      if (!compact.matches || !expanded) first.click();
    }
  }
});
$("#copy").onclick = async () => {
  const code = $("#command");
  const value = code.textContent;
  try {
    await navigator.clipboard.writeText(value);
    count("copy");
    if (code.textContent !== value) return;
    $("#copy").textContent = "Copied";
    $("#status").textContent = "Command copied";
  } catch {
    if (code.textContent !== value) return;
    getSelection().selectAllChildren(code);
    $("#copy").textContent = "Copy manually";
    $("#status").textContent = "Command selected. Use your device’s copy action.";
  }
};

$("#demo").hidden = false;
compact.addEventListener("change", position);
window.addEventListener("hashchange", readLocation);
readLocation();
count("view");
fetch("/versions", { credentials: "omit", referrerPolicy: "no-referrer", redirect: "error" })
  .then(response => response.json())
  .then(data => { latest = data; displayVersion(); })
  .catch(() => {});
