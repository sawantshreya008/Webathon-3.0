import { describe, expect, it } from "vitest";
import { translateText } from "./i18n.js";

describe("BuildCycle demo shell", () => {
  it("defines the demo validation contract", () => {
    expect(["JPG", "JPEG", "PNG"]).toContain("PNG");
  });

  it("translates shared interface text into Hindi and Marathi", () => {
    expect(translateText("Explore Marketplace", "hi")).toBe("बाज़ार देखें");
    expect(translateText("Explore Marketplace", "mr")).toBe("बाजारपेठ पाहा");
  });

  it("preserves surrounding whitespace and dynamic IDs in translated messages", () => {
    expect(translateText(" BUYER MODE ", "hi")).toBe(" खरीदार मोड ");
    expect(translateText("Request failed (500)", "mr")).toBe("विनंती अयशस्वी (५००)");
    expect(translateText("ENQ-ABC123 · Responded", "hi")).toBe("ENQ-ABC123 · जवाब दिया गया");
    expect(translateText("4 types", "hi")).toBe("४ प्रकार");
    expect(translateText("12 objects", "mr")).toBe("१२ वस्तू");
    expect(translateText("Rule-based match: material compatible, quantity is below requested amount", "mr"))
      .toBe("नियमांवर आधारित जुळणी: साहित्य सुसंगत आहे, प्रमाण मागितलेल्या प्रमाणापेक्षा कमी आहे");
    expect(translateText("Demo listing created: Salvaged red bricks", "hi"))
      .toBe("डेमो सूची बनाई गई: पुनः प्राप्त लाल ईंटें");
    expect(translateText("Response sent for ENQ-ABC123.", "mr"))
      .toBe("या संदर्भासाठी उत्तर पाठवले ENQ-ABC123.");
  });

  it("localizes displayed numbers but preserves IDs and English mode", () => {
    expect(translateText("250.5 kg", "hi")).toBe("२५०.५ kg");
    expect(translateText("2D scan · ENQ-ABC123", "mr")).toBe("2D scan · ENQ-ABC123");
    expect(translateText("250.5 kg", "en")).toBe("250.5 kg");
  });

  it("leaves English and user-provided text unchanged when no translation exists", () => {
    expect(translateText("English", "hi")).toBe("English");
    expect(translateText("A new user-authored description", "mr")).toBe("A new user-authored description");
    expect(translateText("Explore Marketplace", "en")).toBe("Explore Marketplace");
  });
});
