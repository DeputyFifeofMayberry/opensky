const { ipcRenderer } = require("electron");
const get = (id) => document.getElementById(id);

ipcRenderer.on("level", (_, level) =>
  document.dispatchEvent(new CustomEvent("level", { detail: level })),
);
// Place the crop so its target sits in the middle, with a ring around it.
function frame(image, marker) {
  const scale = 320 / image.naturalWidth;
  const height = image.naturalHeight * scale;
  const top = Math.min(0, Math.max(104 - height, 52 - marker.y * scale));
  image.style.top = top + "px";
  const ring = get("ring");
  ring.style.left = marker.x * scale + "px";
  ring.style.top = marker.y * scale + top + "px";
  const edge = (size) => Math.min(300, Math.max(40, size * scale + 14)) + "px";
  ring.style.width = edge(marker.w || 0);
  ring.style.height = edge(marker.h || 0);
  ring.hidden = false;
}
// Both ends of a drag, and an arrow from the start to the end.
async function dragged({ crops, from, to, ring, arrow: [tail, tip] }) {
  const far = crops.length > 1;
  get("drag").className = far ? "far" : "";
  get("far").hidden = !far;
  for (const [i, { picture, left, top, width }] of crops.entries()) {
    const image = get(i ? "end" : "start");
    image.src = picture;
    await image.decode();
    if (!image.naturalWidth) throw Error("Empty preview");
    // The second close-up starts further right.
    image.style.left = left - (i ? 186 : 0) + "px";
    image.style.top = top + "px";
    image.style.width = width + "px";
  }
  for (const [id, { x, y }] of [
    ["from", from],
    ["to", to],
  ]) {
    const { style } = get(id);
    style.left = x + "px";
    style.top = y + "px";
    style.width = style.height = ring + "px";
  }
  const angle = Math.atan2(tip.y - tail.y, tip.x - tail.x);
  const head = Math.min(13, Math.hypot(tip.x - tail.x, tip.y - tail.y) * 0.5);
  const barb = (turn) =>
    `${tip.x - head * Math.cos(angle + turn)} ${tip.y - head * Math.sin(angle + turn)}`;
  const path = `M${tail.x} ${tail.y}L${tip.x} ${tip.y}M${barb(Math.PI / 4)}L${tip.x} ${tip.y}L${barb(-Math.PI / 4)}`;
  for (const id of ["under", "arrow"]) get(id).setAttribute("d", path);
  get("drag").hidden = false;
}
ipcRenderer.once("proposal", async (_, data) => {
  document.documentElement.lang = data.locale;
  if (data.platform !== "darwin") document.documentElement.classList.add("win");
  for (const key of ["title", "details", "waiting", "how"])
    get(key).textContent = data[key] || "";
  get("details").hidden = !data.details;
  get("cancel").textContent = data.no;
  get("allow").textContent = data.yes;
  get("stop").setAttribute("aria-label", data.stop);
  get("wave").hidden = !data.spoken;
  if (data.picture) {
    const image = get("preview");
    image.src = data.picture;
    get("picture").hidden = false;
    try {
      await image.decode();
      if (!image.naturalWidth) throw Error("Empty preview");
      if (data.marker) frame(image, data.marker);
      else image.className = "whole";
    } catch {
      ipcRenderer.send("opensky:review", false);
      return;
    }
  }
  if (data.drag) {
    try {
      await dragged(data.drag);
    } catch {
      ipcRenderer.send("opensky:review", false);
      return;
    }
  }
  // Long text has to be read to its end before anyone can allow it.
  const text = get("details");
  const read = () => {
    if (text.scrollHeight - text.clientHeight - text.scrollTop > 2) return;
    text.onscroll = null;
    get("allow").disabled = false;
    get("how").textContent = data.how || "";
    ipcRenderer.send("opensky:read");
  };
  for (const [id, answer] of [
    ["allow", true],
    ["cancel", false],
    ["stop", "stop"],
  ])
    get(id).onclick = (event) => {
      if (event.isTrusted) ipcRenderer.send("opensky:review", answer);
    };
  ipcRenderer.send(
    "opensky:painted",
    Math.ceil(document.querySelector("main").getBoundingClientRect().height),
  );
  text.onscroll = read;
  // A line stays in view, so it's clear where to read on.
  ipcRenderer.on("page", (_, pages) => {
    text.scrollTop += pages * Math.max(24, text.clientHeight - 24);
  });
  read();
  if (text.onscroll) get("how").textContent = data.scroll || "";
});
