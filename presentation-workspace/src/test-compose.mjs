import fs from "node:fs/promises";
import {
  Presentation,
  text,
  panel,
  row,
  column,
  shape,
  fill,
  hug,
  fixed,
  PresentationFile,
} from "@oai/artifact-tool";
import { stroke } from "@oai/artifact-tool/presentation-jsx";

const p = Presentation.create({ slideSize: { width: 1920, height: 1080 } });
const s = p.slides.add();
s.background.fill = "#0D0D0D";
s.compose(
  column({ width: fill, height: fill, padding: 80, gap: 30 }, [
    text("Test", { style: { fontSize: 80, color: "#FFFFFF", bold: true } }),
    row({ gap: 20, width: fill, height: fixed(200) }, [
      panel({ width: fixed(400), height: fixed(160), fill: "#141414", line: stroke("2 #2C2C2C"), padding: 20 }, text("Panel", { style: { fontSize: 32, color: "#FFFFFF" } })),
      shape({ width: fixed(80), height: fixed(40), geometry: "rightArrow", fill: "#00B4B1" }),
      panel({ width: fixed(400), height: fixed(160), fill: "#141414", line: stroke("2 #00B4B1"), padding: 20 }, text("Panel 2", { style: { fontSize: 32, color: "#FFFFFF" } })),
    ]),
  ]),
  { frame: { left: 0, top: 0, width: 1920, height: 1080 }, baseUnit: 8 },
);
const png = await s.export({ format: "png", scale: 1 });
await fs.writeFile("scratch/test-compose.png", Buffer.from(await png.arrayBuffer()));
const blob = await PresentationFile.exportPptx(p);
await fs.writeFile("scratch/test-compose.pptx", Buffer.from(await blob.arrayBuffer()));
