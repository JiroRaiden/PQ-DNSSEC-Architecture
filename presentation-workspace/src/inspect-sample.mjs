import fs from "node:fs/promises";
import path from "node:path";
import { PresentationFile } from "@oai/artifact-tool";

const samplePath = "C:\\Users\\Bishal Mandi\\Downloads\\PSB Hackathon '26.pptx";
const outDir = path.resolve("scratch/sample-previews");
await fs.mkdir(outDir, { recursive: true });

const pptx = await fs.readFile(samplePath);
const presentation = await PresentationFile.importPptx(pptx);

const summary = {
  slideCount: presentation.slides.count,
  slideSize: presentation.slideSize ?? null,
  slides: [],
};

for (let index = 0; index < presentation.slides.count; index += 1) {
  const slide = presentation.slides.getItem(index);
  const png = await slide.export({ format: "png", scale: 1 });
  if (index === 0) {
    console.log("png export type", png?.constructor?.name, Object.getOwnPropertyNames(Object.getPrototypeOf(png ?? {})));
  }
  const name = `sample-slide-${String(index + 1).padStart(2, "0")}.png`;
  if (typeof png?.save === "function") {
    await png.save(path.join(outDir, name));
  } else if (png instanceof Uint8Array || Buffer.isBuffer(png)) {
    await fs.writeFile(path.join(outDir, name), png);
  } else if (typeof png?.arrayBuffer === "function") {
    await fs.writeFile(path.join(outDir, name), Buffer.from(await png.arrayBuffer()));
  } else {
    throw new Error(`Unsupported PNG export value: ${png?.constructor?.name}`);
  }
  const layout = await slide.export({ format: "layout" });
  summary.slides.push({
    index: index + 1,
    preview: path.join(outDir, name),
    elementCount: layout?.elements?.length ?? null,
  });
}

await fs.writeFile("scratch/sample-summary.json", `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
