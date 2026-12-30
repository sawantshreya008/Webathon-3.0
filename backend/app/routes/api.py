from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from app.auth import current_user, optional_current_user
from app.schemas import (
    AssessmentOpen,
    AssessmentUpdate,
    EnquiryReply,
    EnquiryRequest,
    ListingCreate,
    MaterialMatchRequest,
    MaterialRequestCreate,
    MaterialRequestReply,
)
from app.services.data import load_data


router = APIRouter()
DEMO_SELLER_EMAIL = "seller@demo.com"
_demo_listings = None
_demo_locations = None
_assessments = None
_enquiries = None
_material_requests = None


def demo_listings():
    global _demo_listings
    if _demo_listings is None:
        _demo_listings = [
            {**item, "created_by": "seller", "seller_email": DEMO_SELLER_EMAIL}
            for item in load_data()["listings"]
        ]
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


def material_requests():
    global _material_requests
    if _material_requests is None:
        _material_requests = []
    return _material_requests


def require_role(user: dict, required_role: str):
    if user["role"] != required_role:
        raise HTTPException(status_code=403, detail="This account cannot perform that action.")
    return user


def normalize_unit(value: str) -> str:
    return value.strip().casefold()


def city_name(location: str) -> str:
    return location.split(",", 1)[0].strip().casefold()


def is_available(listing: dict) -> bool:
    return listing.get("availability") in {"Available", "Limited"}


def listing_matches_request(listing: dict, request: dict) -> bool:
    return (
        is_available(listing)
        and listing.get("material_id", "").casefold() == request["material_id"].casefold()
        and normalize_unit(listing.get("unit", "")) == normalize_unit(request["unit"])
    )


def reconcile_open_requests(listing: dict):
    if not is_available(listing):
        return
    for request in material_requests():
        if request["listing_id"] is None and listing_matches_request(listing, request):
            request["listing_id"] = listing["id"]
            request["listing"] = dict(listing)
            request["seller_email"] = listing["seller_email"]
            request["status"] = "Matched"


def now_iso():
    return datetime.now(timezone.utc).isoformat()

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
ALLOWED_TYPES = {"image/jpeg", "image/png"}
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png"}


@router.get("/api/health")
def health():
    return {"status": "ok", "mode": "demo"}


@router.get("/api/dashboard")
def dashboard(user: dict = Depends(current_user)):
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
def samples(user: dict = Depends(current_user)):
    require_role(user, "seller")
    return load_data()["samples"]


@router.get("/api/analysis/{sample_id}")
def analysis(sample_id: str, user: dict = Depends(current_user)):
    require_role(user, "seller")
    data = load_data()
    result = data["analyses"].get(sample_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Sample analysis not found")
    sample = next((item for item in data["samples"] if item["id"] == sample_id), None)
    return {**result, "sample": sample}


@router.post("/api/assessments/open")
def open_assessment(request: AssessmentOpen, user: dict = Depends(current_user)):
    require_role(user, "seller")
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
def list_assessments(user: dict = Depends(current_user)):
    require_role(user, "seller")
    return sorted(assessments().values(), key=lambda item: item["updated_at"], reverse=True)


@router.get("/api/assessments/{assessment_id}")
def get_assessment(assessment_id: str, user: dict = Depends(current_user)):
    require_role(user, "seller")
    record = assessments().get(assessment_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Assessment not found")
    return record


@router.put("/api/assessments/{assessment_id}/materials")
def update_assessment_materials(
    assessment_id: str,
    request: AssessmentUpdate,
    user: dict = Depends(current_user),
):
    require_role(user, "seller")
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
async def upload(file: UploadFile = File(...), user: dict = Depends(current_user)):
    require_role(user, "seller")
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
def materials(user: dict = Depends(current_user)):
    require_role(user, "buyer")
    data = load_data()
    latest = data["analyses"]["sample-mixed-renovation"]["materials"]
    return latest


@router.get("/api/recommendations")
def recommendations(assessment_id: str | None = None, user: dict = Depends(current_user)):
    require_role(user, "seller")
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
            recommendation["explanation"] = "Material is suitable for reuse after a basic quality check."
            recommendation["note"] = "Suitable for reuse after a basic quality check."
        elif condition == "Damaged":
            recommendation["route"] = "Repair, processing or recycling"
            recommendation["explanation"] = "Assess the damage before repair or recycling."
            recommendation["note"] = "Check the damage; repair or send for recycling."
        elif condition == "Mixed":
            recommendation["route"] = "Separated assessment"
            recommendation["explanation"] = "Separate and assess the material before choosing a recovery route."
            recommendation["note"] = "Sort the materials before reuse or recycling."
        elif condition == "Contaminated":
            recommendation["route"] = "Special handling assessment"
            recommendation["explanation"] = "Assess hazards before handling, reuse or disposal."
            recommendation["note"] = "Remove contaminants or send for suitable disposal."
        elif condition == "Requires Inspection":
            recommendation["route"] = "Inspection before reuse"
            recommendation["explanation"] = f"{material['name']} requires inspection before a reuse or recycling decision."
        dynamic.append({
            **recommendation,
            "quantity": quantity,
            "unit": unit,
            "condition": condition,
            "assessment_id": record["assessment_id"],
        })
    return dynamic


@router.get("/api/listings")
def listings(user: dict | None = Depends(optional_current_user)):
    records = demo_listings()
    if user and user["role"] == "seller":
        return [item for item in records if item["seller_email"] == user["email"]]
    return [item for item in records if is_available(item)]


@router.get("/api/listings/{listing_id}")
def listing_detail(listing_id: str):
    result = next((item for item in demo_listings() if item["id"] == listing_id), None)
    if result is None:
        raise HTTPException(status_code=404, detail="Marketplace listing not found")
    return result


@router.post("/api/enquiries")
def enquiry(request: EnquiryRequest, user: dict = Depends(current_user)):
    buyer_email = require_role(user, "buyer")["email"]
    listing = next((item for item in demo_listings() if item["id"] == request.listing_id), None)
    if listing is None or not is_available(listing):
        raise HTTPException(status_code=404, detail="Marketplace listing not found")
    reference = "ENQ-" + uuid4().hex[:8].upper()
    enquiries().append({
        "listing": dict(listing),
        "listing_id": request.listing_id,
        "buyer_email": buyer_email,
        "seller_email": listing["seller_email"],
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
        "message": "Demo enquiry sent to the seller inbox; no external message was sent.",
    }


@router.get("/api/enquiries")
def list_enquiries(user: dict = Depends(current_user)):
    key = "buyer_email" if user["role"] == "buyer" else "seller_email"
    return sorted(
        (item for item in enquiries() if item[key] == user["email"]),
        key=lambda item: item["created_at"],
        reverse=True,
    )


@router.put("/api/enquiries/{reference}/respond")
def respond_to_enquiry(
    reference: str,
    request: EnquiryReply,
    user: dict = Depends(current_user),
):
    seller_email = require_role(user, "seller")["email"]
    item = next((entry for entry in enquiries() if entry["reference"] == reference), None)
    if item is None or item["seller_email"] != seller_email:
        raise HTTPException(status_code=404, detail="Enquiry not found")
    item["seller_response"] = request.response
    item["status"] = "Responded"
    item["responded_at"] = now_iso()
    return item


@router.get("/api/requests")
def list_material_requests(user: dict = Depends(current_user)):
    if user["role"] == "buyer":
        visible = (item for item in material_requests() if item["buyer_email"] == user["email"])
    else:
        visible = (
            item for item in material_requests()
            if item["seller_email"] == user["email"] or item["listing_id"] is None
        )
    return sorted(visible, key=lambda item: item["created_at"], reverse=True)


@router.post("/api/requests")
def create_material_request(
    request: MaterialRequestCreate,
    user: dict = Depends(current_user),
):
    buyer_email = require_role(user, "buyer")["email"]
    listing = None
    if request.listing_id:
        listing = next((item for item in demo_listings() if item["id"] == request.listing_id), None)
        if listing is None or not listing_matches_request(listing, request.model_dump()):
            raise HTTPException(status_code=404, detail="Matching listing is no longer available.")
    else:
        matching_listings = [
            item for item in demo_listings()
            if listing_matches_request(item, request.model_dump())
        ]
        matching_listings.sort(key=lambda item: city_name(item["location"]) != city_name(request.location))
        listing = matching_listings[0] if matching_listings else None
    reference = "REQ-" + uuid4().hex[:8].upper()
    record = {
        **request.model_dump(),
        "reference": reference,
        "buyer_email": buyer_email,
        "listing_id": listing["id"] if listing else None,
        "seller_email": listing["seller_email"] if listing else None,
        "listing": dict(listing) if listing else None,
        "status": "Matched" if listing else "Open",
        "seller_response": "",
        "created_at": now_iso(),
    }
    material_requests().append(record)
    return record


@router.put("/api/requests/{reference}/respond")
def respond_to_material_request(
    reference: str,
    request: MaterialRequestReply,
    user: dict = Depends(current_user),
):
    seller_email = require_role(user, "seller")["email"]
    item = next((entry for entry in material_requests() if entry["reference"] == reference), None)
    if item is None or (item["seller_email"] and item["seller_email"] != seller_email):
        raise HTTPException(status_code=404, detail="Material request not found")
    item["seller_email"] = seller_email
    item["seller_response"] = request.response
    item["status"] = "Responded"
    item["responded_at"] = now_iso()
    return item


@router.post("/api/listings")
def create_listing(
    request: ListingCreate,
    user: dict = Depends(current_user),
):
    seller_email = require_role(user, "seller")["email"]
    listing = request.model_dump()
    listing_id = "listing-demo-" + uuid4().hex[:8]
    listing.update({
        "id": listing_id,
        "created_by": "seller",
        "seller_email": seller_email,
        "currency": "INR",
        "location_id": "vasai-sample",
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
    reconcile_open_requests(listing)
    return listing


@router.put("/api/listings/{listing_id}")
def update_listing(
    listing_id: str,
    request: ListingCreate,
    user: dict = Depends(current_user),
):
    seller_email = require_role(user, "seller")["email"]
    listing = next((item for item in demo_listings() if item["id"] == listing_id), None)
    if listing is None or listing["seller_email"] != seller_email:
        raise HTTPException(status_code=404, detail="Marketplace listing not found")
    listing.update(request.model_dump())
    listing["id"] = listing_id
    listing["seller_email"] = seller_email
    listing["created_by"] = "seller"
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
    reconcile_open_requests(listing)
    return listing


@router.delete("/api/listings/{listing_id}")
def delete_listing(listing_id: str, user: dict = Depends(current_user)):
    seller_email = require_role(user, "seller")["email"]
    listing = next((item for item in demo_listings() if item["id"] == listing_id), None)
    if listing is None or listing["seller_email"] != seller_email:
        raise HTTPException(status_code=404, detail="Marketplace listing not found")
    demo_listings().remove(listing)
    demo_locations()[:] = [
        item for item in demo_locations()
        if item.get("listing_id") != listing_id
    ]
    for request in material_requests():
        if request["listing_id"] == listing_id:
            request.update({
                "listing_id": None,
                "listing": None,
                "seller_email": None,
                "status": "Open",
                "seller_response": "",
            })
            request.pop("responded_at", None)
    return {"status": "deleted", "listing_id": listing_id}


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
def search_matches(
    request: MaterialMatchRequest,
    user: dict = Depends(current_user),
):
    require_role(user, "buyer")
    matches = []
    for listing in demo_listings():
        if not listing_matches_request(listing, request.model_dump()):
            continue
        same_city = bool(request.location) and city_name(listing["location"]) == city_name(request.location)
        condition_match = (
            request.condition.casefold() == "any"
            or request.condition.casefold() in listing["condition"].casefold()
        )
        matches.append({
            **listing,
            "match_score": 4 if same_city and condition_match else 3 if same_city or condition_match else 2,
            "same_city": same_city,
            "requested_quantity": request.quantity,
            "partial_coverage": float(listing["quantity"]) < request.quantity,
            "match_explanation": (
                "Same city" if same_city else "Different city"
            ) + (
                "; quantity only partly covers the request"
                if float(listing["quantity"]) < request.quantity
                else "; quantity covers the request"
            ),
        })
    return sorted(
        matches,
        key=lambda item: (
            not item["same_city"],
            item["partial_coverage"],
            -item["match_score"],
        ),
    )


@router.get("/api/impact")
def impact(assessment_id: str | None = None, user: dict = Depends(current_user)):
    require_role(user, "seller")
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
