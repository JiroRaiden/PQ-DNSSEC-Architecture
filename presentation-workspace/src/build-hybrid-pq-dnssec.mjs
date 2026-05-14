import fs from "node:fs/promises";
import path from "node:path";
import {
  Presentation,
  PresentationFile,
  auto,
  column,
  fill,
  fixed,
  fr,
  grid,
  grow,
  hug,
  panel,
  row,
  rule,
  shape,
  text,
  wrap,
} from "@oai/artifact-tool";
import { stroke } from "@oai/artifact-tool/presentation-jsx";

const W = 1920;
const H = 1080;

const C = {
  bg: "#0D0D0D",
  panel: "#141414",
  panel2: "#101010",
  panel3: "#0A0A0A",
  border: "#2C2C2C",
  rule: "#303030",
  title: "#FFFFFF",
  body: "#C0C0C0",
  muted: "#808080",
  cyan: "#00B4B1",
  cyan2: "#33C8C5",
  green: "#10B981",
  amber: "#F59E0B",
  red: "#EF4444",
  blue: "#1986CF",
  violet: "#9B6FE0",
};

const deck = Presentation.create({ slideSize: { width: W, height: H } });

const slidesMeta = [];

function line(color = C.border, weight = 2) {
  return stroke(`${weight} ${color}`);
}

function tx(value, opts = {}) {
  return text(value, {
    name: opts.name,
    width: opts.width ?? fill,
    height: opts.height ?? hug,
    columnSpan: opts.columnSpan,
    rowSpan: opts.rowSpan,
    style: {
      fontSize: opts.size ?? 24,
      bold: opts.bold ?? false,
      color: opts.color ?? C.body,
      fontFamily: opts.fontFamily,
      italic: opts.italic ?? false,
    },
  });
}

function titleStack(kicker, title, subtitle) {
  const children = [
    tx(kicker.toUpperCase(), { size: 23, bold: true, color: C.cyan, name: "section-kicker" }),
    tx(title, { size: 56, bold: true, color: C.title, name: "slide-title", width: fixed(1540) }),
    rule({ name: "title-rule", width: fixed(1540), height: fixed(10), stroke: C.rule, weight: 10 }),
  ];
  if (subtitle) {
    children.push(tx(subtitle, { size: 24, color: C.body, width: fixed(1380), name: "slide-subtitle" }));
  }
  return column({ name: "title-stack", width: fill, height: hug, gap: 18 }, children);
}

function textPanel(title, body, opts = {}) {
  const accent = opts.accent ?? C.cyan;
  return panel(
    {
      name: opts.name,
      width: opts.width ?? fill,
      height: opts.height ?? hug,
      fill: opts.fill ?? C.panel,
      line: line(opts.border ?? C.border, opts.lineWeight ?? 2),
      padding: { x: 0, y: 0 },
    },
    row({ width: fill, height: fill, gap: 0 }, [
      shape({ name: `${opts.name ?? "panel"}-accent`, width: fixed(8), height: fill, fill: accent }),
      column({ width: fill, height: fill, gap: 14, padding: { x: 26, y: 24 }, justify: "center" }, [
        tx(title, { size: opts.titleSize ?? 26, bold: true, color: opts.titleColor ?? C.title, name: `${opts.name ?? "panel"}-title` }),
        ...(Array.isArray(body)
          ? body.map((item, i) => tx(item, { size: opts.bodySize ?? 21, color: opts.bodyColor ?? C.body, name: `${opts.name ?? "panel"}-body-${i}` }))
          : [tx(body, { size: opts.bodySize ?? 21, color: opts.bodyColor ?? C.body, name: `${opts.name ?? "panel"}-body` })]),
      ]),
    ]),
  );
}

function plainPanel(children, opts = {}) {
  return panel(
    {
      name: opts.name,
      width: opts.width ?? fill,
      height: opts.height ?? hug,
      fill: opts.fill ?? C.panel,
      line: opts.line === false ? undefined : line(opts.border ?? C.border, opts.lineWeight ?? 2),
      padding: opts.padding ?? { x: 26, y: 24 },
    },
    column({ width: fill, height: fill, gap: opts.gap ?? 14, justify: opts.justify ?? "start", align: opts.align ?? "start" }, children),
  );
}

function miniBox(title, body, opts = {}) {
  return plainPanel(
    [
      tx(title, { size: opts.titleSize ?? 24, bold: true, color: opts.titleColor ?? C.title, width: fill }),
      tx(body, { size: opts.bodySize ?? 18, color: opts.bodyColor ?? C.muted, width: fill }),
    ],
    {
      name: opts.name,
      width: opts.width ?? fill,
      height: opts.height ?? fixed(126),
      fill: opts.fill ?? C.panel,
      border: opts.border ?? C.border,
      padding: opts.padding ?? { x: 26, y: 22 },
      justify: "center",
    },
  );
}

function arrowRight(color = C.cyan, width = 72, height = 36) {
  return shape({ name: "arrow-right", geometry: "rightArrow", width: fixed(width), height: fixed(height), fill: color });
}

function arrowDown(color = C.cyan, width = 36, height = 56) {
  return shape({ name: "arrow-down", geometry: "downArrow", width: fixed(width), height: fixed(height), fill: color });
}

function statusChip(label, color = C.green, width = 150) {
  return panel(
    { width: fixed(width), height: fixed(44), fill: C.panel3, line: line(color, 2), padding: { x: 14, y: 8 } },
    tx(label, { size: 18, bold: true, color, width: fill }),
  );
}

function tableCell(children, opts = {}) {
  return plainPanel(children, {
    ...opts,
    padding: opts.padding ?? { x: 20, y: 10 },
    gap: opts.gap ?? 0,
  });
}

function addSlide({ kicker, title, subtitle, visual, notes, timing, contentSummary }) {
  const slide = deck.slides.add();
  slide.background.fill = C.bg;
  slide.compose(
    column({ name: "slide-root", width: fill, height: fill, padding: { x: 96, y: 54 }, gap: 26 }, [
      titleStack(kicker, title, subtitle),
      visual,
    ]),
    { frame: { left: 0, top: 0, width: W, height: H }, baseUnit: 8 },
  );
  slide.speakerNotes.setText(notes);
  slidesMeta.push({ number: slidesMeta.length + 1, title, onSlide: contentSummary, visual: subtitle ?? "", notes, timing });
  return slide;
}

function addCover() {
  const slide = deck.slides.add();
  slide.background.fill = C.bg;
  slide.compose(
    row({ name: "cover-root", width: fill, height: fill, padding: { x: 138, y: 124 }, gap: 80, align: "center" }, [
      column({ width: fixed(1050), height: fill, gap: 34, justify: "center" }, [
        tx("Hybrid Post-Quantum\nDNSSEC Architecture", { name: "cover-title", size: 88, bold: true, color: C.title, width: wrap(1040) }),
        tx("A research prototype for hybrid trust validation in DNSSEC", { name: "cover-subtitle", size: 34, color: C.cyan, width: wrap(1040) }),
        tx("Classical BIND DNSSEC with a parallel ML-DSA-65 sidecar for signed-zone artifact assurance", {
          name: "cover-summary",
          size: 28,
          color: C.body,
          width: wrap(960),
        }),
        rule({ width: fixed(880), height: fixed(9), stroke: C.rule, weight: 9 }),
        tx("Presented by: Bishal Mandi\nDepartment of Computer Science | Project Presentation | 2026", {
          name: "cover-meta",
          size: 22,
          color: C.muted,
          width: wrap(920),
        }),
      ]),
      column({ width: fill, height: fixed(610), gap: 18, justify: "center" }, [
        miniBox("Classical DNSSEC", "BIND validates root -> lab. -> example.lab.", { border: C.cyan, height: fixed(130), titleColor: C.cyan2 }),
        arrowDown(C.cyan, 42, 58),
        miniBox("PQ Sidecar", "ML-DSA-65 signs canonical manifests for DNSSEC-signed artifacts", { border: C.blue, height: fixed(150), titleColor: C.title }),
        arrowDown(C.cyan, 42, 58),
        miniBox("Hybrid Acceptance", "classical_dnssec_valid AND post_quantum_valid", { border: C.green, height: fixed(130), titleColor: C.green }),
      ]),
    ]),
    { frame: { left: 0, top: 0, width: W, height: H }, baseUnit: 8 },
  );
  slide.speakerNotes.setText(
    "Open by framing the project as a hybrid research prototype. Say clearly that the work keeps normal DNSSEC standards-compatible through BIND, then adds a separate post-quantum verification layer over the DNSSEC-signed artifacts. This sets up the main honesty point of the whole presentation.",
  );
  slidesMeta.push({
    number: 1,
    title: "Hybrid Post-Quantum DNSSEC Architecture",
    onSlide:
      "Title, academic subtitle, presenter details, and a three-step visual: Classical DNSSEC -> PQ Sidecar -> Hybrid Acceptance.",
    visual: "Sparse cover in the sample style, with a right-side mini trust stack.",
    notes: slide.speakerNotes.text,
    timing: "0:00-0:50",
  });
}

addCover();

addSlide({
  kicker: "Motivation",
  title: "Problem and Motivation",
  subtitle: "DNSSEC protects authenticity today, but cryptographic migration needs a path that does not break current DNS.",
  visual: column({ width: fill, height: fill, gap: 28 }, [
    row({ width: fill, height: fixed(178), gap: 28 }, [
      textPanel("DNS authenticity matters", "Resolvers need proof that an answer belongs to the delegated zone.", {
        accent: C.cyan,
        name: "motivation-auth",
        height: fixed(178),
      }),
      textPanel("Quantum risk changes the timeline", "Classical signature algorithms should not be treated as a forever assumption.", {
        accent: C.amber,
        name: "motivation-quantum",
        height: fixed(178),
      }),
      textPanel("Hybrid migration is worth studying", "Keep interoperable DNSSEC while testing PQ assurance in parallel.", {
        accent: C.green,
        name: "motivation-hybrid",
        height: fixed(178),
      }),
    ]),
    row({ width: fill, height: fixed(260), gap: 22, align: "center" }, [
      miniBox("Current DNSSEC", "Classical trust anchor, DS/DNSKEY chain, resolver validation", { height: fixed(180), border: C.border }),
      arrowRight(C.cyan),
      miniBox("Research gap", "How can PQ integrity be added without pretending the DNS wire format already changed?", {
        height: fixed(180),
        border: C.amber,
        titleColor: C.amber,
      }),
      arrowRight(C.cyan),
      miniBox("This project", "A local hybrid lab with positive validation and negative tamper evidence", {
        height: fixed(180),
        border: C.green,
        titleColor: C.green,
      }),
    ]),
    tx("Key framing: the project studies a migration architecture, not a production standard replacement.", {
      size: 24,
      bold: true,
      color: C.cyan2,
      width: wrap(1300),
    }),
  ]),
  notes:
    "Explain why DNSSEC matters first: it prevents forged DNS answers when validation succeeds. Then move to the quantum-era concern: large quantum computers threaten classical public-key assumptions. The key motivation is not to claim a finished standard, but to study a realistic migration path where existing DNSSEC keeps working while a PQ layer is evaluated beside it.",
  timing: "0:50-1:55",
  contentSummary:
    "DNSSEC authenticity, quantum-era concern, and hybrid migration value. Explicitly frames the project as a migration study.",
});

addSlide({
  kicker: "Objective and Scope",
  title: "Objective and Scope",
  subtitle: "The prototype proves a hybrid validation architecture, while staying honest about what is outside scope.",
  visual: row({ width: fill, height: fill, gap: 36 }, [
    plainPanel(
      [
        tx("What the project proves", { size: 28, bold: true, color: C.green }),
        tx("- Classical DNSSEC validates through BIND", { size: 24, color: C.body }),
        tx("- DNSSEC-signed zone artifacts can be signed by a PQ sidecar", { size: 24, color: C.body }),
        tx("- A separate PQ trust chain can be verified", { size: 24, color: C.body }),
        tx("- Final acceptance can require both paths to pass", { size: 24, color: C.body }),
      ],
      { width: fill, height: fixed(470), border: C.green, gap: 20, padding: { x: 34, y: 32 } },
    ),
    plainPanel(
      [
        tx("What the project does not claim", { size: 28, bold: true, color: C.amber }),
        tx("- BIND does not natively validate ML-DSA DNSSEC on the DNS wire here", { size: 24, color: C.body }),
        tx("- PQ metadata is not standardized DNSSEC record publication", { size: 24, color: C.body }),
        tx("- This is not a registrar-scale production deployment", { size: 24, color: C.body }),
        tx("- It is a lab and research prototype", { size: 24, color: C.body }),
      ],
      { width: fill, height: fixed(470), border: C.amber, gap: 20, padding: { x: 34, y: 32 } },
    ),
  ]),
  notes:
    "This is the honesty slide. Say that the project is deliberately scoped: BIND provides normal DNSSEC; the PQ sidecar protects exported DNSSEC-signed artifacts. That distinction makes the work more defensible, because it does not claim standard support that is not present.",
  timing: "1:55-2:55",
  contentSummary:
    "Two-column scope: proves classical validation, PQ sidecar signing, PQ trust chain, and hybrid acceptance; does not claim native standardized PQ DNSSEC in BIND.",
});

addSlide({
  kicker: "Classical Foundation",
  title: "Classical DNSSEC Foundation",
  subtitle: "The baseline is a working BIND DNSSEC hierarchy with resolver-side validation evidence.",
  visual: column({ width: fill, height: fill, gap: 28 }, [
    row({ width: fill, height: fixed(220), gap: 24, align: "center" }, [
      miniBox("root-ns", "serves signed root zone '.'", { border: C.cyan, titleColor: C.cyan2, height: fixed(150) }),
      arrowRight(C.cyan),
      miniBox("tld-ns", "serves signed 'lab.' zone", { border: C.cyan, titleColor: C.cyan2, height: fixed(150) }),
      arrowRight(C.cyan),
      miniBox("auth-ns", "serves signed 'example.lab.' zone", { border: C.cyan, titleColor: C.cyan2, height: fixed(150) }),
      arrowRight(C.cyan),
      miniBox("resolver", "validates chain and returns 'ad'", { border: C.green, titleColor: C.green, height: fixed(150) }),
    ]),
    row({ width: fill, height: fixed(250), gap: 32 }, [
      textPanel("Demonstrated query", ["www.example.lab. A", "Answer: 172.20.0.4"], {
        accent: C.blue,
        height: fixed(210),
        bodySize: 28,
      }),
      textPanel("Classical proof", ["status: NOERROR", "flags include: ad", "response includes DNSSEC data"], {
        accent: C.green,
        height: fixed(210),
        bodySize: 24,
      }),
    ]),
    tx("The classical path remains standards-compatible: root -> lab. -> example.lab. -> www.example.lab.", {
      size: 25,
      color: C.body,
      width: wrap(1500),
    }),
  ]),
  notes:
    "Walk through the classical chain. The local root delegates to lab., lab. delegates to example.lab., and the validating resolver checks the chain. The key demo answer is www.example.lab. A returning 172.20.0.4, with the ad flag proving authenticated data.",
  timing: "2:55-4:00",
  contentSummary:
    "Shows root-ns -> tld-ns -> auth-ns -> resolver, the demonstrated query, and the ad flag proof.",
});

addSlide({
  kicker: "Architecture",
  title: "System Architecture",
  subtitle: "BIND handles the DNSSEC wire path; the PQ sidecar consumes signed-zone exports through a shared artifact flow.",
  visual: column({ width: fill, height: fill, gap: 18 }, [
    row({ width: fill, height: fixed(210), gap: 22, align: "center" }, [
      miniBox("resolver", "validating recursive resolver", { height: fixed(150), border: C.green, titleColor: C.green }),
      arrowRight(C.cyan),
      miniBox("root-ns", "signed '.' zone", { height: fixed(150), border: C.cyan }),
      arrowRight(C.cyan),
      miniBox("tld-ns", "signed 'lab.' zone", { height: fixed(150), border: C.cyan }),
      arrowRight(C.cyan),
      miniBox("auth-ns", "signed 'example.lab.' zone", { height: fixed(150), border: C.cyan }),
    ]),
    row({ width: fill, height: fixed(80), gap: 160, align: "center", padding: { x: 480, y: 0 } }, [
      arrowDown(C.cyan),
      arrowDown(C.cyan),
      arrowDown(C.cyan),
    ]),
    row({ width: fill, height: fixed(230), gap: 26, align: "center" }, [
      plainPanel(
        [
          tx("dnssec-data shared volume", { size: 28, bold: true, color: C.title }),
          tx("signed zone files | DS records | trust anchors | exported artifacts", { size: 23, color: C.body }),
        ],
        { width: fixed(820), height: fixed(170), border: C.blue, justify: "center", align: "center" },
      ),
      arrowRight(C.cyan),
      plainPanel(
        [
          tx("pq-signer sidecar", { size: 28, bold: true, color: C.cyan2 }),
          tx("canonical manifests | ML-DSA-65 signatures | PQ chain verification | reports", {
            size: 23,
            color: C.body,
          }),
        ],
        { width: fill, height: fixed(170), border: C.cyan, justify: "center", align: "center" },
      ),
    ]),
    tx("Architecture caption: DNSSEC is normal on the wire; PQ verification is an external artifact-integrity layer.", {
      size: 23,
      bold: true,
      color: C.cyan2,
      width: wrap(1500),
    }),
  ]),
  notes:
    "Use this slide slowly. The resolver and BIND name servers are the classical DNSSEC path. Separately, each authoritative service exports signed artifacts into the shared volume. The pq-signer reads those artifacts and produces PQ signatures, trust-chain checks, tamper reports, and the final report. This makes the separation between classical DNSSEC and the PQ sidecar very clear.",
  timing: "4:00-5:25",
  contentSummary:
    "Architecture diagram with resolver, root-ns, tld-ns, auth-ns, shared volume, and pq-signer sidecar. Caption clarifies wire path vs artifact path.",
});

addSlide({
  kicker: "PQ Signing Layer",
  title: "Post-Quantum Signing Layer",
  subtitle: "The sidecar signs what BIND actually serves: DNSSEC-signed zone artifacts.",
  visual: column({ width: fill, height: fill, gap: 28 }, [
    row({ width: fill, height: fixed(200), gap: 20, align: "center" }, [
      miniBox("DNSSEC-signed\nzone artifact", "BIND output", { height: fixed(154), border: C.blue, titleSize: 23 }),
      arrowRight(C.cyan),
      miniBox("SHA-256\ndigest", "artifact integrity", { height: fixed(154), border: C.cyan, titleSize: 23 }),
      arrowRight(C.cyan),
      miniBox("Canonical JSON\nmanifest", "stable signing input", { height: fixed(154), border: C.cyan, titleSize: 23 }),
      arrowRight(C.cyan),
      miniBox("ML-DSA-65\nsignature", "post-quantum signature", { height: fixed(154), border: C.green, titleSize: 23 }),
      arrowRight(C.cyan),
      miniBox("Signed\nmanifest bundle", "verifiable artifact", { height: fixed(154), border: C.green, titleSize: 23 }),
    ]),
    row({ width: fill, height: fixed(280), gap: 32 }, [
      textPanel("Why a sidecar?", "It preserves today's BIND DNSSEC behavior while allowing PQ validation experiments around the signed outputs.", {
        accent: C.amber,
        height: fixed(230),
        bodySize: 24,
      }),
      textPanel("What gets signed?", "A canonical manifest containing zone identity, algorithm metadata, and the signed-zone SHA-256 digest.", {
        accent: C.cyan,
        height: fixed(230),
        bodySize: 24,
      }),
      textPanel("Why the signed zone?", "It protects the final DNSSEC artifact, not just the unsigned source zone.", {
        accent: C.green,
        height: fixed(230),
        bodySize: 24,
      }),
    ]),
  ]),
  notes:
    "Explain that the sidecar does not replace DNSSEC signatures in BIND. It waits for BIND's signed zone artifacts, hashes them, creates canonical JSON manifests, and signs those manifests using ML-DSA-65. The reason for signing the signed zone is that it is the artifact BIND actually serves.",
  timing: "5:25-6:30",
  contentSummary:
    "Flow diagram: signed zone artifact -> SHA-256 digest -> canonical JSON manifest -> ML-DSA-65 signature -> signed manifest bundle. Includes sidecar rationale.",
});

addSlide({
  kicker: "PQ Trust Chain",
  title: "PQ Trust Chain",
  subtitle: "The PQ verifier checks parent-to-child authorization before accepting a signed zone artifact.",
  visual: column({ width: fill, height: fill, gap: 32 }, [
    row({ width: fill, height: fixed(240), gap: 22, align: "center" }, [
      miniBox("Root PQ\ntrust anchor", "trusted public key", { height: fixed(164), border: C.cyan, titleColor: C.cyan2 }),
      arrowRight(C.cyan),
      miniBox("lab. PQ key", "authorized by root", { height: fixed(164), border: C.blue, titleColor: C.title }),
      arrowRight(C.cyan),
      miniBox("example.lab\nPQ key", "authorized by lab.", { height: fixed(164), border: C.green, titleColor: C.green }),
      arrowRight(C.cyan),
      miniBox("Signed zone\nartifact", "manifest signature verifies", { height: fixed(164), border: C.green, titleColor: C.green }),
    ]),
    row({ width: fill, height: fixed(270), gap: 30 }, [
      plainPanel(
        [
          tx("Delegation payload binds:", { size: 27, bold: true, color: C.cyan2 }),
          tx("- parent key hash", { size: 24 }),
          tx("- child key hash", { size: 24 }),
          tx("- zone identity", { size: 24 }),
        ],
        { width: fixed(620), height: fixed(245), border: C.cyan, gap: 16 },
      ),
      plainPanel(
        [
          tx("Verifier asks three questions", { size: 27, bold: true, color: C.title }),
          tx("1. Is the child key authorized by the expected parent?", { size: 23 }),
          tx("2. Does the delegation signature verify?", { size: 23 }),
          tx("3. Does the zone artifact match the signed manifest?", { size: 23 }),
        ],
        { width: fill, height: fixed(245), border: C.border, gap: 16 },
      ),
    ]),
  ]),
  notes:
    "Describe the chain: root PQ public key is the PQ trust anchor; it authorizes lab.'s PQ key; lab. authorizes example.lab.'s PQ key; then the example.lab key verifies the signed artifact manifest. This mirrors the parent-child idea of DNSSEC, but in the external PQ sidecar layer.",
  timing: "6:30-7:35",
  contentSummary:
    "Trust-chain diagram: root PQ trust anchor -> lab PQ key -> example.lab PQ key -> signed zone artifact. Explains delegation binding.",
});

addSlide({
  kicker: "Validation Logic",
  title: "Hybrid Validation Logic",
  subtitle: "The final result is accepted only when classical DNSSEC and post-quantum validation both pass.",
  visual: column({ width: fill, height: fill, gap: 30 }, [
    row({ width: fill, height: fixed(220), gap: 30, align: "center" }, [
      textPanel("Classical DNSSEC valid", ["resolver returns authenticated data", "proof: ad flag"], {
        accent: C.green,
        height: fixed(190),
        bodySize: 23,
      }),
      shape({ geometry: "rightArrow", width: fixed(74), height: fixed(36), fill: C.cyan }),
      plainPanel([tx("AND", { size: 42, bold: true, color: C.cyan2, width: fill })], {
        width: fixed(170),
        height: fixed(120),
        border: C.cyan,
        justify: "center",
        align: "center",
      }),
      shape({ geometry: "rightArrow", width: fixed(74), height: fixed(36), fill: C.cyan }),
      textPanel("Post-quantum valid", ["manifest signature verifies", "PQ trust chain verifies"], {
        accent: C.green,
        height: fixed(190),
        bodySize: 23,
      }),
    ]),
    plainPanel(
      [
        tx("hybrid_valid = classical_dnssec_valid AND post_quantum_valid", {
          size: 40,
          bold: true,
          color: C.title,
          fontFamily: "Consolas",
          width: fill,
        }),
        tx("If either path fails, the hybrid verdict fails.", { size: 28, color: C.amber, width: fill }),
      ],
      { width: fill, height: fixed(190), border: C.green, justify: "center", align: "center", gap: 18 },
    ),
    row({ width: fill, height: fixed(120), gap: 24 }, [
      statusChip("DNSSEC PASS", C.green, 190),
      statusChip("PQ PASS", C.green, 140),
      statusChip("HYBRID PASS", C.green, 190),
      statusChip("ANY FAIL -> REJECT", C.red, 230),
    ]),
  ]),
  notes:
    "This is the main decision rule. Say it exactly: hybrid_valid equals classical_dnssec_valid AND post_quantum_valid. The AND is important because the design does not accept data just because one path passed. A DNSSEC pass with a broken PQ artifact fails, and a PQ pass with broken DNSSEC also fails.",
  timing: "7:35-8:35",
  contentSummary:
    "Logic diagram with classical DNSSEC validation and PQ validation feeding an AND gate. Formula highlighted prominently.",
});

addSlide({
  kicker: "Build Progression",
  title: "Implementation Phases",
  subtitle: "The work was developed as a staged system, with each phase adding one validation layer or evidence artifact.",
  visual: column({ width: fill, height: fill, gap: 24 }, [
    grid(
      {
        width: fill,
        height: fixed(420),
        columns: [fr(1), fr(1), fr(1), fr(1)],
        rows: [fr(1), fr(1)],
        columnGap: 20,
        rowGap: 20,
      },
      [
        textPanel("Phase 1", "Classical DNSSEC base", { accent: C.cyan, bodySize: 22 }),
        textPanel("Phase 2", "DNSSEC chain validation", { accent: C.cyan, bodySize: 22 }),
        textPanel("Phase 3", "PQ signing layer", { accent: C.blue, bodySize: 22 }),
        textPanel("Phase 4", "PQ trust chain", { accent: C.blue, bodySize: 22 }),
        textPanel("Phase 5", "Hybrid verdict", { accent: C.green, bodySize: 22 }),
        textPanel("Phase 6", "Tamper demonstrations", { accent: C.red, bodySize: 22 }),
        textPanel("Phase 7", "Final report", { accent: C.amber, bodySize: 22 }),
        textPanel("Phase 8", "Documentation and viva pack", { accent: C.violet, bodySize: 22 }),
      ],
    ),
    plainPanel(
      [
        tx("Progression logic", { size: 28, bold: true, color: C.cyan2 }),
        tx("Baseline DNSSEC -> PQ artifact integrity -> PQ delegation trust -> hybrid decision -> tamper evidence -> final reporting", {
          size: 25,
          color: C.body,
        }),
      ],
      { width: fill, height: fixed(130), border: C.border, justify: "center", gap: 12 },
    ),
  ]),
  notes:
    "Present this as an implementation roadmap, not a to-do list. Each phase adds a specific layer: first a working classical chain, then validation, then PQ signatures, then PQ trust, then the hybrid verdict, then negative tamper tests, and finally reports and viva documentation.",
  timing: "8:35-9:40",
  contentSummary:
    "Two-row roadmap of Phases 1-8 with a progression line from DNSSEC baseline to final documentation.",
});

addSlide({
  kicker: "Evidence",
  title: "Validation and Results",
  subtitle: "The project records both successful validation and report generation evidence.",
  visual: row({ width: fill, height: fill, gap: 34 }, [
    column({ width: fixed(720), height: fill, gap: 22 }, [
      textPanel("Authenticated classical DNSSEC", "Resolver returns status NOERROR and the ad flag for www.example.lab.", {
        accent: C.green,
        height: fixed(128),
        bodySize: 20,
      }),
      textPanel("Valid PQ trust chain", "Root PQ anchor authorizes lab.; lab. authorizes example.lab.", {
        accent: C.green,
        height: fixed(128),
        bodySize: 20,
      }),
      textPanel("Hybrid verdict succeeds", "hybrid_valid is true only after both validation paths pass.", {
        accent: C.green,
        height: fixed(128),
        bodySize: 20,
      }),
      textPanel("Final reports generated", "Machine-readable JSON and presentation-friendly Markdown are produced.", {
        accent: C.amber,
        height: fixed(128),
        bodySize: 20,
      }),
    ]),
    column({ width: fill, height: fill, gap: 22 }, [
      plainPanel(
        [
          tx("$ docker compose exec resolver dig @127.0.0.1 www.example.lab A +dnssec", {
            size: 19,
            color: C.cyan2,
            fontFamily: "Consolas",
          }),
          tx("status: NOERROR", { size: 22, color: C.body, fontFamily: "Consolas" }),
          tx("flags: qr rd ra ad", { size: 22, color: C.green, fontFamily: "Consolas", bold: true }),
          tx("www.example.lab.  A  172.20.0.4", { size: 22, color: C.title, fontFamily: "Consolas" }),
          tx("Screenshot slot: insert resolver validation output here", { size: 18, color: C.muted }),
        ],
        { height: fixed(260), fill: "#080808", border: C.cyan, gap: 12 },
      ),
      plainPanel(
        [
          tx("$ powershell -ExecutionPolicy Bypass -File .\\tools\\validate-phase-7.ps1", {
            size: 19,
            color: C.cyan2,
            fontFamily: "Consolas",
          }),
          tx("All Phase 7 final report checks passed.", {
            size: 24,
            color: C.green,
            fontFamily: "Consolas",
            bold: true,
          }),
          tx("/dnssec/pq/phase7.final-report.json", { size: 20, color: C.body, fontFamily: "Consolas" }),
          tx("/dnssec/pq/phase7.final-report.md", { size: 20, color: C.body, fontFamily: "Consolas" }),
          tx("Screenshot slot: insert final validation/report output here", { size: 18, color: C.muted }),
        ],
        { height: fixed(260), fill: "#080808", border: C.green, gap: 12 },
      ),
    ]),
  ]),
  notes:
    "This slide is where you show evidence. The left side is the claim summary; the right side has terminal-style slots where screenshots can be inserted later. If you have only one screenshot, use the resolver dig output or the Phase 7 final report validation because those are the most convincing.",
  timing: "9:40-10:50",
  contentSummary:
    "Validation evidence: authenticated DNSSEC, valid PQ chain, hybrid verdict success, final JSON/Markdown reports. Includes terminal-style screenshot slots.",
});

addSlide({
  kicker: "Security Testing",
  title: "Tamper Attack Demonstrations",
  subtitle: "The negative tests prove the verifier rejects modified artifacts, signatures, and delegations.",
  visual: column({ width: fill, height: fill, gap: 18 }, [
    grid(
      {
        width: fill,
        height: fixed(500),
        columns: [fixed(400), fixed(430), fr(1), fixed(170)],
        rows: [fixed(54), fixed(72), fixed(72), fixed(72), fixed(72), fixed(72), fixed(72)],
        columnGap: 0,
        rowGap: 0,
      },
      [
        tableCell([tx("Tamper case", { size: 20, bold: true, color: C.cyan2 })], { fill: C.panel3, border: C.border, justify: "center" }),
        tableCell([tx("What was changed", { size: 20, bold: true, color: C.cyan2 })], { fill: C.panel3, border: C.border, justify: "center" }),
        tableCell([tx("Detection mechanism", { size: 20, bold: true, color: C.cyan2 })], { fill: C.panel3, border: C.border, justify: "center" }),
        tableCell([tx("Result", { size: 20, bold: true, color: C.cyan2 })], { fill: C.panel3, border: C.border, justify: "center" }),
        ...[
          ["Manifest digest", "zone_sha256 changed", "manifest signature no longer matches", C.red],
          ["Signed-zone artifact", "artifact bytes changed", "recomputed SHA-256 differs", C.red],
          ["Manifest signature", "signature bit flipped", "ML-DSA-65 verification fails", C.red],
          ["Delegation payload", "child key hash changed", "delegation fields no longer bind child key", C.red],
          ["Delegation signature", "parent signature changed", "parent authorization signature fails", C.red],
          ["Parent relationship", "expected parent changed", "chain check rejects invalid parent-child path", C.red],
        ].flatMap(([a, b, c, color]) => [
          tableCell([tx(a, { size: 20, bold: true, color: C.title })], { fill: C.panel, border: C.border, justify: "center" }),
          tableCell([tx(b, { size: 19, color: C.body })], { fill: C.panel, border: C.border, justify: "center" }),
          tableCell([tx(c, { size: 19, color: C.body })], { fill: C.panel, border: C.border, justify: "center" }),
          tableCell([tx("DETECTED", { size: 18, bold: true, color })], { fill: C.panel3, border: color, justify: "center", align: "center" }),
        ]),
      ],
    ),
    tx("Security value: the project shows valid data passes and tampered data fails.", {
      size: 26,
      bold: true,
      color: C.green,
      width: wrap(1400),
    }),
  ]),
  notes:
    "Stress that this is not just a happy-path demo. The tamper suite modifies copied data and expects verification to fail. Walk through one artifact attack and one delegation attack, then summarize that all six categories are detected.",
  timing: "10:50-12:05",
  contentSummary:
    "Six tamper cases in a matrix: manifest digest, signed-zone artifact, manifest signature, delegation payload, delegation signature, and parent relationship. All are detected.",
});

addSlide({
  kicker: "Maturity",
  title: "Limitations and Future Work",
  subtitle: "A defensible prototype is clear about its boundaries and the path beyond the lab.",
  visual: row({ width: fill, height: fill, gap: 36 }, [
    plainPanel(
      [
        tx("Current limitations", { size: 30, bold: true, color: C.amber }),
        tx("- Not native standardized PQ DNSSEC in BIND", { size: 24 }),
        tx("- Not a production deployment", { size: 24 }),
        tx("- No registrar or internet-scale workflow", { size: 24 }),
        tx("- PQ metadata is verified out-of-band in the lab", { size: 24 }),
      ],
      { width: fill, height: fixed(430), border: C.amber, gap: 20, padding: { x: 34, y: 32 } },
    ),
    plainPanel(
      [
        tx("Future direction", { size: 30, bold: true, color: C.cyan2 }),
        tx("- Publish PQ metadata through DNS-compatible mechanisms", { size: 24 }),
        tx("- Explore standard record formats and resolver integration", { size: 24 }),
        tx("- Add stronger key lifecycle and operational policy", { size: 24 }),
        tx("- Evaluate larger multi-zone and failure scenarios", { size: 24 }),
      ],
      { width: fill, height: fixed(430), border: C.cyan, gap: 20, padding: { x: 34, y: 32 } },
    ),
  ]),
  notes:
    "This slide should sound mature, not apologetic. Say that the lab does not pretend to be a production standardized deployment. The value is that it demonstrates an architecture and validation evidence that could inform future standardization or publication experiments.",
  timing: "12:05-13:10",
  contentSummary:
    "Honest limitations and future work: no native PQ DNSSEC in BIND, not production, no registrar workflow, future DNS publication and standardized integration.",
});

addSlide({
  kicker: "Contribution",
  title: "Conclusion",
  subtitle: "The project demonstrates a practical hybrid migration path without overclaiming standard support.",
  visual: column({ width: fill, height: fill, gap: 28 }, [
    plainPanel(
      [
        tx("A hybrid path can be demonstrated today while keeping DNSSEC interoperable.", {
          size: 38,
          bold: true,
          color: C.title,
          width: fill,
        }),
      ],
      { width: fill, height: fixed(130), border: C.cyan, justify: "center", align: "center" },
    ),
    grid(
      { width: fill, height: fixed(320), columns: [fr(1), fr(1)], rows: [fr(1), fr(1)], columnGap: 24, rowGap: 24 },
      [
        textPanel("1. Working classical base", "BIND DNSSEC validates root -> lab. -> example.lab.", { accent: C.cyan }),
        textPanel("2. PQ artifact assurance", "ML-DSA-65 signs canonical manifests of signed-zone artifacts.", { accent: C.blue }),
        textPanel("3. Independent PQ trust", "Parent-to-child PQ key delegations are verified.", { accent: C.green }),
        textPanel("4. Evidence-driven verdict", "Final reports combine successful validation and tamper detection.", { accent: C.amber }),
      ],
    ),
  ]),
  notes:
    "Close by summarizing the contribution in four points. The important phrase is practical hybrid migration path: current DNSSEC remains functional, and PQ assurance is added in parallel. End by saying the project is valuable because it includes both positive validation and negative tamper evidence.",
  timing: "13:10-14:15",
  contentSummary:
    "Four contribution points: classical base, PQ artifact assurance, PQ trust chain, and evidence-driven hybrid verdict.",
});

{
  const slide = deck.slides.add();
  slide.background.fill = C.bg;
  slide.compose(
    column({ name: "thanks-root", width: fill, height: fill, padding: { x: 120, y: 120 }, gap: 32, justify: "center", align: "center" }, [
      tx("Thank You", { name: "thanks-title", size: 96, bold: true, color: C.title, width: hug }),
      rule({ width: fixed(790), height: fixed(8), stroke: C.rule, weight: 8 }),
      tx("Questions and discussion", { name: "thanks-subtitle", size: 30, color: C.cyan2, width: wrap(780) }),
      tx("Bishal Mandi | Hybrid Post-Quantum DNSSEC Architecture | 2026", {
        name: "thanks-meta",
        size: 22,
        color: C.muted,
        width: wrap(940),
      }),
    ]),
    { frame: { left: 0, top: 0, width: W, height: H }, baseUnit: 8 },
  );
  slide.speakerNotes.setText(
    "Use this slide to invite questions. If asked about the strongest defense of the project, point to the honest architecture split and the fact that both positive validation and negative tamper tests are shown.",
  );
  slidesMeta.push({
    number: 14,
    title: "Thank You",
    onSlide: "Thank You, Questions and discussion, presenter and project metadata.",
    visual: "Centered closing slide matching the sample PPT style.",
    notes: slide.speakerNotes.text,
    timing: "14:15-15:00",
  });
}

await fs.mkdir("output", { recursive: true });
await fs.mkdir("scratch/final-previews", { recursive: true });

const pptx = await PresentationFile.exportPptx(deck);
await pptx.save("output/output.pptx");

for (let index = 0; index < deck.slides.count; index += 1) {
  const slide = deck.slides.getItem(index);
  const png = await slide.export({ format: "png", scale: 1 });
  await fs.writeFile(
    path.join("scratch/final-previews", `slide-${String(index + 1).padStart(2, "0")}.png`),
    Buffer.from(await png.arrayBuffer()),
  );
}

const timingRows = slidesMeta.map((s) => `| ${s.number} | ${s.title} | ${s.timing} |`).join("\n");
const details = slidesMeta
  .map(
    (s) => `## Slide ${s.number}: ${s.title}

**On-slide text**

${s.onSlide}

**Diagram or visual description**

${s.visual}

**Speaker notes**

${s.notes}
`,
  )
  .join("\n");

const contentMd = `# Hybrid Post-Quantum DNSSEC Architecture - Presentation Content

## Timing Guide

| Slide | Title | Target time |
| --- | --- | --- |
${timingRows}

${details}
## Screenshot Suggestions

- Slide 10 left terminal slot: insert the resolver \`dig @127.0.0.1 www.example.lab A +dnssec\` output showing \`status: NOERROR\`, the \`ad\` flag, and \`172.20.0.4\`.
- Slide 10 right terminal slot: insert \`validate-phase-7.ps1\` output showing \`All Phase 7 final report checks passed.\`.
- If you want one extra evidence screenshot during Q&A, use the Phase 6 tamper report output showing all tamper demonstrations detected.
`;

await fs.writeFile("scratch/hybrid-pq-dnssec-slide-content.md", contentMd);

console.log(JSON.stringify({ slides: deck.slides.count, pptx: "output/output.pptx", previews: "scratch/final-previews" }, null, 2));
