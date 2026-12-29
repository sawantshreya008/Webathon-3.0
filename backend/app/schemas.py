from pydantic import BaseModel, EmailStr, Field, StrictBool
from pydantic import field_validator


class AuthLogin(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)
    role: str = Field(pattern="^(buyer|seller)$")
    remember_me: StrictBool = False


class AuthSignup(BaseModel):
    full_name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    phone_number: str = Field(min_length=7, max_length=20, pattern=r"^[+0-9() .-]+$")
    password: str = Field(min_length=8, max_length=256)
    role: str = Field(pattern="^(buyer|seller)$")
    terms_accepted: StrictBool

    @field_validator("full_name", "phone_number")
    @classmethod
    def strip_required_values(cls, value: str):
        value = value.strip()
        if not value:
            raise ValueError("This field cannot be blank.")
        return value


class ProfileUpdate(BaseModel):
    full_name: str = Field(min_length=1, max_length=100)
    phone_number: str = Field(min_length=7, max_length=20, pattern=r"^[+0-9() .-]+$")

    @field_validator("full_name", "phone_number")
    @classmethod
    def strip_required_values(cls, value: str):
        value = value.strip()
        if not value:
            raise ValueError("This field cannot be blank.")
        return value


class EnquiryRequest(BaseModel):
    listing_id: str
    name: str = Field(min_length=1, max_length=100)
    email: str = Field(min_length=3, max_length=254)
    message: str = Field(default="", max_length=1000)


class EnquiryReply(BaseModel):
    response: str = Field(min_length=1, max_length=1000)


class MaterialMatchRequest(BaseModel):
    material_id: str = Field(min_length=1)
    material: str = Field(min_length=1, max_length=120)
    quantity: float = Field(gt=0)
    unit: str = Field(min_length=1, max_length=30)
    location: str = Field(default="", max_length=120)
    condition: str = Field(default="Any", max_length=200)


class MaterialRequestCreate(BaseModel):
    material_id: str = Field(min_length=1)
    material: str = Field(min_length=1, max_length=120)
    quantity: float = Field(gt=0)
    unit: str = Field(min_length=1, max_length=30)
    location: str = Field(default="", max_length=120)
    listing_id: str | None = None


class MaterialRequestReply(BaseModel):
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
