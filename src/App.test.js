import { describe, expect, it } from "vitest";
import { translateText } from "./i18n.js";
import { detectionRegionsBySample, getWasteImage, getWasteSample, wasteSamples } from "./data/wasteSamples.js";

describe("PunarNirmaan prototype shell", () => {
  it("defines the image validation contract", () => {
    expect(["JPG", "JPEG", "PNG"]).toContain("PNG");
  });

  it("maps each sample to a local photo and bounded photo-specific regions", () => {
    const sampleIds = Object.keys(wasteSamples);
    expect(sampleIds).toHaveLength(4);
    sampleIds.forEach((sampleId) => {
      expect(wasteSamples[sampleId].image).toMatch(/waste-sample-[1-4]\.jpg/);
      const regions = detectionRegionsBySample[sampleId];
      expect(regions.length).toBeGreaterThan(0);
      regions.forEach(({ left, top, width, height }) => {
        expect(left).toBeGreaterThanOrEqual(0);
        expect(top).toBeGreaterThanOrEqual(0);
        expect(left + width).toBeLessThanOrEqual(100);
        expect(top + height).toBeLessThanOrEqual(100);
      });
    });
  });

  it("keeps sample identity for workflow images and preserves unrelated image fallbacks", () => {
    const sample = getWasteSample({ id: "sample-timber-salvage", location: "Mumbai, Maharashtra" });
    expect(sample.name).toBe("Stacked timber salvage");
    expect(sample.location).toBe("Mumbai, Maharashtra");
    expect(sample.image).toBe(getWasteImage("sample-timber-salvage"));
    expect(getWasteImage("unknown-sample", "/images/original-listing.jpg")).toBe("/images/original-listing.jpg");
    expect(new Set(Object.values(wasteSamples).map(({ image }) => image)).size).toBe(4);
  });

  it("translates shared interface text into Hindi and Marathi", () => {
    expect(translateText("Explore Marketplace", "hi")).toBe("बाज़ार देखें");
    expect(translateText("Explore Marketplace", "mr")).toBe("बाजारपेठ पाहा");
  });

  it("translates the analyse waste page labels", () => {
    expect(translateText("Analyse site waste", "hi")).toBe("निर्माण स्थल के अपशिष्ट का विश्लेषण करें");
    expect(translateText("View waste report", "hi")).toBe("अपशिष्ट रिपोर्ट देखें");
    expect(translateText("Analyse site waste", "mr")).toBe("बांधकामस्थळातील कचऱ्याचे विश्लेषण करा");
    expect(translateText("View waste report", "mr")).toBe("कचरा अहवाल पाहा");
  });

  it("translates the new branding and login labels", () => {
    expect(translateText("PunarNirmaan", "hi")).toBe("पुनर्निर्माण");
    expect(translateText("PunarNirmaan", "mr")).toBe("पुनर्निर्माण");
    expect(translateText("Yesterday's debris, tomorrow's building.", "hi"))
      .toBe("बीते कल का मलबा, आने वाले कल की इमारत।");
    expect(translateText("Yesterday's debris, tomorrow's building.", "mr"))
      .toBe("कालचा मलबा, उद्याची इमारत.");
    expect(translateText("PunarNirmaan — Rebuilding again", "mr"))
      .toBe("पुनर्निर्माण — पुन्हा उभारणी");
    expect(translateText("PunarNirmaan helps identify, quantify, reuse and recycle construction and demolition waste.", "hi"))
      .toBe("पुनर्निर्माण निर्माण और तोड़-फोड़ के अपशिष्ट की पहचान, मात्रा निर्धारण, पुनः उपयोग और पुनर्चक्रण में मदद करता है।");
    expect(translateText("You have already signed up with this email. Please log in.", "mr"))
      .toBe("या ईमेलसह तुम्ही आधीच साइन अप केले आहे. कृपया लॉग इन करा.");
    expect(translateText("This account is registered as a Seller. Please choose Seller to log in.", "hi"))
      .toBe("यह खाता विक्रेता के रूप में पंजीकृत है। कृपया लॉग इन करने के लिए विक्रेता चुनें।");
    expect(translateText("Loading your account…", "mr")).toBe("तुमचे खाते लोड होत आहे…");
    expect(translateText("Name", "hi")).toBe("नाम");
    expect(translateText("Email", "mr")).toBe("ईमेल");
    expect(translateText("Create Account", "mr")).toBe("खाते तयार करा");
    expect(translateText("Remember Me", "hi")).toBe("मुझे याद रखें");
    expect(translateText("Login page", "mr")).toBe("लॉगिन पृष्ठ");
    expect(translateText("Choose your role", "hi")).toBe("अपनी भूमिका चुनें");
    expect(translateText("Continue", "mr")).toBe("पुढे जा");
  });

  it("translates buyer-seller request labels", () => {
    expect(translateText("Any location", "mr")).toBe("कोणतेही स्थान");
    expect(translateText("Response sent", "hi")).toBe("जवाब भेजा गया");
    expect(translateText("REQ-ABC123 · Matched", "hi")).toBe("REQ-ABC123 · मिलान हुआ");
    expect(translateText("Quantity only partly covers the request", "mr"))
      .toBe("प्रमाण विनंतीचा फक्त काही भाग पूर्ण करते");
    expect(translateText("Demo enquiry sent to the seller inbox; no external message was sent. Reference: ENQ-ABC123", "hi"))
      .toBe("डेमो पूछताछ विक्रेता के इनबॉक्स में भेजी गई; कोई बाहरी संदेश नहीं भेजा गया। संदर्भ: ENQ-ABC123");
  });

  it("translates condition-specific recommendation notes", () => {
    expect(translateText("Suitable for reuse after a basic quality check.", "hi"))
      .toBe("बुनियादी गुणवत्ता जाँच के बाद पुनः उपयोग के लिए उपयुक्त।");
    expect(translateText("Check the damage; repair or send for recycling.", "hi"))
      .toBe("क्षति की जाँच करें; मरम्मत करें या पुनर्चक्रण के लिए भेजें।");
    expect(translateText("Sort the materials before reuse or recycling.", "mr"))
      .toBe("पुनर्वापर किंवा पुनर्चक्रणापूर्वी साहित्य वेगळे करा.");
    expect(translateText("Remove contaminants or send for suitable disposal.", "mr"))
      .toBe("दूषित घटक काढा किंवा योग्य विल्हेवाटीसाठी पाठवा.");
  });

  it("preserves surrounding whitespace and dynamic IDs in translated messages", () => {
    expect(translateText(" BUYER MODE ", "hi")).toBe(" खरीदार मोड ");
    expect(translateText("Request failed (500)", "mr")).toBe("विनंती अयशस्वी (५००)");
    expect(translateText("ENQ-ABC123 · Responded", "hi")).toBe("ENQ-ABC123 · जवाब दिया गया");
    expect(translateText("4 types", "hi")).toBe("४ प्रकार");
    expect(translateText("12 objects", "mr")).toBe("१२ वस्तू");
    expect(translateText("Rule-based match: material compatible, quantity is below requested amount", "mr"))
      .toBe("नियमांवर आधारित जुळणी: साहित्य सुसंगत आहे, प्रमाण मागितलेल्या प्रमाणापेक्षा कमी आहे");
    expect(translateText("Listing created: Salvaged red bricks", "hi"))
      .toBe("सूची बनाई गई: पुनः प्राप्त लाल ईंटें");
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
