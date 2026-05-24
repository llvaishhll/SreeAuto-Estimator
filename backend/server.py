from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

from fastapi import FastAPI, APIRouter, HTTPException, Request, Response
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pydantic import BaseModel, Field, EmailStr
from typing import List, Optional
from datetime import datetime, timezone, timedelta
from bson import ObjectId
import bcrypt
import jwt
import secrets

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

JWT_ALGORITHM = "HS256"

# ============ AUTH UTILITIES ============

def get_jwt_secret() -> str:
    return os.environ["JWT_SECRET"]

def hash_password(password: str) -> str:
    salt = bcrypt.gensalt()
    hashed = bcrypt.hashpw(password.encode("utf-8"), salt)
    return hashed.decode("utf-8")

def verify_password(plain_password: str, hashed_password: str) -> bool:
    return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))

def create_access_token(user_id: str, email: str) -> str:
    payload = {"sub": user_id, "email": email, "exp": datetime.now(timezone.utc) + timedelta(minutes=15), "type": "access"}
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)

def create_refresh_token(user_id: str) -> str:
    payload = {"sub": user_id, "exp": datetime.now(timezone.utc) + timedelta(days=7), "type": "refresh"}
    return jwt.encode(payload, get_jwt_secret(), algorithm=JWT_ALGORITHM)

async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, get_jwt_secret(), algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "access":
            raise HTTPException(status_code=401, detail="Invalid token type")
        user = await db.users.find_one({"_id": ObjectId(payload["sub"])})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        user["_id"] = str(user["_id"])
        user.pop("password_hash", None)
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")

async def check_brute_force(identifier: str) -> bool:
    attempt = await db.login_attempts.find_one({"identifier": identifier})
    if attempt and attempt.get("locked_until"):
        if datetime.now(timezone.utc) < attempt["locked_until"]:
            raise HTTPException(status_code=429, detail="Too many failed attempts. Please try again later.")
    return True

async def record_failed_login(identifier: str):
    attempt = await db.login_attempts.find_one({"identifier": identifier})
    if attempt:
        failed_count = attempt.get("failed_count", 0) + 1
        if failed_count >= 5:
            locked_until = datetime.now(timezone.utc) + timedelta(minutes=15)
            await db.login_attempts.update_one(
                {"identifier": identifier},
                {"$set": {"failed_count": failed_count, "locked_until": locked_until}}
            )
        else:
            await db.login_attempts.update_one(
                {"identifier": identifier},
                {"$set": {"failed_count": failed_count}}
            )
    else:
        await db.login_attempts.insert_one({
            "identifier": identifier,
            "failed_count": 1,
            "locked_until": None
        })

async def clear_failed_login(identifier: str):
    await db.login_attempts.delete_one({"identifier": identifier})

# ============ PYDANTIC MODELS ============

class RegisterRequest(BaseModel):
    email: EmailStr
    password: str
    name: str

class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class UserResponse(BaseModel):
    id: str = Field(alias="_id")
    email: str
    name: str
    role: str
    created_at: datetime

    class Config:
        populate_by_name = True

class LineItem(BaseModel):
    item_type: str
    description: str
    cost_or_hours: float
    unit_price: float
    quantity: float
    line_total: float

class QuotationTotals(BaseModel):
    total_labor: float
    total_parts: float
    subtotal: float
    vat: float
    grand_total: float
    gp_percentage: float

class QuotationCreate(BaseModel):
    customer_name: str
    vehicle_model: str
    job_card_number: str
    line_items: List[LineItem]
    totals: QuotationTotals
    internal_notes: Optional[str] = ""

class QuotationUpdate(BaseModel):
    customer_name: Optional[str] = None
    vehicle_model: Optional[str] = None
    job_card_number: Optional[str] = None
    line_items: Optional[List[LineItem]] = None
    totals: Optional[QuotationTotals] = None
    internal_notes: Optional[str] = None

class QuotationResponse(BaseModel):
    id: str
    user_id: str
    customer_name: str
    vehicle_model: str
    job_card_number: str
    line_items: List[LineItem]
    totals: QuotationTotals
    created_at: datetime
    updated_at: datetime

class ForgotPasswordRequest(BaseModel):
    email: EmailStr

class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str

# ============ AUTH ROUTES ============

@api_router.post("/auth/register")
async def register(request: RegisterRequest, response: Response):
    email = request.email.lower()
    existing = await db.users.find_one({"email": email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    user_doc = {
        "email": email,
        "password_hash": hash_password(request.password),
        "name": request.name,
        "role": "user",
        "created_at": datetime.now(timezone.utc)
    }
    result = await db.users.insert_one(user_doc)
    user_id = str(result.inserted_id)
    
    access_token = create_access_token(user_id, email)
    refresh_token = create_refresh_token(user_id)
    
    response.set_cookie(key="access_token", value=access_token, httponly=True, secure=True, samesite="lax", max_age=900, path="/")
    response.set_cookie(key="refresh_token", value=refresh_token, httponly=True, secure=True, samesite="lax", max_age=604800, path="/")
    
    return {
        "_id": user_id,
        "email": email,
        "name": request.name,
        "role": "user",
        "created_at": user_doc["created_at"]
    }

@api_router.post("/auth/login")
async def login(request: LoginRequest, response: Response, req: Request):
    email = request.email.lower()
    identifier = f"{req.client.host}:{email}"
    
    await check_brute_force(identifier)
    
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(request.password, user["password_hash"]):
        await record_failed_login(identifier)
        raise HTTPException(status_code=401, detail="Invalid email or password")
    
    await clear_failed_login(identifier)
    
    user_id = str(user["_id"])
    access_token = create_access_token(user_id, email)
    refresh_token = create_refresh_token(user_id)
    
    response.set_cookie(key="access_token", value=access_token, httponly=True, secure=True, samesite="lax", max_age=900, path="/")
    response.set_cookie(key="refresh_token", value=refresh_token, httponly=True, secure=True, samesite="lax", max_age=604800, path="/")
    
    return {
        "_id": user_id,
        "email": user["email"],
        "name": user["name"],
        "role": user["role"],
        "created_at": user["created_at"]
    }

@api_router.post("/auth/logout")
async def logout(response: Response):
    response.delete_cookie(key="access_token", path="/")
    response.delete_cookie(key="refresh_token", path="/")
    return {"message": "Logged out successfully"}

@api_router.get("/auth/me")
async def get_me(request: Request):
    user = await get_current_user(request)
    return user

@api_router.post("/auth/refresh")
async def refresh(request: Request, response: Response):
    token = request.cookies.get("refresh_token")
    if not token:
        raise HTTPException(status_code=401, detail="No refresh token")
    try:
        payload = jwt.decode(token, get_jwt_secret(), algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "refresh":
            raise HTTPException(status_code=401, detail="Invalid token type")
        user_id = payload["sub"]
        user = await db.users.find_one({"_id": ObjectId(user_id)})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        access_token = create_access_token(user_id, user["email"])
        response.set_cookie(key="access_token", value=access_token, httponly=True, secure=True, samesite="lax", max_age=900, path="/")
        return {"message": "Token refreshed"}
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Refresh token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid refresh token")

@api_router.post("/auth/forgot-password")
async def forgot_password(request: ForgotPasswordRequest):
    email = request.email.lower()
    user = await db.users.find_one({"email": email})
    if not user:
        return {"message": "If the email exists, a reset link has been sent"}
    
    token = secrets.token_urlsafe(32)
    await db.password_reset_tokens.insert_one({
        "token": token,
        "user_id": str(user["_id"]),
        "expires_at": datetime.now(timezone.utc) + timedelta(hours=1),
        "used": False
    })
    
    print(f"Password reset link: /reset-password?token={token}")
    return {"message": "If the email exists, a reset link has been sent"}

@api_router.post("/auth/reset-password")
async def reset_password(request: ResetPasswordRequest):
    reset_token = await db.password_reset_tokens.find_one({"token": request.token})
    if not reset_token or reset_token["used"] or datetime.now(timezone.utc) > reset_token["expires_at"]:
        raise HTTPException(status_code=400, detail="Invalid or expired token")
    
    await db.users.update_one(
        {"_id": ObjectId(reset_token["user_id"])},
        {"$set": {"password_hash": hash_password(request.new_password)}}
    )
    
    await db.password_reset_tokens.update_one(
        {"token": request.token},
        {"$set": {"used": True}}
    )
    
    return {"message": "Password reset successfully"}

# ============ QUOTATION ROUTES ============

@api_router.post("/quotations")
async def create_quotation(quotation: QuotationCreate, request: Request):
    user = await get_current_user(request)
    
    quotation_doc = {
        "user_id": user["_id"],
        "customer_name": quotation.customer_name,
        "vehicle_model": quotation.vehicle_model,
        "job_card_number": quotation.job_card_number,
        "line_items": [item.model_dump() for item in quotation.line_items],
        "totals": quotation.totals.model_dump(),
        "internal_notes": quotation.internal_notes or "",
        "created_at": datetime.now(timezone.utc),
        "updated_at": datetime.now(timezone.utc)
    }
    
    result = await db.quotations.insert_one(quotation_doc)
    quotation_doc["id"] = str(result.inserted_id)
    quotation_doc.pop("_id", None)
    
    return quotation_doc

@api_router.get("/quotations")
async def get_quotations(request: Request):
    user = await get_current_user(request)
    
    quotations = await db.quotations.find({"user_id": user["_id"]}).to_list(1000)
    
    for quot in quotations:
        quot["id"] = str(quot["_id"])
        quot.pop("_id", None)
    
    return quotations

@api_router.get("/quotations/{quotation_id}")
async def get_quotation(quotation_id: str, request: Request):
    user = await get_current_user(request)
    
    try:
        quotation = await db.quotations.find_one({"_id": ObjectId(quotation_id), "user_id": user["_id"]})
    except:
        raise HTTPException(status_code=404, detail="Quotation not found")
    
    if not quotation:
        raise HTTPException(status_code=404, detail="Quotation not found")
    
    quotation["id"] = str(quotation["_id"])
    quotation.pop("_id")
    
    return quotation

@api_router.put("/quotations/{quotation_id}")
async def update_quotation(quotation_id: str, quotation: QuotationUpdate, request: Request):
    user = await get_current_user(request)
    
    try:
        existing = await db.quotations.find_one({"_id": ObjectId(quotation_id), "user_id": user["_id"]})
    except:
        raise HTTPException(status_code=404, detail="Quotation not found")
    
    if not existing:
        raise HTTPException(status_code=404, detail="Quotation not found")
    
    update_data = quotation.model_dump(exclude_unset=True)
    update_data["updated_at"] = datetime.now(timezone.utc)
    
    if "line_items" in update_data:
        update_data["line_items"] = [item if isinstance(item, dict) else item.model_dump() for item in update_data["line_items"]]
    if "totals" in update_data:
        update_data["totals"] = update_data["totals"] if isinstance(update_data["totals"], dict) else update_data["totals"].model_dump()
    
    await db.quotations.update_one(
        {"_id": ObjectId(quotation_id)},
        {"$set": update_data}
    )
    
    updated = await db.quotations.find_one({"_id": ObjectId(quotation_id)})
    updated["id"] = str(updated["_id"])
    updated.pop("_id")
    
    return updated

@api_router.delete("/quotations/{quotation_id}")
async def delete_quotation(quotation_id: str, request: Request):
    user = await get_current_user(request)
    
    try:
        result = await db.quotations.delete_one({"_id": ObjectId(quotation_id), "user_id": user["_id"]})
    except:
        raise HTTPException(status_code=404, detail="Quotation not found")
    
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Quotation not found")
    
    return {"message": "Quotation deleted successfully"}

# ============ PRICING SETTINGS ROUTES ============

class LaborTier(BaseModel):
    min_hours: float
    max_hours: Optional[float] = None  # None means no upper limit
    rate: float

class PartTier(BaseModel):
    min_cost: float
    max_cost: Optional[float] = None  # None means no upper limit
    multiplier: float

class PricingSettings(BaseModel):
    diagnostic_rate: float
    labor_tiers: List[LaborTier]
    standard_part_tiers: List[PartTier]
    high_visibility_gp_percentage: float  # 12 means 12%
    shop_name: Optional[str] = "Sree Auto Estimator"
    logo_base64: Optional[str] = ""
    terms_and_conditions: Optional[str] = ""
    footer_note: Optional[str] = "Thank you for choosing our service"

DEFAULT_PRICING = {
    "diagnostic_rate": 300.0,
    "labor_tiers": [
        {"min_hours": 0.0, "max_hours": 5.0, "rate": 200.0},
        {"min_hours": 5.1, "max_hours": 10.0, "rate": 180.0},
        {"min_hours": 10.1, "max_hours": None, "rate": 150.0},
    ],
    "standard_part_tiers": [
        {"min_cost": 0.0, "max_cost": 50.0, "multiplier": 3.0},
        {"min_cost": 51.0, "max_cost": 200.0, "multiplier": 2.2},
        {"min_cost": 201.0, "max_cost": 500.0, "multiplier": 1.8},
        {"min_cost": 510.0, "max_cost": 1500.0, "multiplier": 1.5},
        {"min_cost": 1501.0, "max_cost": 4000.0, "multiplier": 1.35},
        {"min_cost": 4001.0, "max_cost": None, "multiplier": 1.25},
    ],
    "high_visibility_gp_percentage": 12.0,
    "shop_name": "Sree Auto Estimator",
    "logo_base64": "",
    "terms_and_conditions": "1. All work carries a 6-month / 10,000 km warranty on labor and parts (whichever comes first).\n2. Customer authorizes the workshop to perform necessary diagnostic and repair work as listed.\n3. Parts replaced will be returned to the customer upon request at the time of collection.\n4. Estimates are valid for 30 days from the date issued.\n5. Payment is due upon completion of work unless otherwise agreed in writing.",
    "footer_note": "Thank you for choosing Sree Auto. Specialists in BMW & MINI service.",
}

@api_router.get("/settings/pricing")
async def get_pricing_settings(request: Request):
    # Any logged-in user can read
    await get_current_user(request)
    settings = await db.pricing_settings.find_one({"_id": "global"})
    if not settings:
        # Seed defaults
        doc = {"_id": "global", **DEFAULT_PRICING}
        await db.pricing_settings.insert_one(doc)
        settings = doc
    settings.pop("_id", None)
    return settings

@api_router.put("/settings/pricing")
async def update_pricing_settings(settings: PricingSettings, request: Request):
    user = await get_current_user(request)
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Only admin can update pricing settings")
    
    update_data = settings.model_dump()
    await db.pricing_settings.update_one(
        {"_id": "global"},
        {"$set": update_data},
        upsert=True
    )
    return update_data

@api_router.post("/settings/pricing/reset")
async def reset_pricing_settings(request: Request):
    user = await get_current_user(request)
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Only admin can reset pricing settings")
    
    await db.pricing_settings.update_one(
        {"_id": "global"},
        {"$set": DEFAULT_PRICING},
        upsert=True
    )
    return DEFAULT_PRICING

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# ============ STARTUP EVENT ============

@app.on_event("startup")
async def startup_event():
    # Seed admin
    admin_email = os.environ.get("ADMIN_EMAIL", "admin@precisionauto.com")
    admin_password = os.environ.get("ADMIN_PASSWORD", "admin123")
    existing = await db.users.find_one({"email": admin_email})
    if existing is None:
        hashed = hash_password(admin_password)
        await db.users.insert_one({
            "email": admin_email,
            "password_hash": hashed,
            "name": "Admin",
            "role": "admin",
            "created_at": datetime.now(timezone.utc)
        })
        logger.info(f"Admin user created: {admin_email}")
    elif not verify_password(admin_password, existing["password_hash"]):
        await db.users.update_one(
            {"email": admin_email},
            {"$set": {"password_hash": hash_password(admin_password)}}
        )
        logger.info(f"Admin password updated: {admin_email}")
    
    # Create indexes
    await db.users.create_index("email", unique=True)
    await db.password_reset_tokens.create_index("expires_at", expireAfterSeconds=0)
    await db.login_attempts.create_index("identifier")
    logger.info("Database indexes created")
    
    # Seed default pricing settings (or migrate to include new fields)
    existing_pricing = await db.pricing_settings.find_one({"_id": "global"})
    if not existing_pricing:
        doc = {"_id": "global", **DEFAULT_PRICING}
        await db.pricing_settings.insert_one(doc)
        logger.info("Default pricing settings seeded")
    else:
        # Add any missing fields (migration for existing data)
        update_fields = {}
        for key, default_val in DEFAULT_PRICING.items():
            if key not in existing_pricing:
                update_fields[key] = default_val
        if update_fields:
            await db.pricing_settings.update_one(
                {"_id": "global"},
                {"$set": update_fields}
            )
            logger.info(f"Pricing settings migrated with new fields: {list(update_fields.keys())}")
    
    # Write test credentials
    os.makedirs("/app/memory", exist_ok=True)
    with open("/app/memory/test_credentials.md", "w") as f:
        f.write("# Test Credentials\n\n")
        f.write("## Admin Account\n")
        f.write(f"- Email: {admin_email}\n")
        f.write(f"- Password: {admin_password}\n")
        f.write(f"- Role: admin\n\n")
        f.write("## Auth Endpoints\n")
        f.write("- POST /api/auth/register\n")
        f.write("- POST /api/auth/login\n")
        f.write("- POST /api/auth/logout\n")
        f.write("- GET /api/auth/me\n")
        f.write("- POST /api/auth/refresh\n")
        f.write("- POST /api/auth/forgot-password\n")
        f.write("- POST /api/auth/reset-password\n\n")
        f.write("## Quotation Endpoints\n")
        f.write("- POST /api/quotations\n")
        f.write("- GET /api/quotations\n")
        f.write("- GET /api/quotations/{id}\n")
        f.write("- PUT /api/quotations/{id}\n")
        f.write("- DELETE /api/quotations/{id}\n")

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
