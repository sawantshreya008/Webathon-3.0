import mixedRubbleImage from "../assets/waste-sample-1.jpg";
import concreteDemolitionImage from "../assets/waste-sample-2.jpg";
import timberSalvageImage from "../assets/waste-sample-3.jpg";
import mixedSiteImage from "../assets/waste-sample-4.jpg";

export const wasteSamples = {
  "sample-mixed-renovation": {
    image: mixedRubbleImage,
    name: "Mixed rubble and construction offcuts",
    description: "A site pile with visible brick, concrete rubble, timber offcuts, and plastic sheeting or pipes."
  },
  "sample-concrete-demolition": {
    image: concreteDemolitionImage,
    name: "Concrete and brick demolition rubble",
    description: "Broken concrete slabs and brick rubble with exposed metal reinforcement."
  },
  "sample-timber-salvage": {
    image: timberSalvageImage,
    name: "Stacked timber salvage",
    description: "Recovered timber boards and frames with visible metal fittings."
  },
  "sample-site-mixed": {
    image: mixedSiteImage,
    name: "Mixed construction site sorting area",
    description: "A site containing rubble, brick stacks, timber offcuts, and bagged mixed material."
  }
};

export const detectionRegionsBySample = {
  "sample-mixed-renovation": [
    { materialId: "wood", left: 13, top: 24, width: 41, height: 24 },
    { materialId: "plastic", left: 56, top: 38, width: 34, height: 19 },
    { materialId: "brick", left: 16, top: 58, width: 31, height: 26 },
    { materialId: "concrete", left: 52, top: 60, width: 32, height: 24 }
  ],
  "sample-concrete-demolition": [
    { materialId: "metal", left: 14, top: 27, width: 26, height: 24 },
    { materialId: "concrete", left: 51, top: 20, width: 38, height: 34 },
    { materialId: "brick", left: 39, top: 57, width: 42, height: 30 }
  ],
  "sample-timber-salvage": [
    { materialId: "wood", left: 5, top: 27, width: 62, height: 61 },
    { materialId: "metal", left: 70, top: 61, width: 23, height: 22 }
  ],
  "sample-site-mixed": [
    { materialId: "mixed", left: 36, top: 36, width: 26, height: 25 },
    { materialId: "concrete", left: 65, top: 55, width: 30, height: 33 }
  ]
};

export function getWasteSample(sample) {
  if (!sample) return sample;
  const presentation = wasteSamples[sample.id];
  return presentation ? { ...sample, ...presentation } : sample;
}

export function getWasteImage(sampleId, fallback = "") {
  return wasteSamples[sampleId]?.image || fallback;
}

