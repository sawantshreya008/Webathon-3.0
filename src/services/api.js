async function request(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const response = await fetch(path, { ...options, headers, credentials: "include" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.detail || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return body;
}

const jsonRequest = (path, method, payload) => request(path, {
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload)
});

export const api = {
  login: (payload) => jsonRequest("/api/auth/login", "POST", payload),
  signup: (payload) => jsonRequest("/api/auth/signup", "POST", payload),
  currentUser: () => request("/api/auth/me"),
  updateProfile: (payload) => jsonRequest("/api/auth/me", "PUT", payload),
  logout: () => request("/api/auth/logout", { method: "POST" }),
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
  deleteListing: (listingId) => request(`/api/listings/${encodeURIComponent(listingId)}`, { method: "DELETE" }),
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
  }),
  materialRequests: () => request("/api/requests"),
  createMaterialRequest: (payload) => request("/api/requests", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  }),
  respondToMaterialRequest: (reference, response) => request(`/api/requests/${encodeURIComponent(reference)}/respond`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ response })
  })
};
