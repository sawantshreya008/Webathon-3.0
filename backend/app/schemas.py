from pydantic import BaseModel, Field


class EnquiryRequest(BaseModel):
    listing_id: str
    name: str = Field(min_length=1, max_length=100)
    email: str = Field(min_length=3, max_length=254)
    message: str = Field(default="", max_length=1000)


class EnquiryReply(BaseModel):
    response: str = Field(min_length=1, max_length=1000)


class ListingCreate(BaseModel):
    material_id: str = Field(min_length=1)
    material: str = Field(min_length=1, max_length=120)
    quantity: float = Field(gt=0)
    unit: str = Field(min_length=1, max_length=30)
    condition: str = Field(min_length=1, max_length=200)
    location: str = Field(min_length=1, max_length=120)
    price: float = Field(gt=0)
    price_unit: str = Field(min_length=1, max_length=30)
    availability: str = "Available"
    image: str = ""
    description: str = Field(default="", max_length=1000)
    assessment_id: str | None = None
    material_id_source: str | None = None


class AssessmentOpen(BaseModel):
    sample_id: str = Field(min_length=1)


class AssessmentMaterial(BaseModel):
    material_id: str
    name: str
    confidence: float
    count: int = Field(ge=0)
    quantity: float | None = None
    unit: str = "pieces"
    condition: str = "Requires Inspection"
    assessment_condition: str = "Requires Inspection"
    measurement_source: str = "Sample estimate"


class AssessmentUpdate(BaseModel):
    materials: list[AssessmentMaterial]
    status: str | None = None
