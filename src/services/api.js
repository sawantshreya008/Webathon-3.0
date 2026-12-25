async function request(path, options = {}) {
  const response = await fetch(path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.detail || `Request failed (${response.status})`);
  }
  return body;
}

export const api = {
  dashboard: () => request("/api/dashboard"),
  samples: () => request("/api/samples"),
  analysis: (sampleId) => request(`/api/analysis/${encodeURIComponent(sampleId)}`),
  openAssessment: (sampleId) => request("/api/assessments/open", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sample_id: sampleId })
  }),
  assessments: () => request("/api/assessments"),
  assessment: (assessmentId) => request(`/api/assessments/${encodeURIComponent(assessmentId)}`),
  updateAssessment: (assessmentId, payload) => request(`/api/assessments/${encodeURIComponent(assessmentId)}/materials`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  }),
  materials: () => request("/api/materials"),
  recommendations: (assessmentId) => request(`/api/recommendations${assessmentId ? `?assessment_id=${encodeURIComponent(assessmentId)}` : ""}`),
  listings: () => request("/api/listings"),
  listing: (listingId) => request(`/api/listings/${encodeURIComponent(listingId)}`),
  createListing: (payload) => request("/api/listings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  }),
  updateListing: (listingId, payload) => request(`/api/listings/${encodeURIComponent(listingId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  }),
  mapLocations: () => request("/api/map/locations"),
  mapSummary: () => request("/api/map/summary"),
  materialMatches: (payload) => request("/api/matches/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  }),
  impact: (assessmentId) => request(`/api/impact${assessmentId ? `?assessment_id=${encodeURIComponent(assessmentId)}` : ""}`),
  upload: (file) => {
    const formData = new FormData();
    formData.append("file", file);
    return request("/api/upload", { method: "POST", body: formData });
  },
  enquiry: (payload) => request("/api/enquiries", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  }),
  enquiries: () => request("/api/enquiries"),
  respondToEnquiry: (reference, response) => request(`/api/enquiries/${encodeURIComponent(reference)}/respond`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ response })
  })
};
