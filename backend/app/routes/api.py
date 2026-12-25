from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, File, HTTPException, UploadFile

from app.schemas import AssessmentOpen, AssessmentUpdate, EnquiryReply, EnquiryRequest, ListingCreate
from app.services.data import load_data


router = APIRouter()
_demo_listings = None
_demo_locations = None
_assessments = None
_enquiries = None


def demo_listings():
    global _demo_listings
    if _demo_listings is None:
        _demo_listings = [dict(item) for item in load_data()["listings"]]
    return _demo_listings


def demo_locations():
    global _demo_locations
    if _demo_locations is None:
        _demo_locations = [dict(item) for item in load_data()["locations"]]
    return _demo_locations


def assessments():
    global _assessments
    if _assessments is None:
        _assessments = {}
    return _assessments


def enquiries():
    global _enquiries
    if _enquiries is None:
        _enquiries = []
    return _enquiries


def now_iso():
    return datetime.now(timezone.utc).isoformat()

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
ALLOWED_TYPES = {"image/jpeg", "image/png"}
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png"}


@router.get("/api/health")
def health():
    return {"status": "ok", "mode": "demo"}


@router.get("/api/dashboard")
def dashboard():
    data = load_data()
    all_assessments = list(assessments().values())
    analyses = all_assessments
    counts = {}
    quantity_by_category = {}
    for analysis in analyses:
        for material in analysis.get("materials", []):
            counts[material["material_id"]] = material["name"]
            quantity_by_category[material["material_id"]] = quantity_by_category.get(material["material_id"], 0) + float(material.get("quantity") or 0)
    recent = sorted(analyses, key=lambda item: item["updated_at"], reverse=True)[:3]
    return {
        "total_sample_analyses": len(all_assessments),
        "material_categories": len(counts),
        "sample_reusable_quantity_kg": sum(quantity_by_category.values()),
        "marketplace_listings": len(demo_listings()),
        "recent_analyses": [
            {
                "assessment_id": item["assessment_id"],
                "sample": next((sample for sample in data["samples"] if sample["id"] == item["sample_id"]), None),
                "material_count": len(item["materials"]),
                "status": item["status"],
            }
            for item in recent
        ],
    }


@router.get("/api/samples")
def samples():
    return load_data()["samples"]


@router.get("/api/analysis/{sample_id}")
def analysis(sample_id: str):
    data = load_data()
    result = data["analyses"].get(sample_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Sample analysis not found")
    sample = next((item for item in data["samples"] if item["id"] == sample_id), None)
    return {**result, "sample": sample}


@router.post("/api/assessments/open")
def open_assessment(request: AssessmentOpen):
    data = load_data()
    result = data["analyses"].get(request.sample_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Sample analysis not found")
    sample = next((item for item in data["samples"] if item["id"] == request.sample_id), None)
    existing = next(
        (item for item in reversed(sorted(assessments().values(), key=lambda value: value["created_at"]))
         if item["sample_id"] == request.sample_id),
        None,
    )
    if existing:
        existing["status"] = "Detection viewed"
        existing["updated_at"] = now_iso()
        return existing
    assessment_id = "assessment-" + uuid4().hex[:10]
    timestamp = now_iso()
    materials = []
    for item in result["materials"]:
        material = dict(item)
        material["assessment_condition"] = "Requires Inspection"
        material["condition"] = item.get("condition", "Requires Inspection")
        material["measurement_source"] = item.get("measurement_source", "Sample estimate")
        material["changed"] = False
        materials.append(material)
    record = {
        "assessment_id": assessment_id,
        "sample_id": request.sample_id,
        "sample": sample,
        "status": "Detection viewed",
        "materials": materials,
        "notice": result["notice"],
        "created_at": timestamp,
        "updated_at": timestamp,
    }
    assessments()[assessment_id] = record
    return record


@router.get("/api/assessments")
def list_assessments():
    return sorted(assessments().values(), key=lambda item: item["updated_at"], reverse=True)


@router.get("/api/assessments/{assessment_id}")
def get_assessment(assessment_id: str):
    record = assessments().get(assessment_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Assessment not found")
    return record


@router.put("/api/assessments/{assessment_id}/materials")
def update_assessment_materials(assessment_id: str, request: AssessmentUpdate):
    record = assessments().get(assessment_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Assessment not found")
    updated = []
    for item in request.materials:
        material = item.model_dump()
        material["changed"] = True
        material["measurement_source"] = "User-confirmed record"
        updated.append(material)
    record["materials"] = updated
    record["status"] = request.status or "Material report saved"
    record["updated_at"] = now_iso()
    return record


@router.post("/api/upload")
async def upload(file: UploadFile = File(...)):
    extension = Path(file.filename or "").suffix.lower()
    if file.content_type not in ALLOWED_TYPES or extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=415, detail="Upload a JPG, JPEG, or PNG image.")
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if not content:
        raise HTTPException(status_code=400, detail="The selected image is empty.")
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Image must be 10 MB or smaller.")
    return {
        "upload_id": str(uuid4()),
        "filename": Path(file.filename).name,
        "size_bytes": len(content),
        "mode": "demo",
        "message": "Image validated. No AI inference was run; choose a sample scenario to view predefined results.",
    }


@router.get("/api/materials")
def materials():
    data = load_data()
    latest = data["analyses"]["sample-mixed-renovation"]["materials"]
    return latest


@router.get("/api/recommendations")
def recommendations(assessment_id: str | None = None):
    data = load_data()
    base = {item["material_id"]: item for item in data["recommendations"]}
    record = assessments().get(assessment_id) if assessment_id else None
    if record is None:
        return data["recommendations"]

    dynamic = []
    for material in record["materials"]:
        material_id = material["material_id"]
        recommendation = dict(base.get(material_id, base["mixed"]))
        condition = material.get("assessment_condition") or material.get("condition") or "Requires Inspection"
        quantity = material.get("quantity")
        unit = material.get("unit")
        if condition == "Good / Reusable":
            recommendation["route"] = "Direct reuse"
            recommendation["explanation"] = f"{material['name']} is user-confirmed reusable. Consider a qualified reuse pathway for the recorded {quantity} {unit}."
        elif condition == "Damaged":
            recommendation["route"] = "Repair, processing or recycling"
            recommendation["explanation"] = f"The recorded {material['name']} is damaged. Use repair or approved processing only after inspection."
        elif condition == "Contaminated":
            recommendation["route"] = "Special handling assessment"
            recommendation["explanation"] = f"{material['name']} is marked contaminated. Do not reuse until hazards and contamination are assessed."
        elif condition == "Requires Inspection":
            recommendation["route"] = "Inspection before reuse"
            recommendation["explanation"] = f"{material['name']} requires inspection before a reuse or recycling decision."
        else:
            recommendation["route"] = "Separated assessment"
            recommendation["explanation"] = f"The {material['name']} record is mixed and should be separated and assessed before reuse."
        dynamic.append({
            **recommendation,
            "quantity": quantity,
            "unit": unit,
            "condition": condition,
            "assessment_id": record["assessment_id"],
        })
    return dynamic


@router.get("/api/listings")
def listings():
    return demo_listings()


@router.get("/api/listings/{listing_id}")
def listing_detail(listing_id: str):
    result = next((item for item in demo_listings() if item["id"] == listing_id), None)
    if result is None:
        raise HTTPException(status_code=404, detail="Marketplace listing not found")
    return result


@router.post("/api/enquiries")
def enquiry(request: EnquiryRequest):
    if not any(item["id"] == request.listing_id for item in demo_listings()):
        raise HTTPException(status_code=404, detail="Marketplace listing not found")
    reference = "ENQ-" + uuid4().hex[:8].upper()
    enquiries().append({
        "listing": next(item for item in demo_listings() if item["id"] == request.listing_id),
        "listing_id": request.listing_id,
        "name": request.name,
        "email": request.email,
        "message": request.message,
        "reference": reference,
        "status": "New",
        "seller_response": "",
        "created_at": now_iso(),
    })
    return {
        "status": "demo",
        "reference": reference,
        "message": "Demo enquiry recorded for this session. No message was sent to a seller.",
    }


@router.get("/api/enquiries")
def list_enquiries():
    return sorted(enquiries(), key=lambda item: item["created_at"], reverse=True)


@router.put("/api/enquiries/{reference}/respond")
def respond_to_enquiry(reference: str, request: EnquiryReply):
    item = next((entry for entry in enquiries() if entry["reference"] == reference), None)
    if item is None:
        raise HTTPException(status_code=404, detail="Enquiry not found")
    item["seller_response"] = request.response
    item["status"] = "Responded"
    item["responded_at"] = now_iso()
    return item


@router.post("/api/listings")
def create_listing(request: ListingCreate):
    listing = request.model_dump()
    listing_id = "listing-demo-" + uuid4().hex[:8]
    listing.update({
        "id": listing_id,
        "currency": "INR",
        "location_id": "vasai-sample",
        "created_by": "seller",
        "image": request.image or "https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=900&q=80",
    })
    demo_listings().insert(0, listing)
    demo_locations().insert(0, {
        "id": listing_id,
        "type": "listing",
        "listing_id": listing_id,
        "name": request.material,
        "material": request.material,
        "material_id": request.material_id,
        "quantity": request.quantity,
        "unit": request.unit,
        "condition": request.condition,
        "location": request.location,
        "price": request.price,
        "latitude": 19.3919,
        "longitude": 72.8397,
        "description": request.description,
    })
    return listing


@router.put("/api/listings/{listing_id}")
def update_listing(listing_id: str, request: ListingCreate):
    listing = next((item for item in demo_listings() if item["id"] == listing_id), None)
    if listing is None:
        raise HTTPException(status_code=404, detail="Marketplace listing not found")
    listing.update(request.model_dump())
    listing["id"] = listing_id
    location = next((item for item in demo_locations() if item.get("listing_id") == listing_id), None)
    if location:
        location.update({
            "name": request.material,
            "material": request.material,
            "material_id": request.material_id,
            "quantity": request.quantity,
            "unit": request.unit,
            "condition": request.condition,
            "location": request.location,
            "price": request.price,
            "description": request.description,
        })
    return listing


@router.get("/api/map/locations")
def map_locations():
    return demo_locations()


@router.get("/api/map/summary")
def map_summary():
    locations = demo_locations()
    return {
        "material_listings": sum(1 for item in locations if item["type"] == "listing"),
        "recycling_facilities": sum(1 for item in locations if item["type"] == "facility"),
        "construction_sites": sum(1 for item in locations if item["type"] == "site"),
        "available_material_categories": len({item["material"] for item in locations if item["type"] == "listing"}),
    }


@router.post("/api/matches/search")
def search_matches(request: dict):
    material = str(request.get("material", ""))
    quantity = float(request.get("quantity", 0) or 0)
    location = str(request.get("location", ""))
    condition = str(request.get("condition", ""))

    matches = []
    for listing in demo_listings():
        material_match = material.lower() in listing["material"].lower() or listing["material_id"].lower() == material.lower()
        quantity_match = float(listing["quantity"]) >= quantity
        location_match = not location or location.lower() in listing["location"].lower()
        condition_match = not condition or condition.lower() == "any" or condition.lower() in listing["condition"].lower()
        score = sum((material_match, quantity_match, location_match, condition_match))
        if score >= 2:
            matches.append({
                **listing,
                "match_score": score,
                "match_explanation": "Rule-based match: "
                + ("material compatible" if material_match else "material category differs")
                + (", quantity available" if quantity_match else ", quantity is below requested amount")
                + (", location compatible" if location_match else ", outside preferred location")
                + (", condition acceptable" if condition_match else ", condition needs review"),
            })
    return sorted(matches, key=lambda item: item["match_score"], reverse=True)


@router.get("/api/impact")
def impact(assessment_id: str | None = None):
    records = (
        [assessments()[assessment_id]]
        if assessment_id and assessment_id in assessments()
        else list(assessments().values())
    )
    materials = [material for record in records for material in record["materials"]]
    reusable = 0.0
    recyclable = 0.0
    assessment_quantity = 0.0
    total = 0.0
    for material in materials:
        quantity = float(material.get("quantity") or 0)
        total += quantity
        condition = material.get("assessment_condition") or material.get("condition") or ""
        if condition in {"Good / Reusable", "Mixed"}:
            reusable += quantity
        elif condition == "Contaminated" or condition == "Requires Inspection":
            assessment_quantity += quantity
        elif material["material_id"] in {"concrete", "plastic", "mixed"}:
            recyclable += quantity
        else:
            recyclable += quantity
    condition_distribution = {}
    material_distribution = []
    for material in materials:
        name = material["name"]
        quantity = float(material.get("quantity") or 0)
        material_distribution.append({"material": name, "quantity": quantity, "unit": material.get("unit", "pieces")})
        condition = material.get("assessment_condition") or material.get("condition") or "Requires Inspection"
        condition_distribution[condition] = condition_distribution.get(condition, 0.0) + quantity
    return {
        "total_sample_quantity": total,
        "reusable_quantity": reusable,
        "recyclable_quantity": recyclable,
        "assessment_quantity": assessment_quantity,
        "material_distribution": material_distribution,
        "condition_distribution": [
            {"condition": condition, "quantity": quantity}
            for condition, quantity in condition_distribution.items()
        ],
        "assessment_count": len(records),
    }
