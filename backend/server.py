from pathlib import Path
from dotenv import load_dotenv
load_dotenv(Path(__file__).parent / '.env')

from fastapi import FastAPI, APIRouter, Depends, HTTPException
from starlette.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional
import uuid
import os
import logging
from datetime import datetime, timezone, timedelta

from db import db, client
from auth import hash_password, verify_password, create_token, get_current_user, require_roles
from audit import create_audit_log
from routes_daybook import daybook_router
from routes_dashboard import dashboard_router

app = FastAPI(title="Branch Day Book - Digamber Finance")
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


# ============ AUTH ROUTES ============
class LoginRequest(BaseModel):
    email: str
    password: str


@api_router.post("/auth/login")
async def login(req: LoginRequest):
    user = await db.users.find_one({"email": req.email}, {"_id": 0})
    if not user or not verify_password(req.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    if not user.get("is_active", True):
        raise HTTPException(status_code=403, detail="Account deactivated")
    token = create_token({"sub": user["id"], "role": user["role"]})
    user_resp = {k: v for k, v in user.items() if k != "password_hash"}
    return {"token": token, "user": user_resp}


@api_router.get("/auth/me")
async def get_me(user=Depends(get_current_user)):
    return {k: v for k, v in user.items() if k != "password_hash"}


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


@api_router.put("/auth/change-password")
async def change_password(req: ChangePasswordRequest, user=Depends(get_current_user)):
    full_user = await db.users.find_one({"id": user["id"]}, {"_id": 0})
    if not verify_password(req.current_password, full_user["password_hash"]):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    await db.users.update_one({"id": user["id"]}, {"$set": {"password_hash": hash_password(req.new_password)}})
    return {"message": "Password changed successfully"}


# ============ OFFICE ROUTES ============
class OfficeCreate(BaseModel):
    name: str
    code: str
    city: str = ""
    state: str = ""


@api_router.get("/offices")
async def list_offices(user=Depends(get_current_user)):
    offices = await db.offices.find({"is_active": True}, {"_id": 0}).to_list(1000)
    return offices


@api_router.get("/offices/all")
async def list_all_offices(user=Depends(require_roles("ADMIN"))):
    offices = await db.offices.find({}, {"_id": 0}).to_list(1000)
    return offices


@api_router.post("/offices")
async def create_office(data: OfficeCreate, user=Depends(require_roles("ADMIN"))):
    existing = await db.offices.find_one({"code": data.code})
    if existing:
        raise HTTPException(status_code=400, detail="Office code already exists")
    office = {
        "id": str(uuid.uuid4()),
        "name": data.name,
        "code": data.code,
        "city": data.city,
        "state": data.state,
        "is_active": True,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.offices.insert_one(office)
    await create_audit_log("office", office["id"], "CREATE", None, {k: v for k, v in office.items() if k != "_id"}, user)
    office.pop("_id", None)
    return office


@api_router.put("/offices/{office_id}")
async def update_office(office_id: str, data: OfficeCreate, user=Depends(require_roles("ADMIN"))):
    before = await db.offices.find_one({"id": office_id}, {"_id": 0})
    if not before:
        raise HTTPException(status_code=404, detail="Office not found")
    update = {"name": data.name, "code": data.code, "city": data.city, "state": data.state}
    await db.offices.update_one({"id": office_id}, {"$set": update})
    after = {**before, **update}
    await create_audit_log("office", office_id, "UPDATE", before, after, user)
    return after


@api_router.delete("/offices/{office_id}")
async def delete_office(office_id: str, user=Depends(require_roles("ADMIN"))):
    before = await db.offices.find_one({"id": office_id}, {"_id": 0})
    if not before:
        raise HTTPException(status_code=404, detail="Office not found")
    await db.offices.update_one({"id": office_id}, {"$set": {"is_active": False}})
    await create_audit_log("office", office_id, "DELETE", before, {**before, "is_active": False}, user)
    return {"message": "Office deactivated"}


# ============ USER ROUTES ============
class UserCreate(BaseModel):
    name: str
    email: str
    phone: str = ""
    password: str
    role: str
    office_id: Optional[str] = None


class UserUpdate(BaseModel):
    name: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[str] = None
    office_id: Optional[str] = None
    is_active: Optional[bool] = None


@api_router.get("/users")
async def list_users(user=Depends(require_roles("ADMIN", "HO"))):
    users = await db.users.find({}, {"_id": 0, "password_hash": 0}).to_list(1000)
    # Attach office names
    offices = {o["id"]: o["name"] for o in await db.offices.find({}, {"_id": 0, "id": 1, "name": 1}).to_list(1000)}
    for u in users:
        u["office_name"] = offices.get(u.get("office_id", ""), "")
    return users


@api_router.post("/users")
async def create_user(data: UserCreate, user=Depends(require_roles("ADMIN"))):
    existing = await db.users.find_one({"email": data.email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already exists")
    new_user = {
        "id": str(uuid.uuid4()),
        "name": data.name,
        "email": data.email,
        "phone": data.phone,
        "password_hash": hash_password(data.password),
        "role": data.role,
        "office_id": data.office_id,
        "is_active": True,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.users.insert_one(new_user)
    resp = {k: v for k, v in new_user.items() if k not in ["password_hash", "_id"]}
    await create_audit_log("user", new_user["id"], "CREATE", None, resp, user)
    return resp


@api_router.put("/users/{user_id}")
async def update_user(user_id: str, data: UserUpdate, user=Depends(require_roles("ADMIN"))):
    before = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0})
    if not before:
        raise HTTPException(status_code=404, detail="User not found")
    update = {k: v for k, v in data.model_dump(exclude_none=True).items()}
    if update:
        await db.users.update_one({"id": user_id}, {"$set": update})
    after = {**before, **update}
    await create_audit_log("user", user_id, "UPDATE", before, after, user)
    return after


@api_router.delete("/users/{user_id}")
async def delete_user(user_id: str, user=Depends(require_roles("ADMIN"))):
    before = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0})
    if not before:
        raise HTTPException(status_code=404, detail="User not found")
    await db.users.update_one({"id": user_id}, {"$set": {"is_active": False}})
    await create_audit_log("user", user_id, "DELETE", before, {**before, "is_active": False}, user)
    return {"message": "User deactivated"}


@api_router.put("/users/{user_id}/reset-password")
async def reset_password(user_id: str, user=Depends(require_roles("ADMIN"))):
    target = await db.users.find_one({"id": user_id})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    new_pw = "password123"
    await db.users.update_one({"id": user_id}, {"$set": {"password_hash": hash_password(new_pw)}})
    return {"message": f"Password reset to: {new_pw}"}


# ============ INCLUDE ROUTERS ============
api_router.include_router(daybook_router)
api_router.include_router(dashboard_router)
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)


# ============ INDEXES ============
async def create_indexes():
    try:
        await db.day_books.create_index([("office_id", 1), ("date", 1)], unique=True)
        await db.users.create_index("email", unique=True)
        await db.offices.create_index("code", unique=True)
        await db.collection_emi_lines.create_index("day_book_id")
        await db.collection_other_lines.create_index("day_book_id")
        await db.deposit_lines.create_index("day_book_id")
        await db.outflow_vouchers.create_index("day_book_id")
        await db.denominations.create_index("day_book_id")
        await db.audit_logs.create_index("timestamp")
        await db.import_batches.create_index("office_id")
    except Exception as e:
        logger.warning(f"Index creation warning: {e}")


# ============ SEED DATA ============
async def seed_data():
    count = await db.users.count_documents({})
    if count > 0:
        return

    logger.info("Seeding demo data...")
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    yesterday = (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%Y-%m-%d")
    now_iso = datetime.now(timezone.utc).isoformat()

    # Offices
    offices = [
        {"id": "office-1", "name": "Mumbai Main Branch", "code": "MUM-001", "city": "Mumbai", "state": "Maharashtra", "is_active": True, "created_at": now_iso},
        {"id": "office-2", "name": "Delhi North Branch", "code": "DEL-001", "city": "Delhi", "state": "Delhi", "is_active": True, "created_at": now_iso},
        {"id": "office-3", "name": "Chennai South Branch", "code": "CHE-001", "city": "Chennai", "state": "Tamil Nadu", "is_active": True, "created_at": now_iso},
    ]
    await db.offices.insert_many(offices)

    # Users
    users = [
        {"id": "user-admin", "name": "Admin User", "email": "admin@digamber.com", "phone": "9876543210", "password_hash": hash_password("admin123"), "role": "ADMIN", "office_id": None, "is_active": True, "created_at": now_iso},
        {"id": "user-ho", "name": "Head Office User", "email": "ho@digamber.com", "phone": "9876543211", "password_hash": hash_password("ho123"), "role": "HO", "office_id": None, "is_active": True, "created_at": now_iso},
        {"id": "user-auditor", "name": "Auditor User", "email": "auditor@digamber.com", "phone": "9876543212", "password_hash": hash_password("auditor123"), "role": "AUDITOR", "office_id": None, "is_active": True, "created_at": now_iso},
        {"id": "user-branch1", "name": "Ramesh Kumar", "email": "branch1@digamber.com", "phone": "9876543213", "password_hash": hash_password("branch123"), "role": "BRANCH_USER", "office_id": "office-1", "is_active": True, "created_at": now_iso},
        {"id": "user-branch2", "name": "Suresh Patel", "email": "branch2@digamber.com", "phone": "9876543214", "password_hash": hash_password("branch123"), "role": "BRANCH_USER", "office_id": "office-2", "is_active": True, "created_at": now_iso},
    ]
    await db.users.insert_many(users)

    # Day Books
    daybooks = [
        {"id": "db-1", "office_id": "office-1", "date": yesterday, "opening_balance": 50000, "system_collections": 20000, "system_deposits": 10000, "system_outflows": 2000, "system_closing": 58000, "user_closing": 58000, "diff_amount": 0, "status": "GREEN", "created_by": "user-branch1", "locked": False, "created_at": now_iso},
        {"id": "db-2", "office_id": "office-1", "date": today, "opening_balance": 58000, "system_collections": 13000, "system_deposits": 0, "system_outflows": 1500, "system_closing": 69500, "user_closing": 0, "diff_amount": 0, "status": "RED", "created_by": "user-branch1", "locked": False, "created_at": now_iso},
        {"id": "db-3", "office_id": "office-2", "date": today, "opening_balance": 30000, "system_collections": 10000, "system_deposits": 5000, "system_outflows": 0, "system_closing": 35000, "user_closing": 35500, "diff_amount": -500, "status": "AMBER", "created_by": "user-branch2", "locked": False, "created_at": now_iso},
    ]
    await db.day_books.insert_many(daybooks)

    # EMI Collections for db-1 (yesterday Mumbai)
    emi_lines_1 = [
        {"id": "emi-1", "day_book_id": "db-1", "sr_no": 1, "date": yesterday, "day": "Mon", "ro_name": "Rajesh Sharma", "center_no": "C-101", "center_name": "Andheri West", "loan_id": "LN-001", "client_name": "Priya Devi", "receipt_no": "REC-001", "expected_amount": 5500, "actual_amount": 5000, "status": "VERIFIED", "verified_by": "user-branch1", "verified_at": now_iso, "created_by": "user-branch1", "updated_by": None, "created_at": now_iso},
        {"id": "emi-2", "day_book_id": "db-1", "sr_no": 2, "date": yesterday, "day": "Mon", "ro_name": "Rajesh Sharma", "center_no": "C-101", "center_name": "Andheri West", "loan_id": "LN-002", "client_name": "Aarti Singh", "receipt_no": "REC-002", "expected_amount": 5000, "actual_amount": 4500, "status": "VERIFIED", "verified_by": "user-branch1", "verified_at": now_iso, "created_by": "user-branch1", "updated_by": None, "created_at": now_iso},
        {"id": "emi-3", "day_book_id": "db-1", "sr_no": 3, "date": yesterday, "day": "Mon", "ro_name": "Meena Kumari", "center_no": "C-102", "center_name": "Bandra East", "loan_id": "LN-003", "client_name": "Sunita Rao", "receipt_no": "REC-003", "expected_amount": 6000, "actual_amount": 5500, "status": "VERIFIED", "verified_by": "user-branch1", "verified_at": now_iso, "created_by": "user-branch1", "updated_by": None, "created_at": now_iso},
    ]
    await db.collection_emi_lines.insert_many(emi_lines_1)

    # Other Collections for db-1
    other_lines_1 = [
        {"id": "other-1", "day_book_id": "db-1", "sr_no": 1, "date": yesterday, "day": "Mon", "form": "Processing Fee", "receipt_no": "ORC-001", "amount": 3000, "status": "VERIFIED", "verified_by": "user-branch1", "verified_at": now_iso, "created_by": "user-branch1", "updated_by": None, "created_at": now_iso},
        {"id": "other-2", "day_book_id": "db-1", "sr_no": 2, "date": yesterday, "day": "Mon", "form": "Insurance Premium", "receipt_no": "ORC-002", "amount": 2000, "status": "VERIFIED", "verified_by": "user-branch1", "verified_at": now_iso, "created_by": "user-branch1", "updated_by": None, "created_at": now_iso},
    ]
    await db.collection_other_lines.insert_many(other_lines_1)

    # EMI Collections for db-2 (today Mumbai)
    emi_lines_2 = [
        {"id": "emi-4", "day_book_id": "db-2", "sr_no": 1, "date": today, "day": "Tue", "ro_name": "Rajesh Sharma", "center_no": "C-103", "center_name": "Juhu Beach", "loan_id": "LN-004", "client_name": "Kavita Desai", "receipt_no": "REC-004", "expected_amount": 7000, "actual_amount": 6000, "status": "DRAFT", "verified_by": None, "verified_at": None, "created_by": "user-branch1", "updated_by": None, "created_at": now_iso},
        {"id": "emi-5", "day_book_id": "db-2", "sr_no": 2, "date": today, "day": "Tue", "ro_name": "Meena Kumari", "center_no": "C-104", "center_name": "Powai Lake", "loan_id": "LN-005", "client_name": "Geeta Patel", "receipt_no": "REC-005", "expected_amount": 4500, "actual_amount": 4000, "status": "DRAFT", "verified_by": None, "verified_at": None, "created_by": "user-branch1", "updated_by": None, "created_at": now_iso},
    ]
    await db.collection_emi_lines.insert_many(emi_lines_2)

    # Other Collections for db-2
    other_lines_2 = [
        {"id": "other-3", "day_book_id": "db-2", "sr_no": 1, "date": today, "day": "Tue", "form": "Late Fee", "receipt_no": "ORC-003", "amount": 3000, "status": "DRAFT", "verified_by": None, "verified_at": None, "created_by": "user-branch1", "updated_by": None, "created_at": now_iso},
    ]
    await db.collection_other_lines.insert_many(other_lines_2)

    # EMI Collections for db-3 (today Delhi)
    emi_lines_3 = [
        {"id": "emi-6", "day_book_id": "db-3", "sr_no": 1, "date": today, "day": "Tue", "ro_name": "Amit Verma", "center_no": "C-201", "center_name": "Connaught Place", "loan_id": "LN-006", "client_name": "Neha Gupta", "receipt_no": "REC-006", "expected_amount": 5000, "actual_amount": 4000, "status": "DRAFT", "verified_by": None, "verified_at": None, "created_by": "user-branch2", "updated_by": None, "created_at": now_iso},
        {"id": "emi-7", "day_book_id": "db-3", "sr_no": 2, "date": today, "day": "Tue", "ro_name": "Pooja Rani", "center_no": "C-202", "center_name": "Karol Bagh", "loan_id": "LN-007", "client_name": "Deepa Joshi", "receipt_no": "REC-007", "expected_amount": 4500, "actual_amount": 4000, "status": "DRAFT", "verified_by": None, "verified_at": None, "created_by": "user-branch2", "updated_by": None, "created_at": now_iso},
    ]
    await db.collection_emi_lines.insert_many(emi_lines_3)

    # Other Collections for db-3
    other_lines_3 = [
        {"id": "other-4", "day_book_id": "db-3", "sr_no": 1, "date": today, "day": "Tue", "form": "Documentation Fee", "receipt_no": "ORC-004", "amount": 2000, "status": "DRAFT", "verified_by": None, "verified_at": None, "created_by": "user-branch2", "updated_by": None, "created_at": now_iso},
    ]
    await db.collection_other_lines.insert_many(other_lines_3)

    # Deposits
    deposits = [
        {"id": "dep-1", "day_book_id": "db-1", "deposit_to": "Bank A/C No. 1234567890", "deposit_with": "SBI Main Branch", "amount": 10000, "reference_no": "UTR-001", "remarks": "Daily cash deposit", "attachment_url": "", "created_by": "user-branch1", "updated_by": None, "created_at": now_iso},
        {"id": "dep-2", "day_book_id": "db-3", "deposit_to": "CMS Service", "deposit_with": "Fino CMS", "amount": 5000, "reference_no": "CMS-001", "remarks": "CMS deposit", "attachment_url": "", "created_by": "user-branch2", "updated_by": None, "created_at": now_iso},
    ]
    await db.deposit_lines.insert_many(deposits)

    # Outflow Vouchers
    outflows = [
        {"id": "out-1", "day_book_id": "db-1", "type": "PAYMENT", "voucher_no": "PV-001", "payee": "Office Rent", "purpose_head": "Rent", "amount": 2000, "mode": "Cash", "remarks": "Monthly rent", "attachment_url": "", "status": "VERIFIED", "verified_by": "user-branch1", "verified_at": now_iso, "created_by": "user-branch1", "updated_by": None, "created_at": now_iso},
        {"id": "out-2", "day_book_id": "db-2", "type": "PAYMENT", "voucher_no": "PV-002", "payee": "Stationery Shop", "purpose_head": "Office Supplies", "amount": 1500, "mode": "Cash", "remarks": "Paper and pens", "attachment_url": "", "status": "DRAFT", "verified_by": None, "verified_at": None, "created_by": "user-branch1", "updated_by": None, "created_at": now_iso},
    ]
    await db.outflow_vouchers.insert_many(outflows)

    # Denominations for db-1 (GREEN status - matches)
    denom_1 = {
        "id": "denom-1", "day_book_id": "db-1",
        "d1": 0, "d2": 0, "d5": 0, "d10": 0, "d20": 0,
        "d50": 10, "d100": 30, "d200": 10, "d500": 100, "d2000": 0,
        "total_amount": 58000,
        "created_at": now_iso, "updated_by": "user-branch1"
    }
    await db.denominations.insert_one(denom_1)

    # Denominations for db-3 (AMBER - mismatch)
    denom_3 = {
        "id": "denom-3", "day_book_id": "db-3",
        "d1": 0, "d2": 0, "d5": 0, "d10": 0, "d20": 0,
        "d50": 10, "d100": 50, "d200": 25, "d500": 50, "d2000": 0,
        "total_amount": 35500,
        "created_at": now_iso, "updated_by": "user-branch2"
    }
    await db.denominations.insert_one(denom_3)

    logger.info("Seed data created successfully!")
    logger.info("Demo logins:")
    logger.info("  admin@digamber.com / admin123")
    logger.info("  ho@digamber.com / ho123")
    logger.info("  auditor@digamber.com / auditor123")
    logger.info("  branch1@digamber.com / branch123")
    logger.info("  branch2@digamber.com / branch123")


@app.on_event("startup")
async def startup():
    await create_indexes()
    await seed_data()


@app.on_event("shutdown")
async def shutdown():
    client.close()
